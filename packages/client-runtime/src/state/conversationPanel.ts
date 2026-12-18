import type { ThreadPullRequestSnapshot } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import { resolveThreadPullRequestChains } from "../threadPullRequests.ts";
import { resolveThreadWorkingStartedAt, type EnvironmentThreadShell } from "./models.ts";
import { isThreadWokeUnseen } from "./threadSettled.ts";
import {
  resolveThreadActivityTimestamp,
  sortPinnedThreadsByOrderKey,
  toSortableTimestamp,
} from "./threadSort.ts";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListStatusInput,
} from "./threadStatus.ts";

export interface ConversationPullRequest {
  readonly number: number;
  readonly url: string;
}

/** Why an open pull request leaves its conversation quiet, for the row's text. */
export interface QuietConversationPullRequest extends ConversationPullRequest {
  readonly status: "checksUnknown" | "reviewRequired" | "draft";
}

type ConversationVerdict =
  | { readonly state: "draft"; readonly variant: "draft" }
  | { readonly state: "answer"; readonly variant: "approval" | "question" }
  | { readonly state: "run"; readonly variant: "working" }
  | {
      readonly state: "run";
      readonly variant: "checksPending";
      readonly pullRequest: ConversationPullRequest;
    }
  | { readonly state: "fix"; readonly variant: "runFailed" }
  | {
      readonly state: "fix";
      readonly variant: "conflict";
      readonly reason: "conflicting" | "rebaseRequired";
      readonly pullRequest: ConversationPullRequest;
    }
  | {
      readonly state: "fix";
      readonly variant: "checksFailed" | "changesRequested";
      readonly pullRequest: ConversationPullRequest;
    }
  | {
      readonly state: "merge";
      readonly variant: "readyToMerge";
      readonly pullRequest: ConversationPullRequest;
    }
  | {
      readonly state: "read";
      readonly variant: "unread";
      readonly pullRequest: QuietConversationPullRequest | null;
    }
  | {
      readonly state: "pinned";
      readonly variant: "pinned";
      readonly pullRequest: QuietConversationPullRequest | null;
    }
  | {
      readonly state: "idle";
      readonly variant: "idle";
      readonly pullRequest: QuietConversationPullRequest | null;
    };

/** `since` is when the conversation entered the state, or the closest time the shell carries. */
export type ConversationStatus = ConversationVerdict & { readonly since: string };

export type ConversationState = ConversationStatus["state"];

export type ConversationThread = ThreadListStatusInput &
  Pick<
    EnvironmentThreadShell,
    | "latestRun"
    | "latestUserMessageAt"
    | "pendingUserInputAt"
    | "createdAt"
    | "updatedAt"
    | "pinnedAt"
    | "pullRequests"
    | "branchPullRequest"
  > & {
    readonly source?:
      | Pick<EnvironmentThreadShell["source"], "pendingRuntimeRequest" | "latestRunQuiet">
      | undefined;
    readonly branchPullRequestSnapshot?: ThreadPullRequestSnapshot | null | undefined;
  };

export interface ConversationContext {
  /** Pass the result of `heldLastVisitedAt`, so the open row stays in place. */
  readonly lastVisitedAt: string | null | undefined;
  /** From `threadWokeAt`; null for a settled conversation. */
  readonly wokeAt: string | null;
  readonly pinned: boolean;
}

type PullRequestVerdict = {
  readonly rank: number;
  readonly snapshot: ThreadPullRequestSnapshot | null;
  readonly status:
    | Extract<ConversationVerdict, { readonly pullRequest: ConversationPullRequest }>
    | { readonly state: "quiet"; readonly pullRequest: QuietConversationPullRequest };
};

/** The verdict with the lowest rank speaks for the conversation. */
function judgePullRequest(
  link: ConversationPullRequest & { readonly snapshot: ThreadPullRequestSnapshot | null },
): PullRequestVerdict | null {
  const { snapshot } = link;
  const pullRequest = { number: link.number, url: link.url };
  if (snapshot !== null && snapshot.state !== "open") {
    return null;
  }
  if (snapshot?.isDraft === true) {
    return {
      rank: 7,
      snapshot,
      status: { state: "quiet", pullRequest: { ...pullRequest, status: "draft" } },
    };
  }
  // An explicit null means the host has no checks; a missing value was never synced.
  if (snapshot === null || snapshot.checksState === undefined) {
    return {
      rank: 5,
      snapshot,
      status: { state: "quiet", pullRequest: { ...pullRequest, status: "checksUnknown" } },
    };
  }
  if (snapshot.checksState === "pending") {
    return { rank: 0, snapshot, status: { state: "run", variant: "checksPending", pullRequest } };
  }
  if (snapshot.mergeability === "conflicting" || snapshot.rebaseRequired === true) {
    const reason = snapshot.mergeability === "conflicting" ? "conflicting" : "rebaseRequired";
    return {
      rank: 1,
      snapshot,
      status: { state: "fix", variant: "conflict", reason, pullRequest },
    };
  }
  if (snapshot.checksState === "failing") {
    return { rank: 2, snapshot, status: { state: "fix", variant: "checksFailed", pullRequest } };
  }
  if (snapshot.reviewDecision === "changes-requested") {
    return {
      rank: 3,
      snapshot,
      status: { state: "fix", variant: "changesRequested", pullRequest },
    };
  }
  if (snapshot.reviewDecision === "review-required") {
    return {
      rank: 6,
      snapshot,
      status: { state: "quiet", pullRequest: { ...pullRequest, status: "reviewRequired" } },
    };
  }
  // Some hosts never report mergeability, so only a known conflict blocks the merge.
  return { rank: 4, snapshot, status: { state: "merge", variant: "readyToMerge", pullRequest } };
}

