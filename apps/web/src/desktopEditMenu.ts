import type { DesktopBridge } from "@t3tools/contracts";

import { showContextMenuFallback } from "./contextMenuFallback";
import { contextMenuSourceOf, takeContextMenuOpener } from "./contextMenuSource";

type EditMenuBridge = Pick<DesktopBridge, "editMenu">;

/**
 * Draws the desktop app's text menu (spelling, links, cut/copy/paste) as the app's own context
 * menu. The main process only asks after the page let a `contextmenu` event through, so the
 * last one seen here is where the menu belongs.
 */
export function startDesktopEditMenu(bridge: EditMenuBridge): () => void {
  let anchor: Pick<MouseEvent, "clientX" | "clientY" | "type" | "button" | "detail"> | null = null;
  const rememberAnchor = (event: MouseEvent) => {
    anchor = event;
  };
  window.addEventListener("contextmenu", rememberAnchor, true);

  const stopListening = bridge.editMenu.onRequest(({ requestId, items }) => {
    const opener = anchor;
    // Text menus mark nothing; drop an opener left by a handler that chose not to open a menu.
    takeContextMenuOpener();
    void showContextMenuFallback(
      items,
      opener ? { x: opener.clientX, y: opener.clientY } : undefined,
      opener ? contextMenuSourceOf(opener) : undefined,
    )
      .then((itemId) => bridge.editMenu.respond({ requestId, itemId }))
      .catch((error: unknown) => {
        console.warn("Could not complete the desktop edit menu.", error);
      });
  });

  return () => {
    window.removeEventListener("contextmenu", rememberAnchor, true);
    stopListening();
  };
}
