import { DndContext, useDroppable } from "@dnd-kit/core";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { T } from "gt-react";
import { HashIcon, PlusIcon } from "lucide-react";
import {
  memo,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";

import { cn } from "~/lib/utils";

import { attachSidebarTree } from "../../lib/sidebarTree";
import { createSidebarShiftGuard } from "../Sidebar.shiftGuard";
import { snoozeWakeLabel } from "../Sidebar.snooze";
import { ConversationDraftRow, type ConversationDraftRowActions } from "./ConversationDraftRow";
import { NEW_GROUP_ZONE_ID, zoneId } from "./conversationDrag";
import {
  type ConversationGroupActions,
  ConversationGroupHeader,
  ConversationGroupNameField,
} from "./ConversationGroupHeader";
import type { ThreadSurroundings } from "./ConversationHoverCard";
import {
  type ConversationListItem,
  type ConversationListSection,
  type ConversationListView,
  draftRowKey,
  groupRowKey,
} from "./conversationList.logic";
import { ConversationRow, type ConversationRowActions } from "./ConversationRow";
import { SettledMoreRow } from "./SettledMoreRow";
import type { ConversationDragState } from "./useConversationDrag";
import type { ConversationGrouping } from "./useConversationGrouping";
import type { ConversationSweep } from "./useConversationSweep";
import type { SidebarDrafts } from "./useSidebarDrafts";
import type { SidebarThreads } from "./useSidebarThreads";

const MemoConversationRow = memo(ConversationRow);

export interface ConversationListProps {
  readonly listRef: RefObject<HTMLUListElement | null>;
  readonly view: ConversationListView;
  readonly itemByKey: ReadonlyMap<string, ConversationListItem>;
  readonly threads: SidebarThreads;
  readonly drafts: SidebarDrafts;
  readonly isShowingSettled: boolean;
  readonly openKey: string | null;
  readonly revealActiveRow:
    | ((row: HTMLElement | null, threadKey: string) => (() => void) | undefined)
    | undefined;
  readonly jumpLabels: ReadonlyMap<string, string> | null;
  readonly showsProject: boolean;
  readonly timestampFormat: TimestampFormat;
  readonly readyEnvironments: { readonly has: (environmentId: EnvironmentId) => boolean };
  readonly groupEnvironments: ReadonlySet<EnvironmentId>;
  readonly canEditGroups: boolean;
  /** False where no single project owns what is listed. */
  readonly canAddGroup: boolean;
  readonly surroundingsOf: (
    thread: Pick<EnvironmentThreadShell, "environmentId" | "projectId">,
  ) => ThreadSurroundings;
  readonly renamingKey: string | null;
  readonly renamingTitle: string;
  readonly naming: ConversationGrouping["naming"];
  readonly drag: ConversationDragState;
  readonly sweep: ConversationSweep | null;
  readonly rowActions: ConversationRowActions;
  readonly draftActions: ConversationDraftRowActions;
  readonly groupActions: ConversationGroupActions;
  readonly onStartNaming: (keys: readonly string[]) => void;
  readonly onCommitNaming: (name: string) => void;
  readonly onClearFilter: () => void;
}

export function ConversationList(props: ConversationListProps): ReactElement {
  const { drag: dragState, itemByKey, listRef, naming, openKey, threads, view } = props;
  const { drag } = dragState;
  const shiftGuardRef = useRef<ReturnType<typeof createSidebarShiftGuard> | null>(null);
  const draggedItem = drag?.kind === "rows" ? itemByKey.get(drag.activeKey) : undefined;
  const draggedPin =
    drag?.kind === "rows" && drag.keys.size === 1 && draggedItem?.status.state === "pinned"
      ? draggedItem
      : undefined;
  const isDraggingRows = drag?.kind === "rows" && draggedItem !== undefined;
  const isEmpty = view.sections.every((section) => section.items.length === 0);
  const now = threads.now;
  const isNamingNew = naming?.kind === "create";
  const showsNewGroup =
    props.canEditGroups &&
    !view.isFiltering &&
    (props.canAddGroup || isDraggingRows || isNamingNew);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the press guard, which measures the DOM, that this commit may have moved rows
  useLayoutEffect(() => {
    shiftGuardRef.current?.update();
  });
  const { cancel: cancelDrag } = dragState;
  const attachList = (node: HTMLUListElement): (() => void) => {
    listRef.current = node;
    const shiftGuard = createSidebarShiftGuard(node);
    shiftGuardRef.current = shiftGuard;
    const detachTree = attachSidebarTree(node);
    return () => {
      // Search replaces this list while the sidebar stays mounted, and a drag
      // whose rows are gone can never drop.
      cancelDrag();
      detachTree?.();
      shiftGuard.dispose();
      shiftGuardRef.current = null;
      listRef.current = null;
    };
  };

  const renderThread = (
    thread: EnvironmentThreadShell,
    item: ConversationListItem,
    parent: string | undefined,
    pinDropEdge: "before" | "after" | null,
  ): ReactElement => {
    const { key, place } = item;
    const isActive = key === openKey;
    return (
      <MemoConversationRow
        key={key}
        thread={thread}
        place={place}
        status={place === "list" ? item.status : null}
        groupName={item.groupName}
        navigationParent={parent}
        isActive={isActive}
        revealRef={isActive ? props.revealActiveRow : undefined}
        jumpLabel={props.jumpLabels?.get(key) ?? null}
        showsProject={props.showsProject}
        isReady={props.readyEnvironments.has(thread.environmentId)}
        canGroup={props.groupEnvironments.has(thread.environmentId)}
        wokeAt={threadWokeAt(thread, { now })}
        snoozeWakeLabel={
          place === "snoozed" && thread.snoozedUntil != null
            ? snoozeWakeLabel(thread.snoozedUntil, { now })
            : null
        }
        sweepAction={props.sweep?.keys.has(key) === true ? props.sweep.action : null}
        renamingTitle={props.renamingKey === key ? props.renamingTitle : null}
        isDragged={drag?.kind === "rows" && drag.keys.has(key)}
        pinDropEdge={pinDropEdge}
        timestampFormat={props.timestampFormat}
        actions={props.rowActions}
        {...props.surroundingsOf(thread)}
      />
    );
  };
  const renderItem = (
    section: ConversationListSection,
    item: ConversationListItem,
  ): ReactElement | null => {
    const parent = section.name === null ? undefined : groupRowKey(section.name);
    if (item.kind === "draft") {
      const draft = props.drafts.drafts.find((candidate) => candidate.draftId === item.draftId);
      if (draft === undefined) {
        return null;
      }
      const { session } = draft;
      const { project, projectDisplayName, projectIconFallbacks } = props.surroundingsOf(session);
      return (
        <ConversationDraftRow
          key={item.key}
          draftId={item.draftId}
          status={item.status}
          groupName={item.groupName}
          terminalLabel={props.drafts.terminalLabelOf(session)}
          project={project}
          projectIconFallbacks={projectIconFallbacks}
          projectDisplayName={projectDisplayName}
          navigationParent={parent}
          showsProject={props.showsProject}
          canGroup={props.groupEnvironments.has(session.environmentId)}
          isActive={draftRowKey(item.draftId) === openKey}
          isDragDisabled={!props.groupEnvironments.has(session.environmentId)}
          isDragged={drag?.kind === "rows" && drag.keys.has(item.key)}
          jumpLabel={props.jumpLabels?.get(item.key) ?? null}
          actions={props.draftActions}
        />
      );
    }
    const thread = threads.threadByKey.get(item.key);
    if (thread === undefined) {
      return null;
    }
    const isPinTarget =
      draggedPin !== undefined &&
      draggedPin !== item &&
      item.status.state === "pinned" &&
      section.items.includes(draggedPin);
    return renderThread(
      thread,
      item,
      parent,
      isPinTarget
        ? section.items.indexOf(draggedPin) > section.items.indexOf(item)
          ? "before"
          : "after"
        : null,
    );
  };

  return (
    <DndContext {...dragState.contextProps}>
      <ul
        ref={attachList}
        // Presentation flattens VoiceOver's list interaction boundary while preserving descendant
        // controls.
        role="presentation"
        className={cn(
          "relative flex flex-1 flex-col gap-0.5",
          props.sweep !== null && "**:pointer-events-none",
        )}
      >
        {view.isFiltering && isEmpty && (
          <li className="flex list-none flex-col items-center gap-2 px-2 py-6 text-center text-xs text-sidebar-muted-foreground">
            <T>Nothing here</T>
            <button
              type="button"
              onClick={props.onClearFilter}
              className="cursor-pointer rounded-md border border-sidebar-border px-2.5 py-1 outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <T>Clear filters</T>
            </button>
          </li>
        )}
        {view.sections.map((section, index) => (
          <ConversationZone
            key={zoneId(section.name)}
            name={section.name}
            isEmpty={section.items.length === 0}
            isFirst={index === 0}
          >
            {section.name === null && index > 0 && (
              <li className="flex h-8 list-none items-center px-2 text-sm text-sidebar-muted-foreground">
                <T>No tag</T>
              </li>
            )}
            {section.name !== null && (
              <ConversationGroupHeader
                name={section.name}
                collapsed={section.collapsed}
                needsUser={section.needsUser}
                counts={section.counts}
                isRenaming={naming?.kind === "rename" && naming.name === section.name}
                canEdit={props.canEditGroups}
                isFiltering={view.isFiltering}
                actions={props.groupActions}
              />
            )}
            {section.visibleItems.map((item) => renderItem(section, item))}
          </ConversationZone>
        ))}
        {showsNewGroup && (
          <li className="mt-2 list-none">
            {isNamingNew ? (
              <ConversationGroupNameField
                initialName=""
                onCommit={props.onCommitNaming}
                onCancel={props.groupActions.onCancelRename}
              />
            ) : isDraggingRows ? (
              <NewGroupZone />
            ) : (
              <NewGroupButton onStartNaming={props.onStartNaming} />
            )}
          </li>
        )}
        {props.isShowingSettled && threads.settled.hiddenCount > 0 && (
          <SettledMoreRow settled={threads.settled} />
        )}
      </ul>
    </DndContext>
  );
}

interface ConversationZoneProps {
  readonly name: string | null;
  readonly isEmpty: boolean;
  readonly isFirst: boolean;
  readonly children: ReactNode;
}

/** A group, or the ungrouped conversations: one drop target around its rows. */
function ConversationZone({
  name,
  isEmpty,
  isFirst,
  children,
}: ConversationZoneProps): ReactElement {
  const { isOver, setNodeRef } = useDroppable({ id: zoneId(name) });
  return (
    <li
      ref={setNodeRef}
      data-conversation-zone={name ?? ""}
      className={cn(
        "list-none rounded-lg",
        name !== null || !isFirst ? "mt-2" : isEmpty && "-mb-2 min-h-3",
        isOver && "bg-primary/15 inset-ring-2 inset-ring-ring",
      )}
    >
      <ul role="presentation" className="flex flex-col gap-0.5">
        {children}
      </ul>
    </li>
  );
}

function NewGroupZone(): ReactElement {
  const { isOver, setNodeRef } = useDroppable({ id: NEW_GROUP_ZONE_ID });
  return (
    <div
      ref={setNodeRef}
      data-testid="sidebar-new-group-zone"
      className={cn(
        "flex h-8 items-center gap-2 rounded-lg border border-dashed border-input px-2 text-sm text-sidebar-muted-foreground",
        isOver && "border-ring bg-primary/15 text-sidebar-foreground",
      )}
    >
      <HashIcon aria-hidden className="size-4 shrink-0" />
      <T>New tag</T>
    </div>
  );
}

function NewGroupButton({
  onStartNaming,
}: {
  readonly onStartNaming: (keys: readonly string[]) => void;
}): ReactElement {
  const handleClick = (): void => onStartNaming([]);
  return (
    <button
      type="button"
      data-sidebar-row="new-group"
      onClick={handleClick}
      className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <PlusIcon aria-hidden className="size-4 shrink-0" />
      <T>Add tag</T>
    </button>
  );
}
