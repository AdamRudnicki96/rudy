import { useSyncExternalStore } from "react";

const DRAG_CURSOR_ATTRIBUTE = "data-drag-cursor";

let cursorActive = false;
let browserDragActive = false;
const listeners = new Set<() => void>();

const handleEnd = () => endDragCursor();

const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === "Escape") {
    endDragCursor();
  }
};

const handleBrowserDragStart = () => setBrowserDragActive(true);
const handleBrowserDragEnd = () => setBrowserDragActive(false);

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function setCursorActive(next: boolean) {
  if (cursorActive === next) {
    return;
  }
  cursorActive = next;
  notify();
}

function setBrowserDragActive(next: boolean) {
  if (browserDragActive === next) {
    return;
  }
  browserDragActive = next;
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("dragstart", handleBrowserDragStart, true);
    window.addEventListener("dragend", handleBrowserDragEnd, true);
    window.addEventListener("drop", handleBrowserDragEnd, true);
    window.addEventListener("blur", handleBrowserDragEnd);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("dragstart", handleBrowserDragStart, true);
      window.removeEventListener("dragend", handleBrowserDragEnd, true);
      window.removeEventListener("drop", handleBrowserDragEnd, true);
      window.removeEventListener("blur", handleBrowserDragEnd);
      setBrowserDragActive(false);
    }
  };
}

/** Whether the app is being dragged, by a pointer sensor or by the browser itself. */
export function isDragging(): boolean {
  return cursorActive || browserDragActive;
}

/** Subscribes a component to drags, so it can ignore hover while one is in flight. */
export function useDragging(): boolean {
  return useSyncExternalStore(subscribe, isDragging, () => false);
}

export function beginDragCursor(): void {
  if (cursorActive) {
    return;
  }
  setCursorActive(true);
  document.body.setAttribute(DRAG_CURSOR_ATTRIBUTE, "");
  // dnd-kit ends the drag in an effect, so these are a fallback for a drag whose
  // owner unmounts first, not the normal path.
  window.addEventListener("pointerup", handleEnd, true);
  window.addEventListener("pointercancel", handleEnd, true);
  window.addEventListener("blur", handleEnd);
  window.addEventListener("keydown", handleKeyDown, true);
}

export function endDragCursor(): void {
  if (!cursorActive) {
    return;
  }
  setCursorActive(false);
  document.body.removeAttribute(DRAG_CURSOR_ATTRIBUTE);
  window.removeEventListener("pointerup", handleEnd, true);
  window.removeEventListener("pointercancel", handleEnd, true);
  window.removeEventListener("blur", handleEnd);
  window.removeEventListener("keydown", handleKeyDown, true);
}
