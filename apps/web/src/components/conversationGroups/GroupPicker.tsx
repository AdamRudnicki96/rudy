import { type ScopedProjectRef } from "@t3tools/contracts/environment";
import { normalizeThreadGroupName } from "@t3tools/shared/threadGroupRegistry";
import { useGT } from "gt-react";
import { CheckIcon, HashIcon, PlusIcon, XIcon } from "lucide-react";
import { type ChangeEvent, type KeyboardEvent, type ReactElement, useId, useState } from "react";

import { useProjectConversationGroups } from "~/state/conversationGroups";
import { textDirection } from "~/textDirection";

import { SearchField } from "../ui/search-field";

export interface GroupPickerProps {
  /** The projects of what is being grouped; each project has its own groups. */
  projects: readonly ScopedProjectRef[];
  /** The group it is in now, or null. */
  value: string | null;
  /** Gets a group's normalized name, which may be new, or null to leave the current one. */
  onSelect: (name: string | null) => void;
  onClose?: () => void;
}

export type GroupPickerChoice =
  | { readonly kind: "group"; readonly name: string }
  | { readonly kind: "create"; readonly name: string }
  | { readonly kind: "remove" };

/**
 * The rows for what was typed, best first: Enter takes the first one. A new name goes before
 * groups that only contain the text, so it can be created without reaching for the arrow keys.
 */
function groupPickerChoices(
  names: readonly string[],
  query: string,
  value: string | null,
): GroupPickerChoice[] {
  if (query.trim() === "") {
    return [
      ...names.map((name) => ({ kind: "group" as const, name })),
      ...(value === null ? [] : [{ kind: "remove" as const }]),
    ];
  }
  const typed = normalizeThreadGroupName(query);
  if (typed === null) {
    return [];
  }
  const exact = names.filter((name) => name === typed);
  const prefixed = names.filter((name) => name !== typed && name.startsWith(typed));
  const containing = names.filter((name) => name.includes(typed) && !name.startsWith(typed));
  const groups = (matches: readonly string[]) =>
    matches.map((name) => ({ kind: "group" as const, name }));
  return [
    ...groups(exact),
    ...groups(prefixed),
    ...(exact.length > 0 ? [] : [{ kind: "create" as const, name: typed }]),
    ...groups(containing),
  ];
}

/**
 * Finds, creates or clears a group. Goes in a popover without padding. The highlight is kept here
 * because Base UI's Autocomplete holds on to it once the text is cleared, and Enter on an empty
 * field must not move the conversation.
 */
export function GroupPicker({
  projects,
  value,
  onSelect,
  onClose,
}: GroupPickerProps): ReactElement {
  const gt = useGT();
  const groups = useProjectConversationGroups(projects);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const choices = groupPickerChoices(
    groups.map((group) => group.name),
    query,
    value,
  );
  const active = activeIndex === null ? undefined : choices[activeIndex];
  const optionId = (index: number): string => `${listId}-${index}`;

  const choose = (choice: GroupPickerChoice): void => {
    const next = choice.kind === "remove" ? null : choice.name;
    if (next !== value) {
      onSelect(next);
    }
    onClose?.();
  };
  const handleQueryChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.target.value);
    setActiveIndex(event.target.value.trim() === "" ? null : 0);
  };
  const moveActive = (event: KeyboardEvent<HTMLInputElement>, step: 1 | -1): void => {
    event.preventDefault();
    if (choices.length === 0) {
      return;
    }
    const from = activeIndex ?? (step === 1 ? -1 : choices.length);
    const next = (from + step + choices.length) % choices.length;
    setActiveIndex(next);
    event.currentTarget.ownerDocument
      .getElementById(optionId(next))
      ?.scrollIntoView({ block: "nearest" });
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "ArrowDown") {
      moveActive(event, 1);
    } else if (event.key === "ArrowUp") {
      moveActive(event, -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active !== undefined) {
        choose(active);
      }
    } else if (event.key === "Escape" && onClose !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return (
    <div className="flex min-h-0 w-60 flex-col">
      <div className="px-2 pt-2 pb-1">
        <SearchField
          autoFocus
          type="text"
          role="combobox"
          aria-label={gt`Find or create a tag`}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded
          aria-activedescendant={
            active === undefined || activeIndex === null ? undefined : optionId(activeIndex)
          }
          placeholder={gt`Find or create`}
          autoComplete="off"
          spellCheck={false}
          maxLength={80}
          value={query}
          onChange={handleQueryChange}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={gt`Tags`}
        className="flex max-h-64 flex-col overflow-y-auto p-1"
      >
        {choices.map((choice, index) => {
          const handleClick = (): void => choose(choice);
          const handlePointerMove = (): void => setActiveIndex(index);
          const isCurrent = choice.kind === "group" && choice.name === value;
          return (
            <div
              key={choice.kind === "remove" ? "remove" : `${choice.kind}:${choice.name}`}
              id={optionId(index)}
              role="option"
              tabIndex={-1}
              aria-selected={isCurrent}
              data-active={index === activeIndex || undefined}
              className="flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm data-active:bg-accent data-active:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
              onClick={handleClick}
              onPointerMove={handlePointerMove}
            >
              {choice.kind === "remove" ? (
                <>
                  <XIcon aria-hidden />
                  <span className="min-w-0 truncate">{gt`Remove from #${{ name: value }}`}</span>
                </>
              ) : choice.kind === "create" ? (
                <>
                  <PlusIcon aria-hidden />
                  <span className="min-w-0 truncate">{gt`Create #${{ name: choice.name }}`}</span>
                </>
              ) : (
                <>
                  <HashIcon aria-hidden />
                  <span className="min-w-0 flex-1 truncate" dir={textDirection(choice.name)}>
                    {choice.name}
                  </span>
                  {isCurrent ? <CheckIcon aria-hidden /> : null}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
