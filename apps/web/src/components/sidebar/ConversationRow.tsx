import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type ConversationStatus,
  conversationNeedsUser,
} from "@t3tools/client-runtime/state/conversation-panel";
import { resolveSettledThreadTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type ContextMenuSource } from "@t3tools/contracts/ipc";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { T, useGT } from "gt-react";
import {
  AlarmClockIcon,
  AlarmClockOffIcon,
  CircleCheckIcon,
  HashIcon,
  SquarePenIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  useState,
} from "react";

import { cn } from "~/lib/utils";

import { useThreadHasUnsentDraft } from "../../composerDraftStore";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { discardComposerDraft } from "../../lib/discardComposerDraft";
import {
  readEnvironmentScope,
  useEnvironmentScope,
  useEnvironmentScopeDenied,
} from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import type { SidebarThreadSummary } from "../../types";
import { makeWorkspaceFileDropHandlers } from "../chat/workspaceFileDrop";
import { ProjectFavicon } from "../ProjectFavicon";
import { resolveSidebarRowAccessibility, setFileDragActive } from "../Sidebar.logic";
import type { SnoozePreset } from "../Sidebar.snooze";
import { ThreadHoverCardTrigger } from "../ThreadHoverCard";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { pinTargetId } from "./conversationDrag";
import { ConversationHoverCard, type ThreadSurroundings } from "./ConversationHoverCard";
import {
  ConversationRowLayout,
  ConversationRowSurface,
  ConversationTitle,
  type ConversationTitleProps,
  InlineNameInput,
  RowActionButton,
} from "./ConversationRowFrame";
import { RelativeTimeLabel } from "./conversationRowLabels";
import { ConversationStateIcon, conversationStatusLabel } from "./conversationStatusPresentation";
import { SidebarThreadHostPressureIcon } from "./SidebarThreadHostPressure";
import { SnoozeMenuButton } from "./SnoozeMenuButton";
import { useCanSnooze } from "./useCanSnooze";
import { useThreadIntentPrefetch } from "./useThreadIntentPrefetch";

export type SidebarSweepAction = "settle" | "unsettle" | "unsnooze";

/** Where a row is listed: among the conversations, or in one of the shelves below them. */
export type ConversationRowPlace = "list" | "snoozed" | "settled";

const SWEEP_ACTIONS = {
  list: "settle",
  snoozed: "unsnooze",
  settled: "unsettle",
} satisfies Record<ConversationRowPlace, SidebarSweepAction>;

/** One object for every row. It must keep its identity, or each render renders them all. */
export interface ConversationRowActions {
  readonly onClick: (event: ReactMouseEvent, threadRef: ScopedThreadRef) => void;
  readonly onActivate: (threadRef: ScopedThreadRef) => void;
  readonly onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  readonly onStartRename: (threadRef: ScopedThreadRef, title: string) => void;
  readonly onRenameTitleChange: (title: string) => void;
  readonly onCommitRename: (threadRef: ScopedThreadRef, title: string) => void;
  readonly onCancelRename: () => void;
  readonly onChooseGroup: (threadRef: ScopedThreadRef, anchor: HTMLElement) => void;
  readonly onSettle: (threadRef: ScopedThreadRef) => void;
  readonly onUnsettle: (threadRef: ScopedThreadRef) => void;
  readonly onSnooze: (
    threadRef: ScopedThreadRef,
    preset: Pick<SnoozePreset, "snoozedUntil">,
  ) => void;
  readonly onUnsnooze: (threadRef: ScopedThreadRef) => void;
  readonly onAcknowledgeWoke: (threadRef: ScopedThreadRef, visitedAt: string) => void;
  readonly onSweepStart: (
    threadRef: ScopedThreadRef,
    action: SidebarSweepAction,
    event: PointerEvent,
  ) => void;
  readonly onFileDrop: (threadRef: ScopedThreadRef, files: File[]) => void;
}

