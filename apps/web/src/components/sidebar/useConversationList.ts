import {
  holdOpenedConversation,
  type OpenedConversation,
} from "@t3tools/client-runtime/state/conversation-panel";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useEffect, useState } from "react";

import {
  type GroupScope,
  useConversationGroupNames,
  useConversationGroups,
  useDraftGroupNames,
} from "../../state/conversationGroups";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import {
  buildConversationItems,
  buildConversationListView,
  type ConversationListFilter,
  type ConversationListItem,
  type ConversationListView,
  type ConversationPlace,
  draftRowKey,
  orderGroupNames,
  releaseLandedMoves,
  threadShellKey,
} from "./conversationList.logic";
import type { ConversationMovesState } from "./useConversationMoves";
import type { SidebarDraft } from "./useSidebarDrafts";

export interface UseConversationListArgs {
  /** The threads in the project scope; snoozed and settled ones as far as they are listed. */
  readonly threads: Readonly<Record<ConversationPlace, readonly EnvironmentThreadShell[]>>;
  readonly drafts: readonly SidebarDraft[];
  /** The open thread's shell, also when another project lists it. */
  readonly openThread: EnvironmentThreadShell | null;
  readonly openDraftId: string | null;
  readonly now: string;
  readonly moves: ConversationMovesState;
  readonly groupScope: GroupScope;
  readonly filter: ConversationListFilter;
  readonly groupQuery: string | null;
  readonly collapsedGroups: ReadonlySet<string>;
  readonly newGroups: ReadonlySet<string>;
  readonly onGroupsUsed: (names: readonly string[]) => void;
}

export interface ConversationListState {
  readonly items: readonly ConversationListItem[];
  readonly itemByKey: ReadonlyMap<string, ConversationListItem>;
  readonly groupNames: readonly string[];
  readonly view: ConversationListView;
}

const NO_ITEMS: readonly ConversationListItem[] = [];

export function useConversationList(args: UseConversationListArgs): ConversationListState {
  const { drafts, onGroupsUsed, openDraftId, openThread, threads } = args;
  const { groupOrder, moves, setGroupOrder, setMoves } = args.moves;
  const groups = useConversationGroups(args.groupScope);
  const threadGroupName = useConversationGroupNames();
  const draftGroupName = useDraftGroupNames();
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const [held, setHeld] = useState<OpenedConversation | null>(null);
  const [items, setItems] = useState(NO_ITEMS);

  const lastVisitedAtOf = (thread: EnvironmentThreadShell, key: string): string | undefined =>
    resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisits[key]);
  const openKey =
    openDraftId !== null
      ? draftRowKey(openDraftId)
      : openThread === null
        ? null
        : threadShellKey(openThread);
  const nextHeld = holdOpenedConversation(
    held,
    openKey === null
      ? null
      : {
          key: openKey,
          thread: { latestRun: openDraftId === null ? (openThread?.latestRun ?? null) : null },
          lastVisitedAt:
            openDraftId !== null || openThread === null
              ? null
              : lastVisitedAtOf(openThread, openKey),
        },
  );
  if (nextHeld !== held) {
    setHeld(nextHeld);
  }

  const threadByKey = new Map(
    [...threads.list, ...threads.snoozed, ...threads.settled].map((thread) => [
      threadShellKey(thread),
      thread,
    ]),
  );
  const draftByKey = new Map(drafts.map((draft) => [draftRowKey(draft.draftId), draft.session]));
  const currentMoves = releaseLandedMoves(moves, {
    groupName: (key) => {
      const thread = threadByKey.get(key);
      const draft = draftByKey.get(key);
      return thread !== undefined
        ? threadGroupName(thread)
        : draft !== undefined
          ? draftGroupName(draft)
          : undefined;
    },
    pinOrderKey: (key) => threadByKey.get(key)?.pinOrderKey,
  });
  if (currentMoves !== moves) {
    setMoves(currentMoves);
  }
  const names = groups.map((group) => group.name);
  const groupNames = orderGroupNames(names, groupOrder);
  if (groupOrder !== null && groupNames.every((name, index) => name === names[index])) {
    setGroupOrder(null);
  }

  const nextItems = buildConversationItems({
    threads,
    drafts,
    held: nextHeld,
    now: args.now,
    moves: currentMoves,
    lastVisitedAtOf,
    threadGroupName,
    draftGroupName,
    previous: items,
  });
  if (nextItems !== items) {
    setItems(nextItems);
  }
  const usedGroups = nextItems.flatMap(({ groupName }) =>
    groupName !== null && args.newGroups.has(groupName) ? [groupName] : [],
  );
  const usedGroupsKey = [...new Set(usedGroups)].join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the stored new-group marks; a conversation can enter a group from any screen, or another machine
  useEffect(() => {
    if (usedGroupsKey !== "") {
      onGroupsUsed(usedGroupsKey.split("\n"));
    }
  }, [onGroupsUsed, usedGroupsKey]);
  return {
    items: nextItems,
    itemByKey: new Map(nextItems.map((item) => [item.key, item])),
    groupNames,
    view: buildConversationListView({
      items: nextItems,
      groupNames,
      newGroups: args.newGroups,
      filter: args.filter,
      groupQuery: args.groupQuery,
      collapsedGroups: args.collapsedGroups,
      openKey,
    }),
  };
}
