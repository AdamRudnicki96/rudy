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

export type ProjectRailAttentionNeed = "approval" | "input" | "request" | "limited";
export type ProjectRailNeed = ProjectRailAttentionNeed | "failed" | "unread";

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

export interface ProjectRailAttention {
  readonly need: ProjectRailAttentionNeed;
  readonly count: number;
}

export interface ProjectRailSummary<TThread> {
  readonly dot: ProjectFolderDot | null;
  /** Threads waiting on the user: approvals, questions, guest requests and usage limits. */
  readonly attentionCount: number;
  /** Attention counts per kind, most urgent first. */
  readonly attention: ReadonlyArray<ProjectRailAttention>;
  readonly needs: ReadonlyArray<ProjectRailThreadNeed<TThread>>;
}

export interface RailProjectGroup {
  readonly projectKey: string;
  readonly pinned: boolean;
  readonly archived: boolean;
  readonly isScratch?: boolean | undefined;
  readonly memberProjects: ReadonlyArray<{ readonly pinnedAt?: string | null | undefined }>;
}

function firstPinnedAt(group: RailProjectGroup): string {
  let first: string | null = null;
  for (const member of group.memberProjects) {
    if (member.pinnedAt != null && (first === null || member.pinnedAt < first)) {
      first = member.pinnedAt;
    }
  }
  return first ?? "";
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

function isAttentionNeed(need: ProjectRailNeed): need is ProjectRailAttentionNeed {
  return need !== "failed" && need !== "unread";
}

function countAttention(
  needs: ReadonlyArray<{ readonly need: ProjectRailNeed }>,
): ProjectRailAttention[] {
  const attention: ProjectRailAttention[] = [];
  for (const { need } of needs) {
    if (!isAttentionNeed(need)) {
      continue;
    }
    const last = attention.at(-1);
    if (last?.need === need) {
      attention[attention.length - 1] = { need, count: last.count + 1 };
    } else {
      attention.push({ need, count: 1 });
    }
  }
  return attention;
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
    const attention = countAttention(needs);
    summaries.set(projectKey, {
      dot: resolveProjectFolderDot(threads),
      attentionCount: attention.reduce((total, entry) => total + entry.count, 0),
      attention,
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
  const pinned = groups.filter(
    (group) => group.pinned && !group.archived && group.isScratch !== true,
  );
  const placed = pinned
    .filter((group) => rankByKey.has(group.projectKey))
    .toSorted(
      (left, right) =>
        (rankByKey.get(left.projectKey) ?? 0) - (rankByKey.get(right.projectKey) ?? 0),
    );
  const newlyPinned = pinned
    .filter((group) => !rankByKey.has(group.projectKey))
    .toSorted((left, right) => firstPinnedAt(left).localeCompare(firstPinnedAt(right)));
  return [...placed, ...newlyPinned];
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

/** The thread to reopen when switching to a project: the one open there last, while it is still listed. */
export function resolveProjectReturnThread<TThread>(
  threads: ReadonlyArray<TThread>,
  lastThreadKey: string | undefined,
  keyOf: (thread: TThread) => string,
): TThread | null {
  return threads.find((thread) => keyOf(thread) === lastThreadKey) ?? threads[0] ?? null;
}
