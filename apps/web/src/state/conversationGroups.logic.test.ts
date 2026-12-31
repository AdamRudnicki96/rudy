import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { type ThreadGroupRegistry } from "@t3tools/contracts/threadGroups";
import { describe, expect, it } from "vite-plus/test";

import {
  buildGroupState,
  draftGroupName,
  type GroupSource,
  type GroupState,
  groupsInScope,
  launchGroup,
  namedDraftGroup,
  threadGroupName,
} from "./conversationGroups.logic";

const laptop = EnvironmentId.make("laptop");
const server = EnvironmentId.make("server");
const old = EnvironmentId.make("old");

const app = ProjectId.make("app");
const site = ProjectId.make("site");

const entry = (id: string, name: string, aliases: string[] = [], projectId = app) => ({
  id,
  name,
  aliases,
  projectId,
});
const projects = () =>
  new Map([
    [app, "app-key"],
    [site, "site-key"],
  ]);

function groupState(laptopGroups: ThreadGroupRegistry, serverGroups: ThreadGroupRegistry) {
  return buildGroupState(
    new Map<EnvironmentId, GroupSource>([
      [laptop, laptopGroups],
      [server, serverGroups],
      [old, "threads"],
    ]),
    new Map([[old, [{ projectId: app, group: { id: "o-review", name: "Review" } }]]]),
    new Map([laptop, server, old].map((id) => [id, projects()])),
  );
}

const state = groupState(
  [entry("l-launch", "launch", ["l-merged"]), entry("l-empty", "empty")],
  [entry("s-review", "review"), entry("s-launch", "launch"), entry("s-seo", "seo", [], site)],
);
const member = (environmentId: EnvironmentId, groupId: string) => ({
  environmentId,
  projectId: app,
  projectKey: "app-key",
  groupId,
});

const draftGroup = (from: GroupState, name: string, environmentId: EnvironmentId) =>
  namedDraftGroup(from, name, { environmentId, projectId: app }, () => "new") ?? undefined;

describe("conversation groups", () => {
  it("merges one project's groups by name, in the first machine's order", () => {
    expect(groupsInScope(state.groups, new Set(["app-key"]))).toEqual([
      {
        name: "launch",
        members: [member(laptop, "l-launch"), member(server, "s-launch")],
      },
      { name: "empty", members: [member(laptop, "l-empty")] },
      {
        name: "review",
        members: [member(server, "s-review"), member(old, "o-review")],
      },
    ]);
  });

  it("names a thread's group from its own machine, and none once deleted", () => {
    const name = (environmentId: EnvironmentId, id: string, projectId = app) =>
      threadGroupName(state, { environmentId, projectId, group: { id, name: "Stale" } });
    expect(name(laptop, "l-merged")).toBe("launch");
    expect(name(laptop, "s-review")).toBeNull();
    expect(name(laptop, "l-launch", site)).toBeNull();
    expect(name(old, "o-review")).toBe("stale");
  });

  it("launches a draft in its group on whichever machine it moved to", () => {
    const group = draftGroup(state, "#Launch", laptop);
    expect(group).toEqual({ id: "l-launch", name: "launch" });
    expect(launchGroup(state, { environmentId: server, projectId: app, group })).toEqual({
      id: "s-launch",
      name: "launch",
    });

    // The laptop has no such group, so its server creates it from the name.
    const review = draftGroup(state, "review", server);
    expect(launchGroup(state, { environmentId: laptop, projectId: app, group: review })).toEqual({
      id: "s-review",
      name: "review",
    });
    // A server without a registry keeps the group its threads already have.
    expect(launchGroup(state, { environmentId: old, projectId: app, group: review })).toEqual({
      id: "o-review",
      name: "Review",
    });
  });

  it("gives a draft no group its project does not have", () => {
    const seoOf = (projectId: ProjectId) =>
      namedDraftGroup(state, "seo", { environmentId: laptop, projectId }, () => "new");
    expect(seoOf(app)).toBeNull();
    expect(seoOf(site)).toEqual({ id: "s-seo", name: "seo" });
  });

  it("follows a draft's group through a rename and drops it once deleted", () => {
    const draft = {
      environmentId: server,
      projectId: app,
      group: { id: "l-empty", name: "empty" },
    };
    const renamed = groupState([entry("l-empty", "renamed")], []);
    expect(launchGroup(renamed, draft)).toEqual({ id: "l-empty", name: "renamed" });

    const deleted = groupState([], []);
    expect(draftGroupName(deleted, draft)).toBeNull();
    expect(launchGroup(deleted, draft)).toBeUndefined();
  });
});
