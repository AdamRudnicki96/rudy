import type { PointerEvent as ReactPointerEvent } from "react";

import { beginDragCursor, endDragCursor } from "~/lib/dragCursor";

const DRAG_HANDLE_SELECTOR =
  '[data-slot="dialog-header"], [data-slot="alert-dialog-header"], [data-dialog-drag-handle]';
const NO_DRAG_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [contenteditable], [data-slot$="-description"]';
// How much of the window must stay on screen so it can always be dragged back.
const KEEP_VISIBLE_PX = 64;

/**
 * Lets a mouse drag a dialog by its header, like a native window. The offset is written
 * straight to the popup's style, so dragging never re-renders and each open starts centered.
 */
export function startDialogDrag(event: ReactPointerEvent<HTMLElement>): void {
  if (event.button !== 0 || event.pointerType !== "mouse") {
    return;
  }
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }
  if (!target.closest(DRAG_HANDLE_SELECTOR) || target.closest(NO_DRAG_SELECTOR)) {
    return;
  }
  const popup = event.currentTarget;
  const startRect = popup.getBoundingClientRect();
  const startLeft = Number.parseFloat(popup.style.left) || 0;
  const startTop = Number.parseFloat(popup.style.top) || 0;
  const startX = event.clientX;
  const startY = event.clientY;
  const pointerId = event.pointerId;

  event.preventDefault();
  popup.setPointerCapture(pointerId);

  const onMove = (move: PointerEvent) => {
    beginDragCursor();
    const minDx = KEEP_VISIBLE_PX - startRect.right;
    const maxDx = window.innerWidth - KEEP_VISIBLE_PX - startRect.left;
    const minDy = -startRect.top;
    const maxDy = window.innerHeight - KEEP_VISIBLE_PX - startRect.top;
    const dx = Math.min(maxDx, Math.max(minDx, move.clientX - startX));
    const dy = Math.min(maxDy, Math.max(minDy, move.clientY - startY));
    popup.style.left = `${startLeft + dx}px`;
    popup.style.top = `${startTop + dy}px`;
  };
  const onEnd = () => {
    endDragCursor();
    popup.removeEventListener("pointermove", onMove);
    popup.removeEventListener("pointerup", onEnd);
    popup.removeEventListener("pointercancel", onEnd);
    popup.removeEventListener("lostpointercapture", onEnd);
    if (popup.hasPointerCapture(pointerId)) {
      popup.releasePointerCapture(pointerId);
    }
  };
  popup.addEventListener("pointermove", onMove);
  popup.addEventListener("pointerup", onEnd);
  popup.addEventListener("pointercancel", onEnd);
  popup.addEventListener("lostpointercapture", onEnd);
}
