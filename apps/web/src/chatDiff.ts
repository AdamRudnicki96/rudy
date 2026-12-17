import type { ScopedThreadRef } from "@t3tools/contracts";

import { useChatLeftPanelStore } from "./chatLeftPanelStore";
import { useChatPreviewStore } from "./chatPreviewStore";

/** Shows the selected diff beside the chat, with its changed files in the left column. */
export function openChatDiff(ref: ScopedThreadRef): void {
  useChatLeftPanelStore.getState().openView(ref, "diff");
  useChatPreviewStore.getState().openDiff(ref);
}
