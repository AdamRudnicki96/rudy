import {
  type AutoScrollOptions,
  type DragEndEvent,
  type DragStartEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { type RefObject, useRef, useState } from "react";

import { beginDragCursor, endDragCursor } from "~/lib/dragCursor";

import { useStableCallback } from "../../hooks/useStableCallback";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import {
  dropThreadContext,
  endThreadContextDrag,
  moveThreadContextDrag,
} from "../chat/threadContextDrag";
import { SidebarPointerSensor } from "../Sidebar.pointer";
import {
  type ConversationDropTarget,
  detectConversationDrop,
  draggedGroupName,
  dropTargetOf,
} from "./conversationDrag";
import type { ConversationListItem } from "./conversationList.logic";

export const SIDEBAR_DRAG_DISTANCE = 6;

// dnd-kit's 20% edge zone at full speed runs the list away while the pointer rests near the bottom.
const AUTO_SCROLL: AutoScrollOptions = { threshold: { x: 0, y: 0.05 }, acceleration: 3 };

interface Point {
  readonly x: number;
  readonly y: number;
}

export type ConversationDrag =
  | {
      readonly kind: "rows";
      readonly activeKey: string;
      readonly keys: ReadonlySet<string>;
      /** Outside the list, where a drop adds the threads to the chat as context. */
      readonly isOutside: boolean;
    }
  | { readonly kind: "group"; readonly name: string; readonly isOutside: boolean };

export interface UseConversationDragArgs {
  readonly listRef: RefObject<HTMLElement | null>;
  /** Mounted instead of the list while searching; its rows drag only to the chat. */
  readonly searchResultsRef: RefObject<HTMLElement | null>;
  readonly itemByKey: ReadonlyMap<string, ConversationListItem>;
  readonly grouped: boolean;
  readonly titleOf: (key: string) => string;
  readonly onDropInGroup: (keys: readonly string[], name: string | null) => void;
  readonly onDropInNewGroup: (keys: readonly string[]) => void;
  readonly onDropOnPin: (key: string, targetKey: string) => void;
  readonly onDropGroup: (name: string, targetName: string) => void;
}

export function useConversationDrag(args: UseConversationDragArgs) {
  const { grouped, itemByKey, listRef, searchResultsRef } = args;
  const [drag, setDrag] = useState<ConversationDrag | null>(null);
  const startedDragRef = useRef<ConversationDrag | null>(null);
  const sensorRef = useRef<SidebarPointerSensor | null>(null);
  const scrollRef = useRef<{ readonly viewport: Element; readonly top: number } | null>(null);

  const isOutsideList = (point: Point): boolean => {
    const bounds = (listRef.current ?? searchResultsRef.current)?.getBoundingClientRect();
    return bounds !== undefined && (point.x < bounds.left || point.x > bounds.right);
  };
  const draggedKeys = (current: ConversationDrag): readonly string[] =>
    current.kind === "rows"
      ? [...current.keys]
      : [...itemByKey.values()].flatMap((item) =>
          item.groupName === current.name ? [item.key] : [],
        );
  const draggedThreads = (current: ConversationDrag): readonly ScopedThreadRef[] =>
    draggedKeys(current)
      .filter((key) => itemByKey.get(key)?.kind !== "draft")
      .flatMap((key) => parseScopedThreadKey(key) ?? []);
  // The path out of the list often crosses dnd-kit's edge zone, which autoscrolls the sidebar.
  const restoreScroll = (): void => {
    const scroll = scrollRef.current;
    if (scroll !== null && scroll.viewport.scrollTop !== scroll.top) {
      scroll.viewport.scrollTop = scroll.top;
    }
  };
  const handleAttach = useStableCallback((sensor: SidebarPointerSensor) => {
    sensorRef.current = sensor;
  });
  const handleMove = useStableCallback((point: Point): boolean => {
    const current = startedDragRef.current;
    if (current === null) {
      return false;
    }
    const isOutside = searchResultsRef.current !== null || isOutsideList(point);
    setDrag((shown) =>
      shown === null || shown.isOutside === isOutside ? shown : { ...shown, isOutside },
    );
    if (isOutside) {
      restoreScroll();
    }
    moveThreadContextDrag(point, {
      title: current.kind === "group" ? `#${current.name}` : args.titleOf(current.activeKey),
      count: current.kind === "group" ? 1 : current.keys.size,
    });
    return isOutside;
  });
  const handleDrop = useStableCallback((point: Point): boolean => {
    const current = startedDragRef.current;
    if (current === null || !isOutsideList(point)) {
      return false;
    }
    restoreScroll();
    const threads = draggedThreads(current);
    if (threads.length > 0) {
      dropThreadContext(point, threads);
    }
    return true;
  });
  const handleFinish = useStableCallback(() => {
    sensorRef.current = null;
    scrollRef.current = null;
    endThreadContextDrag();
    setDrag(null);
  });
  // useSensor memoizes by the identity of its options; fresh ones rebuild DndContext and every row.
  const [sensorOptions] = useState(() => ({
    distance: SIDEBAR_DRAG_DISTANCE,
    onAttach: handleAttach,
    onFinish: handleFinish,
    onMove: handleMove,
    onDrop: handleDrop,
    commitReleasePosition: true,
  }));
  const sensors = useSensors(useSensor(SidebarPointerSensor, sensorOptions));

  const handleDragStart = useStableCallback((event: DragStartEvent) => {
    beginDragCursor();
    const id = String(event.active.id);
    const group = draggedGroupName(id);
    const selected = useThreadSelectionStore.getState().selectedThreadKeys;
    const started: ConversationDrag =
      group !== null
        ? { kind: "group", name: group, isOutside: false }
        : {
            kind: "rows",
            activeKey: id,
            keys: selected.has(id) ? new Set(selected) : new Set([id]),
            isOutside: searchResultsRef.current !== null,
          };
    startedDragRef.current = started;
    const viewport = listRef.current?.closest('[data-slot="scroll-area-viewport"]');
    scrollRef.current = viewport ? { viewport, top: viewport.scrollTop } : null;
    setDrag(started);
  });
  const handleDragCancel = useStableCallback(() => {
    endDragCursor();
    startedDragRef.current = null;
  });
  const handleDragEnd = useStableCallback((event: DragEndEvent) => {
    const dropped = startedDragRef.current;
    handleDragCancel();
    const target = dropTargetOf(event);
    if (dropped === null || target === null) {
      return;
    }
    if (dropped.kind === "group") {
      if (target.kind === "zone" && target.name !== null) {
        args.onDropGroup(dropped.name, target.name);
      }
      return;
    }
    const keys = [...dropped.keys].filter((key) => itemByKey.has(key));
    switch (target.kind) {
      case "zone":
        args.onDropInGroup(keys, target.name);
        return;
      case "new-group":
        args.onDropInNewGroup(keys);
        return;
      case "pin":
        args.onDropOnPin(dropped.activeKey, target.key);
        return;
    }
  });

  const accepts = (target: ConversationDropTarget): boolean => {
    if (drag === null || drag.isOutside) {
      return false;
    }
    if (drag.kind === "group") {
      return target.kind === "zone" && target.name !== null && target.name !== drag.name;
    }
    const items = [...drag.keys].flatMap((key) => itemByKey.get(key) ?? []);
    if (target.kind === "pin") {
      return items.length > 0;
    }
    return (
      grouped &&
      items.length > 0 &&
      (target.kind === "new-group" || items.some((item) => item.groupName !== target.name))
    );
  };

  return {
    drag: drag?.isOutside === true ? null : drag,
    /** Another press that must end with the list, or null once it is over. */
    holdSensor: useStableCallback((sensor: SidebarPointerSensor | null): void => {
      sensorRef.current = sensor;
    }),
    cancel: useStableCallback(() => sensorRef.current?.cancel()),
    isOutsideList: useStableCallback(isOutsideList),
    contextProps: {
      sensors,
      autoScroll: drag?.isOutside === true ? false : AUTO_SCROLL,
      collisionDetection: detectConversationDrop(accepts),
      onDragStart: handleDragStart,
      onDragEnd: handleDragEnd,
      onDragCancel: handleDragCancel,
    },
  };
}

export type ConversationDragState = ReturnType<typeof useConversationDrag>;
