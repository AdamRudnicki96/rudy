import type { ConversationSort } from "@t3tools/client-runtime/state/conversation-panel";
import { useGT } from "gt-react";
import {
  HashIcon,
  HistoryIcon,
  HourglassIcon,
  ListFilterIcon,
  type LucideIcon,
  PlusIcon,
  ClockIcon,
} from "lucide-react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  RefObject,
} from "react";

import { textDirection } from "~/textDirection";

import { useSearchQueryHistoryStore } from "../../searchQueryHistoryStore";
import { Button } from "../ui/button";
import {
  Menu,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SearchField } from "../ui/search-field";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  CONVERSATION_SEARCH_RESULTS_ID,
  conversationSearchResultId,
} from "./ConversationSearchResults";

const SORTS = ["next", "recent", "waiting"] as const satisfies readonly ConversationSort[];

const SORT_ICONS = {
  next: ListFilterIcon,
  recent: ClockIcon,
  waiting: HourglassIcon,
} satisfies Record<ConversationSort, LucideIcon>;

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
  readonly grouped: boolean;
  readonly onToggleGrouped: () => void;
  readonly sort: ConversationSort;
  readonly onSortChange: (sort: ConversationSort) => void;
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
  grouped,
  onToggleGrouped,
  sort,
  onSortChange,
  newThread,
}: ConversationToolbarProps): ReactElement {
  const gt = useGT();
  const history = useSearchQueryHistoryStore();
  const resultsVisible = search.isShowingResults && search.resultCount > 0;
  // Shrinking results can remove the active option; never leave aria-activedescendant pointing at it.
  const activeResultExists = resultsVisible && search.activeIndex < search.resultCount;
  const sortLabels = {
    next: gt({ context: "conversation sort order" })`Needs you first`,
    recent: gt({ context: "conversation sort order" })`Recent first`,
    waiting: gt({ context: "conversation sort order" })`Longest wait first`,
  } satisfies Record<ConversationSort, string>;
  const SortIcon = SORT_ICONS[sort];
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
  const handleSortChange = (value: unknown): void => {
    const next = SORTS.find((candidate) => candidate === value);
    if (next !== undefined) {
      onSortChange(next);
    }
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
        label={grouped ? gt`Hide groups` : gt`Show groups`}
        render={
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Show groups`}
            aria-pressed={grouped}
            data-pressed={grouped ? "" : undefined}
            onClick={onToggleGrouped}
          />
        }
      >
        <HashIcon aria-hidden />
      </SharedTooltipTrigger>
      <Menu>
        <SharedTooltipTrigger
          label={sortLabels[sort]}
          render={
            <MenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost-muted"
                  aria-label={gt`Sort conversations: ${{ order: sortLabels[sort] }}`}
                />
              }
            />
          }
        >
          <SortIcon aria-hidden />
        </SharedTooltipTrigger>
        <MenuPopup align="end">
          <MenuRadioGroup value={sort} onValueChange={handleSortChange}>
            {SORTS.map((value) => (
              <MenuRadioItem key={value} value={value} closeOnClick>
                {sortLabels[value]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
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
        <PlusIcon aria-hidden />
      </SharedTooltipTrigger>
    </div>
  );
}
