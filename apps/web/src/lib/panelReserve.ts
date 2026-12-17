import { observeResize } from "./observeResize";

/** Marks a flexible pane that must keep at least this width beside a resizable panel. */
const PANEL_MIN_WIDTH_ATTRIBUTE = "data-panel-min-width";
/** Marks a pane that keeps its chosen width beside a resizable panel. */
export const PANEL_WIDTH_ATTRIBUTE = "data-panel-width";

const MARKED_PANES_SELECTOR = `[${PANEL_MIN_WIDTH_ATTRIBUTE}], [${PANEL_WIDTH_ATTRIBUTE}]`;

/**
 * The width other panes in the row claim for themselves: the minimum a flexible
 * pane keeps, or the chosen width a fixed pane keeps, plus the gutter before it.
 * Panes without a mark flex with the panel and are covered by the caller's default reserve.
 */
export function measureReservedSiblingWidth(
  row: HTMLElement,
  host: HTMLElement,
  view: Window,
): number {
  let reserved = 0;
  for (const element of row.querySelectorAll<HTMLElement>(MARKED_PANES_SELECTOR)) {
    if (host.contains(element)) continue;
    const style = view.getComputedStyle(element);
    if (style.position === "absolute" || style.position === "fixed") continue;
    reserved += Number.parseFloat(style.marginInlineStart) || 0;
    const minWidth = Number(element.getAttribute(PANEL_MIN_WIDTH_ATTRIBUTE));
    if (Number.isFinite(minWidth) && minWidth > 0) {
      reserved += minWidth;
      continue;
    }
    if (element.hasAttribute(PANEL_WIDTH_ATTRIBUTE)) {
      reserved += element.getBoundingClientRect().width;
    }
  }
  return reserved;
}

/** Re-measures a panel's cap when a sibling pane's chosen width changes. */
export function observeReservedSiblings(
  row: HTMLElement,
  host: HTMLElement,
  measure: () => void,
): () => void {
  const siblings = [...row.querySelectorAll<HTMLElement>(MARKED_PANES_SELECTOR)].filter(
    (element) => !host.contains(element),
  );
  return siblings.length > 0 ? observeResize(siblings, measure) : () => {};
}
