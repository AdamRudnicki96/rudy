import { type ScopedThreadRef } from "@t3tools/contracts/environment";

type PanelUserActionListener = (ref: ScopedThreadRef) => void;

const listeners = new Set<PanelUserActionListener>();

/** Registers a listener for user work in the chat panels that proactive offers must respect. */
export function subscribePanelUserAction(listener: PanelUserActionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyPanelUserAction(ref: ScopedThreadRef): void {
  for (const listener of listeners) listener(ref);
}
