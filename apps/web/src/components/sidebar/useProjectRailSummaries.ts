import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { partitionThreadList } from "@t3tools/client-runtime/state/thread-list";

import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import type { ProjectRailSummaries } from "./ProjectRail";
import { summarizeProjectRail } from "./projectRail.logic";

export interface UseProjectRailSummariesArgs {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly environmentLookup: Parameters<typeof partitionThreadList>[0]["snoozeEnvironmentIds"];
  readonly logicalProjectKeys: ReadonlyMap<string, string>;
}

export interface UseProjectRailSummariesResponse {
  readonly summaries: ProjectRailSummaries;
  /** Open threads by logical project key, for reopening the last one on a switch. */
  readonly openThreadsByProject: ReadonlyMap<string, ReadonlyArray<EnvironmentThreadShell>>;
}

export function useProjectRailSummaries(
  args: UseProjectRailSummariesArgs,
): UseProjectRailSummariesResponse {
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);

  const partition = partitionThreadList({
    threads: args.threads,
    // oxlint-disable-next-line react/purity -- snooze and settle wake times compare against the clock whenever the threads change
    now: new Date().toISOString(),
    delegatedUnderParent: args.delegatedUnderParent,
    snoozeEnvironmentIds: args.environmentLookup,
    settlementEnvironmentIds: args.environmentLookup,
  });
  const openThreads = [
    ...partition.pinnedThreads,
    ...partition.activeThreads,
    ...partition.workingThreads,
  ].map((thread): EnvironmentThreadShell => ({
    ...thread,
    lastVisitedAt:
      resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
      ) ?? null,
  }));
  const projectKeyOf = (thread: EnvironmentThreadShell): string | undefined =>
    args.logicalProjectKeys.get(`${thread.environmentId}:${thread.projectId}`);
  const openThreadsByProject = new Map<string, EnvironmentThreadShell[]>();
  for (const thread of openThreads) {
    const projectKey = projectKeyOf(thread);
    if (projectKey === undefined) {
      continue;
    }
    const projectThreads = openThreadsByProject.get(projectKey);
    if (projectThreads === undefined) {
      openThreadsByProject.set(projectKey, [thread]);
    } else {
      projectThreads.push(thread);
    }
  }

  return {
    summaries: summarizeProjectRail({ threads: openThreads, projectKeyOf }),
    openThreadsByProject,
  };
}
