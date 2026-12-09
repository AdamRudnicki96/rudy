import {
  type ProjectFolderDot,
  resolveProjectFolderDot,
} from "@t3tools/client-runtime/state/thread-list";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListRowStatusInput,
} from "@t3tools/client-runtime/state/thread-status";

export const HOME_RAIL_KEY = "home";

export type ProjectRailNeed = "approval" | "input" | "request" | "limited" | "failed" | "unread";

const NEED_RANK: Record<ProjectRailNeed, number> = {
  approval: 0,
  input: 1,
  request: 2,
  limited: 3,
  failed: 4,
  unread: 5,
};

export interface ProjectRailThread extends ThreadListRowStatusInput {
  readonly environmentId: string;
  readonly projectId: string;
  readonly updatedAt: string;
}

export interface ProjectRailThreadNeed<TThread> {
  readonly thread: TThread;
  readonly need: ProjectRailNeed;
}

export interface ProjectRailSummary<TThread> {
  readonly dot: ProjectFolderDot | null;
  /** Threads waiting on the user: approvals, questions, guest requests and usage limits. */
  readonly attentionCount: number;
  readonly needs: ReadonlyArray<ProjectRailThreadNeed<TThread>>;
}

export interface RailProjectGroup {
  readonly projectKey: string;
  readonly pinned: boolean;
  readonly archived: boolean;
  readonly isScratch?: boolean | undefined;
}

function resolveProjectRailNeed(thread: ThreadListRowStatusInput): ProjectRailNeed | null {
  const status = resolveThreadListRowStatus(thread);
  switch (status) {
    case "approval":
    case "input":
    case "request":
    case "limited":
    case "failed":
      return status;
    case "ready":
      return hasUnseenCompletion(thread) ? "unread" : null;
    default:
      return null;
  }
}

export function isAttentionNeed(need: ProjectRailNeed): boolean {
  return need !== "failed" && need !== "unread";
}

/** Summaries keyed by logical project key, for threads that are neither settled nor snoozed. */
export function summarizeProjectRail<TThread extends ProjectRailThread>(args: {
  readonly threads: ReadonlyArray<TThread>;
  readonly projectKeyOf: (thread: TThread) => string | undefined;
}): Map<string, ProjectRailSummary<TThread>> {
  const threadsByProject = new Map<string, TThread[]>();
  for (const thread of args.threads) {
    const projectKey = args.projectKeyOf(thread);
    if (projectKey === undefined) {
      continue;
    }
    const projectThreads = threadsByProject.get(projectKey);
    if (projectThreads === undefined) {
      threadsByProject.set(projectKey, [thread]);
    } else {
      projectThreads.push(thread);
    }
  }
  const summaries = new Map<string, ProjectRailSummary<TThread>>();
  for (const [projectKey, threads] of threadsByProject) {
    const needs = threads
      .flatMap((thread) => {
        const need = resolveProjectRailNeed(thread);
        return need === null ? [] : [{ thread, need }];
      })
      .toSorted(
        (left, right) =>
          NEED_RANK[left.need] - NEED_RANK[right.need] ||
          right.thread.updatedAt.localeCompare(left.thread.updatedAt),
      );
    summaries.set(projectKey, {
      dot: resolveProjectFolderDot(threads),
      attentionCount: needs.filter((entry) => isAttentionNeed(entry.need)).length,
      needs,
    });
  }
  return summaries;
}

/** Pinned projects in the user's rail order; projects missing from it follow in their given order. */
export function orderRailProjects<TGroup extends RailProjectGroup>(
  groups: ReadonlyArray<TGroup>,
  railOrder: ReadonlyArray<string>,
): TGroup[] {
  const rankByKey = new Map(railOrder.map((key, index) => [key, index] as const));
  return groups
    .filter((group) => group.pinned && !group.archived && group.isScratch !== true)
    .map((group, index) => ({
      group,
      rank: rankByKey.get(group.projectKey) ?? railOrder.length + index,
    }))
    .toSorted((left, right) => left.rank - right.rank)
    .map(({ group }) => group);
}

/** Moves `movedKey` to `targetKey`'s slot, writing the whole visible order so it stays stable. */
export function moveRailProject(
  orderedKeys: ReadonlyArray<string>,
  movedKey: string,
  targetKey: string,
): string[] {
  const fromIndex = orderedKeys.indexOf(movedKey);
  const toIndex = orderedKeys.indexOf(targetKey);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
    return [...orderedKeys];
  }
  const next = orderedKeys.filter((key) => key !== movedKey);
  next.splice(toIndex, 0, movedKey);
  return next;
}

/** The thread to reopen when switching to a project: the one visited last. */
export function resolveProjectReturnThread<
  TThread extends { readonly lastVisitedAt?: string | null | undefined },
>(threads: ReadonlyArray<TThread>): TThread | null {
  let best: TThread | null = null;
  for (const thread of threads) {
    if (!thread.lastVisitedAt) {
      continue;
    }
    if (best === null || thread.lastVisitedAt > (best.lastVisitedAt ?? "")) {
      best = thread;
    }
  }
  return best ?? threads[0] ?? null;
}
