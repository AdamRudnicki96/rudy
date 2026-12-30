import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  buildProjectGroups,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import { type ScopedProjectRef, type ScopedThreadRef } from "@t3tools/contracts/environment";
import { type ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { type ThreadGroupRegistry } from "@t3tools/contracts/threadGroups";
import { normalizeThreadGroupName } from "@t3tools/shared/threadGroupRegistry";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";
import { msg, useMessages } from "gt-react";
import { shallow } from "zustand/shallow";

import type { MessageResolver } from "../i18n/messages";
import { toastManager } from "../components/ui/toast";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import { randomUUID } from "../lib/utils";
import { appAtomRegistry } from "../rpc/atomRegistry";
import {
  buildGroupState,
  type ConversationGroup,
  draftGroupName,
  existingGroup,
  type GroupedDraft,
  type GroupedThread,
  type GroupScope,
  groupsInScope,
  type GroupSource,
  type GroupState,
  launchGroup,
  namedDraftGroup,
  type ProjectKeys,
  projectKeyOf,
  registryOf,
  type ThreadProjectGroup,
  threadGroupName,
} from "./conversationGroups.logic";
import { readThreadShell, readThreadShells } from "./entities";
import { getClientSettings } from "../hooks/useSettings";
import { environmentPresentations } from "./presentation";
import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { environmentProjects } from "./projects";
import { environmentThreadShells, threadEnvironment } from "./threads";
import { useOrchestrationCommand } from "./use-orchestration-command";
import { waitForAtomValue } from "./waitForAtomValue";

export type { ConversationGroup, GroupScope } from "./conversationGroups.logic";

const EMPTY_THREAD_GROUPS: GroupState["threadGroups"] = new Map();
const EMPTY_REGISTRY: ThreadGroupRegistry = [];

const groupSourcesAtom = Atom.make((get) => {
  const primaryEnvironmentId = get(primaryEnvironmentIdAtom);
  const configs = [...get(environmentPresentations.serverConfigsAtom)];
  const next = new Map<EnvironmentId, GroupSource>();
  for (const [environmentId, config] of [
    ...configs.filter(([id]) => id === primaryEnvironmentId),
    ...configs.filter(([id]) => id !== primaryEnvironmentId),
  ]) {
    const { threadGroupRegistry, threadGroups } = config.environment.capabilities;
    if (threadGroupRegistry === true) {
      next.set(environmentId, config.settings.threadGroupRegistry ?? EMPTY_REGISTRY);
    } else if (threadGroups === true) {
      next.set(environmentId, "threads");
    }
  }
  const previous = Option.getOrNull(get.self<ReadonlyMap<EnvironmentId, GroupSource>>());
  // Map equality ignores order, and the primary environment's place decides the display order.
  return previous !== null &&
    shallow([...previous.keys()], [...next.keys()]) &&
    shallow(previous, next)
    ? previous
    : next;
}).pipe(Atom.withLabel("web-conversation-group-sources"));

const threadGroupsAtom = Atom.make((get): GroupState["threadGroups"] => {
  const derived = [...get(groupSourcesAtom)].filter(([, source]) => registryOf(source) === null);
  if (derived.length === 0) {
    return EMPTY_THREAD_GROUPS;
  }
  const found = new Map(
    derived.map(([id]) => [id, new Map<string, ThreadProjectGroup>()] as const),
  );
  for (const thread of get(environmentThreadShells.threadShellsAtom)) {
    if (thread.group != null && thread.archivedAt === null) {
      const groups = found.get(thread.environmentId);
      const key = `${thread.projectId}\n${thread.group.id}`;
      if (groups !== undefined && !groups.has(key)) {
        groups.set(key, { projectId: thread.projectId, group: thread.group });
      }
    }
  }
  const next = new Map([...found].map(([id, groups]) => [id, [...groups.values()]] as const));
  const previous = Option.getOrNull(get.self<GroupState["threadGroups"]>());
  const unchanged =
    previous !== null &&
    previous.size === next.size &&
    [...next].every(([id, groups]) => {
      const before = previous.get(id);
      return (
        before !== undefined &&
        before.length === groups.length &&
        groups.every(
          ({ group, projectId }, index) =>
            before[index]?.projectId === projectId && shallow(group, before[index].group),
        )
      );
    });
  return unchanged ? previous : next;
}).pipe(Atom.withLabel("web-conversation-groups-from-threads"));

// Keyed like the sidebar's projects, so a group and the project it is listed in agree.
const projectKeysAtom = Atom.make((get): ProjectKeys => {
  const next = new Map<EnvironmentId, Map<ProjectId, string>>();
  for (const project of buildProjectGroups({
    projects: get(environmentProjects.projectsAtom),
    settings: selectProjectGroupingSettings(getClientSettings()),
    preferredEnvironmentId: get(primaryEnvironmentIdAtom),
    groupScratchProjects: true,
  })) {
    for (const { environmentId, projectId } of project.memberProjectRefs) {
      const keys = next.get(environmentId) ?? new Map<ProjectId, string>();
      next.set(environmentId, keys.set(projectId, project.key));
    }
  }
  const previous = Option.getOrNull(get.self<ProjectKeys>());
  const isUnchanged =
    previous !== null &&
    previous.size === next.size &&
    [...next].every(([environmentId, keys]) => shallow(keys, previous.get(environmentId)));
  return isUnchanged ? previous : next;
}).pipe(Atom.withLabel("web-conversation-group-projects"));

const groupStateAtom = Atom.make((get) =>
  buildGroupState(get(groupSourcesAtom), get(threadGroupsAtom), get(projectKeysAtom)),
).pipe(Atom.withLabel("web-conversation-group-state"));

const threadGroupNamesAtom = Atom.make((get) => {
  const state = get(groupStateAtom);
  return (thread: GroupedThread) => threadGroupName(state, thread);
}).pipe(Atom.withLabel("web-conversation-group-names"));

const draftGroupNamesAtom = Atom.make((get) => {
  const state = get(groupStateAtom);
  return (draft: GroupedDraft) => draftGroupName(state, draft);
}).pipe(Atom.withLabel("web-draft-group-names"));

/** The groups of the projects in scope, merged by name, in the primary machine's order first. */
export function useConversationGroups(scope: GroupScope): readonly ConversationGroup[] {
  return groupsInScope(useAtomValue(groupStateAtom).groups, scope);
}

/** `useConversationGroups` for the projects these conversations are in. */
export function useProjectConversationGroups(
  projects: readonly ScopedProjectRef[],
): readonly ConversationGroup[] {
  const { groups, projectKeys } = useAtomValue(groupStateAtom);
  return groupsInScope(groups, scopeOf(projectKeys, projects));
}

/** Resolves the current group name of a thread the server has, or null without one. */
export function useConversationGroupNames(): (thread: GroupedThread) => string | null {
  return useAtomValue(threadGroupNamesAtom);
}

/** `useConversationGroupNames` for unsent drafts, which keep their group between machines. */
export function useDraftGroupNames(): (draft: GroupedDraft) => string | null {
  return useAtomValue(draftGroupNamesAtom);
}

function scopeOf(projectKeys: ProjectKeys, projects: readonly ScopedProjectRef[]): GroupScope {
  return new Set(projects.flatMap((project) => projectKeyOf(projectKeys, project) ?? []));
}

export function readConversationGroupName(thread: GroupedThread): string | null {
  return threadGroupName(appAtomRegistry.get(groupStateAtom), thread);
}

export function readDraftGroupName(draft: GroupedDraft): string | null {
  return draftGroupName(appAtomRegistry.get(groupStateAtom), draft);
}

/**
 * The group of what a chat route shows, for a new conversation to start in. A thread the server
 * does not have yet is still its draft.
 */
export function readViewedGroupName(
  target:
    | { kind: "server"; threadRef: ScopedThreadRef }
    | { kind: "draft"; draftId: DraftId }
    | null,
): string | null {
  if (target === null) {
    return null;
  }
  const drafts = useComposerDraftStore.getState();
  if (target.kind === "server") {
    const thread = readThreadShell(target.threadRef);
    if (thread !== null) {
      return readConversationGroupName(thread);
    }
  }
  const draft =
    target.kind === "server"
      ? drafts.getDraftThread(target.threadRef)
      : drafts.getDraftSession(target.draftId);
  return draft === null ? null : readDraftGroupName(draft);
}

/**
 * What a draft in the project stores for its group called `name`; null when it has none. The id
 * follows a later rename or merge.
 */
export function draftGroupFor(name: string, projectRef: ScopedProjectRef): ThreadGroup | null {
  return namedDraftGroup(appAtomRegistry.get(groupStateAtom), name, projectRef, randomUUID);
}

/**
 * The group a thread launched from this draft starts in. The server creates it by name when the
 * machine lacks it. Undefined without a group, once the group was deleted, and on servers
 * without groups.
 */
export function draftLaunchGroup(draft: GroupedDraft | null | undefined): ThreadGroup | undefined {
  return draft == null ? undefined : launchGroup(appAtomRegistry.get(groupStateAtom), draft);
}

function storeDraftGroup(draftId: DraftId, group: ThreadGroup | null): boolean {
  const { getDraftSession, setLogicalProjectDraftThreadId } = useComposerDraftStore.getState();
  const draft = getDraftSession(draftId);
  if (draft === null || draft.promotedTo != null) {
    return false;
  }
  setLogicalProjectDraftThreadId(
    draft.logicalProjectKey,
    scopeProjectRef(draft.environmentId, draft.projectId),
    draftId,
    { group, keepsMappedDraft: true },
  );
  return true;
}

/** Drafts in the group on machines without a registry, which cannot say the group changed. */
function unregisteredDraftsIn(
  state: GroupState,
  name: string,
  scope: GroupScope,
): readonly DraftId[] {
  return Object.entries(useComposerDraftStore.getState().draftThreadsByThreadKey).flatMap(
    ([key, draft]) =>
      state.sources.get(draft.environmentId) === "threads" &&
      isInScope(state, draft, scope) &&
      draftGroupName(state, draft) === name
        ? [DraftId.make(key)]
        : [],
  );
}

function isInScope(state: GroupState, ref: ScopedProjectRef, scope: GroupScope): boolean {
  return scope === null || scope.has(projectKeyOf(state.projectKeys, ref) ?? "");
}

type GroupChange = Promise<AtomCommandResult<unknown, unknown>>;

function reportFailures(
  results: ReadonlyArray<AtomCommandResult<unknown, unknown>>,
  m: MessageResolver,
): boolean {
  const failed = results.find((result) => result._tag === "Failure");
  if (failed === undefined || failed._tag !== "Failure") {
    return true;
  }
  toastManager.add({
    type: "error",
    title: m(msg("Could not update the tag")),
    description:
      thrownErrorMessage(squashAtomCommandFailure(failed), m) ??
      m(msg("Check the connection and try again.")),
  });
  return false;
}

function reportUnsupported(m: MessageResolver): void {
  toastManager.add({
    type: "error",
    title: m(msg("Could not update the tag")),
    description: m(msg("This machine's server does not support tags. Update Rudy on it.")),
  });
}

/** Null, with a toast, when the text has no letter or number. */
function requireGroupName(raw: string, m: MessageResolver): string | null {
  const name = normalizeThreadGroupName(raw);
  if (name === null) {
    toastManager.add({
      type: "error",
      title: m(msg("A tag name needs at least one letter or number.")),
    });
  }
  return name;
}

/**
 * Changes the user's groups on every machine that has the project. Failures show a toast, and the
 * promises settle with whether the change was saved.
 */
export function useConversationGroupActions() {
  const m = useMessages();
  const updateGroups = useOrchestrationCommand(threadEnvironment.updateGroups, {
    reportFailure: false,
  });
  const setGroup = useOrchestrationCommand(threadEnvironment.setGroup, { reportFailure: false });

  const ensure = async (
    projectRef: ScopedProjectRef,
    name: string,
  ): Promise<ThreadGroup | null> => {
    const { environmentId, projectId } = projectRef;
    const state = appAtomRegistry.get(groupStateAtom);
    const source = state.sources.get(environmentId);
    if (source === undefined) {
      reportUnsupported(m);
      return null;
    }
    const existing = existingGroup(state, projectRef, name);
    if (existing !== undefined) {
      return existing;
    }
    if (source === "threads") {
      return { id: randomUUID(), name };
    }
    const created = await updateGroups({
      environmentId,
      input: { type: "create", name, projectId },
    });
    if (created._tag === "Failure") {
      reportFailures([created], m);
      return null;
    }
    const groupId = created.value.groupId;
    if (groupId === undefined) {
      return null;
    }
    // The settings stream brings the new group; until then it would read as deleted.
    await waitForAtomValue({
      registry: appAtomRegistry,
      atom: groupStateAtom,
      predicate: (next) => existingGroup(next, projectRef, name) !== undefined,
      timeoutMs: 2_000,
    });
    return { id: groupId, name };
  };

  /** On a server without a registry, a group changes by rewriting the threads in it. */
  const setThreadsGroup = (
    state: GroupState,
    environmentId: EnvironmentId,
    name: string,
    scope: GroupScope,
    next: (current: ThreadGroup) => ThreadGroup | null,
  ) =>
    readThreadShells().flatMap((thread) => {
      const current = thread.group;
      return thread.environmentId !== environmentId ||
        !isInScope(state, thread, scope) ||
        current == null ||
        normalizeThreadGroupName(current.name) !== name
        ? []
        : [
            setGroup({
              environmentId,
              input: { threadId: thread.id, group: next(current), expectedGroup: current },
            }),
          ];
    });

  /** The ids a group has on each machine, one for each of the projects in scope. */
  const groupIdsByEnvironment = (state: GroupState, name: string, scope: GroupScope) => {
    const ids = new Map<EnvironmentId, Set<string>>();
    const group = groupsInScope(state.groups, scope).find((candidate) => candidate.name === name);
    for (const { environmentId, groupId } of group?.members ?? []) {
      ids.set(environmentId, (ids.get(environmentId) ?? new Set()).add(groupId));
    }
    return ids;
  };

  return {
    /**
     * The normalized name of the new or existing group in one of the projects, or null when it was
     * not saved. A server without a registry keeps a group only while it has members, so an empty
     * one needs another.
     */
    create: async (
      rawName: string,
      {
        isEmpty,
        projects,
      }: {
        readonly isEmpty: boolean;
        readonly projects: readonly ScopedProjectRef[];
      },
    ): Promise<string | null> => {
      const name = requireGroupName(rawName, m);
      const { groups, projectKeys, sources } = appAtomRegistry.get(groupStateAtom);
      const existing = groupsInScope(groups, scopeOf(projectKeys, projects));
      if (name === null || existing.some((group) => group.name === name)) {
        return name;
      }
      const candidates = projects.filter(({ environmentId }) => {
        const source = sources.get(environmentId);
        return source !== undefined && source !== "threads";
      });
      if (candidates.length === 0 && !isEmpty) {
        return name;
      }
      const presentations = appAtomRegistry.get(environmentPresentations.presentationsAtom);
      const projectRef =
        candidates.find(
          ({ environmentId }) => presentations.get(environmentId)?.connection.phase === "connected",
        ) ?? candidates[0];
      if (projectRef === undefined) {
        reportUnsupported(m);
        return null;
      }
      return (await ensure(projectRef, name)) === null ? null : name;
    },
    /** Renaming to the name of another group in the project merges the two. */
    rename: async (from: string, to: string, scope: GroupScope): Promise<boolean> => {
      const name = requireGroupName(to, m);
      if (name === null) {
        return false;
      }
      if (name === from) {
        return true;
      }
      const state = appAtomRegistry.get(groupStateAtom);
      const drafts = unregisteredDraftsIn(state, from, scope);
      const results = await Promise.all(
        [...groupIdsByEnvironment(state, from, scope)].flatMap<GroupChange>(
          ([environmentId, groupIds]) =>
            state.sources.get(environmentId) === "threads"
              ? setThreadsGroup(state, environmentId, from, scope, (current) => ({
                  id:
                    state.threadGroups
                      .get(environmentId)
                      ?.find(({ group }) => normalizeThreadGroupName(group.name) === name)?.group
                      .id ?? current.id,
                  name,
                }))
              : [...groupIds].map((groupId) =>
                  updateGroups({ environmentId, input: { type: "rename", groupId, name } }),
                ),
        ),
      );
      const isSaved = reportFailures(results, m);
      if (isSaved) {
        for (const draftId of drafts) {
          storeDraftGroup(draftId, { id: randomUUID(), name });
        }
      }
      return isSaved;
    },
    /** Its conversations and drafts in scope become ungrouped. */
    remove: async (name: string, scope: GroupScope): Promise<boolean> => {
      const state = appAtomRegistry.get(groupStateAtom);
      const drafts = unregisteredDraftsIn(state, name, scope);
      const results = await Promise.all(
        [...groupIdsByEnvironment(state, name, scope)].flatMap<GroupChange>(
          ([environmentId, groupIds]) =>
            state.sources.get(environmentId) === "threads"
              ? setThreadsGroup(state, environmentId, name, scope, () => null)
              : [...groupIds].map((groupId) =>
                  updateGroups({ environmentId, input: { type: "delete", groupId } }),
                ),
        ),
      );
      const isSaved = reportFailures(results, m);
      if (isSaved) {
        for (const draftId of drafts) {
          storeDraftGroup(draftId, null);
        }
      }
      return isSaved;
    },
    reorder: async (names: readonly string[], scope: GroupScope): Promise<boolean> => {
      const { groups, projectKeys, sources } = appAtomRegistry.get(groupStateAtom);
      const managed = [...sources].flatMap(([environmentId, source]) =>
        source === "threads" ? [] : [environmentId],
      );
      // A project's first machine leads the order, so it has to hold every group of the project.
      const missing = groupsInScope(groups, scope).flatMap(({ members, name }) =>
        [...new Set(members.map(({ projectKey }) => projectKey))].flatMap((projectKey) => {
          const leads = managed.flatMap((environmentId) =>
            [...(projectKeys.get(environmentId) ?? [])].flatMap(([projectId, key]) =>
              key === projectKey ? [{ environmentId, projectId }] : [],
            ),
          );
          const lead = leads[0];
          return lead === undefined ||
            members.some((member) => member.environmentId === lead.environmentId)
            ? []
            : [{ lead, name }];
        }),
      );
      for (const { lead, name } of missing) {
        if ((await ensure(lead, name)) === null) {
          return false;
        }
      }
      const state = appAtomRegistry.get(groupStateAtom);
      const idsByName = names.map((name) => groupIdsByEnvironment(state, name, scope));
      const results = await Promise.all(
        managed.flatMap((environmentId) => {
          const groupIds = idsByName.flatMap((ids) => [...(ids.get(environmentId) ?? [])]);
          return groupIds.length < 2
            ? []
            : [updateGroups({ environmentId, input: { type: "reorder", groupIds } })];
        }),
      );
      return reportFailures(results, m);
    },
    /** Puts conversations in their project's group, created where missing, or in none for null. */
    assign: async (
      threadRefs: readonly ScopedThreadRef[],
      rawName: string | null,
    ): Promise<boolean> => {
      const name = rawName === null ? null : requireGroupName(rawName, m);
      if (rawName !== null && name === null) {
        return false;
      }
      const threads = threadRefs.flatMap((ref) => {
        const thread = readThreadShell(ref);
        return thread === null ? [] : [thread];
      });
      const targets = new Map<string, Promise<ThreadGroup | null>>();
      const targetKey = (thread: ScopedProjectRef): string =>
        `${thread.environmentId}:${thread.projectId}`;
      for (const thread of threads) {
        if (name !== null && !targets.has(targetKey(thread))) {
          targets.set(targetKey(thread), ensure(thread, name));
        }
      }
      let ensured = true;
      const results = await Promise.all(
        threads.map(async (thread) => {
          const group = (await targets.get(targetKey(thread))) ?? null;
          if (name !== null && group === null) {
            ensured = false;
            return null;
          }
          return setGroup({
            environmentId: thread.environmentId,
            // No expected group: a quick second move starts before this client hears of the first.
            input: { threadId: thread.id, group },
          });
        }),
      );
      return (
        reportFailures(
          results.filter((result) => result !== null),
          m,
        ) && ensured
      );
    },
    /** Moves an unsent draft, with its text, into the group, or out of any for null. */
    assignDraft: async (draftId: DraftId, rawName: string | null): Promise<boolean> => {
      const name = rawName === null ? null : requireGroupName(rawName, m);
      const draft = useComposerDraftStore.getState().getDraftSession(draftId);
      if (draft === null || (rawName !== null && name === null)) {
        return false;
      }
      const group = name === null ? null : await ensure(draft, name);
      if (name !== null && group === null) {
        return false;
      }
      // The draft can be sent, discarded or moved while a group is being created.
      return storeDraftGroup(draftId, group);
    },
  };
}
