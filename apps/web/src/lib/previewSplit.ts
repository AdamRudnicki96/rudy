import { useLayoutEffect, useState } from "react";

import { observeResize } from "./observeResize";
import { PANEL_WIDTH_ATTRIBUTE } from "./panelReserve";

/** Narrower than this, code and diffs wrap on nearly every line. */
export const PREVIEW_MIN_WIDTH = 480;
const CHAT_MIN_WIDTH = 400;
/** The chat's text column stops growing here, so wider screens give the rest to the preview. */
const CHAT_MAX_DEFAULT_WIDTH = 768;
const CHAT_DEFAULT_SHARE = 0.38;

/** The space the preview and the chat share: the row without the files or changes list. */
export function measurePreviewSplitWidth(row: HTMLElement): number {
  let width = row.clientWidth;
  for (const pane of row.children) {
    if (pane.hasAttribute(PANEL_WIDTH_ATTRIBUTE)) width -= pane.getBoundingClientRect().width;
  }
  return width;
}

export function maxPreviewWidth(splitWidth: number): number {
  return Math.max(PREVIEW_MIN_WIDTH, splitWidth - CHAT_MIN_WIDTH);
}

export function defaultPreviewWidth(splitWidth: number): number {
  const chatWidth = Math.min(
    CHAT_MAX_DEFAULT_WIDTH,
    Math.max(CHAT_MIN_WIDTH, Math.round(splitWidth * CHAT_DEFAULT_SHARE)),
  );
  return Math.max(PREVIEW_MIN_WIDTH, splitWidth - chatWidth);
}

/**
 * Whether the row is too narrow to show the chat beside a preview. Depends only on the row and
 * its list, never on the split itself, so hiding the chat cannot change the answer.
 */
export function usePreviewNeedsFullWidth(row: HTMLElement | null, listOpen: boolean): boolean {
  const [needsFullWidth, setNeedsFullWidth] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the row before paint and follows its size; listOpen re-runs it because the list is a new element to observe
  useLayoutEffect(() => {
    if (!row) return;
    const measure = () =>
      setNeedsFullWidth(measurePreviewSplitWidth(row) < PREVIEW_MIN_WIDTH + CHAT_MIN_WIDTH);
    const lists = listOpen
      ? [...row.children].filter((pane) => pane.hasAttribute(PANEL_WIDTH_ATTRIBUTE))
      : [];
    return observeResize([row, ...lists], measure);
  }, [row, listOpen]);
  return needsFullWidth;
}
