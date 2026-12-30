import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { normalizeThreadGroupName } from "@t3tools/shared/threadGroupRegistry";
import { msg, useMessages } from "gt-react";
import { useState } from "react";

import type { DraftId } from "../../composerDraftStore";
import { useStableCallback } from "../../hooks/useStableCallback";
import { ensureLocalApi } from "../../localApi";
import {
  readConversationGroupName,
  readDraftGroupName,
  useConversationGroupActions,
} from "../../state/conversationGroups";
import { useComposerDraftStore } from "../../composerDraftStore";
import { readThreadShell } from "../../state/entities";
import { useConnectedEnvironmentIds } from "../../state/environments";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { resolveSidebarReorderableThreadKeys } from "../Sidebar.logic";
import { openConversationGroupPicker } from "./ConversationGroupPickerHost";
import { moveToPlaceOf, planPinMove, threadShellKey } from "./conversationList.logic";
import type { ConversationListState } from "./useConversationList";
import type { ConversationMovesState } from "./useConversationMoves";
import type { ConversationPreferences } from "./useConversationPreferences";
import type { SidebarLookups } from "./useSidebarLookups";
import {
  canOperateThreads,
  checkThreadOperations,
  type SidebarThreadActions,
} from "./useSidebarThreadActions";

/** An open name field: renaming a group, or naming the one these conversations go into. */
export type GroupNaming =
  | { readonly kind: "rename"; readonly name: string }
  | { readonly kind: "create"; readonly keys: readonly string[] };

export interface UseConversationGroupingArgs {
  readonly list: ConversationListState;
  readonly moves: ConversationMovesState;
  readonly preferences: ConversationPreferences;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly serverConfigs: SidebarLookups["serverConfigs"];
  readonly reorderPins: SidebarThreadActions["reorderPins"];
}

/** What the user does to groups and to the order within them. */
export function useConversationGrouping(args: UseConversationGroupingArgs) {
  const { list, moves, preferences } = args;
  const m = useMessages();
  const groupActions = useConversationGroupActions();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const [naming, setNaming] = useState<GroupNaming | null>(null);

  const moveToGroup = useStableCallback((keys: readonly string[], name: string | null): void => {
    const drafts = keys.flatMap((key) => {
      const item = list.itemByKey.get(key);
      return item?.kind === "draft" ? [item.draftId] : [];
    });
    const refs = keys.flatMap((key) =>
      list.itemByKey.get(key)?.kind === "thread" ? (parseScopedThreadKey(key) ?? []) : [],
    );
    if (!checkThreadOperations(refs, false, m)) {
      return;
    }
    const saved = Promise.all([
      refs.length === 0 ? true : groupActions.assign(refs, name),
      ...drafts.map((draftId) => groupActions.assignDraft(draftId, name)),
    ]).then((results) => results.every((isSaved) => isSaved));
    moves.showGroupMove(keys, name, saved);
    if (name !== null) {
      preferences.expandGroup(name);
    }
    if (keys.length > 1) {
      useThreadSelectionStore.getState().clearSelection();
    }
  });
  const commitNew = useStableCallback((typed: string): void => {
    const keys = naming?.kind === "create" ? naming.keys : [];
    setNaming(null);
    void groupActions.create(typed, { isEmpty: keys.length === 0 }).then((name) => {
      if (name !== null && keys.length > 0) {
        moveToGroup(keys, name);
      }
    });
  });
  const reorderPin = useStableCallback((movedKey: string, targetKey: string): void => {
    const pinned = args.threads.filter(
      (thread) => thread.pinnedAt != null && thread.archivedAt === null,
    );
    const writes = planPinMove({
      items: list.items,
      keysById: new Map(
        pinned.map((thread) => [threadShellKey(thread), thread.pinOrderKey ?? null]),
      ),
      writableIds: resolveSidebarReorderableThreadKeys({
        threads: pinned.filter((thread) => canOperateThreads([thread])),
        serverConfigs: args.serverConfigs,
        connectedEnvironmentIds,
      }),
      movedKey,
      targetKey,
    });
    if (writes.length > 0) {
      moves.showPinMove(
        new Map(writes.map((write) => [write.id, write.orderKey])),
        args.reorderPins(writes),
      );
    }
  });

  const removeGroup = async (name: string): Promise<void> => {
    // Archived and older settled members may not be loaded, so an empty list proves nothing.
    const hasConfirmed = await ensureLocalApi().dialogs.confirm(
      [
        m(msg`Delete group "${{ name }}"?`),
        m(msg("Its conversations stay, but are no longer in a group.")),
      ].join("\n"),
      { variant: "destructive" },
    );
    if (hasConfirmed) {
      await groupActions.remove(name);
    }
  };

  return {
    naming,
    moveToGroup,
    reorderPin,
    startNew: useStableCallback((keys: readonly string[]): void =>
      setNaming({ kind: "create", keys }),
    ),
    commitNew,
    cancelNaming: useStableCallback((): void => setNaming(null)),
    startRename: useStableCallback((name: string): void => setNaming({ kind: "rename", name })),
    rename: useStableCallback((from: string, to: string): void => {
      setNaming(null);
      void groupActions.rename(from, to).then((isSaved) => {
        const name = normalizeThreadGroupName(to);
        if (isSaved && name !== null) {
          preferences.renameCollapsedGroup(from, name);
        }
      });
    }),
    remove: useStableCallback((name: string): void => {
      void removeGroup(name);
    }),
    reorderGroup: useStableCallback((name: string, targetName: string): void => {
      const names = moveToPlaceOf(list.groupNames, name, targetName);
      if (names !== list.groupNames) {
        moves.showGroupOrder(names, groupActions.reorder(names));
      }
    }),
    chooseThreadGroup: useStableCallback(
      (threadRef: ScopedThreadRef, anchor: HTMLElement): void => {
        const thread = readThreadShell(threadRef);
        if (thread !== null) {
          openConversationGroupPicker({
            threads: [threadRef],
            drafts: [],
            value: readConversationGroupName(thread),
            anchor,
          });
        }
      },
    ),
    chooseDraftGroup: useStableCallback((draftId: DraftId, anchor: HTMLElement): void => {
      const session = useComposerDraftStore.getState().getDraftSession(draftId);
      if (session !== null) {
        openConversationGroupPicker({
          threads: [],
          drafts: [draftId],
          value: readDraftGroupName(session),
          anchor,
        });
      }
    }),
  };
}

export type ConversationGrouping = ReturnType<typeof useConversationGrouping>;
