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
  /** Which edge of the resized panel the handle sits on. */
  side?: "left" | "right";
}

export function RightPanelResizeHandle({
  handlers,
  className,
  label,
  isInGutter = false,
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
        side === "left" ? "left-0" : "right-0 w-2 translate-x-1/2",
        isInGutter && "md:-left-(--island-gap) md:w-(--island-gap)",
        className,
      )}
      {...handlers}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 w-px bg-transparent group-focus-visible:bg-primary/60",
          // Workspace columns have no borders, so only the cursor and keyboard focus mark their handles.
          side === "left"
            ? "left-0 -translate-x-1/2 group-hover:bg-border group-active:bg-primary/60"
            : "right-1/2 translate-x-1/2",
          isInGutter && "md:hidden",
        )}
      />
    </div>
  );
}
