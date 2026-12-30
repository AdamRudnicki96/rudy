import type { ConfirmDialogOptions, ConfirmDialogVariant } from "@t3tools/contracts/ipc";
import type { ReactNode } from "react";

import { useThreadPopoutStore } from "./threadPopoutStore";

type ConfirmDialogRequestOptions = ConfirmDialogOptions & {
  /** Scrolls between the question and the buttons. */
  readonly details?: ReactNode;
};

export type ConfirmDialogRequest = {
  readonly message: string;
  readonly variant: ConfirmDialogVariant;
  readonly initialFocus: ConfirmDialogOptions["initialFocus"];
  readonly confirmLabel: ConfirmDialogOptions["confirmLabel"];
  readonly icon: ConfirmDialogOptions["icon"];
  readonly onDontAskAgain: ConfirmDialogOptions["onDontAskAgain"];
  readonly details: ReactNode;
};

type Confirmation = ConfirmDialogRequest;

type ConfirmDialogState =
  | { readonly status: "idle" }
  | (Confirmation & { readonly status: "confirming" | "closing" });

const idleState: ConfirmDialogState = { status: "idle" };

function createConfirmDialogQueue() {
  let state: ConfirmDialogState = idleState;
  const pending: Array<Confirmation & { resolve: (confirmed: boolean) => void }> = [];
  const listeners = new Set<() => void>();

  function publish(next: ConfirmDialogState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function showNext() {
    const next = pending[0];
    if (!next) return publish(idleState);
    const { message, variant, initialFocus, confirmLabel, icon, onDontAskAgain, details } = next;
    publish({
      status: "confirming",
      message,
      variant,
      initialFocus,
      confirmLabel,
      icon,
      onDontAskAgain,
      details,
    });
  }

  function reset() {
    listeners.clear();
    for (const confirmation of pending.splice(0)) confirmation.resolve(false);
    state = idleState;
  }

  return {
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        if (listeners.delete(listener) && listeners.size === 0) reset();
      };
    },
    request(message: string, options?: ConfirmDialogRequestOptions) {
      if (listeners.size === 0) return undefined;
      return new Promise<boolean>((resolve) => {
        pending.push({
          message,
          variant: options?.variant ?? "default",
          initialFocus: options?.initialFocus,
          confirmLabel: options?.confirmLabel,
          icon: options?.icon,
          onDontAskAgain: options?.onDontAskAgain,
          details: options?.details,
          resolve,
        });
        if (state.status === "idle") showNext();
      });
    },
    // A late click or animation callback must never answer the next question.
    respond(shown: ConfirmDialogState, confirmed: boolean, dontAskAgain = false) {
      if (state !== shown || state.status !== "confirming") return;
      if (confirmed && dontAskAgain) state.onDontAskAgain?.();
      pending.shift()?.resolve(confirmed);
      publish({ ...state, status: "closing" });
    },
    completeClose(shown: ConfirmDialogState) {
      if (state === shown && state.status === "closing") showNext();
    },
    reset,
  };
}

const mainQueue = createConfirmDialogQueue();
const popoutQueues = new WeakMap<Window, typeof mainQueue>();

/** Each window mounts its own host. Unmounting cancels its active and queued questions. */
export function confirmDialogsFor(view: Window) {
  if (view === globalThis.window) return mainQueue;
  let queue = popoutQueues.get(view);
  if (!queue) {
    queue = createConfirmDialogQueue();
    popoutQueues.set(view, queue);
  }
  return queue;
}

function workingWindow() {
  const { popouts, workingKey } = useThreadPopoutStore.getState();
  return popouts.find((popout) => popout.key === workingKey)?.window ?? globalThis.window;
}

/** Undefined means no themed host is available. */
export function requestConfirmDialog(
  message: string,
  options?: ConfirmDialogRequestOptions,
  view = workingWindow(),
): Promise<boolean> | undefined {
  if (view?.closed) return undefined;
  return confirmDialogsFor(view).request(message, options);
}

export function isConfirmDialogActive(): boolean {
  return confirmDialogsFor(workingWindow()).read().status !== "idle";
}

export const resetConfirmDialogForTests = mainQueue.reset;

// Main-window adapters for hosts and callers written against the single-queue API.
export type LegacyConfirmDialogState =
  | { readonly status: "idle" }
  | { readonly status: "confirming" | "closing"; readonly request: ConfirmDialogRequest };

export function readConfirmDialogState(): LegacyConfirmDialogState {
  const state = mainQueue.read();
  if (state.status === "idle") return state;
  const { status, ...request } = state;
  return { status, request };
}

export function subscribeConfirmDialogHost(listener: () => void): () => void {
  return mainQueue.subscribe(listener);
}

export function respondToConfirmDialog(confirmed: boolean, dontAskAgain = false): void {
  mainQueue.respond(mainQueue.read(), confirmed, dontAskAgain);
}

export function completeConfirmDialogClose(): void {
  mainQueue.completeClose(mainQueue.read());
}
