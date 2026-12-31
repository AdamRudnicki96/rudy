import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type ConversationCounts,
  type ConversationFilter,
  type ConversationGroupSection,
  type ConversationItem,
  type ConversationState,
  type ConversationStatus,
  countConversationStates,
  filterConversations,
  groupConversations,
  heldLastVisitedAt,
  type OpenedConversation,
  resolveConversationState,
  sortConversations,
} from "@t3tools/client-runtime/state/conversation-panel";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import {
  planPinnedReorder,
  resolveSettledThreadTimestamp,
  sortPinnedThreadsByOrderKey,
} from "@t3tools/client-runtime/state/thread-sort";
import { normalizeThreadGroupName } from "@t3tools/shared/threadGroupRegistry";

import type { DraftId, DraftSessionState } from "../../composerDraftStore";

export type ConversationShelf = "snoozed" | "settled";

/** Where a conversation is: among the open ones, or in a list only its filter shows. */
export type ConversationPlace = "list" | ConversationShelf;

interface ListItem extends ConversationItem {
  readonly place: ConversationPlace;
  readonly pinned: boolean;
}

export interface ThreadListItem extends ListItem {
  readonly kind: "thread";
}

export interface DraftListItem extends ListItem {
  readonly kind: "draft";
  readonly draftId: DraftId;
}

export type ConversationListItem = ThreadListItem | DraftListItem;

export const STRIP_STATES = [
  "answer",
  "fix",
  "merge",
  "read",
  "run",
] as const satisfies readonly ConversationState[];

export type StripState = (typeof STRIP_STATES)[number];

export function draftRowKey(draftId: string): string {
  return `draft:${draftId}`;
}

export function groupRowKey(name: string): string {
  return `group:${name}`;
}

export function threadShellKey(
  thread: Pick<EnvironmentThreadShell, "environmentId" | "id">,
): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

/** Changes the user just made, shown until the server's data agrees. */
export interface ConversationMoves {
  readonly groups: ReadonlyMap<string, string | null>;
  readonly pinOrderKeys: ReadonlyMap<string, string>;
}

export const NO_CONVERSATION_MOVES: ConversationMoves = {
  groups: new Map(),
  pinOrderKeys: new Map(),
};

/** Drops the moves the server's data now shows, and those of conversations that left the list. */
export function releaseLandedMoves(
  moves: ConversationMoves,
  actual: {
    readonly groupName: (key: string) => string | null | undefined;
    readonly pinOrderKey: (key: string) => string | null | undefined;
  },
): ConversationMoves {
  const groups = [...moves.groups].filter(([key, name]) => {
    const current = actual.groupName(key);
    return current !== undefined && current !== name;
  });
  const pinOrderKeys = [...moves.pinOrderKeys].filter(([key, orderKey]) => {
    const current = actual.pinOrderKey(key);
    return current !== undefined && current !== orderKey;
  });
  const isUnchanged =
    groups.length === moves.groups.size && pinOrderKeys.length === moves.pinOrderKeys.size;
  return isUnchanged ? moves : { groups: new Map(groups), pinOrderKeys: new Map(pinOrderKeys) };
}

function sameItem(left: ConversationListItem, right: ConversationListItem): boolean {
  return (
    left.status === right.status &&
    left.place === right.place &&
    left.groupName === right.groupName &&
    left.createdAt === right.createdAt &&
    left.pinOrderKey === right.pinOrderKey &&
    left.pinned === right.pinned
  );
}

