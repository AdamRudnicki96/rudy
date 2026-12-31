import { useGT } from "gt-react";
import { HistoryIcon, SquarePenIcon } from "lucide-react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  RefObject,
} from "react";

import { textDirection } from "~/textDirection";

import { useSearchQueryHistoryStore } from "../../searchQueryHistoryStore";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuItemLabel, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SearchField } from "../ui/search-field";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  CONVERSATION_SEARCH_RESULTS_ID,
  conversationSearchResultId,
} from "./ConversationSearchResults";

export interface ConversationToolbarProps {
  readonly searchInputRef: RefObject<HTMLInputElement | null>;
  readonly search: {
    readonly query: string;
    readonly isShowingResults: boolean;
    readonly resultCount: number;
    readonly activeIndex: number;
    readonly onQueryChange: (value: string) => void;
    readonly onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
    readonly onClear: () => void;
  };
  readonly newThread: {
    readonly disabled: boolean;
    readonly shortcutLabel: string | null | undefined;
    readonly inProjectShortcutLabel: string | null | undefined;
    readonly showsInProjectHint: boolean;
    readonly onClick: (event: ReactMouseEvent) => void;
  };
}

export function ConversationToolbar({
  searchInputRef,
  search,
  newThread,
}: ConversationToolbarProps): ReactElement {
  const gt = useGT();
  const history = useSearchQueryHistoryStore();
  const resultsVisible = search.isShowingResults && search.resultCount > 0;
  // Shrinking results can remove the active option; never leave aria-activedescendant pointing at it.
  const activeResultExists = resultsVisible && search.activeIndex < search.resultCount;
  const newThreadLabel = newThread.shortcutLabel
    ? gt`New thread (${{ shortcut: newThread.shortcutLabel }})`
    : gt`New thread`;
  const handleClear = (): void => {
    search.onClear();
    searchInputRef.current?.focus();
  };
  const handleClearHistory = (): void => {
    search.onQueryChange("");
    history.clear();
  };

  return (
    <div className="flex items-center gap-1 pointer-coarse:gap-4">
      <SearchField
        ref={searchInputRef}
        nativeInput
        dir={textDirection(search.query) ?? "auto"}
        className="flex-1"
        value={search.query}
        onChange={(event) => search.onQueryChange(event.currentTarget.value)}
        onKeyDown={search.onKeyDown}
        placeholder={gt({ context: "search field placeholder" })`Search`}
        aria-label={gt`Search threads`}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={resultsVisible}
        aria-controls={resultsVisible ? CONVERSATION_SEARCH_RESULTS_ID : undefined}
        aria-activedescendant={
          activeResultExists ? conversationSearchResultId(search.activeIndex) : undefined
        }
        onClear={search.query.trim() === "" ? undefined : handleClear}
        clearLabel={gt`Clear thread search`}
        trailing={
          history.queries.length > 0 && (
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    size="icon-micro"
                    variant="ghost-muted"
                    className="shrink-0"
                    aria-label={gt`Recent searches`}
                  />
                }
              >
                <HistoryIcon className="size-3" />
              </MenuTrigger>
              <MenuPopup align="end" finalFocus={searchInputRef}>
                {history.queries.map((query) => (
                  <MenuItem key={query} onClick={() => search.onQueryChange(query)}>
                    <MenuItemLabel>{query}</MenuItemLabel>
                  </MenuItem>
                ))}
                <MenuSeparator />
                <MenuItem onClick={handleClearHistory}>
                  <MenuItemLabel>{gt`Clear search history`}</MenuItemLabel>
                </MenuItem>
              </MenuPopup>
            </Menu>
          )
        }
      />
      <SharedTooltipTrigger
        label={
          newThread.showsInProjectHint ? (
            <span className="flex flex-col gap-0.5">
              <span>{newThreadLabel}</span>
              <span className="text-muted-foreground">
                {newThread.inProjectShortcutLabel
                  ? gt`New thread in current project: Shift+click (${{ shortcut: newThread.inProjectShortcutLabel }})`
                  : gt`New thread in current project: Shift+click`}
              </span>
            </span>
          ) : (
            newThreadLabel
          )
        }
        render={
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`New thread`}
            disabled={newThread.disabled}
            onClick={newThread.onClick}
          />
        }
      >
        <SquarePenIcon aria-hidden />
      </SharedTooltipTrigger>
    </div>
  );
}
