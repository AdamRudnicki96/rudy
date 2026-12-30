import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  pickableProjectGroups,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import { asLaunchingThread } from "@t3tools/client-runtime/state/thread-inbox";
import { resolveListedAncestorThreadRef } from "@t3tools/client-runtime/state/threads";
import { useMatches } from "@tanstack/react-router";
import { type RefObject, useEffect } from "react";

import { useComposerDraftStore, usePromotingDraftThreadKeys } from "../../composerDraftStore";
import { useClientSettings } from "../../hooks/useSettings";
import { useShownThreadRouteTarget } from "../../hooks/useShownThreadRouteTarget";
import { useStableCallback } from "../../hooks/useStableCallback";
import { resolveSidebarProjectScope } from "../../sidebarProjectGrouping";
import {
  useAllEnvironmentProjectSnapshotsReady,
  useDelegatedUnderParent,
  useQuietThreadShells,
} from "../../state/entities";
import { environmentProjects } from "../../state/projects";
import { resolveActiveThreadRouteRef } from "../../threadRoutes";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useUiStateStore } from "../../uiStateStore";
import { draftRowKey, threadShellKey } from "./conversationList.logic";
import { isSidebarUtilityPage } from "./mainAppLocation";
import {
  resolveSidebarRouteReveal,
  type SidebarRouteReveal,
  useActiveRowReveal,
} from "./routeReveal";
import type { SidebarLookups } from "./useSidebarLookups";

function scrollSidebarToTop(content: HTMLElement | null): void {
  content?.closest("[data-slot=scroll-area-viewport]")?.scrollTo({ top: 0 });
}

export interface UseSidebarScopeArgs {
  readonly routeReveal: SidebarRouteReveal;
  readonly projectGroups: SidebarLookups["projectGroups"];
  readonly isSearching: boolean;
  readonly contentRef: RefObject<HTMLElement | null>;
}

