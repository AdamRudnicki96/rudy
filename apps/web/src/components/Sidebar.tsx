import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { T, useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useRef, useState } from "react";

import { isElectron } from "../env";
import { useMarkThreadVisited } from "../hooks/useThreadActions";
import { useClientSettings } from "../hooks/useSettings";
import { useStableCallback } from "../hooks/useStableCallback";
import { shortcutLabelForCommand } from "../keybindings";
import { discardComposerDraft } from "../lib/discardComposerDraft";
import { restoreFocusOnThreadReenter } from "../lib/terminalFocus";
import { cn, isMacPlatform } from "../lib/utils";
import { useConversationGroupNames } from "../state/conversationGroups";
import { primaryServerKeybindingsAtom } from "../state/server";
import { useEnvironmentsWithScope } from "../state/session";
import { useThreadSelectionStore } from "../threadSelectionStore";
import { isSidebarNestedLinkClick, isTrailingDoubleClick } from "./Sidebar.logic";
import type { ConversationDraftRowActions } from "./sidebar/ConversationDraftRow";
import type { ConversationGroupActions } from "./sidebar/ConversationGroupHeader";
import { ConversationList } from "./sidebar/ConversationList";
import {
  type ConversationShelf,
  draftRowKey,
  parseGroupQuery,
  threadShellKey,
} from "./sidebar/conversationList.logic";
import type { ConversationRowActions } from "./sidebar/ConversationRow";
import {
  ConversationSearchResults,
  type ConversationSearchResultActions,
} from "./sidebar/ConversationSearchResults";
import { ConversationStrip } from "./sidebar/ConversationStrip";
import { ConversationToolbar } from "./sidebar/ConversationToolbar";
import { ProjectRail } from "./sidebar/ProjectRail";
import type { SidebarRouteReveal } from "./sidebar/routeReveal";
import { SidebarChromeFooter, SidebarChromeHeader } from "./sidebar/SidebarChrome";
import { SidebarFolderDrop } from "./sidebar/SidebarFolderDrop";
import { SidebarProjectPicker } from "./sidebar/SidebarProjectPicker";
import { useConversationDrag } from "./sidebar/useConversationDrag";
import { useConversationGrouping } from "./sidebar/useConversationGrouping";
import { useConversationList } from "./sidebar/useConversationList";
import { useConversationMoves } from "./sidebar/useConversationMoves";
import { useConversationPreferences } from "./sidebar/useConversationPreferences";
import { useConversationSweep } from "./sidebar/useConversationSweep";
import { useSidebarContextMenus } from "./sidebar/useSidebarContextMenus";
import { useSidebarDrafts } from "./sidebar/useSidebarDrafts";
import { useSidebarLookups } from "./sidebar/useSidebarLookups";
import { useSidebarNavigation } from "./sidebar/useSidebarNavigation";
import { useSidebarNewThread } from "./sidebar/useSidebarNewThread";
import { useSidebarProjects } from "./sidebar/useSidebarProjects";
import { useSidebarRail } from "./sidebar/useSidebarRail";
import { useSidebarScope } from "./sidebar/useSidebarScope";
import { useSidebarShortcuts } from "./sidebar/useSidebarShortcuts";
import { useDepartingThread, useSidebarThreadActions } from "./sidebar/useSidebarThreadActions";
import { useSidebarThreads } from "./sidebar/useSidebarThreads";
import { useSidebarThreadSearch } from "./sidebar/useSidebarThreadSearch";
import { SidebarContent, SidebarGroup, useSidebarMobile } from "./ui/sidebar";

export interface SidebarProps {
  readonly routeReveal: SidebarRouteReveal;
}

