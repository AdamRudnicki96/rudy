import { useDraggable } from "@dnd-kit/core";
import { type ContextMenuSource } from "@t3tools/contracts/ipc";
import type { ConversationCounts } from "@t3tools/client-runtime/state/conversation-panel";
import { useGT } from "gt-react";
import { HashIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
import { type MouseEvent as ReactMouseEvent, type ReactElement, useState } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { contextMenuSourceOf } from "../../contextMenuSource";
import { InlineNameInput, RowActionButton } from "./ConversationRowFrame";
import { groupDragId } from "./conversationDrag";
import { groupRowKey } from "./conversationList.logic";

export interface ConversationGroupActions {
  readonly onToggle: (name: string) => void;
  readonly onStartConversation: (name: string) => void;
  readonly onRename: (from: string, to: string) => void;
  readonly onCancelRename: () => void;
  readonly onContextMenu: (
    name: string,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}

export interface ConversationGroupHeaderProps {
  readonly name: string;
  readonly collapsed: boolean;
  readonly needsUser: boolean;
  readonly counts: ConversationCounts;
  readonly isRenaming: boolean;
  readonly canEdit: boolean;
  /** A filtered list shows every match, so its groups neither collapse nor move. */
  readonly isFiltering: boolean;
  readonly actions: ConversationGroupActions;
}

export function ConversationGroupHeader({
  name,
  collapsed,
  needsUser,
  counts,
  isRenaming,
  canEdit,
  isFiltering,
  actions,
}: ConversationGroupHeaderProps): ReactElement {
  const gt = useGT();
  const rowKey = groupRowKey(name);
  const { listeners, setNodeRef } = useDraggable({
    id: groupDragId(name),
    disabled: !canEdit || isFiltering || isRenaming,
  });
  const { answer, fix, merge } = counts.states;
  const waitingCount = isFiltering ? 0 : answer + fix + merge;
  const handleToggle = (): void => {
    if (!isFiltering) {
      actions.onToggle(name);
    }
  };
  const handleStart = (): void => actions.onStartConversation(name);
  const handleMenuClick = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    actions.onContextMenu(name, { x: bounds.left, y: bounds.bottom }, contextMenuSourceOf(event));
  };
  const handleRename = (next: string): void => actions.onRename(name, next);
  const handleContextMenu = (event: ReactMouseEvent): void => {
    event.preventDefault();
    if (!canEdit) {
      return;
    }
    actions.onContextMenu(name, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
  };

  if (isRenaming) {
    return (
      <li className="list-none">
        <ConversationGroupNameField
          initialName={name}
          onCommit={handleRename}
          onCancel={actions.onCancelRename}
        />
      </li>
    );
  }
  return (
    <li
      className="group/conversation-group flex h-8 list-none items-center rounded-md hover:bg-sidebar-row-hover"
      onContextMenu={handleContextMenu}
    >
      <button
        ref={setNodeRef}
        type="button"
        data-sidebar-row={rowKey}
        data-testid="sidebar-conversation-group"
        aria-expanded={isFiltering ? undefined : !collapsed}
        onClick={handleToggle}
        {...listeners}
        className={cn(
          "flex h-full min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          isFiltering ? "cursor-default" : "cursor-pointer",
          needsUser && !isFiltering
            ? "font-semibold text-sidebar-foreground"
            : "text-sidebar-muted-foreground group-hover/conversation-group:text-sidebar-foreground",
        )}
      >
        <HashIcon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate" dir={textDirection(name)}>
          {name}
        </span>
      </button>
      {canEdit && (
        <span className="hidden shrink-0 items-center pe-1 group-any-hover/conversation-group:flex group-has-[:focus-visible]/conversation-group:flex pointer-coarse:flex">
          <RowActionButton
            label={gt`New thread in ${{ name }}`}
            data-sidebar-action-for={rowKey}
            onClick={handleStart}
          >
            <PlusIcon aria-hidden className="size-3.5" />
          </RowActionButton>
          <RowActionButton
            label={gt`Options for ${{ name }}`}
            aria-haspopup="menu"
            data-sidebar-action-for={rowKey}
            onClick={handleMenuClick}
          >
            <MoreHorizontalIcon aria-hidden className="size-3.5" />
          </RowActionButton>
        </span>
      )}
      {waitingCount > 0 && (
        <span
          role="img"
          aria-label={gt`Waiting for you: ${{ count: waitingCount }}`}
          className="me-2 flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-2xs font-semibold text-white tabular-nums"
        >
          {waitingCount > 99 ? "99+" : waitingCount}
        </span>
      )}
    </li>
  );
}

export interface ConversationGroupNameFieldProps {
  readonly initialName: string;
  /** Gets what was typed; an empty or unchanged name cancels instead. */
  readonly onCommit: (name: string) => void;
  readonly onCancel: () => void;
}

export function ConversationGroupNameField({
  initialName,
  onCommit,
  onCancel,
}: ConversationGroupNameFieldProps): ReactElement {
  const gt = useGT();
  const [name, setName] = useState(initialName);
  const handleCommit = (): void => {
    const typed = name.trim();
    if (typed === "" || typed === initialName) {
      onCancel();
    } else {
      onCommit(typed);
    }
  };
  return (
    <div className="flex h-8 items-center gap-2 px-2">
      <HashIcon aria-hidden className="size-4 shrink-0 text-sidebar-muted-foreground" />
      <InlineNameInput
        label={gt`Tag name`}
        placeholder={gt`Tag name`}
        value={name}
        onChange={setName}
        onCommit={handleCommit}
        onCancel={onCancel}
      />
    </div>
  );
}