/** The open conversation, the projects the panel shows, and the threads of every project. */
export function useSidebarScope({
  routeReveal,
  projectGroups,
  isSearching,
  contentRef,
}: UseSidebarScopeArgs) {
  const delegatedUnderParent = useDelegatedUnderParent();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const clearSelection = useThreadSelectionStore((store) => store.clearSelection);
  // A Settings or Usage modal keeps the thread behind it current.
  const routeTarget = useShownThreadRouteTarget().shownTarget;
  // Read matches, not location, so this agrees with the params routeTarget reads.
  const routeUtilityPathname = useMatches({
    select: (matches) =>
      matches.find((match) => isSidebarUtilityPage(match.pathname))?.pathname ?? null,
  });
  const routeDraftThread = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getDraftSession(routeTarget.draftId) : null,
  );
  const routeDraftRedirect = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getPromotedDraftRedirect(routeTarget.draftId) : null,
  );
  const persistedProjectScopeKeys = useUiStateStore((store) => store.sidebarProjectScopeKeys);
  const setPersistedProjectScopeKeys = useUiStateStore((store) => store.setSidebarProjectScopeKeys);
  const allProjectSnapshotsReady = useAllEnvironmentProjectSnapshotsReady();
  const allProjectConfigsReady = useAtomValue(environmentProjects.projectConfigsReadyAtom);
  const threads = useQuietThreadShells(isSearching);
  const promotingDraftThreadKeys = usePromotingDraftThreadKeys();

  const listedThreads =
    promotingDraftThreadKeys.length === 0
      ? threads
      : threads.map((thread) =>
          promotingDraftThreadKeys.includes(threadShellKey(thread))
            ? asLaunchingThread(thread)
            : thread,
        );
  const routeThreadRef = resolveActiveThreadRouteRef(
    routeTarget,
    routeDraftThread,
    routeDraftRedirect,
  );
  const routeThreadKey = routeThreadRef ? scopedThreadKey(routeThreadRef) : null;
  // A subagent's thread has no row of its own; the thread it works for is the open one.
  const routeRowThreadKey =
    routeThreadRef === null
      ? null
      : scopedThreadKey(resolveListedAncestorThreadRef(routeThreadRef, threads));
  const routeRowThread =
    routeRowThreadKey === null
      ? null
      : (listedThreads.find((candidate) => threadShellKey(candidate) === routeRowThreadKey) ??
        null);
  const routeDraftId = routeTarget?.kind === "draft" ? routeTarget.draftId : null;

  // A selection made under one scope can hold threads the next scope hides.
  // The viewport outlives the scope and does not anchor, so a new list starts at the top.
  const setProjectScopeKeys = useStableCallback((keys: readonly string[]): void => {
    clearSelection();
    setPersistedProjectScopeKeys(keys);
    scrollSidebarToTop(contentRef.current);
  });
  // A scope whose project is gone reads as all projects once every snapshot has
  // loaded. The stored keys are left alone, so the scope returns with its project.
  // An archived project's scope reads as all projects, matching the menu.
  const scopeGroups = pickableProjectGroups(projectGroups);
  const chosen = resolveSidebarProjectScope({
    groups: projectGroups,
    keys: persistedProjectScopeKeys,
    settings: projectGroupingSettings,
    canClearMissingScope: allProjectSnapshotsReady && allProjectConfigsReady,
  });
  // The open draft's first send names its thread in place; a finalized draft reached by
  // navigation resolves through its redirect instead, and still reveals.
  const isRouteKeyInPlace = routeDraftThread?.promotedTo != null;
  // An unsent draft or a utility page such as Pull Requests names no thread but is
  // still a route, so returning to the previous thread counts as a new route;
  // null is left for Settings' gap.
  const routeRevealKey =
    routeRowThreadKey ??
    (routeDraftId !== null
      ? draftRowKey(routeDraftId)
      : routeUtilityPathname === null
        ? null
        : `page:${routeUtilityPathname}`);

  // History, the palette and links can open a thread the scope hides or the list
  // scrolled away; a remount starts at the top, so each mount scrolls to the open
  // thread once. Render decides the widening, so the first frame of the new route
  // already lists the row; the active row's ref callback scrolls to it.
  const logicalProjectKeys = new Map(
    projectGroups.flatMap((project) =>
      project.memberProjectRefs.map(
        (ref) => [`${ref.environmentId}:${ref.projectId}`, project.projectKey] as const,
      ),
    ),
  );
  const { hiddenThread } = resolveSidebarRouteReveal({
    reveal: routeReveal,
    routeKey: routeRevealKey,
    routeKeyInPlace: isRouteKeyInPlace,
    isSearching,
    scopedProjectKeys: chosen.scopedProjectKeys,
    delegatedUnderParent,
    // An unsent draft's key names no thread, so it never scans the list.
    findThread: (key) =>
      key === routeRowThreadKey && routeRowThread !== null ? routeRowThread : undefined,
  });
  const widensScope = hiddenThread !== null;
  // The rail follows the open thread: a thread outside the chosen project opens its own project.
  const revealedProjectKey =
    widensScope && routeRowThread !== null
      ? logicalProjectKeys.get(`${routeRowThread.environmentId}:${routeRowThread.projectId}`)
      : undefined;
  const revealedScopeKeys = revealedProjectKey === undefined ? [] : [revealedProjectKey];
  const projectScopeKeys = widensScope ? revealedScopeKeys : chosen.projectScopeKeys;
  // The widened scope outlives the reveal, so it is written back to the persisted
  // scope. Route changes arrive from history, links and the palette, and only this
  // hook holds the project groups that decide a widening, so no single
  // navigation handler can make the write.
  const revealedScopeKey = widensScope ? (revealedProjectKey ?? "") : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes a route reveal's project scope back to the persisted sidebar scope and clears selection
  useEffect(() => {
    if (revealedScopeKey === null) {
      return;
    }
    clearSelection();
    setPersistedProjectScopeKeys(revealedScopeKey === "" ? [] : [revealedScopeKey]);
  }, [clearSelection, revealedScopeKey, setPersistedProjectScopeKeys]);
  const revealActiveRow = useActiveRowReveal(routeReveal, routeRevealKey, isRouteKeyInPlace);

  const scopedProjectGroups = widensScope
    ? scopeGroups.filter((project) => revealedScopeKeys.includes(project.projectKey))
    : chosen.projectGroups;
  const scopedProjectRefs = scopedProjectGroups.flatMap((project) => project.memberProjectRefs);
  return {
    routeTarget,
    routeThreadRef,
    routeThreadKey,
    routeRowThreadKey,
    routeRowThread,
    routeDraftId,
    threads,
    listedThreads,
    delegatedUnderParent,
    logicalProjectKeys,
    scopeGroups,
    projectScopeKeys,
    projectScopeKey: projectScopeKeys.length === 0 ? null : projectScopeKeys.join("\n"),
    setProjectScopeKeys,
    scrollToTop: useStableCallback((): void => scrollSidebarToTop(contentRef.current)),
    scopedProjectGroups,
    scopedProjectRefs,
    scopedProjectKeys:
      scopedProjectGroups.length === 0
        ? null
        : new Set(scopedProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`)),
    revealActiveRow,
  };
}

export type SidebarScope = ReturnType<typeof useSidebarScope>;
