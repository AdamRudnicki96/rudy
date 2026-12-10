const DRAG_CURSOR_ATTRIBUTE = "data-drag-cursor";

let active = false;

const handleEnd = () => endDragCursor();

const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === "Escape") {
    endDragCursor();
  }
};

export function beginDragCursor(): void {
  if (active) {
    return;
  }
  active = true;
  document.body.setAttribute(DRAG_CURSOR_ATTRIBUTE, "");
  // dnd-kit ends the drag in an effect, so these are a fallback for a drag whose
  // owner unmounts first, not the normal path.
  window.addEventListener("pointerup", handleEnd, true);
  window.addEventListener("pointercancel", handleEnd, true);
  window.addEventListener("blur", handleEnd);
  window.addEventListener("keydown", handleKeyDown, true);
}

export function endDragCursor(): void {
  if (!active) {
    return;
  }
  active = false;
  document.body.removeAttribute(DRAG_CURSOR_ATTRIBUTE);
  window.removeEventListener("pointerup", handleEnd, true);
  window.removeEventListener("pointercancel", handleEnd, true);
  window.removeEventListener("blur", handleEnd);
  window.removeEventListener("keydown", handleKeyDown, true);
}