export interface ConversationRowProps extends ThreadSurroundings {
  readonly thread: SidebarThreadSummary;
  readonly place: ConversationRowPlace;
  /** Null in the shelves, where the place says it all. */
  readonly status: ConversationStatus | null;
  readonly groupName: string | null;
  /** The row above is in another state, in a list that separates them. */
  readonly startsState: boolean;
  readonly navigationParent: string | undefined;
  readonly isActive: boolean;
  /** Set on the active row only; scrolls it into view when a reveal is owed. */
  readonly revealRef?:
    | ((row: HTMLElement, threadKey: string) => (() => void) | undefined)
    | undefined;
  readonly jumpLabel: string | null;
  readonly showsProject: boolean;
  /** The environment has told its settings, so it takes settle, snooze and group changes. */
  readonly isReady: boolean;
  readonly canGroup: boolean;
  readonly wokeAt: string | null;
  readonly snoozeWakeLabel: string | null;
  readonly sweepAction: SidebarSweepAction | null;
  /** The title being typed, or null when the row is not being renamed. */
  readonly renamingTitle: string | null;
  /** The row moves with the drag in progress. */
  readonly isDragged: boolean;
  /** A pinned row is dragged that can take this one's place, coming from below or above it. */
  readonly pinDropEdge: "before" | "after" | null;
  readonly timestampFormat: TimestampFormat;
  readonly actions: ConversationRowActions;
}

