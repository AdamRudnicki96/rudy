import type { FileTreeLabelsOption } from "@pierre/trees";
import type { useGT } from "gt-react";
import type { CSSProperties, PointerEvent } from "react";

/** The CSS highlight that marks typed text in row names while a tree search is open. */
export const FILE_TREE_SPEED_SEARCH_HIGHLIGHT = "t3-file-tree-speed-search";

export const PIERRE_TREE_UNSAFE_CSS = `
  :host {
    /* Opaque, because folders pinned while scrolling cover the rows below them. */
    --trees-bg-override: var(--background);
    --trees-bg-muted-override: color-mix(in srgb, currentColor 7%, transparent);
    --trees-selected-bg-override: color-mix(in srgb, currentColor 12%, transparent);
    --trees-selected-focused-border-color-override: transparent;
    --trees-focus-ring-color-override: var(--ring);
    --trees-border-color-override: color-mix(in srgb, currentColor 14%, transparent);
    --trees-indent-guide-bg-override: color-mix(in srgb, currentColor 16%, transparent);
    /* Names take the app's change colors; the blue-orange diff scheme swaps red for orange. */
    --trees-git-modified-color-override: var(--info-foreground);
    --trees-git-added-color-override: var(--diff-addition-foreground);
    --trees-git-untracked-color-override: var(--diff-deletion-foreground);
    /* Rows and their icons line up with the corner controls above, as in the thread list. */
    --trees-padding-inline-override: 8px;
    --trees-item-margin-x-override: 0px;
    --trees-item-padding-x-override: 8px;
    /* Density 0.8 makes each level 18.7px wide, so guides land on different subpixels
       per row and stop lining up. 5px + 7.5px (half icon) + 6.5px gives whole 19px levels. */
    --trees-item-row-gap-override: 5px;
    --trees-level-gap-override: 6.5px;
    --trees-border-radius-override: 0px;
    --trees-font-family-override: var(--font-sans);
    --trees-font-size-override: 0.75rem;
    --trees-scrollbar-thumb-override: var(--app-scrollbar-thumb);
  }
  /* The selection turns blue only while the tree has focus, which shows where keys go.
     The context-menu markers hold hover and focus while an app menu is open over the tree. */
  :host(:focus-within),
  :host([data-context-menu-focus-within]) {
    --trees-selected-bg-override: light-dark(
      color-mix(in srgb, var(--primary) 18%, transparent),
      color-mix(in srgb, var(--primary) 36%, transparent)
    );
  }
  [data-type='item'][data-context-menu-hover]:not([data-item-selected='true']) {
    background-color: var(--trees-bg-muted);
  }
  /* The library lays guides out at half pixels and nudges them with a transform, which the pinned
     folders' own compositing layer rounds differently. Moving the half pixel from the left to the
     right padding keeps the 1px line on whole pixels everywhere. */
  [data-item-section='spacing-item'] { opacity: 1; transform: none; }
  [data-item-section='spacing']:not(:empty) {
    padding-left: calc(var(--trees-icon-width) / 2 - 1px);
    padding-right: 0.5px;
  }
  /* Outside the scroller, so the last row and the scrollbar both stop short of the rounded corner. */
  [data-file-tree-virtualized-root='true'] { box-sizing: border-box; padding-block-end: var(--corner-inset); }
  [data-truncate-content='visible'] { overflow: hidden; text-overflow: ellipsis; }
  [data-truncate-marker] { display: none; }
  button[data-type='item'], button[data-type='item']::before { border-radius: max(2px, calc(var(--radius) - 3px)); }
  svg[data-icon-name='t3-tree-icon-loading'] { opacity: 0.6; }
  @media (forced-colors: active) {
    :host {
      --trees-selected-bg-override: Highlight;
      --trees-selected-fg-override: HighlightText;
      --trees-selected-focused-border-color-override: HighlightText;
    }
    button[data-item-selected='true'] { forced-color-adjust: none; }
    button[data-item-selected='true'] * { color: HighlightText; }
  }
  @media (prefers-reduced-motion: no-preference) {
    svg[data-icon-name='t3-tree-icon-loading'] { animation: t3-tree-spin 1s linear infinite; }
  }
  @keyframes t3-tree-spin { to { transform: rotate(360deg); } }
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb { border: 0; border-radius: 3px; }
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb:hover,
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb:active {
    background-color: var(--app-scrollbar-thumb-hover);
  }
  *, *::before, *::after { transition: none !important; }
  /* Under the marker only, so rows do not compute a highlight style while nobody searches. */
  :host([data-speed-search]) [data-item-section='content'] ::highlight(${FILE_TREE_SPEED_SEARCH_HIGHLIGHT}) {
    color: var(
      --app-theme-search-match-foreground,
      light-dark(oklch(0.216164 0.028283 77.423), oklch(0.970151 0 0))
    );
    background-color: var(
      --app-theme-search-match-background,
      light-dark(oklch(0.915 0.11 85), oklch(0.45 0.09 85))
    );
  }
`;

export function pierreTreeStyle(colorScheme: "light" | "dark"): CSSProperties {
  return {
    colorScheme,
    ["--trees-fg-override" as string]: "var(--contrast-foreground)",
    ["--trees-fg-muted-override" as string]: "var(--contrast-muted-foreground)",
    ["--trees-status-ignored-override" as string]: "var(--contrast-muted-foreground)",
  };
}

export function pierreTreeLabels(gt: ReturnType<typeof useGT>): FileTreeLabelsOption {
  return {
    folderLoading: gt`Loading…`,
    folderLoadError: gt`Load failed`,
    contextMenuTrigger: gt`Options`,
    containsGitStatusTitle: gt`Contains git status items`,
    gitStatusTitles: {
      added: gt`Git status: added`,
      deleted: gt`Git status: deleted`,
      ignored: gt`Git status: ignored`,
      modified: gt`Git status: modified`,
      renamed: gt`Git status: renamed`,
      untracked: gt`Git status: untracked`,
    },
  };
}

// Clipped labels are unreadable and the tree cannot scroll sideways, so a clipped row gets its full name as a native tooltip.
export function titleClippedPierreTreeRow(event: PointerEvent<HTMLElement>): void {
  const row = event.nativeEvent
    .composedPath()
    .find(
      (node): node is HTMLElement =>
        node instanceof HTMLElement && node.matches("button[data-type='item']"),
    );
  if (!row) {
    return;
  }
  const label = row.getAttribute("aria-label");
  const clipped = Array.from(
    row.querySelectorAll<HTMLElement>("[data-truncate-content='visible']"),
  ).some((element) => element.scrollWidth > element.clientWidth);
  if (label && clipped) {
    row.title = label;
  } else {
    row.removeAttribute("title");
  }
}
