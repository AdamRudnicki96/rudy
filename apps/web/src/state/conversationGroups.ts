import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { type ThreadGroup } from "@t3tools/contracts/orchestrationV2";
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
  type GroupSource,
  type GroupState,
  launchGroup,
  namedDraftGroup,
  registryOf,
  threadGroupName,
} from "./conversationGroups.logic";
import { readThreadShell, readThreadShells } from "./entities";
import { environmentPresentations } from "./presentation";
import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { environmentThreadShells, threadEnvironment } from "./threads";
import { useOrchestrationCommand } from "./use-orchestration-command";
import { waitForAtomValue } from "./waitForAtomValue";

export type { ConversationGroup } from "./conversationGroups.logic";

const EMPTY_THREAD_GROUPS: GroupState["threadGroups"] = new Map();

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
      next.set(environmentId, config.settings.threadGroupRegistry ?? "unseeded");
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
  const found = new Map(derived.map(([id]) => [id, new Map<string, ThreadGroup>()]));
  for (const thread of get(environmentThreadShells.threadShellsAtom)) {
    if (thread.group != null && thread.archivedAt === null) {
      const groups = found.get(thread.environmentId);
      if (groups !== undefined && !groups.has(thread.group.id)) {
        groups.set(thread.group.id, thread.group);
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
        groups.every((group, index) => shallow(group, before[index]))
      );
    });
  return unchanged ? previous : next;
}).pipe(Atom.withLabel("web-conversation-groups-from-threads"));

const groupStateAtom = Atom.make((get) =>
  buildGroupState(get(groupSourcesAtom), get(threadGroupsAtom)),
).pipe(Atom.withLabel("web-conversation-group-state"));

const threadGroupNamesAtom = Atom.make((get) => {
  const state = get(groupStateAtom);
  return (thread: GroupedThread) => threadGroupName(state, thread);
}).pipe(Atom.withLabel("web-conversation-group-names"));

const draftGroupNamesAtom = Atom.make((get) => {
  const state = get(groupStateAtom);
  return (draft: GroupedDraft) => draftGroupName(state, draft);
}).pipe(Atom.withLabel("web-draft-group-names"));

/** Every machine's groups, merged by name, in the primary machine's order first. */
export function useConversationGroups(): readonly ConversationGroup[] {
  return useAtomValue(groupStateAtom).groups;
}

/** Resolves the current group name of a thread the server has, or null without one. */
export function useConversationGroupNames(): (thread: GroupedThread) => string | null {
  return useAtomValue(threadGroupNamesAtom);
}

/** `useConversationGroupNames` for unsent drafts, which keep their group between machines. */
export function useDraftGroupNames(): (draft: GroupedDraft) => string | null {
  return useAtomValue(draftGroupNamesAtom);
}

function readConversationGroups(): readonly ConversationGroup[] {
  return appAtomRegistry.get(groupStateAtom).groups;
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

/** What a draft stores for the group called `name`. The id follows a later rename or merge. */
export function draftGroupFor(name: string, environmentId: EnvironmentId): ThreadGroup | null {
  return namedDraftGroup(appAtomRegistry.get(groupStateAtom), name, environmentId, randomUUID);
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
function unregisteredDraftsIn(state: GroupState, name: string): readonly DraftId[] {
  return Object.entries(useComposerDraftStore.getState().draftThreadsByThreadKey).flatMap(
    ([key, draft]) =>
      state.sources.get(draft.environmentId) === "threads" && draftGroupName(state, draft) === name
        ? [DraftId.make(key)]
        : [],
  );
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
    title: m(msg("Could not update the group")),
    description:
      thrownErrorMessage(squashAtomCommandFailure(failed), m) ??
      m(msg("Check the connection and try again.")),
  });
  return false;
}

function reportUnsupported(m: MessageResolver): void {
  toastManager.add({
    type: "error",
    title: m(msg("Could not update the group")),
    description: m(msg("This machine's server does not support groups. Update Rudy on it.")),
  });
}

/** Null, with a toast, when the text has no letter or number. */
function requireGroupName(raw: string, m: MessageResolver): string | null {
  const name = normalizeThreadGroupName(raw);
  if (name === null) {
    toastManager.add({
      type: "error",
      title: m(msg("A group name needs at least one letter or number.")),
    });
  }
  return name;
}

/**
 * Changes the user's groups on every machine that has them. Failures show a toast, and the
 * promises settle with whether the change was saved.
 */