export function ConversationRow(props: ConversationRowProps): ReactElement {
  const { actions, isDragged, pinDropEdge, place, renamingTitle, startsState, status, thread } =
    props;
  const gt = useGT();
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const threadKey = scopedThreadKey(threadRef);
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const canTriage = !useEnvironmentScopeDenied(thread.environmentId, AuthOrchestrationOperateScope);
  const isPendingSync = useAtomValue(
    threadEnvironment.pendingSyncAtom(thread.environmentId),
    (threads) => threads.has(thread.id),
  );
  const isSelected = useThreadSelectionStore((state) => state.selectedThreadKeys.has(threadKey));
  const intentPrefetch = useThreadIntentPrefetch(threadRef);
  const { listeners, setNodeRef: setDragRef } = useDraggable({
    id: threadKey,
    disabled: !canOperate || renamingTitle !== null,
  });
  const { isOver, setNodeRef: setDropRef } = useDroppable({
    id: pinTargetId(threadKey),
    disabled: pinDropEdge === null,
  });
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [isSnoozeMenuOpen, setIsSnoozeMenuOpen] = useState(false);
  const canSnoozeNow = useCanSnooze(thread);
  // The open conversation shows its text in the composer.
  const hasUnsentText = useThreadHasUnsentDraft(props.isActive ? null : threadRef);

  const isRenaming = renamingTitle !== null;
  const canTriageNow = canTriage && props.isReady;
  const showsSnooze = place === "list" && canTriageNow && canSnoozeNow;
  // Closing here, not just hiding, keeps the menu from reopening when the button returns.
  if (isSnoozeMenuOpen && !showsSnooze) {
    setIsSnoozeMenuOpen(false);
  }
  const showsGroup = place === "list" && canOperate && props.canGroup;
  const hasActions = !isRenaming && (canTriageNow || showsGroup || hasUnsentText);
  const wokeAt =
    status?.state === "read" && status.since === props.wokeAt ? (props.wokeAt ?? null) : null;

  const { revealRef } = props;
  const rowRef = (row: HTMLElement | null): (() => void) | undefined => {
    setDragRef(row);
    return row === null ? undefined : revealRef?.(row, threadKey);
  };
  const handleClick = (event: ReactMouseEvent): void => actions.onClick(event, threadRef);
  const handleContextMenu = (event: ReactMouseEvent): void => {
    event.preventDefault();
    actions.onContextMenu(
      threadRef,
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
  };
  const startRename = (): void => {
    if (
      !isRenaming &&
      readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)
    ) {
      actions.onStartRename(threadRef, thread.title);
    }
  };
  const handleKeyDown = (event: ReactKeyboardEvent): void => {
    if (event.target !== event.currentTarget) {
      return;
    }
    if (event.key === "F2") {
      event.preventDefault();
      startRename();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      actions.onActivate(threadRef);
    }
  };
  const handleDoubleClick = (event: ReactMouseEvent): void => {
    const isModified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    const isOnControl = event.target instanceof Element && event.target.closest("button, a, input");
    if (!isModified && !isOnControl) {
      event.preventDefault();
      startRename();
    }
  };
  const handleGroupClick = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    actions.onChooseGroup(threadRef, event.currentTarget);
  };
  const handleDiscardText = (event: ReactMouseEvent): void => {
    event.stopPropagation();
    discardComposerDraft(threadRef);
  };
  const handlePlaceAction = (event: ReactMouseEvent): void => {
    event.stopPropagation();
    switch (place) {
      case "list":
        actions.onSettle(threadRef);
        return;
      case "snoozed":
        actions.onUnsnooze(threadRef);
        return;
      case "settled":
        actions.onUnsettle(threadRef);
        return;
    }
  };
  // Pressing the button and dragging over the rows below applies it to all of them.
  const handlePlaceActionPointerDown = (event: ReactPointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) {
      return;
    }
    event.stopPropagation();
    actions.onSweepStart(threadRef, SWEEP_ACTIONS[place], event.nativeEvent);
  };
  const handleSnooze = (preset: Pick<SnoozePreset, "snoozedUntil">): void =>
    actions.onSnooze(threadRef, preset);
  const handleDismissWoke =
    wokeAt === null ? null : (): void => actions.onAcknowledgeWoke(threadRef, wokeAt);
  const fileDropHandlers = makeWorkspaceFileDropHandlers({
    setDragActive: (active) => setFileDragActive(setIsFileDragOver, active),
    addFiles: (files) => actions.onFileDrop(threadRef, files),
    addFolders: () => {},
  });

  const placeActionLabel =
    place === "list"
      ? gt`Settle thread`
      : place === "snoozed"
        ? gt`Wake thread now`
        : gt`Un-settle thread`;
  const ShelfIcon = place === "snoozed" ? AlarmClockIcon : CircleCheckIcon;
  const label = resolveSidebarRowAccessibility({
    title: thread.title,
    statusLabel: isPendingSync
      ? gt`Pending`
      : status === null || status.state === "idle"
        ? null
        : conversationStatusLabel(gt, status, wokeAt !== null),
    projectDisplayName: props.projectDisplayName,
    isActive: props.isActive,
  }).label;
  const PlaceActionIcon =
    place === "list" ? CircleCheckIcon : place === "snoozed" ? AlarmClockOffIcon : Undo2Icon;

  return (
    <li
      ref={setDropRef}
      data-thread-item={threadKey}
      className={cn(
        "list-none [contain-intrinsic-size:auto_1.875rem] [content-visibility:auto]",
        startsState && "mt-2",
      )}
      {...fileDropHandlers}
    >
      <ThreadHoverCardTrigger
        card={
          <ConversationHoverCard
            thread={thread}
            status={status}
            groupName={props.groupName}
            isWoke={wokeAt !== null}
            project={props.project}
            projectIconFallbacks={props.projectIconFallbacks}
            projectDisplayName={props.projectDisplayName}
            environmentLabel={props.environmentLabel}
            environmentMachine={props.environmentMachine}
            providerEntryByInstanceId={props.providerEntryByInstanceId}
          />
        }
        disabled={isRenaming || isSnoozeMenuOpen || isDragged}
        render={
          <ConversationRowSurface
            ref={rowRef}
            data-sidebar-row={threadKey}
            data-sidebar-parent={props.navigationParent}
            data-testid="sidebar-row-card"
            aria-label={label}
            aria-busy={thread.titleRegeneration != null || undefined}
            isActive={props.isActive}
            isSelected={isSelected || props.sweepAction !== null}
            isDropTarget={isFileDragOver}
            isDragged={isDragged}
            dropEdge={isOver ? pinDropEdge : null}
            {...listeners}
            onClick={handleClick}
            onPointerEnter={intentPrefetch.onPointerEnter}
            onPointerLeave={intentPrefetch.onPointerLeave}
            // dnd-kit and the prefetch both start from the press.
            onPointerDown={(event) => {
              listeners?.onPointerDown?.(event);
              intentPrefetch.onPointerDown();
            }}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onContextMenu={handleContextMenu}
          />
        }
      >
        <ConversationRowLayout
          icon={
            status === null ? (
              <ShelfIcon aria-hidden className="size-4 shrink-0 text-subtle-foreground" />
            ) : (
              <ConversationStateIcon state={status.state} variant={status.variant} />
            )
          }
          title={
            renamingTitle === null ? (
              <ConversationTitle
                title={thread.title}
                tone={conversationTitleTone(status, props.isActive)}
                isRegenerating={thread.titleRegeneration != null}
              />
            ) : (
              <InlineNameInput
                label={gt`Thread title`}
                value={renamingTitle}
                onChange={actions.onRenameTitleChange}
                onCommit={() => actions.onCommitRename(threadRef, renamingTitle)}
                onCancel={actions.onCancelRename}
              />
            )
          }
          notice={
            <>
              <SidebarThreadHostPressureIcon
                environmentId={thread.environmentId}
                threadId={thread.id}
              />
              {hasUnsentText && <UnsentTextIcon />}
              {props.sweepAction !== null && <SweepBadge action={props.sweepAction} />}
            </>
          }
          time={
            isPendingSync ? (
              <PendingSyncLabel />
            ) : place === "snoozed" ? (
              <span className="text-xs text-subtle-foreground tabular-nums">
                {props.snoozeWakeLabel}
              </span>
            ) : (
              <RelativeTimeLabel
                timestamp={status === null ? resolveSettledThreadTimestamp(thread) : status.since}
              />
            )
          }
          jumpLabel={isSnoozeMenuOpen ? null : props.jumpLabel}
          areActionsShown={isSnoozeMenuOpen}
          actions={
            hasActions && (
              <>
                {hasUnsentText && (
                  <RowActionButton label={gt`Discard draft`} onClick={handleDiscardText}>
                    <XIcon aria-hidden className="size-3.5" />
                  </RowActionButton>
                )}
                {showsGroup && (
                  <RowActionButton
                    label={
                      props.groupName === null ? gt`Put in a group` : gt`Move to another group`
                    }
                    onClick={handleGroupClick}
                  >
                    <HashIcon aria-hidden className="size-3.5" />
                  </RowActionButton>
                )}
                {showsSnooze && (
                  <SnoozeMenuButton
                    open={isSnoozeMenuOpen}
                    onOpenChange={setIsSnoozeMenuOpen}
                    onSnooze={handleSnooze}
                    timestampFormat={props.timestampFormat}
                    environmentId={thread.environmentId}
                    onDismissWoke={handleDismissWoke}
                  />
                )}
                {canTriageNow && (
                  <RowActionButton
                    label={placeActionLabel}
                    onClick={handlePlaceAction}
                    onPointerDown={handlePlaceActionPointerDown}
                  >
                    <PlaceActionIcon aria-hidden className="size-3.5" />
                  </RowActionButton>
                )}
              </>
            )
          }
          projectIcon={
            props.showsProject &&
            props.project !== null && (
              <ProjectFavicon
                project={props.project}
                fallbackProjects={props.projectIconFallbacks}
                className="size-4 shrink-0"
              />
            )
          }
        />
      </ThreadHoverCardTrigger>
    </li>
  );
}