function judgeConversationPullRequests(thread: ConversationThread): PullRequestVerdict | null {
  // Layers run bottom to top, so of two equal layers the one that merges first speaks.
  const linked = resolveThreadPullRequestChains(thread.pullRequests).flatMap(
    (chain) => chain.layers,
  );
  const branch = thread.branchPullRequest;
  // A linked pull request wins over the branch's only while it is open: once it is merged or
  // closed, the branch's is the work that continues.
  const hasOpenLink = linked.some(({ snapshot }) => snapshot === null || snapshot.state === "open");
  const candidates =
    hasOpenLink || branch == null
      ? linked
      : [
          {
            number: branch.number,
            url: branch.url,
            snapshot: thread.branchPullRequestSnapshot ?? null,
          },
        ];
  let chosen: PullRequestVerdict | null = null;
  for (const candidate of candidates) {
    const verdict = judgePullRequest(candidate);
    if (verdict !== null && (chosen === null || verdict.rank < chosen.rank)) {
      chosen = verdict;
    }
  }
  return chosen;
}

function latestOf(...candidates: ReadonlyArray<string | null | undefined>): string | null {
  let latest: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    const ms = toSortableTimestamp(candidate ?? undefined);
    if (candidate != null && ms !== null && ms > latestMs) {
      latest = candidate;
      latestMs = ms;
    }
  }
  return latest;
}

function computeConversationStatus(
  thread: ConversationThread,
  context: ConversationContext,
): ConversationStatus {
  const { lastVisitedAt } = context;
  // A lost connection shows on the row but is no state, so it must not hide the work.
  const seenThread = { ...thread, lastVisitedAt, connectionPhase: undefined };
  const activityAt = resolveThreadActivityTimestamp(thread) ?? thread.createdAt;
  const run = thread.latestRun;
  const status = resolveThreadListRowStatus(seenThread);
  switch (status) {
    case "approval": {
      const request = thread.source?.pendingRuntimeRequest;
      // A subagent's request carries no time, so it falls back to the thread's last activity.
      const since =
        thread.hasPendingApprovals && request != null
          ? DateTime.formatIso(request.createdAt)
          : activityAt;
      return { state: "answer", variant: "approval", since };
    }
    case "input":
    case "action":
      return {
        state: "answer",
        variant: "question",
        since: latestOf(thread.pendingUserInputAt) ?? activityAt,
      };
    case "request":
      return { state: "answer", variant: "question", since: activityAt };
    case "preparing":
    case "working":
    case "waiting":
      return {
        state: "run",
        variant: "working",
        since: resolveThreadWorkingStartedAt(thread) ?? activityAt,
      };
    case "failed":
    case "limited":
      return {
        state: "fix",
        variant: "runFailed",
        // Without a failed run only `updatedAt` dates the failure, and renames move that too.
        since:
          (run?.status === "failed"
            ? (latestOf(run.completedAt) ?? latestOf(run.startedAt) ?? latestOf(run.requestedAt))
            : null) ?? activityAt,
      };
    case "connecting":
    case "reconnecting":
    case "offline":
    case "ready":
      break;
    default:
      status satisfies never;
  }

  const verdict = judgeConversationPullRequests(thread);
  if (verdict !== null && verdict.status.state !== "quiet") {
    // Hosts do not date a check or review change. The pull request's last update comes close,
    // and it cannot have needed the user before the agent stopped.
    const since =
      verdict.snapshot?.updatedAt == null
        ? activityAt
        : (latestOf(verdict.snapshot.updatedAt, run?.completedAt) ?? activityAt);
    return { ...verdict.status, since };
  }
  const pullRequest = verdict?.status.state === "quiet" ? verdict.status.pullRequest : null;

  const woke = isThreadWokeUnseen({
    wokeAt: context.wokeAt,
    settled: false,
    lastVisitedAt,
    latestRunCompletedAt: run?.completedAt ?? null,
  });
  if (woke || hasUnseenCompletion(seenThread)) {
    return {
      state: "read",
      variant: "unread",
      pullRequest,
      since: (woke ? context.wokeAt : run?.completedAt) ?? activityAt,
    };
  }
  if (context.pinned) {
    return {
      state: "pinned",
      variant: "pinned",
      pullRequest,
      since: latestOf(thread.pinnedAt, activityAt) ?? activityAt,
    };
  }
  return { state: "idle", variant: "idle", pullRequest, since: activityAt };
}