export function useConversationGroupActions() {
  const m = useMessages();
  const updateGroups = useOrchestrationCommand(threadEnvironment.updateGroups, {
    reportFailure: false,
  });
  const setGroup = useOrchestrationCommand(threadEnvironment.setGroup, { reportFailure: false });

  const ensure = async (
    environmentId: EnvironmentId,
    name: string,
  ): Promise<ThreadGroup | null> => {
    const state = appAtomRegistry.get(groupStateAtom);
    const source = state.sources.get(environmentId);
    if (source === undefined) {
      reportUnsupported(m);
      return null;
    }
    const existing = existingGroup(state, environmentId, name);
    if (existing !== undefined && source !== "unseeded") {
      return existing;
    }
    if (source === "threads") {
      return { id: randomUUID(), name };
    }
    const created = await updateGroups({ environmentId, input: { type: "create", name } });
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
      predicate: (next) => existingGroup(next, environmentId, name) !== undefined,
      timeoutMs: 2_000,
    });
    return { id: groupId, name };
  };

  /** On a server without a registry, a group changes by rewriting the threads in it. */
  const setThreadsGroup = (
    environmentId: EnvironmentId,
    name: string,
    next: (current: ThreadGroup) => ThreadGroup | null,
  ) =>
    readThreadShells().flatMap((thread) => {
      const current = thread.group;
      return thread.environmentId !== environmentId ||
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

  const membersByEnvironment = (name: string) =>
    new Map(
      readConversationGroups()
        .find((group) => group.name === name)
        ?.members.map((member) => [member.environmentId, member.groupId]),
    );

  return {
    /**
     * The normalized name of the new or existing group, or null when it was not saved. A server
     * without a registry keeps a group only while it has members, so an empty one needs another.
     */
    create: async (
      rawName: string,
      { isEmpty }: { readonly isEmpty: boolean },
    ): Promise<string | null> => {
      const name = requireGroupName(rawName, m);
      if (name === null || readConversationGroups().some((group) => group.name === name)) {
        return name;
      }
      const candidates = [...appAtomRegistry.get(groupStateAtom).sources]
        .filter(([, source]) => source !== "threads")
        .map(([environmentId]) => environmentId);
      if (candidates.length === 0 && !isEmpty) {
        return name;
      }
      const presentations = appAtomRegistry.get(environmentPresentations.presentationsAtom);
      // The primary environment comes first.
      const environmentId =
        candidates.find((id) => presentations.get(id)?.connection.phase === "connected") ??
        candidates[0];
      if (environmentId === undefined) {
        reportUnsupported(m);
        return null;
      }
      return (await ensure(environmentId, name)) === null ? null : name;
    },
    /** Renaming to another group's name merges the two. */
    rename: async (from: string, to: string): Promise<boolean> => {
      const name = requireGroupName(to, m);
      if (name === null) {
        return false;
      }
      if (name === from) {
        return true;
      }
      const state = appAtomRegistry.get(groupStateAtom);
      const drafts = unregisteredDraftsIn(state, from);
      const results = await Promise.all(
        [...membersByEnvironment(from)].flatMap<GroupChange>(([environmentId, groupId]) =>
          state.sources.get(environmentId) === "threads"
            ? setThreadsGroup(
                environmentId,
                from,
                (current) => existingGroup(state, environmentId, name) ?? { id: current.id, name },
              )
            : [updateGroups({ environmentId, input: { type: "rename", groupId, name } })],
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
    /** Its conversations and drafts become ungrouped. */
    remove: async (name: string): Promise<boolean> => {
      const state = appAtomRegistry.get(groupStateAtom);
      const drafts = unregisteredDraftsIn(state, name);
      const results = await Promise.all(
        [...membersByEnvironment(name)].flatMap<GroupChange>(([environmentId, groupId]) =>
          state.sources.get(environmentId) === "threads"
            ? setThreadsGroup(environmentId, name, () => null)
            : [updateGroups({ environmentId, input: { type: "delete", groupId } })],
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
    reorder: async (names: readonly string[]): Promise<boolean> => {
      const { sources } = appAtomRegistry.get(groupStateAtom);
      const managed = [...sources].filter(([, source]) => source !== "threads");
      const [first] = managed;
      if (first === undefined) {
        return true;
      }
      // The first machine's order leads, so it has to hold every group for the order to stick.
      for (const name of names) {
        if ((await ensure(first[0], name)) === null) {
          return false;
        }
      }
      const state = appAtomRegistry.get(groupStateAtom);
      const results = await Promise.all(
        managed.flatMap(([environmentId]) => {
          const groupIds = names.flatMap(
            (name) => existingGroup(state, environmentId, name)?.id ?? [],
          );
          return groupIds.length < 2
            ? []
            : [updateGroups({ environmentId, input: { type: "reorder", groupIds } })];
        }),
      );
      return reportFailures(results, m);
    },
    /** Puts conversations in the group, created where it is missing, or in none for null. */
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
      const targets = new Map<EnvironmentId, Promise<ThreadGroup | null>>();
      for (const { environmentId } of threads) {
        if (name !== null && !targets.has(environmentId)) {
          targets.set(environmentId, ensure(environmentId, name));
        }
      }
      let ensured = true;
      const results = await Promise.all(
        threads.map(async (thread) => {
          const group = (await targets.get(thread.environmentId)) ?? null;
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
      const group = name === null ? null : await ensure(draft.environmentId, name);
      if (name !== null && group === null) {
        return false;
      }
      // The draft can be sent, discarded or moved while a group is being created.
      return storeDraftGroup(draftId, group);
    },
  };
}