export function conversationTitleTone(
  status: ConversationStatus | null,
  isActive: boolean,
): ConversationTitleProps["tone"] {
  if (status !== null && conversationNeedsUser(status.state)) {
    return "emphasized";
  }
  const isQuiet = status === null || status.state === "pinned" || status.state === "idle";
  return isQuiet && !isActive ? "quiet" : "normal";
}

function UnsentTextIcon(): ReactElement {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <span
          role="img"
          aria-label={gt`Unsent draft`}
          className="inline-flex shrink-0 text-primary-text group-any-hover/sidebar-row:hidden"
        />
      }
      label={<T>Unsent draft</T>}
    >
      <SquarePenIcon aria-hidden className="size-3.5" />
    </SharedTooltipTrigger>
  );
}

function PendingSyncLabel(): ReactElement {
  return (
    <SharedTooltipTrigger
      render={<span className="text-xs text-subtle-foreground" />}
      label={<T>Waiting to sync with its environment</T>}
    >
      <T>Pending</T>
    </SharedTooltipTrigger>
  );
}

/** Names what releasing the press does to every row it was dragged over. */
function SweepBadge({ action }: { readonly action: SidebarSweepAction }): ReactElement {
  return (
    <span
      role="status"
      className="pointer-events-none inline-flex h-5 shrink-0 items-center rounded-sm border border-primary/40 bg-primary/10 px-1.5 text-2xs font-medium text-primary-text"
    >
      {action === "settle" ? <T>Settle</T> : action === "unsettle" ? <T>Un-settle</T> : <T>Wake</T>}
    </span>
  );
}
