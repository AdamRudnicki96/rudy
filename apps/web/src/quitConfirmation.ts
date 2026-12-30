import {
  type EnvironmentThreadShell,
  presentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { isShownUnderParent } from "@t3tools/client-runtime/state/threads";
import { type DesktopBridge } from "@t3tools/contracts/ipc";
import {
  type OrchestrationV2ShellThreadStatus,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { environmentCatalog } from "./connection/catalog";
import { runsOnThisDesktop } from "./connection/desktopLocal";
import { getClientSettings } from "./hooks/useSettings";
import { environmentThreadShells } from "./state/threads";

export type QuitConfirmationState =
  | { readonly status: "idle" }
  | { readonly status: "confirming"; readonly requestId: string };

type QuitConfirmationBridge = Pick<DesktopBridge, "quitConfirmation" | "revealWindow">;

// Quitting the desktop app stops its own servers, so a thread waiting on the user stops too.
const WORKING_STATUSES: ReadonlySet<OrchestrationV2ShellThreadStatus> = new Set([
  "queued",
  "preparing",
  "starting",
  "running",
  "waiting",
]);

export function isWorkingThreadShell(thread: Pick<OrchestrationV2ThreadShell, "status">): boolean {
  return WORKING_STATUSES.has(thread.status);
}

/** Threads the desktop app's own servers are running; remote environments keep theirs after a quit. */
export const localWorkingThreadsAtom = Atom.make((get): ReadonlyArray<EnvironmentThreadShell> => {
  const catalog = get(environmentCatalog.catalogValueAtom);
  const delegatedUnderParent = get(environmentThreadShells.delegatedUnderParentAtom);
  const working: Array<EnvironmentThreadShell> = [];
  for (const [environmentId, entry] of catalog.entries) {
    if (!entry.enabled || !runsOnThisDesktop(entry.target)) {
      continue;
    }
    for (const thread of get(environmentThreadShells.environmentThreadsAtom(environmentId))) {
      if (!isWorkingThreadShell(thread)) {
        continue;
      }
      if (
        isShownUnderParent(
          { environmentId, threadId: thread.id },
          thread.lineage,
          delegatedUnderParent,
        )
      ) {
        continue;
      }
      working.push(presentThreadShell(environmentId, thread));
    }
  }
  return working;
}).pipe(Atom.withLabel("web-local-working-threads"));

const idleState: QuitConfirmationState = { status: "idle" };
let state: QuitConfirmationState = idleState;
let bridge: QuitConfirmationBridge | null = null;
const hostListeners = new Set<() => void>();

function publish(next: QuitConfirmationState): void {
  state = next;
  for (const listener of hostListeners) {
    listener();
  }
}

function respond(requestId: string, decision: "quit" | "prompting" | "cancel"): void {
  void bridge?.quitConfirmation.respond({ requestId, decision }).catch(() => undefined);
}

export function readQuitConfirmationState(): QuitConfirmationState {
  return state;
}

/** A subscriber is a mounted dialog host; without one the window cannot ask, so quits go through. */
export function subscribeQuitConfirmationHost(listener: () => void): () => void {
  hostListeners.add(listener);
  return () => {
    if (!hostListeners.delete(listener)) {
      return;
    }
    // A remount, such as the root swapping between the welcome page and the app, subscribes the
    // new host in the same commit; only a host that stays gone gives up the open question.
    queueMicrotask(() => {
      if (hostListeners.size > 0 || state.status !== "confirming") {
        return;
      }
      respond(state.requestId, "cancel");
      publish(idleState);
    });
  };
}

export function answerQuitConfirmation(decision: "quit" | "cancel"): void {
  if (state.status !== "confirming") {
    return;
  }
  respond(state.requestId, decision);
  publish(idleState);
}

export function handleQuitRequest(countWorkingThreads: () => number, requestId: string): void {
  const shouldAsk =
    getClientSettings().confirmQuit && hostListeners.size > 0 && countWorkingThreads() > 0;
  if (!shouldAsk) {
    respond(requestId, "quit");
    return;
  }
  respond(requestId, "prompting");
  void bridge?.revealWindow().catch(() => undefined);
  publish({ status: "confirming", requestId });
}

/** Answers the desktop app's quit requests, asking the user only while local agents are working. */
export function startQuitConfirmation(
  registry: Pick<AtomRegistry.AtomRegistry, "get">,
  desktopBridge: QuitConfirmationBridge | undefined = window.desktopBridge,
): () => void {
  if (desktopBridge === undefined) {
    return () => {};
  }
  bridge = desktopBridge;
  const countWorkingThreads = () => registry.get(localWorkingThreadsAtom).length;
  const stop = desktopBridge.quitConfirmation.onRequest(({ requestId }) =>
    handleQuitRequest(countWorkingThreads, requestId),
  );
  return () => {
    stop();
    bridge = null;
  };
}
