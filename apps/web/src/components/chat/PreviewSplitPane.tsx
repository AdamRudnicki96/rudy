import { useGT } from "gt-react";
import { type CSSProperties, type ReactNode, useState } from "react";

import { RightPanelResizeHandle } from "~/components/preview/RightPanelResizeHandle";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { observeResize } from "~/lib/observeResize";
import { PANEL_WIDTH_ATTRIBUTE } from "~/lib/panelReserve";
import {
  defaultPreviewWidth,
  maxPreviewWidth,
  measurePreviewSplitWidth,
  PREVIEW_MIN_WIDTH,
} from "~/lib/previewSplit";
import { resizeWidthForKey } from "~/lib/resizeWidthForKey";
import { cn } from "~/lib/utils";

/**
 * The preview's column. Beside the chat it keeps a chosen width, and the chat takes the rest;
 * `fill` covers the chat's space instead. The host element never changes, so switching between
 * the two keeps the open file mounted.
 */
export function PreviewSplitPane({
  fill,
  collapsed,
  maximized,
  children,
}: {
  readonly fill: boolean;
  readonly collapsed: boolean;
  readonly maximized: boolean;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const [splitWidth, setSplitWidth] = useState(0);
  const resizable = !fill && !collapsed;
  const maxWidth = maxPreviewWidth(splitWidth);
  const { width, setWidth, handlers } = useResizableWidth({
    storageKey: "t3code:chat-preview-width",
    defaultWidth: defaultPreviewWidth(splitWidth),
    minWidth: PREVIEW_MIN_WIDTH,
    maxWidth,
    edge: "right",
  });

  return (
    <div
      ref={(host) => {
        const row = host?.parentElement;
        if (!row || !resizable) return;
        const measure = () => setSplitWidth(measurePreviewSplitWidth(row));
        measure();
        const lists = [...row.children].filter((pane) => pane.hasAttribute(PANEL_WIDTH_ATTRIBUTE));
        return observeResize([row, ...lists], measure);
      }}
      data-chat-preview-pane
      data-chat-preview-maximized={maximized ? "true" : "false"}
      data-panel-min-width={collapsed || maximized ? undefined : PREVIEW_MIN_WIDTH}
      inert={collapsed}
      className={cn(
        "@container/preview-pane relative flex min-h-0 min-w-0 flex-col bg-background",
        collapsed
          ? "pointer-events-none w-0 flex-none overflow-hidden"
          : resizable
            ? "shrink-0"
            : "flex-1 overflow-hidden",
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
          side="right"
          label={gt`Resize preview`}
          tabIndex={0}
          aria-valuenow={width}
          aria-valuemin={PREVIEW_MIN_WIDTH}
          aria-valuemax={maxWidth}
          onKeyDown={(event) => {
            const nextWidth = resizeWidthForKey(event, {
              edge: "right",
              width,
              minWidth: PREVIEW_MIN_WIDTH,
              maxWidth,
            });
            if (nextWidth === null) return;
            event.preventDefault();
            event.stopPropagation();
            setWidth(nextWidth);
          }}
        />
      ) : null}
      {children}
    </div>
  );
}
