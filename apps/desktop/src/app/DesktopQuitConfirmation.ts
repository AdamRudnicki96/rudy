// oxlint-disable effecttsgo/global-timers -- The broker owns a cancellable renderer deadline outside the Effect runtime.
import { type DesktopQuitRequest, type DesktopQuitResponse } from "@t3tools/contracts/ipc";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import type * as Electron from "electron";

import * as ElectronWindow from "../electron/ElectronWindow.ts";
import { QUIT_REQUEST_CHANNEL } from "../ipc/channels.ts";

// A window that is still loading or hung must not trap the user in the app.
const QUIT_RESPONSE_TIMEOUT_MS = 1_000;

export type QuitConfirmationOutcome = "quit" | "cancel";
const QUIT_WITHOUT_ASKING: QuitConfirmationOutcome = "quit";

interface PendingQuit {
  readonly requestId: string;
  readonly outcome: Promise<QuitConfirmationOutcome>;
  readonly resolve: (outcome: QuitConfirmationOutcome) => void;
  timeout: ReturnType<typeof setTimeout> | undefined;
  detach: () => void;
}

/** Sends the request and returns a detach for its listeners, or null when no window can answer. */
export type QuitRequestSender = (
  request: DesktopQuitRequest,
  onRendererGone: () => void,
) => (() => void) | null;

/** Asks the window whether quitting would stop local work; the window may ask the user. */
export class QuitConfirmationBroker {
  readonly #responseTimeoutMs: number;
  #pending: PendingQuit | null = null;
  #nextRequest = 0;

  constructor(input: { readonly responseTimeoutMs: number }) {
    this.#responseTimeoutMs = input.responseTimeoutMs;
  }

  confirm(send: QuitRequestSender): Promise<QuitConfirmationOutcome> {
    if (this.#pending !== null) {
      return this.#pending.outcome;
    }
    this.#nextRequest += 1;
    const requestId = `quit-${this.#nextRequest}`;
    let resolve: (outcome: QuitConfirmationOutcome) => void = () => {};
    const outcome = new Promise<QuitConfirmationOutcome>((resolvePromise) => {
      resolve = resolvePromise;
    });
    const pending: PendingQuit = {
      requestId,
      outcome,
      resolve,
      timeout: undefined,
      detach: () => {},
    };
    this.#pending = pending;
    pending.timeout = setTimeout(() => this.#settle(requestId, "quit"), this.#responseTimeoutMs);

    let detach: (() => void) | null = null;
    try {
      detach = send({ requestId }, () => this.#rendererGone(requestId));
    } catch {
      detach = null;
    }
    if (detach === null) {
      this.#settle(requestId, "quit");
    } else if (this.#pending === pending) {
      pending.detach = detach;
    } else {
      detach();
    }
    return outcome;
  }

  respond(response: DesktopQuitResponse): void {
    const pending = this.#pending;
    if (pending === null || pending.requestId !== response.requestId) return;
    if (response.decision === "prompting") {
      // The user is reading the dialog; only their answer or the window going away settles it.
      clearTimeout(pending.timeout);
      pending.timeout = undefined;
      return;
    }
    this.#settle(response.requestId, response.decision);
  }

  /** A window that dies before answering lets the quit through; one that dies mid-dialog does not. */
  #rendererGone(requestId: string): void {
    const pending = this.#pending;
    if (pending === null || pending.requestId !== requestId) return;
    this.#settle(requestId, pending.timeout === undefined ? "cancel" : "quit");
  }

  #settle(requestId: string, outcome: QuitConfirmationOutcome): void {
    const pending = this.#pending;
    if (pending === null || pending.requestId !== requestId) return;
    clearTimeout(pending.timeout);
    this.#pending = null;
    pending.detach();
    pending.resolve(outcome);
  }
}

export class DesktopQuitConfirmation extends Context.Service<
  DesktopQuitConfirmation,
  {
    /** Resolves "quit" when nothing local is running, the user confirms, or no window answers. */
    readonly confirm: Effect.Effect<QuitConfirmationOutcome>;
    readonly respond: (response: DesktopQuitResponse) => Effect.Effect<void>;
  }
>()("@t3tools/desktop/app/DesktopQuitConfirmation") {}

function sendQuitRequest(
  window: Electron.BrowserWindow,
  request: DesktopQuitRequest,
  onRendererGone: () => void,
): (() => void) | null {
  if (window.isDestroyed() || window.webContents.isDestroyed()) return null;
  const contents = window.webContents;
  contents.on("destroyed", onRendererGone);
  contents.on("render-process-gone", onRendererGone);
  contents.on("did-start-navigation", onRendererGone);
  contents.send(QUIT_REQUEST_CHANNEL, request);
  return () => {
    if (contents.isDestroyed()) return;
    contents.off("destroyed", onRendererGone);
    contents.off("render-process-gone", onRendererGone);
    contents.off("did-start-navigation", onRendererGone);
  };
}

const make = Effect.gen(function* () {
  const electronWindow = yield* ElectronWindow.ElectronWindow;
  const broker = new QuitConfirmationBroker({ responseTimeoutMs: QUIT_RESPONSE_TIMEOUT_MS });

  return DesktopQuitConfirmation.of({
    confirm: Effect.gen(function* () {
      const window = yield* electronWindow.main;
      if (Option.isNone(window)) return QUIT_WITHOUT_ASKING;
      return yield* Effect.promise(() =>
        broker.confirm((request, onRendererGone) =>
          sendQuitRequest(window.value, request, onRendererGone),
        ),
      );
    }).pipe(Effect.withSpan("desktop.quitConfirmation.confirm")),
    respond: Effect.fn("DesktopQuitConfirmation.respond")(function* (response) {
      yield* Effect.sync(() => broker.respond(response));
    }),
  });
});

export const layer = Layer.effect(DesktopQuitConfirmation, make);
