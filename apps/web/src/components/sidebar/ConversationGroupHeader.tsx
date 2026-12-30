import { useDraggable } from "@dnd-kit/core";
import { type ContextMenuSource } from "@t3tools/contracts/ipc";
import type { ConversationCounts } from "@t3tools/client-runtime/state/conversation-panel";
import { useGT } from "gt-react";
import { HashIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { type MouseEvent as ReactMouseEvent, type ReactElement, useState } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { contextMenuSourceOf } from "../../contextMenuSource";
import { InlineNameInput, RowActionButton } from "./ConversationRowFrame";
import { groupDragId } from "./conversationDrag";
import { groupRowKey, STRIP_STATES } from "./conversationList.logic";
import { StripStateIcon, stripStateLabel } from "./conversationStatusPresentation";

export interface ConversationGroupActions {
  readonly onToggle: (name: string) => void;
  readonly onStartConversation: (name: string) => void;
  readonly onStartRename: (name: string) => void;
  readonly onRename: (from: string, to: string) => void;
  readonly onCancelRename: () => void;
  readonly onRemove: (name: string) => void;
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
  readonly isDragDisabled: boolean;
  readonly actions: ConversationGroupActions;
}

export function ConversationGroupHeader({
  name,
  collapsed,
  needsUser,
  counts,
  isRenaming,
  canEdit,
  isDragDisabled,
  actions,
}: ConversationGroupHeaderProps): ReactElement {
  const gt = useGT();
  const rowKey = groupRowKey(name);
  const { listeners, setNodeRef } = useDraggable({
    id: groupDragId(name),
    disabled: !canEdit || isDragDisabled || isRenaming,
  });
  const handleToggle = (): void => actions.onToggle(name);
  const handleStart = (): void => actions.onStartConversation(name);
  const handleStartRename = (): void => actions.onStartRename(name);
  const handleRemove = (): void => actions.onRemove(name);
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
      className="group/conversation-group flex h-7.5 list-none items-center rounded-md hover:bg-sidebar-row-hover"
      onContextMenu={handleContextMenu}
    >
      <button
        ref={setNodeRef}
        type="button"
        data-sidebar-row={rowKey}
        data-testid="sidebar-conversation-group"
        aria-expanded={!collapsed}
        onClick={handleToggle}
        {...listeners}
        className={cn(
          "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          needsUser
            ? "font-semibold text-sidebar-foreground"
            : "text-sidebar-muted-foreground group-hover/conversation-group:text-sidebar-foreground",
        )}
      >
        <HashIcon aria-hidden className="size-4 shrink-0 text-sidebar-muted-foreground" />
        <span className="min-w-0 flex-1 truncate" dir={textDirection(name)}>
          {name}
        </span>
        {collapsed && (
          <span className="flex shrink-0 items-center gap-2 text-xs font-normal text-sidebar-muted-foreground tabular-nums group-any-hover/conversation-group:hidden">
            {STRIP_STATES.filter((state) => counts.states[state] > 0).map((state) => (
              <span
                key={state}
                role="img"
                aria-label={`${stripStateLabel(gt, state)}, ${counts.states[state]}`}
                className="flex items-center gap-0.5"
              >
                <StripStateIcon state={state} className="size-3.5" />
                {counts.states[state]}
              </span>
            ))}
          </span>
        )}
      </button>
      {canEdit && (
        <span className="flex shrink-0 items-center pe-1">
          <span className="hidden items-center group-any-hover/conversation-group:flex group-has-[:focus-visible]/conversation-group:flex">
            <RowActionButton
              label={gt`Rename group ${{ name }}`}
              data-sidebar-action-for={rowKey}
              onClick={handleStartRename}
            >
              <PencilIcon aria-hidden className="size-3.5" />
            </RowActionButton>
            <RowActionButton
              label={gt`Delete group ${{ name }}`}
              data-sidebar-action-for={rowKey}
              onClick={handleRemove}
            >
              <XIcon aria-hidden className="size-3.5" />
            </RowActionButton>
          </span>
          <RowActionButton
            label={gt`New thread in ${{ name }}`}
            data-sidebar-action-for={rowKey}
            onClick={handleStart}
          >
            <PlusIcon aria-hidden className="size-3.5" />
          </RowActionButton>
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
    <div className="flex h-7.5 items-center gap-2 px-2">
      <HashIcon aria-hidden className="size-4 shrink-0 text-sidebar-muted-foreground" />
      <InlineNameInput
        label={gt`Group name`}
        value={name}
        onChange={setName}
        onCommit={handleCommit}
        onCancel={onCancel}
      />
    </div>
  );
}
