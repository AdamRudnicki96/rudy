const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function isTextField(element: Element): boolean {
  if (element instanceof HTMLTextAreaElement) return !element.disabled;
  if (element instanceof HTMLInputElement) {
    return !element.disabled && !NON_TEXT_INPUT_TYPES.has(element.type);
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

function isNativeMediaElement(element: Element): boolean {
  if (element instanceof HTMLImageElement) return true;
  if (element instanceof HTMLVideoElement) return true;
  return element instanceof HTMLAudioElement;
}

function pathKeepsNativeContextMenu(path: readonly EventTarget[]): boolean {
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    if (isTextField(node)) return true;
    if (node instanceof HTMLAnchorElement && node.hasAttribute("href")) return true;
    if (isNativeMediaElement(node)) return true;
  }
  return false;
}

function hasSelection(selection: Selection | null): selection is Selection {
  if (selection === null || selection.isCollapsed) return false;
  return selection.rangeCount > 0;
}

function selectionForEvent(event: MouseEvent): Selection | null {
  if (event.view) return event.view.getSelection();
  if (!(event.currentTarget instanceof Document)) return null;
  return event.currentTarget.defaultView?.getSelection() ?? null;
}

function selectionCoversPoint(selection: Selection | null, x: number, y: number): boolean {
  if (!hasSelection(selection)) return false;
  const rects = selection.getRangeAt(0).getClientRects();
  for (const rect of rects) {
    const coversX = x >= rect.left && x <= rect.right;
    const coversY = y >= rect.top && y <= rect.bottom;
    if (coversX && coversY) return true;
  }
  return false;
}

function shouldSuppressChromeContextMenu(event: MouseEvent): boolean {
  if (event.defaultPrevented) return false;
  if (pathKeepsNativeContextMenu(event.composedPath())) return false;
  return !selectionCoversPoint(selectionForEvent(event), event.clientX, event.clientY);
}

// Image and row menus skip themselves when defaultPrevented is already set,
// so this listener runs on the bubble after those handlers.
export function installChromeContextMenuGuard(targetDocument: Document = document): () => void {
  if (typeof targetDocument.addEventListener !== "function") return () => {};
  const onContextMenu = (event: MouseEvent) => {
    if (shouldSuppressChromeContextMenu(event)) event.preventDefault();
  };
  targetDocument.addEventListener("contextmenu", onContextMenu);
  return () => targetDocument.removeEventListener("contextmenu", onContextMenu);
}