export default function Sidebar({ routeReveal }: SidebarProps): ReactElement {
  const {
    actions,
    canEditGroups,
    changeSearchText,
    clearFilters,
    contentRef,
    draftActions,
    drafts,
    drag,
    groupActions,
    groupEnvironments,
    groupNameOf,
    grouping,
    handleSearchKeyDown,
    isEmpty,
    jumpLabels,
    keybindings,
    list,
    listRef,
    lookups,
    newThread,
    openKey,
    preferences,
    projects,
    rail,
    rowActions,
    scope,
    search,
    searchActions,
    searchInputRef,
    searchResultsRef,
    searchText,
    showAllProjects,
    statusOf,
    sweep,
    threads,
    timestampFormat,
    toggleShelf,
  } = useSidebarPanel(routeReveal);
  const shortcutLabel = shortcutLabelForCommand(keybindings, "chat.new");
  const inProjectShortcutLabel = shortcutLabelForCommand(keybindings, "chat.newLocal");

  return (
    <SidebarFolderDrop>
      <div className="md:hidden">
        <SidebarChromeHeader isElectron={isElectron} />
      </div>
      <div className="flex min-h-0 flex-1">
        <ProjectRail
          {...rail.props}
          projectPicker={
            lookups.projectGroups.length > 0 && (
              <SidebarProjectPicker
                lookups={lookups}
                scope={scope}
                projects={projects}
                keybindings={keybindings}
                onOpenProject={rail.openProject}
              />
            )
          }
        />
        <div className="flex min-w-0 flex-1 flex-col md:me-(--island-gap) md:overflow-hidden md:rounded-(--island-radius) md:bg-sidebar md:island-ring">
          <SidebarContent
            ref={contentRef}
            className={cn(
              "min-h-full",
              // A page can add rows to tags above the ones in view.
              preferences.filter.shelf === "settled" && "[overflow-anchor:auto]",
            )}
            fixedHeader={
              <div className="border-b border-sidebar-border">
                <SidebarGroup className="z-[1]">
                  <div className="flex flex-col gap-1.5">
                    <ConversationStrip
                      counts={list.view.counts}
                      snoozedCount={threads.snoozed.count}
                      filter={preferences.filter}
                      onToggleState={preferences.toggleState}
                      onTogglePullRequests={preferences.togglePullRequests}
                      onToggleShelf={toggleShelf}
                    />
                    <ConversationToolbar
                      searchInputRef={searchInputRef}
                      search={{
                        query: searchText,
                        isShowingResults: search.isSearching,
                        resultCount: search.results.length,
                        activeIndex: search.activeIndex,
                        onQueryChange: changeSearchText,
                        onKeyDown: handleSearchKeyDown,
                        onClear: search.clear,
                      }}
                      newThread={{
                        disabled: lookups.projects.length === 0,
                        shortcutLabel:
                          shortcutLabel ??
                          (newThread.startsInCurrentProject ? inProjectShortcutLabel : undefined),
                        inProjectShortcutLabel,
                        showsInProjectHint: !newThread.startsInCurrentProject,
                        onClick: newThread.handleClick,
                      }}
                    />
                  </div>
                </SidebarGroup>
              </div>
            }
          >
            <SidebarGroup className="mt-1.5 flex-1" role="presentation">
              {search.isSearching ? (
                <ConversationSearchResults
                  listRef={searchResultsRef}
                  search={search}
                  dragContext={drag.contextProps}
                  activeThreadKey={scope.routeRowThreadKey}
                  settledKeys={threads.settledKeys}
                  showsProject={scope.projectScopeKeys.length !== 1}
                  statusOf={statusOf}
                  surroundingsOf={lookups.surroundingsOf}
                  groupNameOf={groupNameOf}
                  actions={searchActions}
                />
              ) : (
                <>
                  {isEmpty && (
                    <SidebarEmptyState
                      hasProjects={lookups.projects.length > 0}
                      scopedProjectNames={scope.scopedProjectGroups.map(
                        (project) => project.displayName,
                      )}
                      hasParked={threads.settled.count > 0 || threads.snoozed.count > 0}
                      onAddProject={projects.addProject}
                      onShowAll={showAllProjects}
                    />
                  )}
                  <ConversationList
                    listRef={listRef}
                    view={list.view}
                    itemByKey={list.itemByKey}
                    threads={threads}
                    drafts={drafts}
                    isShowingSettled={preferences.filter.shelf === "settled"}
                    openKey={openKey}
                    revealActiveRow={scope.revealActiveRow}
                    jumpLabels={jumpLabels}
                    showsProject={scope.projectScopeKeys.length !== 1}
                    timestampFormat={timestampFormat}
                    readyEnvironments={lookups.serverConfigs}
                    groupEnvironments={groupEnvironments}
                    canEditGroups={canEditGroups}
                    canAddGroup={scope.projectScopeKeys.length === 1}
                    surroundingsOf={lookups.surroundingsOf}
                    renamingKey={actions.renamingKey}
                    renamingTitle={actions.renamingTitle}
                    naming={grouping.naming}
                    drag={drag}
                    sweep={sweep}
                    rowActions={rowActions}
                    draftActions={draftActions}
                    groupActions={groupActions}
                    onStartNaming={grouping.startNew}
                    onCommitNaming={grouping.commitNew}
                    onClearFilter={clearFilters}
                  />
                </>
              )}
            </SidebarGroup>
          </SidebarContent>
          <SidebarChromeFooter isElectron={isElectron} />
        </div>
      </div>
    </SidebarFolderDrop>
  );
}

