import { type ScopedThreadRef } from "@t3tools/contracts/environment";

import {
  type ChatLeftPanelView,
  selectThreadChatLeftPanelState,
  useChatLeftPanelStore,
} from "./chatLeftPanelStore";
import {
  type ChatPreviewSurface,
  selectThreadChatPreviewState,
  useChatPreviewStore,
} from "./chatPreviewStore";

/** Shows the selected diff beside the chat, with its changed files in the left column. */
export function openChatDiff(ref: ScopedThreadRef): void {
  useChatLeftPanelStore.getState().openView(ref, "diff");
  useChatPreviewStore.getState().openDiff(ref);
}

/** The left column's view a preview belongs to: diffs to Changes, everything else to Files. */
export function leftPanelViewOfPreview(surface: ChatPreviewSurface): ChatLeftPanelView {
  return surface.kind === "diff" ? "diff" : "files";
}

/**
 * Closes a preview the left column no longer lists, after a user action closed the column or
 * switched its view. Sheets are exempt: the column's sheet closes to uncover the preview.
 */
export function closeUnlistedPreview(ref: ScopedThreadRef): void {
  const previews = useChatPreviewStore.getState();
  const { surface } = selectThreadChatPreviewState(previews.byThreadKey, ref);
  const column = selectThreadChatLeftPanelState(useChatLeftPanelStore.getState().byThreadKey, ref);
  if (
    surface === null ||
    (column.isOpen && column.activeView === leftPanelViewOfPreview(surface))
  ) {
    return;
  }
  previews.close(ref);
}
