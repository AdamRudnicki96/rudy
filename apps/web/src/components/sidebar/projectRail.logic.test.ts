import { MessageId, RunId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import {
  moveRailProject,
  orderRailProjects,
  type ProjectRailThread,
  resolveProjectReturnThread,
  summarizeProjectRail,
} from "./projectRail.logic";

interface RailThreadFixture extends ProjectRailThread {
  readonly id: string;
}

function railThread(
  id: string,
  overrides: Partial<Omit<RailThreadFixture, "id">> = {},
): RailThreadFixture {
  return {
    id,
    environmentId: "local",
    projectId: "web",
    updatedAt: "2026-01-01T00:00:00.000Z",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    runtime: null,
    latestRun: null,
    lastVisitedAt: null,
    ...overrides,
  };
}

function completedRun(completedAt: string): RailThreadFixture["latestRun"] {
  return {
    runId: RunId.make("run"),
    status: "completed",
    requestedAt: null,
    startedAt: null,
    completedAt,
    assistantMessageId: MessageId.make("message"),
  };
}

describe("summarizeProjectRail", () => {
  it("counts threads waiting on the user and lists them before failures and unread work", () => {
    const threads = [
      railThread("done", {
        latestRun: completedRun("2026-01-02T00:00:00.000Z"),
        lastVisitedAt: "2026-01-01T00:00:00.000Z",
      }),
      railThread("question", { hasPendingUserInput: true }),
      railThread("seen", {
        latestRun: completedRun("2026-01-01T00:00:00.000Z"),
        lastVisitedAt: "2026-01-02T00:00:00.000Z",
      }),
      railThread("approval", { hasPendingApprovals: true }),
      railThread("other-project", { projectId: "api", hasPendingApprovals: true }),
    ];

    const summaries = summarizeProjectRail({
      threads,
      projectKeyOf: (thread) => thread.projectId,
    });

    const web = summaries.get("web");
    expect(web?.attentionCount).toBe(2);
    expect(web?.attention).toEqual([
      { need: "approval", count: 1 },
      { need: "input", count: 1 },
    ]);
    expect(web?.dot).toBe("attention");
    expect(web?.needs.map((entry) => [entry.thread.id, entry.need])).toEqual([
      ["approval", "approval"],
      ["question", "input"],
      ["done", "unread"],
    ]);
    expect(summaries.get("api")?.attentionCount).toBe(1);
  });

  it("skips threads outside every rail project", () => {
    const summaries = summarizeProjectRail({
      threads: [railThread("orphan", { hasPendingApprovals: true })],
      projectKeyOf: () => undefined,
    });

    expect(summaries.size).toBe(0);
  });
});

describe("orderRailProjects", () => {
  const group = (
    projectKey: string,
    overrides: {
      pinned?: boolean;
      archived?: boolean;
      isScratch?: boolean;
      pinnedAt?: string;
    } = {},
  ) => ({
    projectKey,
    pinned: overrides.pinned ?? true,
    archived: overrides.archived ?? false,
    isScratch: overrides.isScratch ?? false,
    memberProjects: [{ pinnedAt: overrides.pinnedAt ?? "2026-01-01T00:00:00.000Z" }],
  });

  it("keeps pinned, open, non-scratch projects in rail order and appends new pins by pin time", () => {
    const ordered = orderRailProjects(
      [
        group("late", { pinnedAt: "2026-03-01T00:00:00.000Z" }),
        group("a"),
        group("unpinned", { pinned: false }),
        group("early", { pinnedAt: "2026-02-01T00:00:00.000Z" }),
        group("archived", { archived: true }),
        group("scratch", { isScratch: true }),
        group("c"),
      ],
      ["c", "a"],
    );

    expect(ordered.map((project) => project.projectKey)).toEqual(["c", "a", "early", "late"]);
  });
});

describe("moveRailProject", () => {
  it("moves a project into another's slot in either direction", () => {
    expect(moveRailProject(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
    expect(moveRailProject(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveRailProject(["a", "b"], "missing", "a")).toEqual(["a", "b"]);
  });
});

describe("resolveProjectReturnThread", () => {
  it("reopens the thread open last while it is listed, else the first one", () => {
    const first = railThread("first");
    const last = railThread("last");
    const keyOf = (thread: RailThreadFixture) => thread.id;

    expect(resolveProjectReturnThread([first, last], "last", keyOf)).toBe(last);
    expect(resolveProjectReturnThread([first, last], "settled", keyOf)).toBe(first);
    expect(resolveProjectReturnThread([first], undefined, keyOf)).toBe(first);
    expect(resolveProjectReturnThread([], "last", keyOf)).toBeNull();
  });
});
