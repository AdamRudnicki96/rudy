import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { type ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { useEffect } from "react";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useStableCallback } from "../../hooks/useStableCallback";
import {
  projectJumpIndexFromCommand,
  resolveShortcutCommand,
  shortcutLabelForCommand,
  threadJumpCommandForIndex,
  threadJumpIndexFromCommand,
  threadTraversalDirectionFromCommand,
} from "../../keybindings";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { blockConfirmationShortcut, isInsideKeybindingCapture } from "../../shortcuts/dispatcher";
import {
  resolveAdjacentThreadId,
  threadShortcutContext,
  useThreadJumpHintsVisible,
} from "../Sidebar.logic";
import type { SidebarDraft } from "./useSidebarDrafts";
import { draftRowKey } from "./conversationList.logic";
import type { SidebarNavigation } from "./useSidebarNavigation";

export interface UseSidebarShortcutsArgs {
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly navigation: SidebarNavigation;
  readonly routeThreadRef: ScopedThreadRef | null;
  readonly openRowKey: string | null;
  /** Thread and draft rows from top to bottom. */
  readonly orderedKeys: readonly string[];
  readonly drafts: readonly SidebarDraft[];
  readonly openProjectByIndex: (index: number) => boolean;
}

/** Thread traversal and jumps over the rows as listed; returns the hints to show on them. */
export function useSidebarShortcuts(
  args: UseSidebarShortcutsArgs,
): ReadonlyMap<string, string> | null {
  const { keybindings, navigation, orderedKeys, routeThreadRef } = args;
  const areHintsVisible = useThreadJumpHintsVisible(keybindings, routeThreadRef);

  const openRow = (rowKey: string | null): boolean => {
    if (rowKey === null) {
      return false;
    }
    const draft = args.drafts.find((candidate) => draftRowKey(candidate.draftId) === rowKey);
    if (draft !== undefined) {
      navigation.openDraft(draft.draftId);
      return true;
    }
    const threadRef = parseScopedThreadKey(rowKey);
    if (threadRef === null) {
      return false;
    }
    void navigation.openThread(threadRef);
    return true;
  };
  const handleKeyDown = useStableCallback((event: KeyboardEvent, isCapture: boolean): void => {
    if (event.defaultPrevented || event.repeat || isCommandPaletteOpen() || isModelPickerOpen()) {
      return;
    }
    if (isInsideKeybindingCapture(event.target)) {
      return;
    }
    const command = resolveShortcutCommand(event, keybindings, {
      platform: navigator.platform,
      matchCommand: (candidate) =>
        isCapture
          ? threadTraversalDirectionFromCommand(candidate) !== null
          : threadJumpIndexFromCommand(candidate) !== null ||
            projectJumpIndexFromCommand(candidate) !== null,
      readContext: () => threadShortcutContext(routeThreadRef),
    });
    // Traversal runs before a focused editor can consume the key. Jumps wait for the
    // bubble phase, because focused widgets (the SSH host suggestions) claim them.
    const direction = isCapture ? threadTraversalDirectionFromCommand(command) : null;
    const jumpIndex = isCapture ? null : threadJumpIndexFromCommand(command ?? "");
    const projectIndex = isCapture ? null : projectJumpIndexFromCommand(command ?? "");
    if (direction === null && jumpIndex === null && projectIndex === null) {
      return;
    }
    if (blockConfirmationShortcut(event)) {
      return;
    }
    const hasOpened =
      projectIndex !== null
        ? args.openProjectByIndex(projectIndex)
        : openRow(
            direction !== null
              ? resolveAdjacentThreadId({
                  threadIds: orderedKeys,
                  currentThreadId: args.openRowKey,
                  direction,
                })
              : (orderedKeys[jumpIndex ?? -1] ?? null),
          );
    if (hasOpened) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to window keydown for thread navigation shortcuts
  useEffect(() => {
    const handleCapture = (event: KeyboardEvent): void => handleKeyDown(event, true);
    const handleBubble = (event: KeyboardEvent): void => handleKeyDown(event, false);
    window.addEventListener("keydown", handleCapture, true);
    window.addEventListener("keydown", handleBubble);
    return () => {
      window.removeEventListener("keydown", handleCapture, true);
      window.removeEventListener("keydown", handleBubble);
    };
  }, [handleKeyDown]);

  return areHintsVisible
    ? new Map(
        orderedKeys.flatMap((rowKey, index) => {
          const command = threadJumpCommandForIndex(index);
          const label = command === null ? null : shortcutLabelForCommand(keybindings, command);
          return label ? [[rowKey, label] as const] : [];
        }),
      )
    : null;
}
