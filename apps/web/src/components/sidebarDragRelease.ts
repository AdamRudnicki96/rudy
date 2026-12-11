/**
 * Keeps the thread list where it was dropped once a drag's section labels collapse. Removing
 * the drag-only space can clamp the viewport, so the list keeps just enough bottom padding to
 * hold the drop position; scrolling back up removes it without moving any visible row.
 */
export function createSidebarDragRelease(parent: HTMLUListElement) {
  let disposed = false;
  let releasedScrollTop: number | null = null;
  const scroller = parent.closest<HTMLElement>('[data-slot="scroll-area-viewport"]');
  const originalPaddingBottom = parent.style.paddingBottom;
  let releasePadding = 0;
  let scrollTop = scroller?.scrollTop ?? 0;
  const setReleasePadding = (padding: number) => {
    releasePadding = padding;
    parent.style.paddingBottom = padding > 0 ? `${padding}px` : originalPaddingBottom;
  };
  const trimReleasePadding = () => {
    if (!scroller || releasePadding === 0) return;
    const spare = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
    if (spare > 0) setReleasePadding(Math.max(0, releasePadding - spare));
  };
  const trackScroll = () => {
    const nextTop = scroller?.scrollTop ?? 0;
    if (nextTop < scrollTop) trimReleasePadding();
    scrollTop = nextTop;
  };
  scroller?.addEventListener("scroll", trackScroll, { passive: true });

  return {
    update() {
      if (disposed) return;
      // The closed narrow sheet stays mounted; its hidden list has no scroll position to keep.
      if (parent.getClientRects().length === 0) {
        releasedScrollTop = null;
        return;
      }
      if (releasedScrollTop !== null && scroller !== null) {
        const missing = releasedScrollTop - (scroller.scrollHeight - scroller.clientHeight);
        if (missing > 0) setReleasePadding(releasePadding + missing);
        scroller.scrollTop = releasedScrollTop;
      } else trimReleasePadding();
      releasedScrollTop = null;
      if (scroller !== null) scrollTop = scroller.scrollTop;
    },
    release(labelHeight: number) {
      const offset = Math.min(labelHeight, scroller?.scrollTop ?? 0);
      releasedScrollTop = (scroller?.scrollTop ?? 0) - offset;
    },
    suspend() {
      releasedScrollTop = null;
    },
    dispose() {
      releasedScrollTop = null;
      scroller?.removeEventListener("scroll", trackScroll);
      parent.style.paddingBottom = originalPaddingBottom;
      disposed = true;
    },
  };
}
