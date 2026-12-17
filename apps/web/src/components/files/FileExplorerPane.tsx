import { useGT } from "gt-react";
import { type CSSProperties, type ReactNode, useState } from "react";

import { RightPanelResizeHandle } from "~/components/preview/RightPanelResizeHandle";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { observeResize } from "~/lib/observeResize";
import {
  measureReservedSiblingWidth,
  observeReservedSiblings,
  PANEL_WIDTH_ATTRIBUTE,
} from "~/lib/panelReserve";
import { cn } from "~/lib/utils";

const MIN_WIDTH = 160;
const MAX_WIDTH = 560;
const FILE_CONTENT_MIN_WIDTH = 256;

/** A persisted, resizable file-tree column; fills the row when resizing is disabled.
 * Callers can retain a responsive initial width via defaultWidthFraction (a fraction of the row),
 * and use a separate saved width, minimum and resize label. A chosen width overrides the default.
 */
export function FileExplorerPane({
  resizable,
  children,
  storageKey = "t3code.fileExplorerWidth",
  defaultWidth = 256,
  defaultWidthFraction,
  minWidth = MIN_WIDTH,
  resizeLabel,
  side = "right",
  islandGutter = false,
}: {
  resizable: boolean;
  children: ReactNode;
  storageKey?: string;
  defaultWidth?: number;
  defaultWidthFraction?: number;
  minWidth?: number;
  resizeLabel?: string;
  side?: "left" | "right";
  /** This pane is an island beside another in a split workspace; the handle spans their gutter. */
  islandGutter?: boolean;
}) {
  const gt = useGT();
  const [maxWidth, setMaxWidth] = useState(MAX_WIDTH);
  const [responsiveDefaultWidth, setResponsiveDefaultWidth] = useState(defaultWidth);
  const { width, setWidth, handlers } = useResizableWidth({
    storageKey,
    defaultWidth: responsiveDefaultWidth,
    minWidth,
    maxWidth,
    edge: side === "left" ? "right" : "left",
  });

  return (
    <aside
      ref={(host) => {
        const row = host?.parentElement;
        if (!host || !row || !resizable) return;
        const view = host.ownerDocument.defaultView ?? window;
        const measure = () => {
          const initialWidth = Math.max(
            minWidth,
            Math.min(defaultWidth, row.clientWidth * (defaultWidthFraction ?? 1)),
          );
          // A responsive default must not shrink to make room for the content reserve.
          // Siblings state their own claims; an unmarked row keeps the content floor.
          const reserve = Math.max(
            measureReservedSiblingWidth(row, host, view),
            FILE_CONTENT_MIN_WIDTH,
          );
          const availableWidth = Math.max(
            row.clientWidth - reserve,
            defaultWidthFraction === undefined ? minWidth : initialWidth,
          );
          setMaxWidth(Math.max(minWidth, Math.min(MAX_WIDTH, availableWidth)));
          setResponsiveDefaultWidth(initialWidth);
        };
        measure();
        const stopObservingRow = observeResize(row, measure);
        const stopObservingSiblings = observeReservedSiblings(row, host, measure);
        return () => {
          stopObservingRow();
          stopObservingSiblings();
        };
      }}
      aria-label={gt`File explorer`}
      data-island-split={islandGutter ? "" : undefined}
      {...(resizable ? { [PANEL_WIDTH_ATTRIBUTE]: "" } : {})}
      className={cn(
        "relative flex min-h-0 min-w-0 shrink-0 bg-background",
        resizable
          ? side === "left"
            ? "border-r border-border/60 md:group-has-data-island-split/workspace:rounded-(--island-radius) md:group-has-data-island-split/workspace:border-r-0 md:group-has-data-island-split/workspace:island-ring"
            : "border-l border-border/60"
          : "flex-1",
      )}
      style={
        resizable
          ? ({
              [RESIZABLE_WIDTH_PROPERTY]: `${width}px`,
              width: `var(${RESIZABLE_WIDTH_PROPERTY})`,
            } as CSSProperties)
          : undefined
      }
    >
      {resizable ? (
        <RightPanelResizeHandle
          handlers={handlers}
          side={side === "left" ? "right" : "left"}
          label={resizeLabel ?? gt`Resize file explorer`}
          isInWorkspaceGutter={islandGutter && side === "left"}
          tabIndex={0}
          aria-valuenow={width}
          aria-valuemin={minWidth}
          aria-valuemax={maxWidth}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            let nextWidth: number;
            switch (event.key) {
              case "ArrowLeft":
                nextWidth = side === "left" ? width - 16 : width + 16;
                break;
              case "ArrowRight":
                nextWidth = side === "left" ? width + 16 : width - 16;
                break;
              case "Home":
                nextWidth = minWidth;
                break;
              case "End":
                nextWidth = maxWidth;
                break;
              default:
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            setWidth(nextWidth);
          }}
        />
      ) : null}
      {children}
    </aside>
  );
}
