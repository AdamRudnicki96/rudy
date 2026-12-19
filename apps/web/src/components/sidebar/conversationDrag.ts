import type { CollisionDetection, DragEndEvent } from "@dnd-kit/core";

/** Where a drag can be dropped, as the ids dnd-kit knows the targets by. */
const ZONE_PREFIX = "zone:";
const UNGROUPED_ZONE = "zone";
const PIN_PREFIX = "pin:";
const GROUP_PREFIX = "drag-group:";
export const NEW_GROUP_ZONE_ID = "new-group";

export type ConversationDropTarget =
  | { readonly kind: "zone"; readonly name: string | null }
  | { readonly kind: "new-group" }
  | { readonly kind: "pin"; readonly key: string };

export function zoneId(name: string | null): string {
  return name === null ? UNGROUPED_ZONE : `${ZONE_PREFIX}${name}`;
}

export function pinTargetId(key: string): string {
  return `${PIN_PREFIX}${key}`;
}

export function groupDragId(name: string): string {
  return `${GROUP_PREFIX}${name}`;
}

export function draggedGroupName(id: string): string | null {
  return id.startsWith(GROUP_PREFIX) ? id.slice(GROUP_PREFIX.length) : null;
}

function parseDropTarget(id: string): ConversationDropTarget | null {
  if (id === UNGROUPED_ZONE) {
    return { kind: "zone", name: null };
  }
  if (id === NEW_GROUP_ZONE_ID) {
    return { kind: "new-group" };
  }
  if (id.startsWith(ZONE_PREFIX)) {
    return { kind: "zone", name: id.slice(ZONE_PREFIX.length) };
  }
  return id.startsWith(PIN_PREFIX) ? { kind: "pin", key: id.slice(PIN_PREFIX.length) } : null;
}

/**
 * The target under the pointer. Rows sit inside their group's zone, so a pinned row that takes
 * the drag wins over the zone around it.
 */
export function detectConversationDrop(
  accepts: (target: ConversationDropTarget) => boolean,
): CollisionDetection {
  return ({ droppableContainers, droppableRects, pointerCoordinates }) => {
    if (pointerCoordinates === null) {
      return [];
    }
    // Above the list still means its first zone, which is thin when nothing is ungrouped.
    const tops = droppableContainers.map(
      (container) => droppableRects.get(container.id)?.top ?? Number.POSITIVE_INFINITY,
    );
    const y = Math.max(pointerCoordinates.y, Math.min(...tops));
    const hits = droppableContainers.flatMap((container) => {
      const rect = droppableRects.get(container.id);
      const target = parseDropTarget(String(container.id));
      const isHit = rect !== undefined && y >= rect.top && y < rect.bottom;
      return isHit && target !== null && accepts(target)
        ? [{ id: container.id, data: { droppableContainer: container }, kind: target.kind }]
        : [];
    });
    const hit = hits.find((candidate) => candidate.kind === "pin") ?? hits[0];
    return hit === undefined ? [] : [{ id: hit.id, data: hit.data }];
  };
}

/** `over` lags the pointer by one commit, so a drop reads the collisions of its own release. */
export function dropTargetOf(
  event: Pick<DragEndEvent, "collisions" | "over">,
): ConversationDropTarget | null {
  const id = event.collisions === null ? event.over?.id : event.collisions[0]?.id;
  return id === undefined ? null : parseDropTarget(String(id));
}
