import type { KeybindingCommand } from "@t3tools/contracts/keybindings";

import { isContextMenuOpen } from "../contextMenuFallback";

export function isPanelShortcutBlockedByContextMenu(command: KeybindingCommand | null) {
  return (
    (command === "rightPanel.close" ||
      command === "rightPanel.toggle" ||
      command === "leftPanel.toggle") &&
    isContextMenuOpen()
  );
}
