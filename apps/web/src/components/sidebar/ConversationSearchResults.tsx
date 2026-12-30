import { DndContext, useDraggable } from "@dnd-kit/core";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ConversationStatus } from "@t3tools/client-runtime/state/conversation-panel";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { EnvironmentThreadSearchMatch } from "@t3tools/client-runtime/state/thread-search";
import { type ContextMenuSource } from "@t3tools/contracts/ipc";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import {
  type MouseEvent as ReactMouseEvent,
  memo,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type RefObject,
  useState,
} from "react";

import { cn } from "~/lib/utils";

import { contextMenuSourceOf } from "../../contextMenuSource";
import { useThreadShell } from "../../state/entities";
import type { SidebarThreadSummary } from "../../types";
import { makeWorkspaceFileDropHandlers } from "../chat/workspaceFileDrop";
import { ProjectFavicon } from "../ProjectFavicon";
import {
  resolveSidebarRowAccessibility,
  setFileDragActive,
  useSidebarRowSubscriptionLease,
} from "../Sidebar.logic";
import { ThreadHoverCardTrigger } from "../ThreadHoverCard";
import { ThreadSearchMatchExcerpt } from "../ThreadSearchMatch";
import { ThreadSearchPullRequestNumber } from "../ThreadStatusIndicators";
import { ConversationHoverCard, type ThreadSurroundings } from "./ConversationHoverCard";
import { ConversationTitle } from "./ConversationRowFrame";
import { RelativeTimeLabel } from "./conversationRowLabels";
import { ConversationStateIcon, conversationStatusLabel } from "./conversationStatusPresentation";
import type { ConversationDragState } from "./useConversationDrag";
import type { SidebarThreadSearch } from "./useSidebarThreadSearch";

export const CONVERSATION_SEARCH_RESULTS_ID = "sidebar-thread-search-results";

export function conversationSearchResultId(index: number): string {
  return `sidebar-thread-search-result-${index}`;
}

export interface ConversationSearchResultActions {
  readonly onHighlight: (index: number) => void;
  readonly onSelect: (index: number) => void;
  readonly onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  readonly onFileDrop: (threadRef: ScopedThreadRef, files: File[]) => void;
}

export interface ConversationSearchResultsProps {
  readonly listRef: RefObject<HTMLUListElement | null>;
  readonly search: SidebarThreadSearch;
  readonly dragContext: ConversationDragState["contextProps"];
  readonly activeThreadKey: string | null;
  readonly settledKeys: ReadonlySet<string>;
  readonly showsProject: boolean;
  /** Null for a snoozed or settled conversation. */
  readonly statusOf: (threadKey: string) => ConversationStatus | null;
  readonly surroundingsOf: (thread: SidebarThreadSummary) => ThreadSurroundings;
  readonly groupNameOf: (thread: SidebarThreadSummary) => string | null;
  readonly actions: ConversationSearchResultActions;
}

export function ConversationSearchResults({
  listRef,
  search,
  dragContext,
  activeThreadKey,
  settledKeys,
  showsProject,
  statusOf,
  surroundingsOf,
  groupNameOf,
  actions,
}: ConversationSearchResultsProps): ReactElement {
  const gt = useGT();
  if (search.results.length === 0) {
    return (
      <p role="status" className="px-2 py-6 text-center text-xs text-sidebar-muted-foreground">
        {search.isPending
          ? gt`Searching thread messages…`
          : search.hasFailed
            ? gt`Couldn't search thread messages`
            : gt`No threads found`}
      </p>
    );
  }
  return (
    <DndContext
      sensors={dragContext.sensors}
      autoScroll={false}
      onDragStart={dragContext.onDragStart}
      onDragEnd={dragContext.onDragCancel}
      onDragCancel={dragContext.onDragCancel}
    >
      <ul
        ref={listRef}
        id={CONVERSATION_SEARCH_RESULTS_ID}
        role="listbox"
        aria-label={gt`Thread search results`}
        className="flex flex-col gap-0.5"
      >
        {search.results.map(({ key, match, thread }, index) => (
          <ConversationSearchResult
            key={key}
            index={index}
            thread={thread}
            match={match}
            query={search.query}
            matchQuery={search.matchQuery}
            groupName={groupNameOf(thread)}
            status={statusOf(key)}
            isSettled={settledKeys.has(key)}
            showsProject={showsProject}
            isActive={activeThreadKey === key}
            isHighlighted={search.activeIndex === index}
            scrollsIntoView={search.activeIndex === index && search.scrollsToHighlight}
            actions={actions}
            {...surroundingsOf(thread)}
          />
        ))}
      </ul>
    </DndContext>
  );
}

const scrollIntoView = (node: HTMLLIElement | null): void => {
  node?.scrollIntoView({ block: "nearest" });
};

