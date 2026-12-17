import { useEffect, useState } from "react";

import { observeResize } from "~/lib/observeResize";

const MIN_GAP_PX = 8;

/**
 * Whether the chat's corner controls clear the composer's end. They are laid out even when they do
 * not fit, so the measurement holds; the caller hides them and shows them elsewhere.
 */
export function useComposerEndGutterFits(overlay: HTMLElement | null): boolean {
  const [fits, setFits] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures layout the browser owns
  useEffect(() => {
    const stack = overlay?.querySelector<HTMLElement>("[data-chat-composer-stack]");
    const corner = overlay?.querySelector<HTMLElement>("[data-chat-corner-controls]");
    if (!overlay || !stack || !corner) {
      return;
    }
    const measure = () => {
      const gap = corner.getBoundingClientRect().left - stack.getBoundingClientRect().right;
      setFits(gap >= MIN_GAP_PX);
    };
    // A resize observer reports each element's size once on observing, which runs the first measure.
    return observeResize([overlay, stack], measure);
  }, [overlay]);
  return overlay !== null && fits;
}
