import {
  parseScopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import {
  type EnvironmentThreadShell,
  threadRuntimeCanArchive,
} from "@t3tools/client-runtime/state/models";
import { threadCanStartHandoff } from "@t3tools/client-runtime/state/peerLinks";
import { settlePromise, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { canSnooze } from "@t3tools/client-runtime/state/thread-settled";
import { threadChipCopyTarget } from "@t3tools/client-runtime/thread-reference";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type ContextMenuSource } from "@t3tools/contracts/ipc";
import { type ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { type ScopedProjectRef, type ScopedThreadRef } from "@t3tools/contracts/environment";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { msg, part, plural, useGT, useMessages } from "gt-react";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { configuredHostedAppUrl } from "../../hostedPairing";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useClientSettings } from "../../hooks/useSettings";
import { useStableCallback } from "../../hooks/useStableCallback";
import { canTurnThreadIntoProject, useThreadActions } from "../../hooks/useThreadActions";
import { shortcutLabelForCommand } from "../../keybindings";
import { copyThreadReference } from "../../lib/copyThreadReference";
import { discardComposerDraft } from "../../lib/discardComposerDraft";
import { readLocalApi } from "../../localApi";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import {
  readConversationGroupName,
  readDraftGroupName,
  useConversationGroupActions,
} from "../../state/conversationGroups";
import { readEnvironmentThreadGroupsEnabled, readThreadShell } from "../../state/entities";
import { readEnvironmentScope } from "../../state/session";
import { openThreadHandoffDialog, readCanMoveThreads } from "../../state/threadHandoff";
import { threadEnvironment } from "../../state/threads";
import { canMoveThreadWorkspace, openThreadWorkspaceDialog } from "../../state/threadWorkspace";
import {
  threadTriagePermitted,
  useOrchestrationCommand,
} from "../../state/use-orchestration-command";
import { popOutThread } from "../../threadPopoutActions";
import {
  closeThreadPopout,
  isThreadPoppedOut,
  threadPopoutsSupported,
} from "../../threadPopoutStore";
import {
  getThreadKeysToDeselectAfterDelete,
  useThreadSelectionStore,
} from "../../threadSelectionStore";
import { requestCustomSnooze } from "../customSnoozeDialogStore";
import {
  buildBulkTitleRegenerationContextMenuItem,
  buildBulkUnpinContextMenuItem,
  deleteSelectedThreadEntries,
} from "../Sidebar.logic";
import { pickSnoozePreset, resolveSnoozePresets, type SnoozePreset } from "../Sidebar.snooze";
import {
  buildConversationGroupMenuItems,
  buildDraftActionMenuItems,
  buildGroupMenuItems,
  buildSidebarThreadMenuItems,
  canMarkLatestRunUnread,
  isThreadTriageAction,
  joinMenuGroups,
  threadActionRequiresOperate,
} from "../threadActionMenu.logic";
import { titleRegenerationToast } from "../threadTitleRegenerationToast";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { openConversationGroupPicker } from "./ConversationGroupPickerHost";
import { type ConversationListItem, threadShellKey } from "./conversationList.logic";
import type { SidebarLookups } from "./useSidebarLookups";
import type { SidebarNavigation } from "./useSidebarNavigation";
import {
  canOperateThreads,
  checkThreadOperations,
  reportThreadError,
  reportThreadFailure,
  type SidebarThreadActions,
} from "./useSidebarThreadActions";

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface UseSidebarContextMenusArgs {
  readonly navigation: SidebarNavigation;
  readonly lookups: Pick<SidebarLookups, "projectByKey" | "projectGroups" | "serverConfigs">;
  readonly actions: SidebarThreadActions;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly timestampFormat: TimestampFormat;
  readonly routeThreadKey: string | null;
  readonly threadByKey: ReadonlyMap<string, EnvironmentThreadShell>;
  /** Search also finds snoozed and settled threads, which have no row. */
  readonly searchableThreads: readonly EnvironmentThreadShell[];
  readonly settledKeys: ReadonlySet<string>;
  readonly snoozedKeys: ReadonlySet<string>;
  readonly openProjectSettings: (
    group: SidebarProjectSnapshot,
    projectRef?: ScopedProjectRef,
  ) => void;
  readonly items: readonly ConversationListItem[];
  readonly groupActions: {
    readonly onStartConversation: (name: string) => void;
    readonly onStartRename: (name: string) => void;
    readonly onRemove: (name: string) => void;
  };
}

/** The group every one of them is in, or null. */
function sharedGroupName(names: readonly (string | null)[]): string | null {
  const [first = null] = names;
  return names.every((name) => name === first) ? first : null;
}

async function chooseSnoozePreset(
  action: string,
  presets: readonly SnoozePreset[],
  timestampFormat: TimestampFormat,
  environmentId: ScopedThreadRef["environmentId"],
): Promise<Pick<SnoozePreset, "snoozedUntil"> | null> {
  return action === "snooze:custom"
    ? requestCustomSnooze()
    : (pickSnoozePreset(presets, action.slice("snooze:".length), timestampFormat, environmentId) ??
        null);
}

export function useSidebarContextMenus(args: UseSidebarContextMenusArgs) {
  const { actions, keybindings, lookups, navigation, timestampFormat } = args;
  const { projectByKey, serverConfigs } = lookups;
  const gt = useGT();
  const m = useMessages();
  const confirmThreadDelete = useClientSettings((settings) => settings.confirmThreadDelete);
  const confirmThreadArchive = useClientSettings((settings) => settings.confirmThreadArchive);
  const threadPopoutWindowsEnabled = useClientSettings(
    (settings) => settings.threadPopoutWindowsEnabled,
  );
  const { archiveThread, deleteThread, markThreadUnread, turnThreadIntoProject } =
    useThreadActions();
  const handleNewThread = useNewThreadHandler();
  const regenerateThreadTitle = useOrchestrationCommand(threadEnvironment.regenerateTitle, {
    reportFailure: false,
  });
  const { assign, assignDraft } = useConversationGroupActions();
  const clearSelection = useThreadSelectionStore((store) => store.clearSelection);
  const removeFromSelection = useThreadSelectionStore((store) => store.removeFromSelection);
  const { copyToClipboard: copyPath } = useCopyToClipboard<{ path: string }>({
    onError: (error) => reportThreadError(gt`Failed to copy path`, error, m),
  });
  const { copyToClipboard: copyBranch } = useCopyToClipboard<{ branch: string }>({
    target: {
      target: "branch name",
      unavailableMessage: msg("Clipboard API is unavailable while copying branch name."),
      failureMessage: msg("Failed to copy branch name to the clipboard."),
    },
    onError: (error) => reportThreadError(gt`Failed to copy branch`, error, m),
  });
  const { copyToClipboard: copyThreadId } = useCopyToClipboard<{ threadId: string }>({
    onError: (error) => reportThreadError(gt`Failed to copy thread ID`, error, m),
  });
  // A menu can stay open for long; its action reads the thread as it is by then.
  const readThread = useStableCallback((key: string) => args.threadByKey.get(key));

  const deleteSelection = async (
    api: NonNullable<ReturnType<typeof readLocalApi>>,
    selectedKeys: readonly string[],
    threadKeys: readonly string[],
  ): Promise<void> => {
    if (confirmThreadDelete) {
      const count = threadKeys.length;
      const confirmed = await settlePromise(() =>
        api.dialogs.confirm(
          [
            gt`${plural(
              { count },
              {
                one: part`Delete ${{ count }} thread?`,
                other: part`Delete ${{ count }} threads?`,
              },
            )}`,
            gt`This permanently clears conversation history for these threads.`,
          ].join("\n"),
          { variant: "destructive" },
        ),
      );
      if (confirmed._tag === "Failure" || !confirmed.value) {
        return;
      }
    }
    if (
      !checkThreadOperations(
        threadKeys.flatMap((key) => readThread(key) ?? []),
        false,
        m,
      )
    ) {
      return;
    }
    const { deletedThreadKeys, firstFailure } = await deleteSelectedThreadEntries({
      entries: threadKeys.map((threadKey) => ({ threadKey })),
      delete: async ({ threadKey }, deletedKeys) => {
        const thread = readThread(threadKey);
        return thread === undefined
          ? null
          : deleteThread(scopeThreadRef(thread.environmentId, thread.id), {
              deletedThreadKeys: deletedKeys,
            });
      },
    });
    if (firstFailure !== null) {
      reportThreadError(gt`Failed to delete threads`, squashAtomCommandFailure(firstFailure), m);
    }
    removeFromSelection(
      getThreadKeysToDeselectAfterDelete(selectedKeys, deletedThreadKeys, (threadKey) => {
        const threadRef = parseScopedThreadKey(threadKey);
        return threadRef !== null && readThreadShell(threadRef) !== null;
      }),
    );
  };

  const showSelectionMenu = async (position: Point, source: ContextMenuSource): Promise<void> => {
    const api = readLocalApi();
    const selectedKeys = [...useThreadSelectionStore.getState().selectedThreadKeys];
    const selected = selectedKeys.flatMap((key) => readThread(key) ?? []);
    const [first] = selected;
    if (!api || first === undefined) {
      return;
    }
    const threadKeys = selected.map(threadShellKey);
    const refs = selected.map((thread) => scopeThreadRef(thread.environmentId, thread.id));
    const count = selected.length;
    const now = new Date();
    const settling = selected.filter((thread) => thread.settledOverride !== "settled");
    const canSnoozeSelection = selected.every(
      (thread) =>
        serverConfigs.has(thread.environmentId) && canSnooze(thread, { now: now.toISOString() }),
    );
    const titled = selected.filter((thread) => serverConfigs.has(thread.environmentId));
    const regeneratable = titled.filter((thread) => thread.titleRegeneration == null);
    const regenerateItem = buildBulkTitleRegenerationContextMenuItem({
      supportedCount: titled.length,
      actionableCount: regeneratable.length,
    });
    const pinned = titled.filter((thread) => thread.pinnedAt != null);
    const unpinItem = buildBulkUnpinContextMenuItem({ pinnedCount: pinned.length });
    // Same rule as the single-thread menu: only a settled, completed run can be marked unread.
    const readable = selected.filter(
      (thread) =>
        canMarkLatestRunUnread(thread.latestRun) && threadRuntimeCanArchive(thread.runtime),
    );
    // Presets sync across environments, so the first selected thread's stand for all.
    const snoozePresets = resolveSnoozePresets(now, timestampFormat, first.environmentId);
    const groupNames = selected.map(readConversationGroupName);
    const isTriageLocked = !canOperateThreads(selected, true);
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        // Same groups as the single-thread menu: status, edit and organize, remove.
        joinMenuGroups<string>([
          [
            ...(unpinItem ? [{ ...unpinItem, disabled: !canOperateThreads(pinned) }] : []),
            ...(canSnoozeSelection
              ? [
                  {
                    id: "snooze",
                    label: gt`Snooze (${{ count }})`,
                    disabled: isTriageLocked,
                    children: [
                      ...snoozePresets.map((preset) => ({
                        id: `snooze:${preset.id}`,
                        label: preset.label,
                        detail: preset.whenLabel,
                        disabled: isTriageLocked,
                      })),
                      {
                        id: "snooze:custom",
                        label: gt`Custom…`,
                        separatorBefore: snoozePresets.length > 0,
                        disabled: isTriageLocked,
                      },
                    ],
                  },
                ]
              : []),
            {
              id: "settle",
              label: gt`Settle (${{ count: settling.length }})`,
              disabled: settling.length === 0 || !canOperateThreads(settling, true),
            },
            ...(readable.length > 0
              ? [{ id: "mark-unread", label: gt`Mark unread (${{ count: readable.length }})` }]
              : []),
          ],
          [
            ...(regenerateItem
              ? [
                  {
                    ...regenerateItem,
                    disabled: regenerateItem.disabled || !canOperateThreads(regeneratable),
                  },
                ]
              : []),
            ...(selected.every((thread) => readEnvironmentThreadGroupsEnabled(thread.environmentId))
              ? buildGroupMenuItems({
                  grouped: groupNames.some((name) => name !== null),
                  disabled: !canOperateThreads(selected),
                })
              : []),
          ],
          [
            {
              id: "delete",
              label: gt`Delete (${{ count }})`,
              destructive: true,
              disabled: !canOperateThreads(selected),
            },
          ],
        ]),
        position,
        source,
      ),
    );
    if (clicked._tag === "Failure" || clicked.value === null) {
      return;
    }
    const action = clicked.value;
    const settlingNow = settling.flatMap((thread) => {
      const current = readThread(threadShellKey(thread));
      return current && current.settledOverride !== "settled" ? [current] : [];
    });
    const targets =
      action === "unpin"
        ? pinned
        : action === "regenerate-title"
          ? regeneratable
          : action === "settle"
            ? settlingNow
            : selected;
    const needsCheck = action !== "mark-unread";
    if (
      targets.length === 0 ||
      (needsCheck && !checkThreadOperations(targets, isThreadTriageAction(action), m))
    ) {
      return;
    }
    if (action.startsWith("snooze:")) {
      const preset = await chooseSnoozePreset(
        action,
        snoozePresets,
        timestampFormat,
        first.environmentId,
      );
      if (preset !== null) {
        await actions.snoozeMany(selected, preset);
      }
      return;
    }
    switch (action) {
      case "group":
        clearSelection();
        openConversationGroupPicker({
          threads: refs,
          drafts: [],
          value: sharedGroupName(groupNames),
          anchor: position,
        });
        return;
      case "ungroup":
        clearSelection();
        void assign(refs, null);
        return;
      case "unpin":
        for (const thread of pinned) {
          void actions.unpin(scopeThreadRef(thread.environmentId, thread.id));
        }
        clearSelection();
        return;
      case "regenerate-title": {
        clearSelection();
        const toast = titleRegenerationToast(
          await Promise.all(
            regeneratable.map((thread) =>
              regenerateThreadTitle({
                environmentId: thread.environmentId,
                input: { threadId: thread.id },
              }),
            ),
          ),
          m,
        );
        if (toast) {
          toastManager.add(toast);
        }
        return;
      }
      case "settle":
        actions.settleMany(targets.map(threadShellKey));
        clearSelection();
        return;
      case "mark-unread":
        for (const thread of readable) {
          markThreadUnread(scopeThreadRef(thread.environmentId, thread.id));
        }
        clearSelection();
        return;
      case "delete":
        await deleteSelection(api, selectedKeys, threadKeys);
        return;
    }
  };

  const showThreadMenu = async (
    threadRef: ScopedThreadRef,
    position: Point,
    source: ContextMenuSource,
    isSearchResult: boolean,
  ): Promise<void> => {
    const api = readLocalApi();
    if (!api) {
      return;
    }
    const threadKey = scopedThreadKey(threadRef);
    // Search results are not selectable rows, so they always act on their own thread.
    if (!isSearchResult && useThreadSelectionStore.getState().selectedThreadKeys.has(threadKey)) {
      await showSelectionMenu(position, source);
      return;
    }
    const thread =
      args.threadByKey.get(threadKey) ??
      args.searchableThreads.find((candidate) => threadShellKey(candidate) === threadKey);
    if (!thread) {
      return;
    }
    const isConfigLoaded = serverConfigs.has(thread.environmentId);
    const isRegeneratingTitle = thread.titleRegeneration != null;
    const groupName = readConversationGroupName(thread);
    const snoozePresets = resolveSnoozePresets(new Date(), timestampFormat, thread.environmentId);
    // The menu item the user reads decides the action, also when the pop-out closes meanwhile.
    const wasPoppedOut = isThreadPoppedOut(threadRef);
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        buildSidebarThreadMenuItems({
          canOperate: readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope),
          canTriage: threadTriagePermitted(threadRef.environmentId),
          ...(readEnvironmentThreadGroupsEnabled(thread.environmentId)
            ? { grouped: groupName !== null }
            : {}),
          branch: thread.branch ?? null,
          isPinned: thread.pinnedAt != null,
          isSettled: args.settledKeys.has(threadKey),
          isSnoozed: args.snoozedKeys.has(threadKey),
          canSnoozeNow: canSnooze(thread, { now: new Date().toISOString() }),
          isRegeneratingTitle,
          isRunning: !threadRuntimeCanArchive(thread.runtime),
          hasCompletedRun: canMarkLatestRunUnread(thread.latestRun),
          canMoveWorkspace: canMoveThreadWorkspace(thread),
          canContinueElsewhere:
            threadCanStartHandoff(thread.handoff) && readCanMoveThreads(threadRef.environmentId),
          canTurnIntoProject: canTurnThreadIntoProject(threadRef),
          canRename: !isSearchResult,
          // With Labs off, an open window still offers its way back.
          canPopout: threadPopoutsSupported && (threadPopoutWindowsEnabled || wasPoppedOut),
          isPoppedOut: wasPoppedOut,
          ...(threadKey === args.routeThreadKey
            ? { shortcutLabel: (command) => shortcutLabelForCommand(keybindings, command) }
            : {}),
          supports: {
            settlement: isConfigLoaded,
            snooze: isConfigLoaded,
            pinning: isConfigLoaded,
            titleRegeneration: isConfigLoaded,
          },
          snoozePresets,
          confirmsDelete: confirmThreadDelete,
        }),
        position,
        source,
      ),
    );
    if (clicked._tag === "Failure" || clicked.value === null) {
      return;
    }
    const action = clicked.value;
    if (
      threadActionRequiresOperate(action) &&
      !checkThreadOperations([thread], isThreadTriageAction(action), m)
    ) {
      return;
    }
    if (action.startsWith("snooze:")) {
      const preset = await chooseSnoozePreset(
        action,
        snoozePresets,
        timestampFormat,
        thread.environmentId,
      );
      if (preset !== null) {
        actions.snooze(threadRef, preset);
      }
      return;
    }
    switch (action) {
      case "group":
        openConversationGroupPicker({
          threads: [threadRef],
          drafts: [],
          value: groupName,
          anchor: position,
        });
        return;
      case "ungroup":
        void assign([threadRef], null);
        return;
      case "new-thread-on-branch": {
        navigation.closeMobileSidebar();
        const result = await settlePromise(() =>
          handleNewThread(scopeProjectRef(thread.environmentId, thread.projectId), {
            branch: thread.branch,
            worktreePath: thread.worktreePath,
            envMode: thread.worktreePath ? "worktree" : "local",
            startFromOrigin: false,
            group: groupName,
          }),
        );
        if (result._tag === "Failure") {
          reportThreadError(gt`Could not create thread`, squashAtomCommandFailure(result), m);
        }
        return;
      }
      case "popout":
        if (wasPoppedOut) {
          closeThreadPopout(threadRef);
        } else {
          popOutThread(threadRef, m);
        }
        return;
      case "settle":
        void actions.settle(threadRef);
        return;
      case "unsettle":
        void actions.unsettle(threadRef);
        return;
      case "unsnooze":
        void actions.unsnooze(threadRef);
        return;
      case "pin":
        void actions.pin(threadRef);
        return;
      case "unpin":
        void actions.unpin(threadRef);
        return;
      case "turn-into-project": {
        const result = await turnThreadIntoProject(threadRef);
        if (result._tag === "Success") {
          toastManager.add({
            type: "success",
            title: gt`Project created`,
            description: thread.title,
          });
        } else {
          reportThreadFailure(gt`Could not turn thread into a project`, result, m);
        }
        return;
      }
      case "rename":
        actions.startRename(threadRef, thread.title);
        return;
      case "move-workspace":
        openThreadWorkspaceDialog(threadRef, "project");
        return;
      case "continue-elsewhere":
        openThreadHandoffDialog(threadRef);
        return;
      case "regenerate-title": {
        if (isRegeneratingTitle) {
          return;
        }
        const toast = titleRegenerationToast(
          [
            await regenerateThreadTitle({
              environmentId: threadRef.environmentId,
              input: { threadId: threadRef.threadId },
            }),
          ],
          m,
        );
        if (toast) {
          toastManager.add(toast);
        }
        return;
      }
      case "mark-unread":
        markThreadUnread(threadRef);
        return;
      case "copy-path": {
        const path =
          thread.worktreePath ??
          projectByKey.get(`${thread.environmentId}:${thread.projectId}`)?.workspaceRoot;
        if (!path) {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Path unavailable`,
              description: gt`This thread does not have a workspace path to copy.`,
            }),
          );
          return;
        }
        copyPath(path, { path });
        return;
      }
      case "copy-branch":
        if (thread.branch) {
          copyBranch(thread.branch, { branch: thread.branch });
        }
        return;
      case "copy-thread":
        void copyThreadReference(
          threadChipCopyTarget(threadRef, thread.title, configuredHostedAppUrl(), m),
        );
        return;
      case "copy-thread-id":
        copyThreadId(thread.id, { threadId: thread.id });
        return;
      case "archive": {
        if (confirmThreadArchive) {
          const confirmed = await settlePromise(() =>
            api.dialogs.confirm(gt`Archive thread "${{ title: thread.title }}"?`),
          );
          if (confirmed._tag === "Failure" || !confirmed.value) {
            return;
          }
        }
        let didArchive = false;
        const result = await archiveThread(threadRef, {
          onArchived: () => {
            didArchive = true;
          },
        });
        reportThreadFailure(
          didArchive ? gt`Thread archived, but navigation failed` : gt`Failed to archive thread`,
          result,
          m,
        );
        return;
      }
      case "delete": {
        if (confirmThreadDelete) {
          const confirmed = await settlePromise(() =>
            api.dialogs.confirm(
              [
                gt`Delete thread "${{ title: thread.title }}"?`,
                gt`This permanently clears conversation history for this thread.`,
              ].join("\n"),
              { variant: "destructive" },
            ),
          );
          if (confirmed._tag === "Failure" || !confirmed.value) {
            return;
          }
        }
        reportThreadFailure(gt`Failed to delete thread`, await deleteThread(threadRef), m);
        return;
      }
      default:
        return;
    }
  };

  const showDraftMenu = async (
    draftId: DraftId,
    position: Point,
    source: ContextMenuSource,
  ): Promise<void> => {
    const api = readLocalApi();
    const session = useComposerDraftStore.getState().getDraftSession(draftId);
    if (!api || !session || session.promotedTo) {
      return;
    }
    const projectGroup = lookups.projectGroups.find((group) =>
      group.memberProjectRefs.some(
        (ref) => ref.environmentId === session.environmentId && ref.projectId === session.projectId,
      ),
    );
    const path =
      session.worktreePath ??
      projectByKey.get(`${session.environmentId}:${session.projectId}`)?.workspaceRoot;
    const groupName = readDraftGroupName(session);
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        buildDraftActionMenuItems({
          hasPath: Boolean(path),
          hasBranch: Boolean(session.branch),
          hasProject: projectGroup != null,
          ...(readEnvironmentThreadGroupsEnabled(session.environmentId)
            ? { grouped: groupName !== null }
            : {}),
        }),
        position,
        source,
      ),
    );
    if (clicked._tag === "Failure") {
      return;
    }
    switch (clicked.value) {
      case "group":
        openConversationGroupPicker({
          threads: [],
          drafts: [draftId],
          value: groupName,
          anchor: position,
        });
        return;
      case "ungroup":
        void assignDraft(draftId, null);
        return;
      case "project-settings":
        if (projectGroup) {
          args.openProjectSettings(projectGroup, {
            environmentId: session.environmentId,
            projectId: session.projectId,
          });
        }
        return;
      case "copy-path":
        if (path) {
          copyPath(path, { path });
        }
        return;
      case "copy-branch":
        if (session.branch) {
          copyBranch(session.branch, { branch: session.branch });
        }
        return;
      case "discard": {
        // The menu may outlive draft promotion; discarding then would strand the send.
        const current = useComposerDraftStore.getState().getDraftSession(draftId);
        if (current && !current.promotedTo) {
          discardComposerDraft(draftId);
        }
        return;
      }
    }
  };

  const showGroupMenu = async (
    name: string,
    position: Point,
    source: ContextMenuSource,
  ): Promise<void> => {
    const api = readLocalApi();
    if (!api) {
      return;
    }
    const idleKeys = args.items.flatMap((item) => {
      const thread = readThread(item.key);
      return item.groupName === name &&
        item.place === "list" &&
        item.status.state === "idle" &&
        thread !== undefined &&
        serverConfigs.has(thread.environmentId) &&
        canOperateThreads([thread], true)
        ? [item.key]
        : [];
    });
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        buildConversationGroupMenuItems({ canSettleIdle: idleKeys.length > 0 }),
        position,
        source,
      ),
    );
    if (clicked._tag === "Failure") {
      return;
    }
    switch (clicked.value) {
      case "new-thread":
        args.groupActions.onStartConversation(name);
        return;
      case "rename":
        args.groupActions.onStartRename(name);
        return;
      case "settle-idle":
        actions.settleMany(idleKeys);
        return;
      case "delete":
        args.groupActions.onRemove(name);
        return;
    }
  };

  return {
    showThreadMenu: useStableCallback(
      (threadRef: ScopedThreadRef, position: Point, source: ContextMenuSource): void =>
        void showThreadMenu(threadRef, position, source, false),
    ),
    showSearchResultMenu: useStableCallback(
      (threadRef: ScopedThreadRef, position: Point, source: ContextMenuSource): void =>
        void showThreadMenu(threadRef, position, source, true),
    ),
    showDraftMenu: useStableCallback(
      (draftId: DraftId, position: Point, source: ContextMenuSource): void =>
        void showDraftMenu(draftId, position, source),
    ),
    showGroupMenu: useStableCallback(
      (name: string, position: Point, source: ContextMenuSource): void =>
        void showGroupMenu(name, position, source),
    ),
  };
}
