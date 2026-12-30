import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { canLeadThreadList, searchThreadList } from "@t3tools/client-runtime/state/thread-list";
import {
  filterSearchableThreads,
  groupProjectIdsByEnvironment,
  leadFor,
  nextShownOrder,
  type ShownOrder,
  threadSearchMatchKey,
  threadSearchSubject,
} from "@t3tools/client-runtime/state/thread-search";
import { foldSearchQuery, rankMessageMatches } from "@t3tools/shared/paletteSearch";
import { type KeyboardEvent as ReactKeyboardEvent, useState } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";
import { useSearchQueryHistoryStore } from "../../searchQueryHistoryStore";
import { useConnectedEnvironmentIds } from "../../state/environments";
import { useThreadSearch } from "../../state/queries";
import { findForMessageMatch, openThreadFindOnQuery } from "../chat/threadFindStore";
import { threadShellKey } from "./conversationList.logic";
import type { SidebarLookups } from "./useSidebarLookups";
import type { SidebarNavigation } from "./useSidebarNavigation";
import type { SidebarScope } from "./useSidebarScope";

// The results are not virtualized, and a query can match the name of a project with many threads.
const TITLE_RESULTS_LIMIT = 50;

export interface UseSidebarThreadSearchArgs {
  /** What the search box holds; null while it does not search messages and titles. */
  readonly query: string | null;
  readonly onClear: () => void;
  readonly lookups: Pick<
    SidebarLookups,
    "environmentLabelById" | "projectByKey" | "projectDisplayNameByKey"
  >;
  readonly scope: Pick<
    SidebarScope,
    "scopedProjectGroups" | "scopedProjectRefs" | "routeRowThreadKey"
  >;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly navigation: SidebarNavigation;
}