function sameStatus(left: ConversationStatus, right: ConversationStatus): boolean {
  const leftPullRequest = "pullRequest" in left ? left.pullRequest : null;
  const rightPullRequest = "pullRequest" in right ? right.pullRequest : null;
  const quiet = (pullRequest: ConversationPullRequest | null) =>
    pullRequest !== null && "status" in pullRequest ? pullRequest.status : null;
  return (
    left.state === right.state &&
    left.variant === right.variant &&
    left.since === right.since &&
    ("reason" in left ? left.reason : null) === ("reason" in right ? right.reason : null) &&
    leftPullRequest?.number === rightPullRequest?.number &&
    leftPullRequest?.url === rightPullRequest?.url &&
    quiet(leftPullRequest) === quiet(rightPullRequest)
  );
}

/**
 * The one state a conversation is in. Pass the row's `previous` status to get the same object
 * back when nothing changed, since a streaming thread replaces its shell many times a second.
 */
export function resolveConversationState(
  thread: ConversationThread,
  context: ConversationContext,
  previous?: ConversationStatus,
): ConversationStatus {
  const next = computeConversationStatus(thread, context);
  return previous !== undefined && sameStatus(previous, next) ? previous : next;
}

interface VisitedConversation {
  readonly key: string;
  readonly thread: Pick<EnvironmentThreadShell, "latestRun">;
  readonly lastVisitedAt: string | null | undefined;
}

export interface OpenedConversation {
  readonly key: string;
  readonly lastVisitedAt: string | null | undefined;
  readonly runId: string | null;
  readonly completedAt: string | null;
}

/**
 * Remembers how the open conversation read before the visit marked it seen. Opening another one
 * replaces it; leaving for a page without a conversation (null) keeps it.
 */
export function holdOpenedConversation(
  held: OpenedConversation | null,
  opened: VisitedConversation | null,
): OpenedConversation | null {
  if (opened === null || held?.key === opened.key) {
    return held;
  }
  return {
    key: opened.key,
    lastVisitedAt: opened.lastVisitedAt,
    runId: opened.thread.latestRun?.runId ?? null,
    completedAt: opened.thread.latestRun?.completedAt ?? null,
  };
}

/**
 * The visit a row's state is read against. The held one applies only to the result that was
 * there on opening, so a run the user then watches finish does not turn unread.
 */
export function heldLastVisitedAt(
  held: OpenedConversation | null,
  conversation: VisitedConversation,
): string | null | undefined {
  const { lastVisitedAt, thread } = conversation;
  if (
    held === null ||
    held.key !== conversation.key ||
    held.runId !== (thread.latestRun?.runId ?? null) ||
    held.completedAt !== (thread.latestRun?.completedAt ?? null)
  ) {
    return lastVisitedAt;
  }
  const heldMs = toSortableTimestamp(held.lastVisitedAt ?? undefined);
  const liveMs = toSortableTimestamp(lastVisitedAt ?? undefined);
  // Marking the open conversation unread moves the live visit back, and that wins.
  return heldMs !== null && liveMs !== null && liveMs < heldMs ? lastVisitedAt : held.lastVisitedAt;
}

export interface ConversationItem {
  /** Unique across environments; also the last tie-break. */
  readonly key: string;
  readonly status: ConversationStatus;
  /** The group's current name, or null. */
  readonly groupName: string | null;
  readonly createdAt: string;
  /** From `resolveThreadActivityTimestamp`; a draft uses its creation time. */
  readonly lastActivityAt: string;
  readonly pinOrderKey?: string | null | undefined;
}

export type ConversationSort = "next" | "recent" | "waiting";

const STATE_RANK = {
  draft: 0,
  answer: 1,
  fix: 2,
  merge: 3,
  read: 4,
  run: 5,
  pinned: 6,
  idle: 7,
} satisfies Record<ConversationState, number>;

export function conversationNeedsUser(state: ConversationState): boolean {
  return state === "answer" || state === "fix" || state === "merge" || state === "read";
}

