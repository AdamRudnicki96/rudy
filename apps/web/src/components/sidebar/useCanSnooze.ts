import {
  canSnooze,
  hasQueuedTurnStart,
  QUEUED_TURN_START_GRACE_MS,
} from "@t3tools/client-runtime/state/thread-settled";
import { useState } from "react";

import { useDeadlinePassed } from "../../hooks/useDeadline";
import type { SidebarThreadSummary } from "../../types";

/** `canSnooze` for a listed thread, updated when a queued turn's grace period ends. */
export function useCanSnooze(thread: SidebarThreadSummary): boolean {
  // If the turn isn't queued even at zero message age, no clock reading could make it queued,
  // so the clock below stays put and the row does not render for it.
  const gateKey = hasQueuedTurnStart(thread, { now: thread.latestUserMessageAt ?? "" })
    ? thread
    : null;
  const [clock, setClock] = useState(() => ({ key: gateKey, now: new Date().toISOString() }));
  if (clock.key !== gateKey) {
    // oxlint-disable-next-line react/purity -- Reseeds the clock only in the render-phase adjustment that runs when the thread changes.
    setClock({ key: gateKey, now: new Date().toISOString() });
  }
  const expiryMs = hasQueuedTurnStart(thread, { now: clock.now })
    ? Date.parse(thread.latestUserMessageAt ?? "") + QUEUED_TURN_START_GRACE_MS
    : Number.NaN;
  // A gate still closed past its expiry is held by runtime status, not time, so no clock tick
  // can open it.
  const opensAt = expiryMs > Date.parse(clock.now) ? expiryMs + 50 : null;
  const hasOpened = useDeadlinePassed(opensAt);
  if (hasOpened && opensAt !== null) {
    setClock({ key: gateKey, now: new Date(opensAt).toISOString() });
  }
  return canSnooze(thread, { now: clock.now });
}
