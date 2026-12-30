import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ThreadGroupRegistry } from "@t3tools/contracts/threadGroups";
import { describe, expect, it } from "vite-plus/test";

import {
  buildGroupState,
  draftGroupName,
  type GroupSource,
  type GroupState,
  launchGroup,
  namedDraftGroup,
  threadGroupName,
} from "./conversationGroups.logic";

const laptop = EnvironmentId.make("laptop");
const server = EnvironmentId.make("server");
const old = EnvironmentId.make("old");

const entry = (id: string, name: string, aliases: string[] = []) => ({ id, name, aliases });

function groupState(laptopGroups: ThreadGroupRegistry, serverGroups: ThreadGroupRegistry) {
  return buildGroupState(
    new Map<EnvironmentId, GroupSource>([
      [laptop, laptopGroups],
      [server, serverGroups],
      [old, "threads"],
    ]),
    new Map([[old, [{ id: "o-review", name: "Review" }]]]),
  );
}

const state = groupState(
  [entry("l-launch", "launch", ["l-merged"]), entry("l-empty", "empty")],
  [entry("s-review", "review"), entry("s-launch", "launch")],
);

const draftGroup = (from: GroupState, name: string, environmentId: EnvironmentId) =>
  namedDraftGroup(from, name, environmentId, () => "new") ?? undefined;

describe("conversation groups", () => {
  it("merges machines by name, in the first machine's order", () => {
    expect(state.groups).toEqual([
      {
        name: "launch",
        members: [
          { environmentId: laptop, groupId: "l-launch" },
          { environmentId: server, groupId: "s-launch" },
        ],
      },
      { name: "empty", members: [{ environmentId: laptop, groupId: "l-empty" }] },
      {
        name: "review",
        members: [
          { environmentId: server, groupId: "s-review" },
          { environmentId: old, groupId: "o-review" },
        ],
      },
    ]);
  });

  it("names a thread's group from its own machine, and none once deleted", () => {
    const name = (environmentId: EnvironmentId, id: string) =>
      threadGroupName(state, { environmentId, group: { id, name: "Stale" } });
    expect(name(laptop, "l-merged")).toBe("launch");
    expect(name(laptop, "s-review")).toBeNull();
    expect(name(old, "o-review")).toBe("stale");
  });

  it("launches a draft in its group on whichever machine it moved to", () => {
    const group = draftGroup(state, "#Launch", laptop);
    expect(group).toEqual({ id: "l-launch", name: "launch" });
    expect(launchGroup(state, { environmentId: server, group })).toEqual({
      id: "s-launch",
      name: "launch",
    });

    // The laptop has no such group, so its server creates it from the name.
    const review = draftGroup(state, "review", server);
    expect(launchGroup(state, { environmentId: laptop, group: review })).toEqual({
      id: "s-review",
      name: "review",
    });
    // A server without a registry keeps the group its threads already have.
    expect(launchGroup(state, { environmentId: old, group: review })).toEqual({
      id: "o-review",
      name: "Review",
    });
  });

  it("follows a draft's group through a rename and drops it once deleted", () => {
    const draft = { environmentId: server, group: { id: "l-empty", name: "empty" } };
    const renamed = groupState([entry("l-empty", "renamed")], []);
    expect(launchGroup(renamed, draft)).toEqual({ id: "l-empty", name: "renamed" });

    const deleted = groupState([], []);
    expect(draftGroupName(deleted, draft)).toBeNull();
    expect(launchGroup(deleted, draft)).toBeUndefined();
  });
});
