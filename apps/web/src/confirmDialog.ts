import type { ConfirmDialogOptions, ConfirmDialogVariant } from "@t3tools/contracts";

export type ConfirmDialogRequest = {
  readonly message: string;
  readonly variant: ConfirmDialogVariant;
  readonly initialFocus: ConfirmDialogOptions["initialFocus"];
  readonly confirmLabel: ConfirmDialogOptions["confirmLabel"];
  readonly icon: ConfirmDialogOptions["icon"];
  readonly onDontAskAgain: ConfirmDialogOptions["onDontAskAgain"];
};

export type ConfirmDialogState =
  | { readonly status: "idle" }
  | { readonly status: "confirming"; readonly request: ConfirmDialogRequest }
  | { readonly status: "closing"; readonly request: ConfirmDialogRequest };

type PendingConfirmation = {
  readonly request: ConfirmDialogRequest;
  readonly resolve: (confirmed: boolean) => void;
};

const idleState: ConfirmDialogState = { status: "idle" };
let state: ConfirmDialogState = idleState;
let activeConfirmation: PendingConfirmation | null = null;
let queuedConfirmations: PendingConfirmation[] = [];
const listeners = new Set<() => void>();

function publish(next: ConfirmDialogState): void {
  state = next;
  for (const listener of listeners) {
    listener();
  }
}

function resolvePendingConfirmations(confirmed: boolean): void {
  activeConfirmation?.resolve(confirmed);
  for (const confirmation of queuedConfirmations) {
    confirmation.resolve(confirmed);
  }
  activeConfirmation = null;
  queuedConfirmations = [];
}

export function readConfirmDialogState(): ConfirmDialogState {
  return state;
}

/**
 * Only themed hosts subscribe, so a subscriber is a mounted host. When the last
 * one leaves, pending confirmations resolve as cancelled.
 */
export function subscribeConfirmDialogHost(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    if (!listeners.delete(listener) || listeners.size > 0) {
      return;
    }
    resolvePendingConfirmations(false);
    publish(idleState);
  };
}

/** Undefined means no themed host is available. */
export function requestConfirmDialog(
  message: string,
  options?: ConfirmDialogOptions,
): Promise<boolean> | undefined {
  if (listeners.size === 0) {
    return undefined;
  }

  return new Promise<boolean>((resolve) => {
    const pending: PendingConfirmation = {
      request: {
        message,
        variant: options?.variant ?? "default",
        initialFocus: options?.initialFocus,
        confirmLabel: options?.confirmLabel,
        icon: options?.icon,
        onDontAskAgain: options?.onDontAskAgain,
      },
      resolve,
    };
    if (activeConfirmation || state.status === "closing") {
      queuedConfirmations.push(pending);
      return;
    }

    activeConfirmation = pending;
    publish({ status: "confirming", request: pending.request });
  });
}

export function isConfirmDialogActive(): boolean {
  return state.status !== "idle" || activeConfirmation !== null || queuedConfirmations.length > 0;
}

export function respondToConfirmDialog(confirmed: boolean, dontAskAgain = false): void {
  if (state.status !== "confirming" || !activeConfirmation) {
    return;
  }

  const confirmation = activeConfirmation;
  activeConfirmation = null;
  if (confirmed && dontAskAgain) {
    confirmation.request.onDontAskAgain?.();
  }
  confirmation.resolve(confirmed);
  publish({ status: "closing", request: state.request });
}

export function completeConfirmDialogClose(): void {
  if (state.status !== "closing") {
    return;
  }

  const next = queuedConfirmations.shift();
  if (!next) {
    publish(idleState);
    return;
  }

  activeConfirmation = next;
  publish({ status: "confirming", request: next.request });
}

export function resetConfirmDialogForTests(): void {
  listeners.clear();
  resolvePendingConfirmations(false);
  publish(idleState);
}