/** Returns `previous`, or its items, wherever nothing changed, so memoized rows hold still. */
export function buildConversationItems(input: {
  readonly threads: Readonly<Record<ConversationPlace, readonly EnvironmentThreadShell[]>>;
  readonly drafts: ReadonlyArray<{
    readonly draftId: DraftId;
    readonly session: DraftSessionState;
  }>;
  readonly held: OpenedConversation | null;
  readonly now: string;
  readonly moves: ConversationMoves;
  readonly lastVisitedAtOf: (thread: EnvironmentThreadShell, key: string) => string | undefined;
  readonly threadGroupName: (thread: EnvironmentThreadShell) => string | null;
  readonly draftGroupName: (draft: DraftSessionState) => string | null;
  readonly previous: readonly ConversationListItem[];
}): readonly ConversationListItem[] {
  const { held, moves, now, previous } = input;
  const previousByKey = new Map(previous.map((item) => [item.key, item]));
  const groupOf = (key: string, name: string | null) => {
    const moved = moves.groups.get(key);
    return moved === undefined ? name : moved;
  };
  const reuse = (item: ConversationListItem) => {
    const before = previousByKey.get(item.key);
    return before !== undefined && sameItem(before, item) ? before : item;
  };
  const drafts = input.drafts.map(({ draftId, session }) => {
    const key = draftRowKey(draftId);
    const before = previousByKey.get(key)?.status;
    const status: ConversationStatus =
      before?.state === "draft" && before.since === session.createdAt
        ? before
        : { state: "draft", variant: "draft", since: session.createdAt };
    return reuse({
      kind: "draft",
      place: "list",
      key,
      draftId,
      status,
      groupName: groupOf(key, input.draftGroupName(session)),
      createdAt: session.createdAt,
      pinOrderKey: null,
      pinned: false,
    });
  });
  const listed = input.threads.list.map((thread) => {
    const key = threadShellKey(thread);
    const pinned = thread.pinnedAt != null;
    const status = resolveConversationState(
      thread,
      {
        lastVisitedAt: heldLastVisitedAt(held, {
          key,
          thread,
          lastVisitedAt: input.lastVisitedAtOf(thread, key),
        }),
        wokeAt: threadWokeAt(thread, { now }),
        pinned,
      },
      previousByKey.get(key)?.status,
    );
    return reuse({
      kind: "thread",
      place: "list",
      key,
      status,
      groupName: groupOf(key, input.threadGroupName(thread)),
      createdAt: thread.createdAt,
      pinOrderKey: moves.pinOrderKeys.get(key) ?? thread.pinOrderKey ?? null,
      pinned,
    });
  });
  const shelve = (place: ConversationShelf) => (thread: EnvironmentThreadShell) => {
    const key = threadShellKey(thread);
    const since =
      (place === "snoozed" ? thread.snoozedUntil : resolveSettledThreadTimestamp(thread)) ??
      thread.createdAt;
    const before = previousByKey.get(key)?.status;
    const status: ConversationStatus =
      before?.variant === "idle" && before.pullRequest === null && before.since === since
        ? before
        : { state: "idle", variant: "idle", pullRequest: null, since };
    return reuse({
      kind: "thread",
      place,
      key,
      status,
      groupName: groupOf(key, input.threadGroupName(thread)),
      createdAt: thread.createdAt,
      pinOrderKey: null,
      pinned: false,
    });
  };
  const items = [
    ...drafts,
    ...listed,
    ...input.threads.snoozed.map(shelve("snoozed")),
    ...input.threads.settled.map(shelve("settled")),
  ];
  return items.length === previous.length && items.every((item, index) => item === previous[index])
    ? previous
    : items;
}

/** The group name a `#` search starts with; null when the text is an ordinary search. */
export function parseGroupQuery(query: string): string | null {
  const trimmed = query.trim();
  return trimmed.startsWith("#") ? (normalizeThreadGroupName(trimmed) ?? "") : null;
}

export interface ConversationListFilter extends ConversationFilter {
  /** Lists these instead of the open conversations. */
  readonly shelf: ConversationShelf | null;
}

export interface ConversationListSection extends ConversationGroupSection<ConversationListItem> {
  readonly collapsed: boolean;
  /** Every item, or only the open conversation while collapsed. */
  readonly visibleItems: readonly ConversationListItem[];
}

export interface ConversationListView {
  /** Over every open conversation in the project scope, whatever the filters hide. */
  readonly counts: ConversationCounts;
  /** Something narrows the list, so nothing is collapsed and no empty group shows. */
  readonly isFiltering: boolean;
  readonly sections: readonly ConversationListSection[];
  readonly orderedKeys: readonly string[];
}

