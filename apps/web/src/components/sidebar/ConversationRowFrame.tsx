import { T } from "gt-react";
import {
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
  useRef,
} from "react";

import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { textDirection } from "~/textDirection";

import { ActivityShimmerOverlay } from "../chat/TimelineRowParts";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { JumpHintBadge } from "./conversationRowLabels";
import { ROW_ACTION_CLASS_NAME } from "./SnoozeMenuButton";

export interface ConversationRowSurfaceProps extends Omit<
  ComponentProps<"div">,
  "role" | "tabIndex"
> {
  readonly isActive: boolean;
  readonly isSelected?: boolean;
  /** Files dragged over the row would go to this conversation. */
  readonly isDropTarget?: boolean;
  readonly isDragged?: boolean;
  readonly dropEdge?: "before" | "after" | null;
}

export function ConversationRowSurface({
  isActive,
  isSelected = false,
  isDropTarget = false,
  isDragged = false,
  dropEdge = null,
  className,
  ...props
}: ConversationRowSurfaceProps): ReactElement {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "group/sidebar-row relative flex h-7.5 w-full min-w-0 cursor-pointer items-center gap-2 overflow-hidden rounded-md px-2 text-left text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        isActive
          ? "bg-sidebar-row-active ring-1 ring-primary/35 ring-inset light:ring-sidebar-border/70 forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-solid"
          : isSelected
            ? "bg-sidebar-row-selected light:ring-1 light:ring-sidebar-border/70 light:ring-inset"
            : "hover:bg-sidebar-row-hover",
        isDropTarget && "ring-1 ring-primary/70 ring-inset",
        isDragged && "opacity-40",
        dropEdge !== null &&
          "before:pointer-events-none before:absolute before:inset-x-0 before:z-10 before:h-0.5 before:bg-primary",
        dropEdge === "before" && "before:top-0",
        dropEdge === "after" && "before:bottom-0",
        className,
      )}
      {...props}
    />
  );
}

export interface ConversationRowLayoutProps {
  readonly icon: ReactNode;
  readonly title: ReactNode;
  /** Stays visible while the time makes room for the actions. */
  readonly notice?: ReactNode;
  readonly time: ReactNode;
  readonly jumpLabel?: string | null;
  readonly actions?: ReactNode;
  /** Keeps the actions in place of the time without the pointer on the row. */
  readonly areActionsShown?: boolean;
  readonly projectIcon?: ReactNode;
}

/** One line: state, title, time (or the actions on hover), project. */
export function ConversationRowLayout({
  icon,
  title,
  notice,
  time,
  jumpLabel = null,
  actions,
  areActionsShown = false,
  projectIcon,
}: ConversationRowLayoutProps): ReactElement {
  const hasActions = Boolean(actions);
  return (
    <>
      <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
      {title}
      {notice}
      {jumpLabel === null ? (
        <span
          className={cn(
            "flex shrink-0 items-center",
            hasActions &&
              "group-any-hover/sidebar-row:hidden group-focus-visible/sidebar-row:hidden group-has-[:focus-visible]/sidebar-row:hidden",
            hasActions && areActionsShown && "hidden",
          )}
        >
          {time}
        </span>
      ) : (
        <JumpHintBadge label={jumpLabel} />
      )}
      {hasActions && jumpLabel === null && (
        <span
          className={cn(
            "-me-1 hidden shrink-0 items-center group-any-hover/sidebar-row:flex group-focus-visible/sidebar-row:flex has-[:focus-visible]:flex",
            areActionsShown && "flex",
          )}
        >
          {actions}
        </span>
      )}
      {projectIcon}
    </>
  );
}

export interface ConversationTitleProps {
  readonly title: string;
  readonly tone: "emphasized" | "normal" | "quiet";
  readonly isDraft?: boolean;
  readonly isRegenerating?: boolean;
}

export function ConversationTitle({
  title,
  tone,
  isDraft = false,
  isRegenerating = false,
}: ConversationTitleProps): ReactElement {
  return (
    <span
      ref={isRegenerating ? observeVisibleAnimation : undefined}
      data-conversation-title=""
      dir={textDirection(title)}
      className={cn(
        "min-w-0 flex-1 truncate text-start",
        tone === "emphasized" && "font-medium text-sidebar-foreground",
        tone === "normal" && "text-sidebar-foreground",
        tone === "quiet" &&
          "text-sidebar-muted-foreground group-hover/sidebar-row:text-sidebar-foreground",
        isDraft && "italic",
        isRegenerating && "relative text-muted-foreground",
      )}
    >
      {title}
      {isRegenerating && (
        <ActivityShimmerOverlay className="truncate">{title}</ActivityShimmerOverlay>
      )}
      {isRegenerating && (
        <span role="status" className="sr-only">
          <T>Regenerating title</T>
        </span>
      )}
    </span>
  );
}

export interface RowActionButtonProps extends Omit<ComponentProps<"button">, "type" | "className"> {
  readonly label: string;
}

export function RowActionButton({ label, ...props }: RowActionButtonProps): ReactElement {
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <button type="button" aria-label={label} className={ROW_ACTION_CLASS_NAME} {...props} />
      }
    />
  );
}

export interface InlineNameInputProps {
  readonly label: string;
  readonly value: string;
  readonly placeholder?: string;
  readonly onChange: (value: string) => void;
  readonly onCommit: () => void;
  readonly onCancel: () => void;
}

/** Mounted only while a name is edited. Enter and leaving the field save, Escape cancels. */
export function InlineNameInput({
  label,
  value,
  placeholder,
  onChange,
  onCommit,
  onCancel,
}: InlineNameInputProps): ReactElement {
  // Enter and Escape blur the input as it unmounts; that blur must not commit again.
  const isFinishedRef = useRef(false);
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      isFinishedRef.current = true;
      onCommit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      isFinishedRef.current = true;
      onCancel();
    }
  };
  const handleBlur = (): void => {
    if (!isFinishedRef.current) {
      onCommit();
    }
  };
  return (
    <input
      autoFocus
      value={value}
      dir="auto"
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      className="-mx-1 h-6 min-w-0 flex-1 rounded-sm bg-card px-1 text-sm text-card-foreground ring-1 ring-input outline-none ring-inset focus:ring-foreground"
    />
  );
}