export function useSidebarThreadSearch(args: UseSidebarThreadSearchArgs) {
  const { lookups, navigation, scope, threads } = args;
  const { environmentLabelById, projectByKey, projectDisplayNameByKey } = lookups;
  const query = args.query ?? "";
  const isSearching = query.trim() !== "";
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [scrollsToHighlight, setScrollsToHighlight] = useState(true);
  const [shownMessageOrder, setShownMessageOrder] = useState<ShownOrder | null>(null);
  const environmentLabels =
    environmentLabelById.size > 1
      ? Object.fromEntries(
          connectedEnvironmentIds.flatMap((environmentId) => {
            const label = environmentLabelById.get(environmentId);
            return label === undefined ? [] : [[environmentId, label]];
          }),
        )
      : undefined;
  const messageSearch = useThreadSearch(connectedEnvironmentIds, query, {
    ...(scope.scopedProjectGroups.length === 0
      ? {}
      : { projectIdsByEnvironment: groupProjectIdsByEnvironment(scope.scopedProjectRefs) }),
    ...(environmentLabels === undefined ? {} : { environmentLabels }),
  });

  // Ranked across environments as the palette ranks them, so one
  // environment's list does not sit above another's better matches; rows
  // lock in place once multi-environment responses settle or the user navigates.
  const candidates = isSearching ? filterSearchableThreads(threads) : threads;
  const projectTitleOf = (thread: EnvironmentThreadShell): string | null => {
    const project = projectByKey.get(`${thread.environmentId}:${thread.projectId}`);
    if (!project || project.isScratch) return null;
    return (
      projectDisplayNameByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? project.title
    );
  };
  const environmentLabelOf =
    environmentLabelById.size > 1
      ? (thread: EnvironmentThreadShell): string | null =>
          environmentLabelById.get(thread.environmentId) ?? null
      : undefined;
  const threadByMatchKey =
    messageSearch.matches.length === 0
      ? null
      : new Map(candidates.map((thread) => [matchKeyOf(thread), thread]));
  const searchSubjectOf = (key: string) => {
    const thread = threadByMatchKey?.get(key);
    return thread
      ? threadSearchSubject(thread, projectTitleOf(thread), environmentLabelOf?.(thread))
      : undefined;
  };
  // oxlint-disable-next-line react/purity -- Recency ranking samples the clock when the search matches change; the compiler recomputes it only then.
  const searchRankedAt = Date.now();
  const rankedMatches =
    threadByMatchKey === null
      ? []
      : rankMessageMatches(
          messageSearch.matches,
          (match) => searchSubjectOf(threadSearchMatchKey(match)),
          foldSearchQuery(query),
          searchRankedAt,
          // A list filter, as on mobile: a pick would move rows unexplained.
          { picks: false },
        );
  const matchByKey = new Map(
    rankedMatches.map((match) => [threadSearchMatchKey(match), match] as const),
  );
  const messageOrder = nextShownOrder(
    shownMessageOrder,
    messageSearch.query,
    [...matchByKey.keys()],
    Number.POSITIVE_INFINITY,
    {
      locked: highlightedKey !== null || messageSearch.isSettled,
      canLead: (key) =>
        canLeadThreadList({
          match: matchByKey.get(key),
          subject: searchSubjectOf(key),
          openThreadKey: scope.routeRowThreadKey,
          query: messageSearch.query,
          now: searchRankedAt,
        }),
    },
  );
  if (messageOrder !== shownMessageOrder) {
    setShownMessageOrder(messageOrder);
  }
  const leadKey = leadFor(messageOrder, query);
  const { results: threadResults, contentMatches } = searchThreadList(
    candidates,
    query,
    new Map(messageOrder.keys.map((key) => [key, { leads: key === leadKey }])),
    undefined,
    {
      projectTitleOf,
      ...(environmentLabelOf === undefined ? {} : { environmentLabelOf }),
      titleLimit: TITLE_RESULTS_LIMIT,
    },
  );
  const contentMatchKeys = new Set(contentMatches.map(matchKeyOf));
  // Only rows listed for their messages show one, and open find on it.
  const results = threadResults.map((thread) => ({
    thread,
    key: threadShellKey(thread),
    match: contentMatchKeys.has(matchKeyOf(thread))
      ? (matchByKey.get(matchKeyOf(thread)) ?? null)
      : null,
  }));

  // The highlight follows its thread, so rows that arrive late do not move
  // it under Enter; a new query starts at the top.
  const highlightedIndex =
    highlightedKey === null ? 0 : results.findIndex((result) => result.key === highlightedKey);
  const activeIndex = Math.max(0, highlightedIndex);
  if (highlightedIndex < 0 && !scrollsToHighlight) {
    setScrollsToHighlight(true);
  }
  const resetHighlight = (): void => {
    setScrollsToHighlight(true);
    setHighlightedKey(null);
  };
  const moveHighlight = (step: 1 | -1): void => {
    setScrollsToHighlight(true);
    setHighlightedKey(results[(activeIndex + step + results.length) % results.length]?.key ?? null);
  };
  const remember = (): void => useSearchQueryHistoryStore.getState().remember(query);
  const clear = (): void => {
    remember();
    resetHighlight();
    args.onClear();
  };
  const select = useStableCallback((index: number): void => {
    const result = results[index];
    if (result === undefined) {
      return;
    }
    remember();
    const ref = scopeThreadRef(result.thread.environmentId, result.thread.id);
    void navigation.openThread(ref);
    if (result.match !== null) {
      openThreadFindOnQuery(
        scopedThreadKey(ref),
        findForMessageMatch(result.match, messageSearch.query),
      );
    }
  });
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "Enter" && results.length === 0) {
      remember();
    }
    if (event.key === "Escape" && isSearching) {
      event.preventDefault();
      event.stopPropagation();
      clear();
      return;
    }
    if (results.length === 0) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveHighlight(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      select(activeIndex);
    }
  };

  return {
    isSearching,
    query,
    results,
    /** The query the matches were found for, which lags the typed one while a search runs. */
    matchQuery: messageSearch.query,
    isPending: messageSearch.isPending,
    hasFailed: messageSearch.failed,
    activeIndex,
    scrollsToHighlight,
    highlight: useStableCallback((index: number): void => {
      setScrollsToHighlight(false);
      setHighlightedKey(results[index]?.key ?? null);
    }),
    select,
    clear,
    resetHighlight,
    handleKeyDown,
  };
}

function matchKeyOf(thread: EnvironmentThreadShell): string {
  return threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id });
}

export type SidebarThreadSearch = ReturnType<typeof useSidebarThreadSearch>;