/** Holds no translations, so the compiler memoizes it in development and tests as well. */
function useSidebarPanel(routeReveal: SidebarRouteReveal) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const searchResultsRef = useRef<HTMLUListElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchText, setSearchText] = useState("");
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const acknowledgeWoke = useMarkThreadVisited();
  const toggleSelection = useThreadSelectionStore((store) => store.toggleThread);
  const rangeSelectTo = useThreadSelectionStore((store) => store.rangeSelectTo);
  const groupNameOf = useConversationGroupNames();
  const navigation = useSidebarNavigation();
  const { isMobile } = useSidebarMobile();
  const lookups = useSidebarLookups();
  const preferences = useConversationPreferences();
  const groupQuery = parseGroupQuery(searchText);
  const threadQuery = groupQuery === null && searchText.trim() !== "" ? searchText : null;
  const scope = useSidebarScope({
    routeReveal,
    projectGroups: lookups.projectGroups,
    isSearching: threadQuery !== null,
    contentRef,
  });
  const { projectScopeKeys, routeDraftId, routeRowThread, routeRowThreadKey, routeThreadKey } =
    scope;
  const groupScope = projectScopeKeys.length === 0 ? null : new Set(projectScopeKeys);
  const departing = useDepartingThread(routeThreadKey);
  const threads = useSidebarThreads({
    projectScopeKey: scope.projectScopeKey,
    scopedProjectKeys: scope.scopedProjectKeys,
    serverConfigs: lookups.serverConfigs,
    threads: scope.listedThreads,
    delegatedUnderParent: scope.delegatedUnderParent,
    routeThreadKey: routeRowThreadKey,
    departingThreadKey: departing.key,
    shelf: preferences.filter.shelf,
  });
  const drafts = useSidebarDrafts(scope.scopedProjectKeys, routeDraftId);
  const moves = useConversationMoves();
  const list = useConversationList({
    threads: {
      list: threads.listThreads,
      snoozed: threads.snoozed.threads,
      settled: threads.settled.threads,
    },
    drafts: drafts.drafts,
    openThread: routeRowThread,
    openDraftId: routeDraftId,
    now: threads.now,
    moves,
    groupScope,
    filter: preferences.filter,
    groupQuery,
    collapsedGroups: preferences.collapsedGroups,
    newGroups: preferences.newGroups,
    onGroupsUsed: preferences.dropNewGroups,
  });

  const { orderedKeys } = list.view;
  const orderedThreadKeys = orderedKeys.filter((key) => threads.threadByKey.has(key));
  const openKey = routeDraftId !== null ? draftRowKey(routeDraftId) : routeRowThreadKey;
  const hasStripFilter = preferences.filter.states.size > 0 || preferences.filter.pullRequestsReady;
  const listedKeys = new Set(orderedKeys);
  const search = useSidebarThreadSearch({
    query: threadQuery,
    onClear: () => setSearchText(""),
    lookups,
    scope,
    // The strip's filters narrow the results too.
    threads:
      hasStripFilter && threadQuery !== null
        ? threads.listThreads.filter((thread) => listedKeys.has(threadShellKey(thread)))
        : threads.searchableThreads,
    navigation,
  });
  const actions = useSidebarThreadActions({
    navigation,
    departing,
    routeThreadKey,
    routeRowThreadKey,
    orderedKeys,
    threadByKey: threads.threadByKey,
    settledKeys: threads.settledKeys,
    snoozedKeys: threads.snoozedKeys,
  });
  const grouping = useConversationGrouping({
    list,
    moves,
    preferences,
    groupScope,
    scopedProjectRefs: scope.scopedProjectRefs,
    threads: scope.threads,
    serverConfigs: lookups.serverConfigs,
    reorderPins: actions.reorderPins,
  });
  const projects = useSidebarProjects(navigation);
  const rail = useSidebarRail({
    scope,
    navigation,
    projects,
    keybindings,
  });
  const clearFilters = useStableCallback((): void => {
    preferences.clearFilter();
    setSearchText("");
  });
  const newThread = useSidebarNewThread({
    scope,
    projectGroupCount: lookups.projectGroups.length,
    projects,
    navigation,
    startScratchThread: rail.startScratchThread,
    threads: threads.visibleThreads,
    onStart: (group) => {
      clearFilters();
      if (group !== null) {
        preferences.expandGroup(group);
      }
    },
  });
  const menus = useSidebarContextMenus({
    navigation,
    lookups,
    actions,
    keybindings,
    timestampFormat,
    routeThreadKey,
    threadByKey: threads.threadByKey,
    searchableThreads: threads.searchableThreads,
    settledKeys: threads.settledKeys,
    snoozedKeys: threads.snoozedKeys,
    openProjectSettings: projects.openSettings,
    items: list.items,
    groupActions: {
      onStartConversation: newThread.startInGroup,
      onStartRename: grouping.startRename,
      onRemove: grouping.remove,
    },
  });
  const drag = useConversationDrag({
    listRef,
    searchResultsRef,
    itemByKey: list.itemByKey,
    titleOf: (key) =>
      threads.threadByKey.get(key)?.title ??
      threads.searchableThreads.find((thread) => threadShellKey(thread) === key)?.title ??
      listRef.current?.querySelector(
        `[data-sidebar-row="${CSS.escape(key)}"] [data-conversation-title]`,
      )?.textContent ??
      "",
    onDropInGroup: grouping.moveToGroup,
    onDropInNewGroup: grouping.startNew,
    onDropOnPin: grouping.reorderPin,
    onDropGroup: grouping.reorderGroup,
  });
  const { sweep, start: startSweep } = useConversationSweep({
    listRef,
    drag,
    actions,
    orderedKeys: orderedThreadKeys,
    threadByKey: threads.threadByKey,
    settledKeys: threads.settledKeys,
    snoozedKeys: threads.snoozedKeys,
    readyEnvironments: lookups.serverConfigs,
  });
  const jumpLabels = useSidebarShortcuts({
    keybindings,
    navigation,
    routeThreadRef: scope.routeThreadRef,
    openRowKey: openKey,
    orderedKeys,
    drafts: drafts.drafts,
    openProjectByIndex: rail.openProjectByIndex,
  });
  const groupEnvironmentIds = [...lookups.serverConfigs].flatMap(([environmentId, config]) =>
    config.environment.capabilities.threadGroups === true ? [{ environmentId }] : [],
  );
  const groupEnvironments = new Set(groupEnvironmentIds.map(({ environmentId }) => environmentId));
  const canEditGroups =
    useEnvironmentsWithScope(groupEnvironmentIds, AuthOrchestrationOperateScope).size > 0;

  const handleRowClick = useStableCallback<Parameters<ConversationRowActions["onClick"]>, void>(
    (event, threadRef) => {
      if (isSidebarNestedLinkClick(event.target)) {
        return;
      }
      const threadKey = scopedThreadKey(threadRef);
      const openThreadKey =
        routeRowThreadKey !== null && orderedThreadKeys.includes(routeRowThreadKey)
          ? routeRowThreadKey
          : null;
      if (isMacPlatform(navigator.platform) ? event.metaKey : event.ctrlKey) {
        event.preventDefault();
        toggleSelection(threadKey, openThreadKey);
        return;
      }
      if (event.shiftKey) {
        event.preventDefault();
        rangeSelectTo(threadKey, orderedThreadKeys, openThreadKey);
        return;
      }
      // macOS keeps counting quick clicks across rows, so only the open row's trailing click is a double-click.
      if (isTrailingDoubleClick(event.detail) && routeThreadKey === threadKey) {
        return;
      }
      void navigation.openThread(threadRef);
      if (routeThreadKey !== threadKey) {
        return;
      }
      // Staying on the same route skips the usual thread-entry focus effect.
      const doc = event.currentTarget.ownerDocument;
      if (event.detail === 1 && !isMobile && !window.matchMedia("(pointer: coarse)").matches) {
        restoreFocusOnThreadReenter(threadRef, doc);
      }
      if (actions.renamingKey === threadKey) {
        return;
      }
      // Focus left the row, so its own F2 rename cannot see the key; honour F2 as the next key.
      const disarm = () => {
        doc.removeEventListener("keydown", onNextKey, true);
        doc.removeEventListener("pointerdown", disarm, true);
      };
      const onNextKey = (keyEvent: KeyboardEvent) => {
        disarm();
        const thread = threads.threadByKey.get(threadKey);
        if (keyEvent.key !== "F2" || keyEvent.defaultPrevented || !thread) {
          return;
        }
        // Focus may be back in a terminal, which must not also send F2 to its program.
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        actions.startRename(threadRef, thread.title);
      };
      doc.addEventListener("keydown", onNextKey, true);
      doc.addEventListener("pointerdown", disarm, true);
    },
  );
  const rowActions: ConversationRowActions = {
    onClick: handleRowClick,
    onActivate: navigation.openThread,
    onContextMenu: menus.showThreadMenu,
    onStartRename: actions.startRename,
    onRenameTitleChange: actions.changeRenameTitle,
    onCommitRename: actions.commitRename,
    onCancelRename: actions.cancelRename,
    onChooseGroup: grouping.chooseThreadGroup,
    onSettle: actions.settle,
    onUnsettle: actions.unsettle,
    onSnooze: actions.snooze,
    onUnsnooze: actions.unsnooze,
    onAcknowledgeWoke: acknowledgeWoke,
    onSweepStart: startSweep,
    onFileDrop: navigation.openThreadWithFiles,
  };
  const draftActions: ConversationDraftRowActions = {
    onOpen: navigation.openDraft,
    onDiscard: discardComposerDraft,
    onChooseGroup: grouping.chooseDraftGroup,
    onContextMenu: menus.showDraftMenu,
  };
  const groupActions: ConversationGroupActions = {
    onToggle: preferences.toggleGroup,
    onStartConversation: newThread.startInGroup,
    onRename: grouping.rename,
    onCancelRename: grouping.cancelNaming,
    onContextMenu: menus.showGroupMenu,
  };
  const searchActions: ConversationSearchResultActions = {
    onHighlight: search.highlight,
    onSelect: search.select,
    onContextMenu: menus.showSearchResultMenu,
    onFileDrop: navigation.openThreadWithFiles,
  };

  return {
    contentRef,
    listRef,
    searchResultsRef,
    searchInputRef,
    searchText,
    changeSearchText: (value: string): void => {
      setSearchText(value);
      // Bulk actions must not reach selected rows the query hides.
      useThreadSelectionStore.getState().clearSelection();
      search.resetHighlight();
    },
    handleSearchKeyDown: (event: Parameters<typeof search.handleKeyDown>[0]): void => {
      if (groupQuery !== null && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSearchText("");
        return;
      }
      search.handleKeyDown(event);
    },
    keybindings,
    timestampFormat,
    groupNameOf,
    lookups,
    preferences,
    scope,
    threads,
    drafts,
    list,
    openKey,
    search,
    actions,
    grouping,
    projects,
    rail,
    newThread,
    drag,
    sweep,
    jumpLabels,
    groupEnvironments,
    canEditGroups,
    clearFilters,
    statusOf: (key: string) => {
      const item = list.itemByKey.get(key);
      return item?.place === "list" ? item.status : null;
    },
    toggleShelf: (shelf: ConversationShelf): void => {
      preferences.toggleShelf(shelf);
      scope.scrollToTop();
    },
    showAllProjects: useStableCallback((): void => scope.setProjectScopeKeys([])),
    rowActions,
    draftActions,
    groupActions,
    searchActions,
    isEmpty: !list.view.isFiltering && list.items.length === 0,
  };
}

