import type { EnvironmentServerConfig } from "@t3tools/client-runtime/connection";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  deriveThreadListShelves,
  partitionThreadList,
  resolveOlderSettledScopes,
  THREAD_LIST_SETTLED_INITIAL_COUNT,
  THREAD_LIST_SETTLED_PAGE_COUNT,
} from "@t3tools/client-runtime/state/thread-list";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../../state/olderSettledShelf";
import { useSnoozeWakeClock } from "../Sidebar.logic";
import { type ConversationShelf, threadShellKey } from "./conversationList.logic";

const NO_THREADS: readonly EnvironmentThreadShell[] = [];

export interface UseSidebarThreadsArgs {
  readonly projectScopeKey: string | null;
  readonly scopedProjectKeys: ReadonlySet<string> | null;
  readonly serverConfigs: ReadonlyMap<EnvironmentId, EnvironmentServerConfig>;
  readonly threads: readonly EnvironmentThreadShell[];
  /** Tasks linked environments run for a listed thread; they show under it. */
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly routeThreadKey: string | null;
  /** The open thread while it is being parked, so it does not keep a row until the next opens. */
  readonly departingThreadKey: string | null;
  /** The parked threads to list; the other ones only while open. */
  readonly shelf: ConversationShelf | null;
}

interface PartitionArgs extends Pick<
  UseSidebarThreadsArgs,
  "delegatedUnderParent" | "scopedProjectKeys" | "serverConfigs" | "threads"
> {
  // Snooze wakes and the queued-turn grace depend on the clock, so a new minute or a due wake
  // has to partition again.
  readonly clockKey: string;
}

function partitionSidebarThreads(args: PartitionArgs) {
  const now = new Date().toISOString();
  const partition = partitionThreadList({
    threads: args.threads,
    now,
    scopedProjectKeys: args.scopedProjectKeys,
    delegatedUnderParent: args.delegatedUnderParent,
  });
  return { ...partition, now };
}

// Its own hook, so the compiler caches the partition apart from the rest of the sidebar.
export function useSidebarThreads(args: UseSidebarThreadsArgs) {
  const { projectScopeKey, routeThreadKey, scopedProjectKeys, serverConfigs, shelf, threads } =
    args;
  const nowMinute = useNowMinute();
  // The minute clock alone would delay second-precise snooze wakes by up to a minute.
  const snoozeWakeClock = useSnoozeWakeClock(threads);
  const [settledTail, setSettledTail] = useState({
    scopeKey: projectScopeKey,
    count: THREAD_LIST_SETTLED_INITIAL_COUNT,
  });
  // Each visit starts with the newest again, so a long tail does not stay mounted.
  const isSettledTailStale =
    settledTail.scopeKey !== projectScopeKey ||
    (shelf !== "settled" && settledTail.count !== THREAD_LIST_SETTLED_INITIAL_COUNT);
  if (isSettledTailStale) {
    setSettledTail({ scopeKey: projectScopeKey, count: THREAD_LIST_SETTLED_INITIAL_COUNT });
  }
  const settledVisibleCount = isSettledTailStale
    ? THREAD_LIST_SETTLED_INITIAL_COUNT
    : settledTail.count;

  const partition = partitionSidebarThreads({
    threads,
    scopedProjectKeys,
    delegatedUnderParent: args.delegatedUnderParent,
    serverConfigs,
    clockKey: `${nowMinute}:${snoozeWakeClock}`,
  });
  const { activeThreads, pinnedThreads, settledThreads, snoozedThreads, visibleThreads } =
    partition;
  const olderSettledShelf = useOlderSettledShelf({
    scopes: resolveOlderSettledScopes({
      environmentIds: [...serverConfigs.keys()],
      scopedProjectKeys,
    }),
    expanded: shelf === "settled",
    visibleCount: settledVisibleCount,
  });
  const shelves = deriveThreadListShelves({
    workingThreads: NO_THREADS,
    snoozedThreads,
    settledThreads,
    workingShelfExpanded: false,
    snoozedShelfExpanded: shelf === "snoozed",
    settledShelfExpanded: shelf === "settled",
    workingRouteThreadKey: null,
    parkedRouteThreadKey: routeThreadKey === args.departingThreadKey ? null : routeThreadKey,
    settledLimit: settledVisibleCount,
    isListedSettled: olderSettledShelf.isListed,
    unloadedSettledCount: olderSettledShelf.unloadedCount(visibleThreads),
  });
  const olderSettledFailed = useOlderSettledShelfGrowth(
    olderSettledShelf,
    shelves.listedSettledThreads,
  );

  const listThreads = [...pinnedThreads, ...activeThreads];
  return {
    now: partition.now,
    visibleThreads,
    listThreads,
    searchableThreads:
      shelf === "snoozed"
        ? snoozedThreads
        : shelf === "settled"
          ? settledThreads
          : [...listThreads, ...snoozedThreads, ...settledThreads],
    snoozed: {
      count: snoozedThreads.length,
      threads: shelves.visibleSnoozedThreads,
    },
    settled: {
      count: shelves.settledCount,
      threads: shelves.renderedSettledThreads,
      hiddenCount: shelves.hiddenSettledCount,
      isLoadingMore: olderSettledShelf.loading,
      hasFailedToLoad: olderSettledShelf.failed,
      showMore: () => {
        if (olderSettledShelf.loading) {
          return;
        }
        olderSettledShelf.retry();
        // A failed page was already counted when it was first asked for.
        if (!olderSettledFailed) {
          setSettledTail((current) => ({
            scopeKey: current.scopeKey,
            count: current.count + THREAD_LIST_SETTLED_PAGE_COUNT,
          }));
        }
      },
    },
    threadByKey: new Map(
      [...listThreads, ...shelves.visibleSnoozedThreads, ...shelves.renderedSettledThreads].map(
        (thread) => [threadShellKey(thread), thread],
      ),
    ),
    settledKeys: new Set(settledThreads.map(threadShellKey)),
    snoozedKeys: new Set(snoozedThreads.map(threadShellKey)),
  };
}

export type SidebarThreads = ReturnType<typeof useSidebarThreads>;
