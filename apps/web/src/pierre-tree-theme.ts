import type { FileTreeLabelsOption } from "@pierre/trees";
import type { useGT } from "gt-react";
import type { CSSProperties, PointerEvent } from "react";

export const PIERRE_TREE_UNSAFE_CSS = `
  :host {
    --trees-bg-override: transparent;
    --trees-selected-bg-override: color-mix(in srgb, currentColor 12%, transparent);
    --trees-hover-bg-override: color-mix(in srgb, currentColor 7%, transparent);
    --trees-border-color-override: color-mix(in srgb, currentColor 14%, transparent);
    --trees-font-family-override: var(--font-sans);
    --trees-font-size-override: 0.75rem;
    --trees-scrollbar-thumb-override: var(--app-scrollbar-thumb);
  }
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb { border: 0; border-radius: 3px; }
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb:hover,
  [data-file-tree-virtualized-scroll='true']::-webkit-scrollbar-thumb:active {
    background-color: var(--app-scrollbar-thumb-hover);
  }
  *, *::before, *::after { transition: none !important; }
  button[data-type='item'], button[data-type='item']::before { border-radius: var(--radius-md); }
  svg[data-icon-name='t3-tree-icon-loading'] { opacity: 0.6; }
  @media (prefers-reduced-motion: no-preference) {
    svg[data-icon-name='t3-tree-icon-loading'] { animation: t3-tree-spin 1s linear infinite; }
  }
  @keyframes t3-tree-spin { to { transform: rotate(360deg); } }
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
