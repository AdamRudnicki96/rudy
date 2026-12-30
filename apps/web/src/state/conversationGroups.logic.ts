import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { type ThreadGroupRegistry } from "@t3tools/contracts/threadGroups";
import {
  findThreadGroupEntry,
  normalizeThreadGroupName,
  resolveThreadGroup,
} from "@t3tools/shared/threadGroupRegistry";

/** A group as the user sees it: one name, whichever machines have it. */
export type ConversationGroup = {
  name: string;
  members: ReadonlyArray<{ environmentId: EnvironmentId; groupId: string }>;
};

export interface GroupedThread {
  readonly environmentId: EnvironmentId;
  readonly group?: ThreadGroup | null | undefined;
}

export interface GroupedDraft {
  readonly environmentId: EnvironmentId;
  readonly group?: ThreadGroup | undefined;
}

/**
 * Where an environment's groups come from: its registry, `"unseeded"` while the server has yet to
 * fill that, or `"threads"` on servers that keep none and only know the groups threads are in.
 */
export type GroupSource = ThreadGroupRegistry | "unseeded" | "threads";

export interface GroupState {
  readonly sources: ReadonlyMap<EnvironmentId, GroupSource>;
  /** Groups taken from threads, for the environments without a registry. */
  readonly threadGroups: ReadonlyMap<EnvironmentId, ReadonlyArray<ThreadGroup>>;
  readonly groups: readonly ConversationGroup[];
}

export function registryOf(source: GroupSource): ThreadGroupRegistry | null {
  return typeof source === "string" ? null : source;
}

/** Merges the machines' groups by name, in the order `sources` lists the machines. */
export function buildGroupState(
  sources: GroupState["sources"],
  threadGroups: GroupState["threadGroups"],
): GroupState {
  const members = new Map<string, Array<{ environmentId: EnvironmentId; groupId: string }>>();
  for (const [environmentId, source] of sources) {
    for (const entry of registryOf(source) ?? threadGroups.get(environmentId) ?? []) {
      const name = normalizeThreadGroupName(entry.name);
      if (name === null) {
        continue;
      }
      const member = { environmentId, groupId: entry.id };
      const named = members.get(name);
      if (named === undefined) {
        members.set(name, [member]);
      } else {
        named.push(member);
      }
    }
  }
  return {
    sources,
    threadGroups,
    groups: [...members].map(([name, groupMembers]) => ({ name, members: groupMembers })),
  };
}

export function threadGroupName(state: GroupState, thread: GroupedThread): string | null {
  const source = state.sources.get(thread.environmentId);
  return source === undefined
    ? null
    : (resolveThreadGroup(registryOf(source), thread.group)?.name ?? null);
}

/**
 * A draft's id may come from another machine than the one it now targets, so any machine's
 * registry can say what the group is called now. The name decides when no registry has the id.
 */
export function draftGroupName(state: GroupState, draft: GroupedDraft): string | null {
  const group = draft.group;
  if (group === undefined) {
    return null;
  }
  const target = state.sources.get(draft.environmentId);
  for (const source of [target, ...state.sources.values()]) {
    const registry = source === undefined ? null : registryOf(source);
    const entry = registry === null ? undefined : findThreadGroupEntry(registry, group.id);
    if (entry !== undefined) {
      return entry.name;
    }
  }
  const name = normalizeThreadGroupName(group.name);
  const exists = state.groups.some((candidate) => candidate.name === name);
  // Without a registry an empty group is only known to the draft, so it cannot have been deleted.
  return exists || target === undefined || registryOf(target) === null ? name : null;
}

export function existingGroup(
  state: GroupState,
  environmentId: EnvironmentId,
  name: string,
): ThreadGroup | undefined {
  const source = state.sources.get(environmentId);
  const registry = source === undefined ? null : registryOf(source);
  const entry = (registry ?? state.threadGroups.get(environmentId) ?? []).find(
    (candidate) => normalizeThreadGroupName(candidate.name) === name,
  );
  return entry && { id: entry.id, name: entry.name };
}

export function namedDraftGroup(
  state: GroupState,
  rawName: string,
  environmentId: EnvironmentId,
  newId: () => string,
): ThreadGroup | null {
  const name = normalizeThreadGroupName(rawName);
  if (name === null) {
    return null;
  }
  const members = state.groups.find((group) => group.name === name)?.members;
  const member =
    members?.find((candidate) => candidate.environmentId === environmentId) ?? members?.[0];
  return { id: member?.groupId ?? newId(), name };
}

export function launchGroup(state: GroupState, draft: GroupedDraft): ThreadGroup | undefined {
  const name = draftGroupName(state, draft);
  if (draft.group === undefined || name === null || !state.sources.has(draft.environmentId)) {
    return undefined;
  }
  return existingGroup(state, draft.environmentId, name) ?? { id: draft.group.id, name };
}
