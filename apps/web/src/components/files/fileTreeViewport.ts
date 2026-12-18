import type { FileTree } from "@pierre/trees";

// Pierre maps scrollTop to rows one to one only below its scroll spacer limit.
const MAX_LINEAR_SCROLL_HEIGHT = 8_000_000;
// Rows read around the anchor to find it again when its moves are not the tree's net change.
const ANCHOR_SEARCH_ROWS = 2_000;

export interface RenderedTreeRow {
  readonly path: string;
  readonly isExpanded: boolean;
}

interface ScrollAnchor {
  readonly scroller: HTMLElement;
  readonly path: string;
  readonly index: number;
  /** The row's top relative to the viewport's. */
  readonly viewportOffset: number;
  readonly itemHeight: number;
  readonly visibleCount: number;
}

export function treeScroller(tree: FileTree): HTMLElement | null {
  return (
    tree
      .getFileTreeContainer()
      ?.shadowRoot?.querySelector<HTMLElement>("[data-file-tree-virtualized-scroll='true']") ?? null
  );
}

/** The rows Pierre has rendered: those on screen and its overscan, without the pinned copies. */
export function renderedTreeRows(tree: FileTree): RenderedTreeRow[] {
  const root = tree.getFileTreeContainer()?.shadowRoot;
  if (!root) {
    return [];
  }
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      "[data-type='item'][data-item-path]:not([data-file-tree-sticky-row])",
    ),
    (row) => ({
      path: row.dataset.itemPath ?? "",
      isExpanded: row.getAttribute("aria-expanded") === "true",
    }),
  );
}

function captureAnchor(tree: FileTree, preferredPath: string | null): ScrollAnchor | null {
  const scroller = treeScroller(tree);
  if (!scroller || scroller.scrollHeight >= MAX_LINEAR_SCROLL_HEIGHT) {
    return null;
  }
  const itemHeight = tree.getItemHeight();
  const visibleCount = tree.getVisibleCount();
  const scrollTop = scroller.scrollTop;
  const first = Math.floor(scrollTop / itemHeight);
  const last = Math.min(
    visibleCount - 1,
    Math.floor((scrollTop + scroller.clientHeight - 1) / itemHeight),
  );
  if (last < first) {
    return null;
  }
  const rows = tree.getVisibleRows(first, last);
  const preferred = rows.findIndex((row) => row.path === preferredPath);
  // At the top, new rows push the list down rather than appear above the viewport.
  if (preferred === -1 && scrollTop === 0) {
    return null;
  }
  const offset = Math.max(0, preferred);
  const row = rows[offset];
  if (row === undefined) {
    return null;
  }
  const index = first + offset;
  return {
    scroller,
    path: row.path,
    index,
    viewportOffset: index * itemHeight - scrollTop,
    itemHeight,
    visibleCount,
  };
}

function findAnchorIndex(tree: FileTree, anchor: ScrollAnchor): number | null {
  const delta = tree.getVisibleCount() - anchor.visibleCount;
  for (const guess of [anchor.index + delta, anchor.index]) {
    if (guess >= 0 && tree.getVisibleRows(guess, guess)[0]?.path === anchor.path) {
      return guess;
    }
  }
  const start = Math.max(0, anchor.index - ANCHOR_SEARCH_ROWS);
  const end = Math.min(
    tree.getVisibleCount() - 1,
    anchor.index + Math.max(0, delta) + ANCHOR_SEARCH_ROWS,
  );
  const found = tree.getVisibleRows(start, end).findIndex((row) => row.path === anchor.path);
  return found === -1 ? null : start + found;
}

/**
 * Runs `mutate` and keeps a row where it was on screen: `preferredPath` while it is visible, else
 * the first visible row. Pierre sets `overflow-anchor: none` and does not anchor rows itself.
 * Returns a cancel for a scroll that must win, such as a reveal in the same task.
 */
export function keepRowInPlace(
  tree: FileTree,
  preferredPath: string | null,
  mutate: () => void,
): () => void {
  const anchor = captureAnchor(tree, preferredPath);
  mutate();
  if (anchor === null) {
    return noop;
  }
  const index = findAnchorIndex(tree, anchor);
  if (index === null || index === anchor.index) {
    return noop;
  }
  const scrollTop = index * anchor.itemHeight - anchor.viewportOffset;
  let canceled = false;
  // Pierre resizes its scroll spacer when it renders the change, in a microtask the change queued
  // before this one; the scroll event that follows reaches it before the next paint.
  queueMicrotask(() => {
    if (!canceled) {
      anchor.scroller.scrollTop = scrollTop;
    }
  });
  return () => {
    canceled = true;
  };
}

function noop(): void {}
