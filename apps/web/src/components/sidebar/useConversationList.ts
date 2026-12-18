import {
  type ConversationFilter,
  type ConversationSort,
  holdOpenedConversation,
  type OpenedConversation,
} from "@t3tools/client-runtime/state/conversation-panel";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useState } from "react";

import {
  useConversationGroupNames,
  useConversationGroups,
  useDraftGroupNames,
} from "../../state/conversationGroups";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import {
  buildConversationItems,
  buildConversationListView,
  type ConversationListItem,
  type ConversationListView,
  draftRowKey,
  orderGroupNames,
  releaseLandedMoves,
  threadShellKey,
} from "./conversationList.logic";
import type { ConversationMovesState } from "./useConversationMoves";
import type { SidebarDraft } from "./useSidebarDrafts";

export interface UseConversationListArgs {
  /** The conversations neither snoozed nor settled, in the project scope. */
  readonly threads: readonly EnvironmentThreadShell[];
  readonly drafts: readonly SidebarDraft[];
  /** The open thread's shell, also when a shelf or another project lists it. */
  readonly openThread: EnvironmentThreadShell | null;
  readonly openDraftId: string | null;
  readonly now: string;
  readonly moves: ConversationMovesState;
  readonly grouped: boolean;
  readonly sort: ConversationSort;
  readonly filter: ConversationFilter;
  readonly groupQuery: string | null;
  readonly collapsedGroups: ReadonlySet<string>;
}

export interface ConversationListState {
  readonly items: readonly ConversationListItem[];
  readonly itemByKey: ReadonlyMap<string, ConversationListItem>;
  readonly groupNames: readonly string[];
  readonly view: ConversationListView;
}

const NO_ITEMS: readonly ConversationListItem[] = [];

export function useConversationList(args: UseConversationListArgs): ConversationListState {
  const { drafts, openDraftId, openThread, threads } = args;
  const { groupOrder, moves, setGroupOrder, setMoves } = args.moves;
  const groups = useConversationGroups();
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

  const threadByKey = new Map(threads.map((thread) => [threadShellKey(thread), thread]));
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
  return {
    items: nextItems,
    itemByKey: new Map(nextItems.map((item) => [item.key, item])),
    groupNames,
    view: buildConversationListView({
      items: nextItems,
      groupNames,
      grouped: args.grouped,
      sort: args.sort,
      filter: args.filter,
      groupQuery: args.groupQuery,
      collapsedGroups: args.collapsedGroups,
      openKey,
    }),
  };
}
