import { ProjectId, RunId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  ThreadPullRequestLink,
  ThreadPullRequestSnapshot,
} from "@t3tools/contracts/threadPullRequest";
import { describe, expect, it } from "vite-plus/test";

import {
  filterConversations,
  groupConversations,
  heldLastVisitedAt,
  holdOpenedConversation,
  resolveConversationState,
  sortConversations,
  type ConversationContext,
  type ConversationItem,
  type ConversationStatus,
  type ConversationThread,
} from "./conversationPanel.ts";

const at = (hour: number) => `2026-01-01T${String(hour).padStart(2, "0")}:00:00.000Z`;

const run = {
  runId: RunId.make("run-1"),
  status: "completed",
  requestedAt: at(1),
  startedAt: at(1),
  completedAt: at(5),
  assistantMessageId: null,
} as const;

const runtime = {
  status: "completed",
  activeRunId: null,
  providerInstanceId: ProviderInstanceId.make("codex"),
  providerName: null,
  lastError: null,
  updatedAt: at(5),
} as const;

const quietThread: ConversationThread = {
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  runtime,
  latestRun: run,
  latestUserMessageAt: at(1),
  createdAt: at(0),
  updatedAt: at(9),
  pinnedAt: null,
  pullRequests: [],
};

function pr(
  number: number,
  snapshot: Partial<ThreadPullRequestSnapshot> | null,
): ThreadPullRequestLink {
  return {
    host: "github.com",
    repository: "acme/app",
    number,
    url: `https://github.com/acme/app/pull/${number}`,
    source: "manual",
    linkedAt: at(0),
    stack: null,
    snapshot: snapshot && {
      state: "open",
      title: "Change",
      headBranch: `feature-${number}`,
      baseBranch: "main",
      isDraft: false,
      updatedAt: at(3),
      syncedAt: at(9),
      ...snapshot,
    },
  };
}

const passing = pr(1, { checksState: "passing", mergeability: "mergeable" });
const failing = pr(2, { checksState: "failing" });
const pending = pr(3, { checksState: "pending", mergeability: "conflicting" });
const working = { ...runtime, status: "running" } as const;
const failed = {
  runtime: { ...runtime, status: "failed" },
  latestRun: { ...run, status: "failed" },
} as const;

describe("resolveConversationState", () => {
  const unseen = { lastVisitedAt: at(4) };
  it.each<
    [string, Partial<ConversationThread>, Partial<ConversationContext>, string, number | null]
  >([
    [
      "a question over a run and a failing PR",
      { hasPendingUserInput: true, pendingUserInputAt: at(6), runtime: working },
      {},
      "question",
      null,
    ],
    [
      "a lost connection does not hide the work",
      { runtime: working, connectionPhase: "offline", pullRequests: [failing] },
      {},
      "working",
      null,
    ],
    [
      "an unseen run failure over its PR",
      { ...failed, pullRequests: [pending] },
      unseen,
      "runFailed",
      null,
    ],
    [
      "an opened run failure settles to its PR",
      { ...failed, pullRequests: [passing] },
      {},
      "readyToMerge",
      1,
    ],
    [
      "pending checks over every other PR",
      { pullRequests: [passing, failing, pending] },
      {},
      "checksPending",
      3,
    ],
    ["a fix over a ready PR", { pullRequests: [passing, failing] }, unseen, "checksFailed", 2],
    [
      "a ready PR beside a draft",
      { pullRequests: [pr(4, { isDraft: true }), passing] },
      unseen,
      "readyToMerge",
      1,
    ],
    [
      "a host without checks is ready",
      { pullRequests: [pr(5, { checksState: null })] },
      {},
      "readyToMerge",
      5,
    ],
    [
      "a conflict without checks",
      { pullRequests: [pr(5, { checksState: null, rebaseRequired: true })] },
      {},
      "conflict",
      5,
    ],
    ["missing checks are never ready", { pullRequests: [pr(6, {})] }, unseen, "unread", 6],
    [
      "a required review is not ready",
      { pullRequests: [pr(7, { checksState: "passing", reviewDecision: "review-required" })] },
      {},
      "idle",
      7,
    ],
    [
      "a linked PR over the branch PR",
      {
        pullRequests: [failing],
        branchPullRequest: { ...passing, projectId: ProjectId.make("project") },
        branchPullRequestSnapshot: passing.snapshot,
      },
      {},
      "checksFailed",
      2,
    ],
    [
      "the branch PR once the linked one is merged",
      {
        pullRequests: [pr(9, { state: "merged", checksState: "failing" })],
        branchPullRequest: { ...passing, projectId: ProjectId.make("project") },
        branchPullRequestSnapshot: passing.snapshot,
      },
      {},
      "readyToMerge",
      1,
    ],
    [
      "the branch PR when none is linked",
      {
        branchPullRequest: { ...passing, projectId: ProjectId.make("project") },
        branchPullRequestSnapshot: passing.snapshot,
      },
      {},
      "readyToMerge",
      1,
    ],
    ["a woken conversation over its pin", {}, { wokeAt: at(9), pinned: true }, "unread", null],
    ["a read pin", {}, { pinned: true }, "pinned", null],
  ])("%s", (_name, thread, context, variant, number) => {
    const status = resolveConversationState(
      { ...quietThread, ...thread },
      { lastVisitedAt: at(8), wokeAt: null, pinned: false, ...context },
    );
    expect(status.variant).toBe(variant);
    expect("pullRequest" in status ? (status.pullRequest?.number ?? null) : null).toBe(number);
  });
});