export function sortConversations<T extends ConversationItem>(
  items: readonly T[],
  mode: ConversationSort,
): T[] {
  const times = new Map<T, number>();
  for (const item of items) {
    const at = mode === "recent" ? item.lastActivityAt : item.status.since;
    times.set(item, toSortableTimestamp(at) ?? 0);
  }
  const pinPlaces = new Map<string, number>();
  if (mode === "next") {
    // Passed without groups, which would pull a group's pins together and break the manual order.
    const pins = items
      .filter((item) => item.status.state === "pinned")
      .map(({ key, createdAt, pinOrderKey }) => ({ id: key, createdAt, pinOrderKey }));
    sortPinnedThreadsByOrderKey(pins).forEach((pin, index) => pinPlaces.set(pin.id, index));
  }
  return [...items].sort((left, right) => {
    const age = (times.get(left) ?? 0) - (times.get(right) ?? 0);
    const byKey = left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
    if (mode !== "next") {
      return (mode === "recent" ? -age : age) || byKey;
    }
    const { state } = left.status;
    if (state !== right.status.state) {
      return STATE_RANK[state] - STATE_RANK[right.status.state];
    }
    if (state === "pinned") {
      return (pinPlaces.get(left.key) ?? 0) - (pinPlaces.get(right.key) ?? 0);
    }
    return (conversationNeedsUser(state) ? age : -age) || byKey;
  });
}

function isPullRequestReady(status: ConversationStatus): boolean {
  return status.state === "merge" || (status.state === "fix" && status.variant !== "runFailed");
}

export interface ConversationFilter {
  /** Empty means every state. */
  readonly states: ReadonlySet<ConversationState>;
  readonly pullRequestsReady: boolean;
}

/** Both filters narrow together. Returns `items` itself when neither is on. */
export function filterConversations<T extends ConversationItem>(
  items: readonly T[],
  filter: ConversationFilter,
): readonly T[] {
  if (filter.states.size === 0 && !filter.pullRequestsReady) {
    return items;
  }
  return items.filter(
    ({ status }) =>
      (filter.states.size === 0 || filter.states.has(status.state)) &&
      (!filter.pullRequestsReady || isPullRequestReady(status)),
  );
}

export interface ConversationCounts {
  readonly states: Readonly<Record<ConversationState, number>>;
  readonly pullRequestsReady: number;
}

export function countConversationStates(items: readonly ConversationItem[]): ConversationCounts {
  const states = { draft: 0, answer: 0, fix: 0, merge: 0, read: 0, run: 0, pinned: 0, idle: 0 };
  let pullRequestsReady = 0;
  for (const { status } of items) {
    states[status.state] += 1;
    if (isPullRequestReady(status)) {
      pullRequestsReady += 1;
    }
  }
  return { states, pullRequestsReady };
}

export interface ConversationGroupSection<T extends ConversationItem> {
  /** Null for the conversations without a group. */
  readonly name: string | null;
  readonly items: readonly T[];
  readonly counts: ConversationCounts;
  readonly needsUser: boolean;
}

/**
 * Ungrouped first, then every group in `groupNames` order; items keep the order they came in.
 * A name outside `groupNames` counts as ungrouped. Sections whose items are the same objects as
 * in `previous` are reused, so a memoized group re-renders only when one of its rows changes.
 */
export function groupConversations<T extends ConversationItem>(
  items: readonly T[],
  groupNames: readonly string[],
  options: {
    /** Set while filtering or searching. */
    readonly dropEmpty?: boolean;
    readonly previous?: readonly ConversationGroupSection<T>[] | undefined;
  } = {},
): readonly ConversationGroupSection<T>[] {
  const ungrouped: T[] = [];
  const members = new Map<string | null, T[]>([[null, ungrouped]]);
  for (const name of groupNames) {
    members.set(name, []);
  }
  for (const item of items) {
    (members.get(item.groupName) ?? ungrouped).push(item);
  }
  const { previous = [] } = options;
  const previousByName = new Map(previous.map((section) => [section.name, section]));
  const sections: ConversationGroupSection<T>[] = [];
  for (const [name, sectionItems] of members) {
    if (options.dropEmpty === true && sectionItems.length === 0) {
      continue;
    }
    const before = previousByName.get(name);
    if (before !== undefined && sameElements(before.items, sectionItems)) {
      sections.push(before);
      continue;
    }
    sections.push({
      name,
      items: sectionItems,
      counts: countConversationStates(sectionItems),
      needsUser: sectionItems.some((item) => conversationNeedsUser(item.status.state)),
    });
  }
  return sameElements(previous, sections) ? previous : sections;
}

function sameElements<T>(left: readonly T[], right: readonly T[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
