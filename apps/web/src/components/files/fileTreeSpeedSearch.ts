import type { FileTree, FileTreeVisibleRow } from "@pierre/trees";

// Rows read per call while walking the tree for the next match.
const ROWS_PER_PAGE = 512;

/** Where a search goes from the focused row: keep it if it matches, or move past it. */
export type SpeedSearchStep = "stay" | "next" | "previous";

/** The name a row shows, with a merged folder chain written as `a/b/c`. */
function speedSearchLabel(row: FileTreeVisibleRow): string {
  const segments = row.flattenedSegments;
  if (segments === undefined || segments.length === 0) {
    return row.name;
  }
  return segments.map((segment) => segment.name).join("/");
}

function rowTargetPath(row: FileTreeVisibleRow): string {
  return row.flattenedSegments?.findLast((segment) => segment.isTerminal)?.path ?? row.path;
}

function matchesQuery(row: FileTreeVisibleRow, needle: string): boolean {
  return speedSearchLabel(row).toLowerCase().includes(needle);
}

/**
 * The nearest shown row, from the focused one around to it again, whose name contains the query.
 * Only rows on screen or scrolled past count: folders that are closed stay closed.
 */
export function findSpeedSearchMatch(
  tree: FileTree,
  query: string,
  step: SpeedSearchStep,
): string | null {
  const count = tree.getVisibleCount();
  if (count === 0 || query.length === 0) {
    return null;
  }
  const needle = query.toLowerCase();
  const direction = step === "previous" ? -1 : 1;
  const focused = tree.getFocusedIndex();
  let index = focused;
  if (focused < 0) {
    index = direction === 1 ? 0 : count - 1;
  } else if (step !== "stay") {
    index = focused + direction;
  }
  let remaining = count;
  while (remaining > 0) {
    index = (index + count) % count;
    const start = direction === 1 ? index : Math.max(0, index - ROWS_PER_PAGE + 1);
    const end = direction === 1 ? Math.min(count - 1, index + ROWS_PER_PAGE - 1) : index;
    const rows = tree.getVisibleRows(start, end);
    for (let offset = 0; offset < rows.length && remaining > 0; offset++) {
      const row = rows[direction === 1 ? offset : rows.length - 1 - offset];
      remaining -= 1;
      if (row !== undefined && matchesQuery(row, needle)) {
        return rowTargetPath(row);
      }
    }
    index = direction === 1 ? end + 1 : start - 1;
  }
  return null;
}

function addTextRanges(label: HTMLElement, start: number, end: number, highlight: Highlight): void {
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  let offset = 0;
  for (let node = walker.nextNode(); node !== null && offset < end; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    const from = Math.max(start, offset);
    const to = Math.min(end, offset + length);
    if (from < to) {
      const range = new Range();
      range.setStart(node, from - offset);
      range.setEnd(node, to - offset);
      highlight.add(range);
    }
    offset += length;
  }
}

/** Marks the query in every rendered row name; a name can span two text nodes when truncated. */
export function paintSpeedSearchMatches(
  root: ShadowRoot,
  query: string,
  highlight: Highlight,
): void {
  highlight.clear();
  if (query.length === 0) {
    return;
  }
  const needle = query.toLowerCase();
  const labels = root.querySelectorAll<HTMLElement>(
    "[data-type='item'] > [data-item-section='content'] > :first-child",
  );
  for (const label of labels) {
    const text = label.textContent ?? "";
    const lowered = text.toLowerCase();
    // Lowercasing can change a name's length, which would shift the painted range.
    const start = lowered.length === text.length ? lowered.indexOf(needle) : -1;
    if (start >= 0) {
      addTextRanges(label, start, start + needle.length, highlight);
    }
  }
}

/** A key that types text: no shortcut modifier, though AltGr and Option still type letters. */
export function isTypedCharacter(event: KeyboardEvent): boolean {
  return event.key.length === 1 && !event.metaKey && (!event.ctrlKey || event.altKey);
}