describe("conversation order", () => {
  const item = (
    key: string,
    status: ConversationStatus,
    input: Partial<ConversationItem> = {},
  ): ConversationItem => ({
    key,
    status,
    groupName: null,
    createdAt: at(0),
    lastActivityAt: status.since,
    ...input,
  });
  const keys = (items: readonly ConversationItem[]) => items.map(({ key }) => key);
  const pullRequest = { number: 1, url: "https://github.com/acme/app/pull/1" };
  const items = [
    item("idle", { state: "idle", variant: "idle", pullRequest: null, since: at(9) }),
    item(
      "pin-b",
      { state: "pinned", variant: "pinned", pullRequest: null, since: at(8) },
      { pinOrderKey: "b" },
    ),
    item(
      "pin-a",
      { state: "pinned", variant: "pinned", pullRequest: null, since: at(2) },
      { pinOrderKey: "a" },
    ),
    item("run-old", { state: "run", variant: "working", since: at(1) }, { groupName: "spots" }),
    item("run-new", { state: "run", variant: "working", since: at(7) }, { groupName: "gone" }),
    item("crash", { state: "fix", variant: "runFailed", since: at(6) }),
    item(
      "checks",
      { state: "fix", variant: "checksFailed", pullRequest, since: at(3) },
      { groupName: "spots" },
    ),
    item("draft", { state: "draft", variant: "draft", since: at(5) }, { groupName: "infra" }),
  ];

  it("sorts by urgency, then places groups in registry order", () => {
    const sorted = sortConversations(items, "next");
    expect(keys(sorted)).toEqual([
      "draft",
      "checks",
      "crash",
      "run-new",
      "run-old",
      "pin-a",
      "pin-b",
      "idle",
    ]);
    expect(keys(sortConversations(items, "waiting")).slice(0, 2)).toEqual(["run-old", "pin-a"]);

    const names = ["infra", "empty", "spots"];
    const sections = groupConversations(sorted, names);
    expect(
      sections.map((section) => [section.name, keys(section.items), section.needsUser]),
    ).toEqual([
      [null, ["crash", "run-new", "pin-a", "pin-b", "idle"], true],
      ["infra", ["draft"], false],
      ["empty", [], false],
      ["spots", ["checks", "run-old"], true],
    ]);
    const moved = sorted.map((entry) =>
      entry.key === "draft" ? { ...entry, lastActivityAt: at(9) } : entry,
    );
    const next = groupConversations(moved, names, { previous: sections });
    expect(next.map((section, index) => section === sections[index])).toEqual([
      true,
      false,
      true,
      true,
    ]);

    const ready = filterConversations(sorted, {
      states: new Set(["fix", "run"]),
      pullRequestsReady: true,
    });
    const narrowed = groupConversations(ready, names, { dropEmpty: true });
    expect(narrowed.map((section) => [section.name, keys(section.items)])).toEqual([
      ["spots", ["checks"]],
    ]);
  });

  it("keeps the opened unread row until another opens, but not for a run watched live", () => {
    const opened = { key: "a", thread: quietThread, lastVisitedAt: at(4) };
    const held = holdOpenedConversation(null, opened);
    const visited = { ...opened, lastVisitedAt: at(6) };
    expect(heldLastVisitedAt(holdOpenedConversation(held, visited), visited)).toBe(at(4));
    const watched = {
      ...opened,
      thread: { latestRun: { ...run, runId: RunId.make("run-2"), completedAt: at(7) } },
      lastVisitedAt: at(7),
    };
    expect(heldLastVisitedAt(held, watched)).toBe(at(7));
    const other = holdOpenedConversation(held, { ...opened, key: "b" });
    expect(heldLastVisitedAt(other, visited)).toBe(at(6));
  });
});
