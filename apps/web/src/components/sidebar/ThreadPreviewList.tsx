import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  type ConversationStatus,
  resolveConversationState,
} from "@t3tools/client-runtime/state/conversation-panel";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { useParams } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { type KeyboardEvent as ReactKeyboardEvent, type ReactElement, useState } from "react";

import { cn } from "~/lib/utils";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useConversationGroupNames } from "../../state/conversationGroups";
import { resolveThreadRouteRef } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import {
  groupSidebarThreadsByProject,
  resolveSidebarRowAccessibility,
  resolveThreadLastVisitedAt,
} from "../Sidebar.logic";
import { ThreadHoverCardTrigger } from "../ThreadHoverCard";
import { ScrollArea } from "../ui/scroll-area";
import { ConversationHoverCard, type ThreadSurroundings } from "./ConversationHoverCard";
import { threadShellKey } from "./conversationList.logic";
import { conversationTitleTone } from "./ConversationRow";
import {
  ConversationRowLayout,
  ConversationRowSurface,
  ConversationTitle,
} from "./ConversationRowFrame";
import { RelativeTimeLabel } from "./conversationRowLabels";
import { ConversationStateIcon, conversationStatusLabel } from "./conversationStatusPresentation";
import { SidebarProjectFolderHeader, sidebarFolderRowId } from "./SidebarProjectFolderHeader";
import { useSidebarLookups } from "./useSidebarLookups";

export type OpenThreadPreview = (threadRef: ScopedThreadRef) => void;

export interface ThreadPreviewListProps {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly onOpenThread: OpenThreadPreview;
  /** Groups the rows under the sidebar's project folders; otherwise lists only the rows. */
  readonly byProject: boolean;
  readonly className?: string | undefined;
}

const EMPTY_THREADS: readonly EnvironmentThreadShell[] = [];

/** Threads as the sidebar rows show them, outside the sidebar: rows only open their thread. */
export function ThreadPreviewList(props: ThreadPreviewListProps): ReactElement {
  const projectGroups = useSidebarProjectGroups();
  const [collapsedKeys, setCollapsedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const renderThreadRow = useThreadPreviewRow(props.onOpenThread);

  const folders = props.byProject
    ? groupSidebarThreadsByProject(projectGroups, props.threads, () => false)
    : [];
  const foldered = new Set(folders.flatMap((folder) => folder.threads.map((thread) => thread.id)));
  const unfoldered = props.threads.filter((thread) => !foldered.has(thread.id));

  const toggleFolder = (group: SidebarProjectSnapshot): void => {
    setCollapsedKeys((current) => {
      const next = new Set(current);
      if (!next.delete(group.projectKey)) {
        next.add(group.projectKey);
      }
      return next;
    });
  };

  return (
    // A block wrapper: the scroll area's full height would otherwise hold the popup's old height.
    <div
      className={cn(
        "min-h-0 overflow-hidden rounded-lg bg-sidebar text-sidebar-foreground",
        props.className,
      )}
    >
      <ScrollArea scrollFade className="max-h-72">
        <ul role="presentation" className="flex flex-col gap-px p-1">
          {folders.map((folder) => {
            const collapsed = collapsedKeys.has(folder.group.projectKey);
            const folderRow = sidebarFolderRowId(folder.group.projectKey);
            return [
              <SidebarProjectFolderHeader
                key={folderRow}
                group={folder.group}
                collapsed={collapsed}
                hiddenThreads={collapsed ? folder.threads : EMPTY_THREADS}
                onToggle={toggleFolder}
                onContextMenu={noop}
              />,
              ...(collapsed
                ? []
                : folder.threads.map((thread) => renderThreadRow(thread, folderRow))),
            ];
          })}
          {unfoldered.map((thread) => renderThreadRow(thread))}
        </ul>
      </ScrollArea>
    </div>
  );
}

const noop = (): void => {};

type ThreadPreviewRowRenderer = (
  thread: EnvironmentThreadShell,
  folderRow?: string,
) => ReactElement;

function useThreadPreviewRow(onOpenThread: OpenThreadPreview): ThreadPreviewRowRenderer {
  const { surroundingsOf } = useSidebarLookups();
  const groupNameOf = useConversationGroupNames();
  const now = `${useNowMinute()}:00.000Z`;
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const routeThreadRef = useParams({ strict: false, select: resolveThreadRouteRef });
  const routeThreadKey = routeThreadRef === null ? null : scopedThreadKey(routeThreadRef);

  return (thread, folderRow) => {
    const threadKey = threadShellKey(thread);
    return (
      <ThreadPreviewRow
        key={threadKey}
        thread={thread}
        status={resolveConversationState(thread, {
          lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisits[threadKey]),
          wokeAt: threadWokeAt(thread, { now }),
          pinned: thread.pinnedAt != null,
        })}
        groupName={groupNameOf(thread)}
        folderRow={folderRow}
        isActive={routeThreadKey === threadKey}
        onOpenThread={onOpenThread}
        {...surroundingsOf(thread)}
      />
    );
  };
}

interface ThreadPreviewRowProps extends ThreadSurroundings {
  readonly thread: EnvironmentThreadShell;
  readonly status: ConversationStatus;
  readonly groupName: string | null;
  readonly folderRow: string | undefined;
  readonly isActive: boolean;
  readonly onOpenThread: OpenThreadPreview;
}

function ThreadPreviewRow({
  thread,
  status,
  groupName,
  folderRow,
  isActive,
  onOpenThread,
  ...surroundings
}: ThreadPreviewRowProps): ReactElement {
  const gt = useGT();
  const handleOpen = (): void => onOpenThread(scopeThreadRef(thread.environmentId, thread.id));
  const handleKeyDown = (event: ReactKeyboardEvent): void => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleOpen();
    }
  };
  return (
    <li className="list-none">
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
          <ConversationRowSurface
            data-sidebar-row={threadShellKey(thread)}
            data-sidebar-parent={folderRow}
            data-testid="sidebar-row-card"
            aria-label={
              resolveSidebarRowAccessibility({
                title: thread.title,
                statusLabel: status.state === "idle" ? null : conversationStatusLabel(gt, status),
                projectDisplayName: surroundings.projectDisplayName,
                isActive,
              }).label
            }
            isActive={isActive}
            onClick={handleOpen}
            onKeyDown={handleKeyDown}
          />
        }
      >
        <ConversationRowLayout
          icon={<ConversationStateIcon state={status.state} variant={status.variant} />}
          title={
            <ConversationTitle
              title={thread.title}
              tone={conversationTitleTone(status, isActive)}
              isRegenerating={thread.titleRegeneration != null}
            />
          }
          time={<RelativeTimeLabel timestamp={status.since} />}
        />
      </ThreadHoverCardTrigger>
    </li>
  );
}
