import type { ContextMenuSource } from "@t3tools/contracts";

// Menus opened by openContextMenuFromKeyboard; a script-made event cannot keep button -1.
const keyboardContextMenus = new WeakSet<Event>();

const OPENER_TTL_MS = 1_000;
let pendingOpener: { readonly path: readonly Element[]; readonly at: number } | null = null;

type MenuOpeningEvent = {
  readonly nativeEvent?: Event;
  readonly composedPath?: () => EventTarget[];
  readonly currentTarget?: EventTarget | null;
};

/**
 * Remembers every element under the event that asks for a menu, shadow roots included, so
 * the menu can hold their hover look while it covers the page. Call it during dispatch:
 * composedPath() is empty afterwards.
 */
function rememberContextMenuOpener(event: MenuOpeningEvent): void {
  if (typeof Element === "undefined") {
    return;
  }
  const dispatched = event.nativeEvent ?? event;
  const path = typeof dispatched.composedPath === "function" ? dispatched.composedPath() : [];
  const elements = (path.length > 0 ? path : [event.currentTarget]).filter(
    (node): node is Element => node instanceof Element,
  );
  if (elements.length > 0) {
    pendingOpener = { path: elements, at: performance.now() };
  }
}

/** Remembers every right-click, so menus whose handlers never pass their event still hold the page. */
export function trackContextMenuOpeners(
  target: Pick<Window, "addEventListener" | "removeEventListener"> = window,
): () => void {
  target.addEventListener("contextmenu", rememberContextMenuOpener, true);
  return () => target.removeEventListener("contextmenu", rememberContextMenuOpener, true);
}

/** The elements under the gesture that just asked for a menu, innermost first. */
export function takeContextMenuOpener(): readonly Element[] {
  const opener = pendingOpener;
  pendingOpener = null;
  if (opener === null || performance.now() - opener.at > OPENER_TTL_MS) {
    return [];
  }
  return opener.path.filter((element) => element.isConnected);
}

// Chromium uses no button for keyboard context menus and zero clicks for keyboard activation.
export function contextMenuSourceOf(
  event: Pick<MouseEvent, "type" | "button" | "detail"> & MenuOpeningEvent,
): ContextMenuSource {
  // Every menu handler passes its event here, while it is still being dispatched.
  rememberContextMenuOpener(event);
  if (event.nativeEvent !== undefined && keyboardContextMenus.has(event.nativeEvent)) {
    return "keyboard";
  }
  return (event.type === "click" ? event.detail === 0 : event.button === -1) ? "keyboard" : "mouse";
}

/**
 * Opens an element's context menu from the keyboard. Chromium on macOS turns neither
 * Shift+F10 nor the ContextMenu key into a `contextmenu` event, so the key is handled
 * here and the element's own handler receives a menu event that reads as keyboard-opened.
 * Preventing the key keeps other platforms from opening the menu a second time.
 */
export function openContextMenuFromKeyboard(
  event: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault"> & {
    readonly currentTarget: Element;
  },
): void {
  if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
  event.preventDefault();
  const bounds = event.currentTarget.getBoundingClientRect();
  const menu = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: bounds.left,
    clientY: bounds.bottom,
  });
  keyboardContextMenus.add(menu);
  event.currentTarget.dispatchEvent(menu);
}
