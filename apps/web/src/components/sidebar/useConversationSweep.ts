import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { type RefObject, useState } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";
import { resolveSidebarSweepKeys, sidebarThreadKeyAtY } from "../Sidebar.logic";
import { SidebarPointerSensor } from "../Sidebar.pointer";
import type { SidebarSweepAction } from "./ConversationRow";
import { type ConversationDragState, SIDEBAR_DRAG_DISTANCE } from "./useConversationDrag";
import type { SidebarThreadActions } from "./useSidebarThreadActions";

export interface ConversationSweep {
  readonly action: SidebarSweepAction;
  readonly keys: ReadonlySet<string>;
}

export interface UseConversationSweepArgs {
  readonly listRef: RefObject<HTMLElement | null>;
  readonly drag: Pick<ConversationDragState, "holdSensor" | "isOutsideList">;
  readonly actions: Pick<SidebarThreadActions, "settleMany" | "unsettle" | "unsnooze">;
  readonly orderedKeys: readonly string[];
  readonly threadByKey: ReadonlyMap<string, EnvironmentThreadShell>;
  readonly settledKeys: ReadonlySet<string>;
  readonly snoozedKeys: ReadonlySet<string>;
  readonly readyEnvironments: { readonly has: (environmentId: EnvironmentId) => boolean };
}

/** Pressing a row's action and dragging over its neighbours applies it to all of them. */
export function useConversationSweep(args: UseConversationSweepArgs) {
  const { actions, drag, listRef, orderedKeys, settledKeys, snoozedKeys, threadByKey } = args;
  const [sweep, setSweep] = useState<ConversationSweep | null>(null);
  const canSweep = useStableCallback((key: string, originKey: string): boolean => {
    const thread = threadByKey.get(key);
    return (
      thread !== undefined &&
      settledKeys.has(key) === settledKeys.has(originKey) &&
      snoozedKeys.has(key) === snoozedKeys.has(originKey) &&
      args.readyEnvironments.has(thread.environmentId)
    );
  });
  const keysBetween = useStableCallback((originKey: string, key: string): string[] =>
    resolveSidebarSweepKeys(orderedKeys, originKey, key, (candidate) =>
      canSweep(candidate, originKey),
    ),
  );

  const start = useStableCallback(
    (threadRef: ScopedThreadRef, action: SidebarSweepAction, event: PointerEvent): void => {
      const originKey = scopedThreadKey(threadRef);
      let targetKey: string | null = null;
      let sweptKeys: readonly string[] = [];
      const sweepTo = (key: string | null): void => {
        if (key === null || key === targetKey) {
          return;
        }
        targetKey = key;
        sweptKeys = keysBetween(originKey, key);
        setSweep({ action, keys: new Set(sweptKeys) });
      };
      drag.holdSensor(
        new SidebarPointerSensor({
          active: originKey,
          event,
          options: {
            distance: SIDEBAR_DRAG_DISTANCE,
            onAttach: () => {},
            onFinish: () => {
              drag.holdSensor(null);
              setSweep(null);
            },
            // Leaving the list backs out of the press: show no sweep, and a release there applies nothing.
            onMove: (point) => {
              if (!drag.isOutsideList(point)) {
                return false;
              }
              targetKey = null;
              sweptKeys = [];
              setSweep(null);
              return true;
            },
            onDrop: drag.isOutsideList,
          },
          onPending: () => {},
          onStart: () => sweepTo(originKey),
          onMove: ({ y }) =>
            sweepTo(listRef.current === null ? null : sidebarThreadKeyAtY(listRef.current, y)),
          onEnd: () => {
            const keys = sweptKeys.filter((key) => canSweep(key, originKey));
            if (action === "settle") {
              actions.settleMany(keys);
              return;
            }
            for (const ref of keys.flatMap((key) => parseScopedThreadKey(key) ?? [])) {
              void (action === "unsettle" ? actions.unsettle(ref) : actions.unsnooze(ref));
            }
          },
          onCancel: () => {},
          onAbort: () => {},
        }),
      );
    },
  );
  return { sweep, start };
}
