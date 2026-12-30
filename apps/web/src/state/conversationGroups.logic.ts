import { type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import { type ScopedProjectRef } from "@t3tools/contracts/environment";
import { type ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { type ThreadGroupRegistry } from "@t3tools/contracts/threadGroups";
import {
  findThreadGroupEntry,
  normalizeThreadGroupName,
  resolveThreadGroup,
  threadGroupFitsProject,
} from "@t3tools/shared/threadGroupRegistry";

export interface ConversationGroupMember extends ScopedProjectRef {
  /** The project as the user sees it, the same on every machine that has it. */
  readonly projectKey: string;
  readonly groupId: string;
}

/** A group as the user sees it: one name in a project, whichever machines have it. */
export interface ConversationGroup {
  readonly name: string;
  readonly members: readonly ConversationGroupMember[];
}

export interface GroupedThread extends ScopedProjectRef {
  readonly group?: ThreadGroup | null | undefined;
}

export interface GroupedDraft extends ScopedProjectRef {
  readonly group?: ThreadGroup | undefined;
}

/**
 * Where an environment's groups come from: its registry, or `"threads"` on servers that keep none
 * and only know the groups threads are in.
 */
export type GroupSource = ThreadGroupRegistry | "threads";

/** The projects a change or a list covers, by their key; null for all of them. */
export type GroupScope = ReadonlySet<string> | null;

export type ProjectKeys = ReadonlyMap<EnvironmentId, ReadonlyMap<ProjectId, string>>;

export interface ThreadProjectGroup {
  readonly projectId: ProjectId;
  readonly group: ThreadGroup;
}

export interface GroupState {
  readonly sources: ReadonlyMap<EnvironmentId, GroupSource>;
  /** Groups taken from threads, for the environments without a registry. */
  readonly threadGroups: ReadonlyMap<EnvironmentId, readonly ThreadProjectGroup[]>;
  readonly projectKeys: ProjectKeys;
  readonly groups: readonly ConversationGroup[];
}

export function registryOf(source: GroupSource): ThreadGroupRegistry | null {
  return typeof source === "string" ? null : source;
}

export function projectKeyOf(projectKeys: ProjectKeys, ref: ScopedProjectRef): string | undefined {
  return projectKeys.get(ref.environmentId)?.get(ref.projectId);
}

/** Merges the machines' groups by name, in the order `sources` lists the machines. */
export function buildGroupState(
  sources: GroupState["sources"],
  threadGroups: GroupState["threadGroups"],
  projectKeys: ProjectKeys,
): GroupState {
  const members = new Map<string, ConversationGroupMember[]>();
  const add = (group: ThreadGroup, ref: ScopedProjectRef): void => {
    const name = normalizeThreadGroupName(group.name);
    const projectKey = projectKeyOf(projectKeys, ref);
    if (name === null || projectKey === undefined) {
      return;
    }
    const member = { ...ref, projectKey, groupId: group.id };
    const named = members.get(name);
    if (named === undefined) {
      members.set(name, [member]);
    } else {
      named.push(member);
    }
  };
  for (const [environmentId, source] of sources) {
    for (const entry of registryOf(source) ?? []) {
      const projectIds =
        entry.projectId === undefined
          ? [...(projectKeys.get(environmentId)?.keys() ?? [])]
          : [entry.projectId];
      for (const projectId of projectIds) {
        add(entry, { environmentId, projectId });
      }
    }
    for (const { group, projectId } of threadGroups.get(environmentId) ?? []) {
      add(group, { environmentId, projectId });
    }
  }
  return {
    sources,
    threadGroups,
    projectKeys,
    groups: [...members].map(([name, groupMembers]) => ({ name, members: groupMembers })),
  };
}

/** The groups of the projects in scope, each with only its members there. */
export function groupsInScope(
  groups: readonly ConversationGroup[],
  scope: GroupScope,
): readonly ConversationGroup[] {
  return scope === null
    ? groups
    : groups.flatMap((group) => {
        const members = group.members.filter((member) => scope.has(member.projectKey));
        return members.length === 0 ? [] : [{ name: group.name, members }];
      });
}

export function threadGroupName(state: GroupState, thread: GroupedThread): string | null {
  const source = state.sources.get(thread.environmentId);
  return source === undefined
    ? null
    : (resolveThreadGroup(registryOf(source), thread.group, thread.projectId)?.name ?? null);
}

/**
 * A draft's id may come from another machine than the one it now targets, so the project's group
 * on any machine can say what it is called now. The name decides when none has the id.
 */
export function draftGroupName(state: GroupState, draft: GroupedDraft): string | null {
  const { group } = draft;
  if (group === undefined) {
    return null;
  }
  const projectKey = projectKeyOf(state.projectKeys, draft);
  const target = state.sources.get(draft.environmentId);
  for (const environmentId of [draft.environmentId, ...state.sources.keys()]) {
    const source = state.sources.get(environmentId);
    const keys = state.projectKeys.get(environmentId);
    const registry = (source === undefined ? null : registryOf(source))?.filter(
      ({ projectId }) => projectId === undefined || keys?.get(projectId) === projectKey,
    );
    const entry = registry && findThreadGroupEntry(registry, group.id);
    if (entry !== undefined) {
      return entry.name;
    }
  }
  const name = normalizeThreadGroupName(group.name);
  const exists = groupNamed(state, name, projectKey) !== undefined;
  // Without a registry an empty group is only known to the draft, so it cannot have been deleted.
  return exists || target === undefined || registryOf(target) === null ? name : null;
}

function groupNamed(
  state: GroupState,
  name: string | null,
  projectKey: string | undefined,
): ConversationGroup | undefined {
  return state.groups.find(
    (group) =>
      group.name === name && group.members.some((member) => member.projectKey === projectKey),
  );
}

export function existingGroup(
  state: GroupState,
  { environmentId, projectId }: ScopedProjectRef,
  name: string,
): ThreadGroup | undefined {
  const source = state.sources.get(environmentId);
  const registry = source === undefined ? null : registryOf(source);
  const candidates: readonly ThreadGroup[] =
    registry?.filter((entry) => threadGroupFitsProject(entry, projectId)) ??
    (state.threadGroups.get(environmentId) ?? []).map(({ group }) => group);
  const found = candidates.find((candidate) => normalizeThreadGroupName(candidate.name) === name);
  return found && { id: found.id, name: found.name };
}

/** Null when the project has no such group: a group never follows a draft into another project. */
export function namedDraftGroup(
  state: GroupState,
  rawName: string,
  projectRef: ScopedProjectRef,
  newId: () => string,
): ThreadGroup | null {
  const name = normalizeThreadGroupName(rawName);
  if (name === null) {
    return null;
  }
  const projectKey = projectKeyOf(state.projectKeys, projectRef);
  const members =
    groupNamed(state, name, projectKey)?.members.filter(
      (member) => member.projectKey === projectKey,
    ) ?? [];
  const member =
    members.find((candidate) => candidate.environmentId === projectRef.environmentId) ?? members[0];
  if (member !== undefined) {
    return { id: member.groupId, name };
  }
  return state.sources.get(projectRef.environmentId) === "threads" ? { id: newId(), name } : null;
}

export function launchGroup(state: GroupState, draft: GroupedDraft): ThreadGroup | undefined {
  const name = draftGroupName(state, draft);
  if (draft.group === undefined || name === null || !state.sources.has(draft.environmentId)) {
    return undefined;
  }
  return existingGroup(state, draft, name) ?? { id: draft.group.id, name };
}
