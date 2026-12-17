import type { FileTree, FileTreeVisibleRow } from "@pierre/trees";
import { useEffect, useState } from "react";

import { treeScroller } from "./fileTreeViewport";

// Covers the rows Pierre renders past each edge of the viewport.
const OVERSCAN_ROWS = 24;

type RowSource = Pick<FileTree, "getVisibleCount" | "getVisibleRows">;

function rowAt(tree: RowSource, index: number): FileTreeVisibleRow | undefined {
  return tree.getVisibleRows(index, index)[0];
}

/** The row of the folder at `depth` above `index`. A folder and its contents are one run of rows. */
function ancestorRow(tree: RowSource, index: number, path: string, depth: number) {
  let low = 0;
  let high = index;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const row = rowAt(tree, middle);
    if (row?.path === path || row?.ancestorPaths[depth] === path) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }
  return rowAt(tree, low);
}

/** Open folders among these rows that are the last entry of their parent, with that parent. */
export function lastFolders(
  tree: RowSource,
  start: number,
  end: number,
): ReadonlyArray<{ readonly path: string; readonly parent: string }> {
  const first = Math.max(0, start);
  const rows = tree.getVisibleRows(first, Math.min(end, tree.getVisibleCount() - 1));
  const above = (rows[0]?.ancestorPaths ?? []).map((path, depth) =>
    ancestorRow(tree, first, path, depth),
  );
  return [...above, ...rows].flatMap((row) => {
    const parent = row?.ancestorPaths.at(-1);
    return row !== undefined &&
      parent !== undefined &&
      row.kind === "directory" &&
      row.isExpanded &&
      row.posInSet === row.setSize - 1
      ? [{ path: row.path, parent }]
      : [];
  });
}

function guideCss(tree: FileTree, scroller: HTMLElement): string {
  const itemHeight = tree.getItemHeight();
  const start = Math.floor(scroller.scrollTop / itemHeight) - OVERSCAN_ROWS;
  const end = Math.ceil((scroller.scrollTop + scroller.clientHeight) / itemHeight) + OVERSCAN_ROWS;
  return lastFolders(tree, start, end)
    .map(
      ({ path, parent }) =>
        `[data-ancestor-path="${CSS.escape(parent)}"]:has(+ [data-ancestor-path="${CSS.escape(path)}"])`,
    )
    .map((selector) => `${selector} { visibility: hidden; }`)
    .join("\n");
}

/**
 * Ends each indent guide at its folder's last entry, so no line runs on beside rows that belong
 * to nothing further down. Render it after the `FileTree` it trims.
 */
export function FileTreeGuideTrim({ model }: { readonly model: FileTree }) {
  // `FileTree` attaches its host in a second render, after its ref sets state. This does the same.
  const [marker, setMarker] = useState<HTMLElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- styles rows the Pierre tree renders inside its own shadow root
  useEffect(() => {
    if (!marker) {
      return;
    }
    const root = model.getFileTreeContainer()?.shadowRoot;
    if (!root) {
      return;
    }
    const sheet = new CSSStyleSheet();
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    let applied = "";
    const update = () => {
      const scroller = treeScroller(model);
      const css = scroller ? guideCss(model, scroller) : "";
      if (css === applied) {
        return;
      }
      applied = css;
      sheet.replaceSync(css);
    };
    update();
    // Scrolling, expanding and loading all change rendered rows; this runs before they paint.
    const observer = new MutationObserver(update);
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributeFilter: ["data-item-path", "aria-expanded", "aria-posinset", "aria-setsize"],
    });
    return () => {
      observer.disconnect();
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter((entry) => entry !== sheet);
    };
  }, [marker, model]);
  return <span ref={setMarker} hidden />;
}
