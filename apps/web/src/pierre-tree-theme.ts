import type { FileTreeLabelsOption } from "@pierre/trees";
import type { useGT } from "gt-react";
import type { CSSProperties, PointerEvent } from "react";

export const PIERRE_TREE_UNSAFE_CSS = `
  :host {
    --trees-bg-override: transparent;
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
    --trees-padding-inline-override: 0px;
    --trees-item-margin-x-override: 0px;
    --trees-item-padding-x-override: 12px;
    --trees-border-radius-override: 0px;
    --trees-font-family-override: var(--font-sans);
    --trees-font-size-override: 0.75rem;
    --trees-scrollbar-thumb-override: var(--app-scrollbar-thumb);
  }
  /* The selection turns blue only while the tree has focus, which shows where keys go. */
  :host(:focus-within) {
    --trees-selected-bg-override: light-dark(
      color-mix(in srgb, var(--primary) 18%, transparent),
      color-mix(in srgb, var(--primary) 36%, transparent)
    );
  }
  [data-item-section='spacing-item'] { opacity: 1; }
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb { border: 0; border-radius: 3px; }
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb:hover,
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb:active {
    background-color: var(--app-scrollbar-thumb-hover);
  }
  *, *::before, *::after { transition: none !important; }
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
  const clipped = Array.from(row.querySelectorAll<HTMLElement>("[data-truncate-container]")).some(
    (element) => element.scrollWidth > element.clientWidth,
  );
  if (label && clipped) {
    row.title = label;
  } else {
    row.removeAttribute("title");
  }
}