interface SidebarEmptyStateProps {
  readonly hasProjects: boolean;
  readonly scopedProjectNames: readonly string[];
  readonly hasParked: boolean;
  readonly onAddProject: () => void;
  readonly onShowAll: () => void;
}

function SidebarEmptyState({
  hasProjects,
  scopedProjectNames,
  hasParked,
  onAddProject,
  onShowAll,
}: SidebarEmptyStateProps): ReactElement {
  const gt = useGT();
  const [project, ...otherProjects] = scopedProjectNames;
  const hasSeveral = otherProjects.length > 0;
  return (
    <div className="flex flex-col items-center gap-2 px-2 py-6 text-center text-xs text-subtle-foreground">
      {!hasProjects ? (
        <>
          <span>
            <T>No projects yet</T>
          </span>
          <EmptyStateButton onClick={onAddProject}>
            <PlusIcon aria-hidden className="-mx-0.5 size-3" />
            <T>Add project</T>
          </EmptyStateButton>
        </>
      ) : project !== undefined ? (
        <>
          <span>
            {hasParked
              ? hasSeveral
                ? gt`No active threads in these projects`
                : gt`No active threads in ${{ project }}`
              : hasSeveral
                ? gt`No threads in these projects yet`
                : gt`No threads in ${{ project }} yet`}
          </span>
          <EmptyStateButton onClick={onShowAll}>
            <T>Show all projects</T>
          </EmptyStateButton>
        </>
      ) : hasParked ? (
        <T>No active threads</T>
      ) : (
        <T>No threads yet</T>
      )}
    </div>
  );
}

function EmptyStateButton({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {children}
    </button>
  );
}