interface ConversationSearchResultProps extends ThreadSurroundings {
  readonly index: number;
  readonly thread: SidebarThreadSummary;
  readonly match: EnvironmentThreadSearchMatch | null;
  readonly query: string;
  readonly matchQuery: string;
  readonly groupName: string | null;
  readonly status: ConversationStatus | null;
  readonly isSettled: boolean;
  readonly showsProject: boolean;
  readonly isActive: boolean;
  readonly isHighlighted: boolean;
  readonly scrollsIntoView: boolean;
  readonly actions: ConversationSearchResultActions;
}

const ConversationSearchResult = memo(function ConversationSearchResult({
  index,
  thread: listedThread,
  match,
  query,
  matchQuery,
  groupName,
  status,
  isSettled,
  showsProject,
  isActive,
  isHighlighted,
  scrollsIntoView,
  actions,
  ...surroundings
}: ConversationSearchResultProps): ReactElement {
  const gt = useGT();
  const threadRef = scopeThreadRef(listedThread.environmentId, listedThread.id);
  const thread = useThreadShell(threadRef) ?? listedThread;
  const resultId = conversationSearchResultId(index);
  const accessibility = resolveSidebarRowAccessibility({
    title: thread.title,
    statusLabel:
      status === null || status.state === "idle" ? null : conversationStatusLabel(gt, status),
    projectDisplayName: surroundings.projectDisplayName,
    isActive,
  });
  // Results only drag out as chat context; the row keeps its own listbox attributes.
  const { listeners, setNodeRef } = useDraggable({ id: scopedThreadKey(threadRef) });
  const { leaseLiveStatus, rowRef: leaseRowRef } = useSidebarRowSubscriptionLease(
    isHighlighted || isActive,
  );
  const [isFileDragOver, setIsFileDragOver] = useState(false);

  const rowRef = (row: HTMLElement | null): ReturnType<typeof leaseRowRef> => {
    setNodeRef(row);
    return leaseRowRef(row);
  };
  const handleHighlight = (): void => actions.onHighlight(index);
  const handleSelect = (): void => actions.onSelect(index);
  const handleContextMenu = (event: ReactMouseEvent): void => {
    event.preventDefault();
    actions.onContextMenu(
      threadRef,
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
  };
  // Focus stays in the search box, as for Enter. A focused result would lose focus as
  // the results close, and its recovery scrolls the list away from the opened thread.
  // dnd-kit ignores a prevented press, so the drag listener runs first.
  const handlePointerDown = (event: ReactPointerEvent): void => {
    listeners?.onPointerDown?.(event);
    event.preventDefault();
  };
  const fileDropHandlers = makeWorkspaceFileDropHandlers({
    setDragActive: (active) => setFileDragActive(setIsFileDragOver, active),
    addFiles: (files) => actions.onFileDrop(threadRef, files),
    addFolders: () => {},
  });
  const isQuiet = isSettled && !isActive && !isHighlighted;

  return (
    <li
      ref={scrollsIntoView ? scrollIntoView : undefined}
      role="presentation"
      className="list-none"
      {...fileDropHandlers}
    >
      <ThreadHoverCardTrigger
        card={
          <ConversationHoverCard
            thread={thread}
            status={status}
            groupName={groupName}
            {...surroundings}
          />
        }
        render={
          <button
            ref={rowRef}
            id={resultId}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={isHighlighted}
            aria-current={accessibility.current}
            aria-describedby={`${resultId}-pr`}
            aria-label={accessibility.label}
            {...listeners}
            onMouseMove={handleHighlight}
            onPointerDown={handlePointerDown}
            onClick={handleSelect}
            onContextMenu={handleContextMenu}
            className={cn(
              "group/sidebar-row flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-sm outline-none",
              isHighlighted || isActive ? "bg-sidebar-row-active" : "hover:bg-sidebar-row-hover",
              isFileDragOver && "ring-1 ring-primary/70 ring-inset",
            )}
          />
        }
      >
        <span className="flex size-4 shrink-0 items-center justify-center">
          {status !== null && (
            <ConversationStateIcon state={status.state} variant={status.variant} />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-2">
            <ConversationTitle
              title={thread.title}
              tone={isQuiet ? "quiet" : "normal"}
              isRegenerating={thread.titleRegeneration != null}
            />
            <span id={`${resultId}-pr`} className="contents">
              <ThreadSearchPullRequestNumber
                thread={thread}
                query={query}
                enabled={leaseLiveStatus}
                settled={isSettled}
              />
            </span>
            <RelativeTimeLabel timestamp={resolveThreadActivityTimestamp(thread)} />
          </span>
          {match !== null && (
            <ThreadSearchMatchExcerpt
              match={{ source: match.source, snippet: match.snippet, query: matchQuery }}
            />
          )}
        </span>
        {showsProject && surroundings.project !== null && (
          <ProjectFavicon
            project={surroundings.project}
            fallbackProjects={surroundings.projectIconFallbacks}
            className="size-4 shrink-0"
          />
        )}
      </ThreadHoverCardTrigger>
    </li>
  );
});
