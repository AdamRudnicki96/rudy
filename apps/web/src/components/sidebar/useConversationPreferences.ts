import type {
  ConversationFilter,
  ConversationSort,
} from "@t3tools/client-runtime/state/conversation-panel";
import * as Schema from "effect/Schema";
import { useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import type { StripState } from "./conversationList.logic";

const GROUPED_KEY = "t3code:sidebar:grouped";
const SORT_KEY = "t3code:sidebar:sort";
const COLLAPSED_GROUPS_KEY = "t3code:sidebar:collapsed-groups";

const sortSchema = Schema.Literals(["next", "recent", "waiting"]);
const collapsedGroupsSchema = Schema.Array(Schema.String);

const DEFAULT_SORT: ConversationSort = "next";
const NO_GROUPS: readonly string[] = [];
const NO_FILTER: ConversationFilter = { states: new Set(), pullRequestsReady: false };

/** Bulk actions must not reach selected rows the list no longer shows. */
function clearSelection(): void {
  useThreadSelectionStore.getState().clearSelection();
}

/** How the panel lists conversations. Filters last until the sidebar closes; the rest is kept. */
export function useConversationPreferences() {
  const [grouped, setGrouped] = useLocalStorage(GROUPED_KEY, true, Schema.Boolean);
  const [sort, setSort] = useLocalStorage(SORT_KEY, DEFAULT_SORT, sortSchema);
  const [collapsedNames, setCollapsedNames] = useLocalStorage(
    COLLAPSED_GROUPS_KEY,
    NO_GROUPS,
    collapsedGroupsSchema,
  );
  const [filter, setFilter] = useState(NO_FILTER);

  return {
    grouped,
    toggleGrouped: () => setGrouped((current) => !current),
    sort,
    setSort,
    collapsedGroups: new Set(collapsedNames),
    toggleGroup: useStableCallback((name: string): void => {
      clearSelection();
      setCollapsedNames((current) =>
        current.includes(name) ? current.filter((other) => other !== name) : [...current, name],
      );
    }),
    expandGroup: useStableCallback((name: string): void =>
      setCollapsedNames((current) =>
        current.includes(name) ? current.filter((other) => other !== name) : current,
      ),
    ),
    renameCollapsedGroup: useStableCallback((from: string, to: string): void =>
      setCollapsedNames((current) =>
        current.includes(from)
          ? [...current.filter((name) => name !== from && name !== to), to]
          : current,
      ),
    ),
    filter,
    toggleState: (state: StripState): void => {
      clearSelection();
      setFilter((current) => {
        const states = new Set(current.states);
        if (!states.delete(state)) {
          states.add(state);
        }
        return { ...current, states };
      });
    },
    togglePullRequests: (): void => {
      clearSelection();
      setFilter((current) => ({ ...current, pullRequestsReady: !current.pullRequestsReady }));
    },
    clearFilter: useStableCallback((): void => setFilter(NO_FILTER)),
  };
}

export type ConversationPreferences = ReturnType<typeof useConversationPreferences>;