function chooseItems(
  items: readonly ConversationListItem[],
  filter: ConversationListFilter,
  openKey: string | null,
): readonly ConversationListItem[] {
  if (filter.shelf !== null) {
    return items.filter((item) => item.place === filter.shelf);
  }
  const listed = items.filter((item) => item.place === "list");
  const passing = new Set(filterConversations(listed, filter));
  const hasFilter = filter.states.size > 0 || filter.pullRequestsReady;
  return [
    ...sortConversations(
      // A shortcut or the palette can open a draft while a filter that has no drafts is on.
      listed.filter((item) => passing.has(item) || (item.kind === "draft" && item.key === openKey)),
    ),
    // The open conversation keeps its row after it is snoozed or settled.
    ...items.filter((item) => !hasFilter && item.place !== "list" && item.key === openKey),
  ];
}

export function buildConversationListView(input: {
  readonly items: readonly ConversationListItem[];
  readonly groupNames: readonly string[];
  /** Groups to show although nothing is in them yet. */
  readonly newGroups: ReadonlySet<string>;
  readonly filter: ConversationListFilter;
  readonly groupQuery: string | null;
  readonly collapsedGroups: ReadonlySet<string>;
  readonly openKey: string | null;
}): ConversationListView {
  const { filter, groupQuery, items, openKey } = input;
  const isFiltering =
    filter.shelf !== null ||
    filter.states.size > 0 ||
    filter.pullRequestsReady ||
    groupQuery !== null;
  const chosen = chooseItems(items, filter, openKey).filter(
    (item) => groupQuery === null || item.groupName?.startsWith(groupQuery) === true,
  );
  const usedNames = new Set(chosen.map((item) => item.groupName));
  const grouped = groupConversations(
    chosen,
    input.groupNames.filter((name) => usedNames.has(name) || input.newGroups.has(name)),
    { dropEmpty: isFiltering },
  );
  // Settled conversations load page by page, mostly untagged ones; above the tags they would push
  // the tags away on every page.
  const ordered =
    filter.shelf === "settled"
      ? [
          ...grouped.filter((section) => section.name !== null),
          ...grouped.filter((section) => section.name === null),
        ]
      : grouped;
  const sections = ordered.map((section) => {
    const collapsed =
      !isFiltering && section.name !== null && input.collapsedGroups.has(section.name);
    return {
      ...section,
      collapsed,
      visibleItems: collapsed
        ? section.items.filter((item) => item.key === openKey)
        : section.items,
    };
  });
  return {
    counts: countConversationStates(items.filter((item) => item.place === "list")),
    isFiltering,
    sections,
    orderedKeys: sections.flatMap((section) => section.visibleItems.map((item) => item.key)),
  };
}

/**
 * Display names in the order the user left them. `moved` is a reorder the server has yet to
 * confirm; groups it does not know keep their place at the end.
 */
export function orderGroupNames(
  names: readonly string[],
  moved: readonly string[] | null,
): readonly string[] {
  if (moved === null) {
    return names;
  }
  const known = new Set(names);
  const ordered = moved.filter((name) => known.has(name));
  const placed = new Set(ordered);
  return [...ordered, ...names.filter((name) => !placed.has(name))];
}

/** `moved` takes the place of `target`, as rows do in a sortable list. */
export function moveToPlaceOf<T>(order: readonly T[], moved: T, target: T): readonly T[] {
  const from = order.indexOf(moved);
  const to = order.indexOf(target);
  if (from === -1 || to === -1 || from === to) {
    return order;
  }
  const next = order.filter((entry) => entry !== moved);
  next.splice(to, 0, moved);
  return next;
}

/** The key writes that put one pinned conversation in another's place. */
export function planPinMove(input: {
  readonly items: readonly ConversationListItem[];
  /** Every pinned thread's stored key, also outside the project scope. */
  readonly keysById: ReadonlyMap<string, string | null>;
  readonly writableIds: ReadonlySet<string>;
  readonly movedKey: string;
  readonly targetKey: string;
}): ReturnType<typeof planPinnedReorder> {
  const pinnedOrder = sortPinnedThreadsByOrderKey(
    input.items
      .filter((item) => item.pinned)
      .map(({ key, createdAt, pinOrderKey }) => ({ id: key, createdAt, pinOrderKey })),
  ).map((pin) => pin.id);
  const orderedIds = moveToPlaceOf(pinnedOrder, input.movedKey, input.targetKey);
  return orderedIds === pinnedOrder
    ? []
    : planPinnedReorder({
        orderedIds,
        keysById: input.keysById,
        movedId: input.movedKey,
        writableIds: input.writableIds,
      });
}
