import * as Schema from "effect/Schema";
import { useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import type {
  ConversationListFilter,
  ConversationShelf,
  StripState,
} from "./conversationList.logic";

const COLLAPSED_GROUPS_KEY = "t3code:sidebar:collapsed-groups";
const NEW_GROUPS_KEY = "t3code:sidebar:new-groups";

const groupNamesSchema = Schema.Array(Schema.String);

const NO_GROUPS: readonly string[] = [];
const NO_FILTER: ConversationListFilter = {
  states: new Set(),
  pullRequestsReady: false,
  shelf: null,
};

/** Bulk actions must not reach selected rows the list no longer shows. */
function clearSelection(): void {
  useThreadSelectionStore.getState().clearSelection();
}

/** How the panel lists conversations. Filters last until the sidebar closes; the rest is kept. */
export function useConversationPreferences() {
  const [collapsedNames, setCollapsedNames] = useLocalStorage(
    COLLAPSED_GROUPS_KEY,
    NO_GROUPS,
    groupNamesSchema,
  );
  const [newNames, setNewNames] = useLocalStorage(NEW_GROUPS_KEY, NO_GROUPS, groupNamesSchema);
  const [filter, setFilter] = useState(NO_FILTER);

  return {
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
    /** Groups the user added that no conversation has been in yet. */
    newGroups: new Set(newNames),
    addNewGroup: useStableCallback((name: string): void =>
      setNewNames((current) => (current.includes(name) ? current : [...current, name])),
    ),
    dropNewGroups: useStableCallback((names: readonly string[]): void =>
      setNewNames((current) => current.filter((name) => !names.includes(name))),
    ),
    renameGroup: useStableCallback((from: string, to: string): void => {
      const rename = (current: readonly string[]): readonly string[] =>
        current.includes(from)
          ? [...current.filter((name) => name !== from && name !== to), to]
          : current;
      setCollapsedNames(rename);
      setNewNames(rename);
    }),
    filter,
    toggleState: (state: StripState): void => {
      clearSelection();
      setFilter((current) => {
        const states = new Set(current.states);
        if (!states.delete(state)) {
          states.add(state);
        }
        return { ...current, states, shelf: null };
      });
    },
    togglePullRequests: (): void => {
      clearSelection();
      setFilter((current) => ({
        ...current,
        pullRequestsReady: !current.pullRequestsReady,
        shelf: null,
      }));
    },
    /** Snoozed and settled conversations have no state, so no other filter combines with these. */
    toggleShelf: (shelf: ConversationShelf): void => {
      clearSelection();
      setFilter((current) => (current.shelf === shelf ? NO_FILTER : { ...NO_FILTER, shelf }));
    },
    clearFilter: useStableCallback((): void => setFilter(NO_FILTER)),
  };
}

export type ConversationPreferences = ReturnType<typeof useConversationPreferences>;
