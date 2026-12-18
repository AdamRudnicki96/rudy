import type { KeyboardEvent } from "react";

const KEYBOARD_STEP = 16;

/** The width a focused resize handle's key press asks for, or null when the key is not a resize. */
export function resizeWidthForKey(
  event: KeyboardEvent,
  panel: {
    /** The edge of the panel that moves. */
    readonly edge: "left" | "right";
    readonly width: number;
    readonly minWidth: number;
    readonly maxWidth: number;
  },
): number | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const growth = panel.edge === "right" ? KEYBOARD_STEP : -KEYBOARD_STEP;
  switch (event.key) {
    case "ArrowLeft":
      return panel.width - growth;
    case "ArrowRight":
      return panel.width + growth;
    case "Home":
      return panel.minWidth;
    case "End":
      return panel.maxWidth;
    default:
      return null;
  }
}
