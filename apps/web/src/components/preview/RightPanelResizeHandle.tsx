import type { ComponentProps } from "react";
import type { ResizableWidthHandlers } from "~/hooks/useResizableWidth";
import { cn } from "~/lib/utils";

interface Props extends Pick<
  ComponentProps<"div">,
  "tabIndex" | "onKeyDown" | "aria-valuenow" | "aria-valuemin" | "aria-valuemax"
> {
  handlers: ResizableWidthHandlers;
  className?: string;
  label?: string;
  /** Grabs the gutter left of an island, with no visible line. */
  isInGutter?: boolean;
  /** Grabs the gutter right of a left-side island in a split workspace, with no visible line. */
  isInWorkspaceGutter?: boolean;
  /** Which edge of the resized panel the handle sits on. */
  side?: "left" | "right";
}

export function RightPanelResizeHandle({
  handlers,
  className,
  label,
  isInGutter = false,
  isInWorkspaceGutter = false,
  side = "left",
  ...separatorProps
}: Props) {
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      {...separatorProps}
      className={cn(
        "group absolute inset-y-0 z-40 w-1 cursor-col-resize touch-none select-none any-pointer-coarse:w-2",
        side === "left" ? "left-0" : "right-0 translate-x-1/2",
        isInGutter && "md:-left-(--island-gap) md:w-(--island-gap)",
        isInWorkspaceGutter &&
          side === "right" &&
          "md:group-has-data-island-split/workspace:-right-(--island-gap) md:group-has-data-island-split/workspace:left-auto md:group-has-data-island-split/workspace:w-(--island-gap) md:group-has-data-island-split/workspace:translate-x-0",
        className,
      )}
      {...handlers}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 w-px bg-transparent group-hover:bg-border group-focus-visible:bg-primary/60 group-active:bg-primary/60",
          side === "left" ? "left-0 -translate-x-1/2" : "right-0 translate-x-1/2",
          isInGutter && "md:hidden",
          isInWorkspaceGutter && "md:group-has-data-island-split/workspace:hidden",
        )}
      />
    </div>
  );
}
