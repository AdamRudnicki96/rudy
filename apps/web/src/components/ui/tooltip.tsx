import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type RefObject,
} from "react";

import { useDragging } from "~/lib/dragCursor";
import { cn } from "~/lib/utils";
import { useNativeTitlebarHeight } from "~/lib/windowControlsOverlay";
import { usePortalContainer } from "./portal-container";

import { FLOATING_SIDE_OFFSET } from "./floatingSurface";

// Base UI's default, restated because a padding object zeroes the sides it omits.
const COLLISION_PADDING = 5;

// Tooltips open the moment the pointer rests on the trigger; a caller can still ask for a delay.
function TooltipProvider(props: TooltipPrimitive.Provider.Props) {
  return <TooltipPrimitive.Provider delay={0} {...props} />;
}

export type TooltipVariant = "default" | "glass" | "code" | "path";

type TooltipActionsRef = RefObject<TooltipPrimitive.Root.Actions | null>;

// The compiler freezes context values; update hovered tooltips through calls instead of shared ref writes.
function createTooltipHoverTracker() {
  let hovered: { trigger: HTMLElement; owner: object; close: () => void } | null = null;
  return {
    hover(trigger: HTMLElement, owner: object, close: () => void) {
      hovered = { trigger, owner, close };
    },
    release(owner: object) {
      if (hovered?.owner === owner) hovered = null;
    },
    dismissUnfocused() {
      const tooltip = hovered;
      if (!tooltip) return;
      const focused = tooltip.trigger.ownerDocument.activeElement;
      if (focused && tooltip.trigger.contains(focused) && focused.matches(":focus-visible")) {
        return;
      }
      hovered = null;
      tooltip.close();
    },
  };
}

type TooltipHoverTracker = ReturnType<typeof createTooltipHoverTracker>;
const TooltipHoverContext = createContext<TooltipActionsRef | null>(null);
const TooltipScrollContext = createContext<{
  tracker: TooltipHoverTracker;
  holdPositionOnExit: boolean;
} | null>(null);

function TooltipScrollDismissArea({
  holdPositionOnExit = false,
  onScrollCapture,
  ...props
}: ComponentProps<"div"> & { holdPositionOnExit?: boolean }) {
  const [tracker] = useState(createTooltipHoverTracker);
  return (
    <TooltipScrollContext value={{ tracker, holdPositionOnExit }}>
      <div
        {...props}
        onScrollCapture={(event) => {
          onScrollCapture?.(event);
          tracker.dismissUnfocused();
        }}
      />
    </TooltipScrollContext>
  );
}

function Tooltip<Payload>(props: TooltipPrimitive.Root.Props<Payload>) {
  const tracker = useTooltipScrollTracker();
  const localActionsRef = useRef<TooltipPrimitive.Root.Actions | null>(null);
  const actionsRef = props.actionsRef ?? localActionsRef;
  // A pointer drag sweeps the pointer over triggers; opening their tooltips mid-drag is noise.
  const dragging = useDragging();
  const disabled = props.disabled === true || dragging;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases this tooltip from the scroll tracker on unmount
  useEffect(() => () => tracker?.release(actionsRef), [actionsRef, tracker]);

  if (!tracker) return <TooltipPrimitive.Root {...props} disabled={disabled} />;
  return (
    <TooltipHoverContext value={actionsRef}>
      <TooltipPrimitive.Root
        {...props}
        actionsRef={actionsRef}
        disabled={disabled}
        onOpenChange={(open, details) => {
          props.onOpenChange?.(open, details);
          if (!open && !details.isCanceled) tracker.release(actionsRef);
        }}
      />
    </TooltipHoverContext>
  );
}

function TooltipTrigger({ delay = 0, ...props }: TooltipPrimitive.Trigger.Props) {
  const tracker = useTooltipScrollTracker();
  const actionsRef = use(TooltipHoverContext);
  if (!tracker || !actionsRef) {
    return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} delay={delay} />;
  }
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      {...props}
      delay={delay}
      onMouseEnter={(event) => {
        props.onMouseEnter?.(event);
        // Base UI also cancels delayed hover opens through this action.
        tracker.hover(event.currentTarget, actionsRef, () => actionsRef.current?.close());
      }}
    />
  );
}

function TooltipPositioner(props: TooltipPrimitive.Positioner.Props) {
  const titlebarHeight = useNativeTitlebarHeight();
  return (
    <TooltipPrimitive.Positioner
      className="pointer-events-none z-[140] max-w-(--available-width)"
      collisionPadding={{
        top: COLLISION_PADDING + titlebarHeight,
        right: COLLISION_PADDING,
        bottom: COLLISION_PADDING,
        left: COLLISION_PADDING,
      }}
      data-slot="tooltip-positioner"
      {...props}
    />
  );
}

function TooltipPath({ children }: { children: string }) {
  return (
    <span dir="ltr" className="whitespace-pre-wrap">
      {Array.from(children.matchAll(/[^\\/]*[\\/]+|[^\\/]+/gu), (segment) => (
        <span key={segment.index} className="inline-block max-w-full align-top">
          {segment[0]}
        </span>
      ))}
    </span>
  );
}

function TooltipPopup({
  className,
  align = "center",
  sideOffset = FLOATING_SIDE_OFFSET,
  side = "top",
  variant = "default",
  anchor,
  children,
  ...props
}: TooltipPrimitive.Popup.Props & {
  align?: TooltipPrimitive.Positioner.Props["align"];
  side?: TooltipPrimitive.Positioner.Props["side"];
  sideOffset?: TooltipPrimitive.Positioner.Props["sideOffset"];
  variant?: TooltipVariant;
  anchor?: TooltipPrimitive.Positioner.Props["anchor"];
}) {
  return (
    <TooltipPrimitive.Portal container={usePortalContainer()}>
      <TooltipPositioner align={align} anchor={anchor} side={side} sideOffset={sideOffset}>
        <TooltipPrimitive.Popup
          className={cn(
            "relative flex rounded-md text-popover-foreground text-xs before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            variant === "glass"
              ? "dropdown-glass shadow-xl shadow-black/25 before:hidden"
              : "border bg-popover not-dark:bg-clip-padding shadow-md/5",
            variant === "code" || variant === "path"
              ? "wrap-anywhere text-left font-mono text-[11px] leading-relaxed"
              : "max-w-80 wrap-anywhere whitespace-normal leading-snug",
            variant === "code" && "max-w-120",
            variant === "path" &&
              "max-w-[min(30rem,var(--available-width))] data-open:pointer-events-auto",
            className,
          )}
          data-slot="tooltip-popup"
          {...props}
        >
          <div className="min-w-0 px-2 py-1" data-slot="tooltip-viewport">
            {variant === "path" && typeof children === "string" ? (
              <TooltipPath>{children}</TooltipPath>
            ) : (
              children
            )}
          </div>
        </TooltipPrimitive.Popup>
      </TooltipPositioner>
    </TooltipPrimitive.Portal>
  );
}

/** The enclosing TooltipScrollDismissArea's tracker, for triggers that bypass TooltipTrigger. */
const useTooltipScrollTracker = () => use(TooltipScrollContext)?.tracker ?? null;
/** Whether the enclosing TooltipScrollDismissArea keeps a closing tooltip where it opened. */
const useTooltipHoldPositionOnExit = () => use(TooltipScrollContext)?.holdPositionOnExit ?? false;

export {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipPopup,
  TooltipPath,
  TooltipScrollDismissArea,
  useTooltipHoldPositionOnExit,
  useTooltipScrollTracker,
};
