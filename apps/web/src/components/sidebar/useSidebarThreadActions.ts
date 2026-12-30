import {
  parseScopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { msg, mSource, part, plural, useGT, useMessages } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { registerAdvanceToNextThread } from "../../advanceToNextThread";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useThreadActions } from "../../hooks/useThreadActions";
import { registerSettleAndAdvance, registerSnoozeAndAdvance } from "../../settleAndAdvance";
import { readThreadShell } from "../../state/entities";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import {
  threadTriagePermitted,
  useOrchestrationCommand,
} from "../../state/use-orchestration-command";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { shouldNavigateAfterThreadPark } from "../Sidebar.logic";
import type { SnoozePreset } from "../Sidebar.snooze";
import type { MessageResolver } from "../../i18n/messages";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { threadShellKey } from "./conversationList.logic";
import type { SidebarNavigation } from "./useSidebarNavigation";

export function reportThreadError(title: string, error: unknown, m: MessageResolver): void {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: thrownErrorMessage(error, m) ?? m(msg("An error occurred.")),
    }),
  );
}

/** Interrupted commands stay quiet: something newer replaced them. */
export function reportThreadFailure(
  title: string,
  result: AtomCommandResult<unknown, unknown>,
  m: MessageResolver,
): void {
  if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
    reportThreadError(title, squashAtomCommandFailure(result), m);
  }
}

type ThreadEnvironment = Pick<EnvironmentThreadShell, "environmentId">;

export function canOperateThreads(
  threads: ReadonlyArray<ThreadEnvironment>,
  isTriage = false,
): boolean {
  return threads.every((thread) =>
    isTriage
      ? threadTriagePermitted(thread.environmentId)
      : readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope),
  );
}

export function checkThreadOperations(
  threads: ReadonlyArray<ThreadEnvironment>,
  isTriage = false,
  m: MessageResolver = mSource,
): boolean {
  if (canOperateThreads(threads, isTriage)) {
    return true;
  }
  toastManager.add({
    type: "error",
    title: m(msg("Thread action unavailable")),
    description: m(msg("This connection cannot change one or more selected threads.")),
  });
  return false;
}

/** The open thread while a settle or snooze moves it out of the list. */
export interface DepartingThread {
  readonly key: string | null;
  readonly depart: (threadKey: string) => void;
  readonly stay: (threadKey: string) => void;
}

export function useDepartingThread(routeThreadKey: string | null): DepartingThread {
  const [key, setKey] = useState<string | null>(null);
  if (key !== null && key !== routeThreadKey) {
    setKey(null);
  }
  return {
    key,
    depart: setKey,
    stay: (threadKey) => setKey((current) => (current === threadKey ? null : current)),
  };
}

export interface UseSidebarThreadActionsArgs {
  readonly navigation: SidebarNavigation;
  readonly departing: DepartingThread;
  readonly routeThreadKey: string | null;
  readonly routeRowThreadKey: string | null;
  /** Row keys from top to bottom. */
  readonly orderedKeys: readonly string[];
  readonly threadByKey: ReadonlyMap<string, EnvironmentThreadShell>;
  readonly settledKeys: ReadonlySet<string>;
  readonly snoozedKeys: ReadonlySet<string>;
}

/** Settle, snooze, pin and rename from a row. Every function keeps its identity. */
export function useSidebarThreadActions(args: UseSidebarThreadActionsArgs) {
  const { departing, navigation, orderedKeys, threadByKey } = args;
  const gt = useGT();
  const m = useMessages();
  const threadActions = useThreadActions();
  const handleNewThread = useNewThreadHandler();
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const clearSelection = useThreadSelectionStore((store) => store.clearSelection);
  const settlingKeysRef = useRef(new Set<string>());
  const snoozingKeysRef = useRef(new Set<string>());
  const originalTitleRef = useRef("");
  const [renaming, setRenaming] = useState<{
    readonly ref: ScopedThreadRef;
    readonly title: string;
  } | null>(null);
  const canRename = useEnvironmentScope(
    renaming?.ref.environmentId ?? null,
    AuthOrchestrationOperateScope,
  );
  // Losing operate access cancels the rename without committing the title, so
  // the editor does not return and take focus when access comes back.
  if (renaming !== null && !canRename) {
    setRenaming(null);
  }

  // Snapshot navigation before the thread leaves the list; parking another thread plans nothing.
  const planForwardNavigation = (
    threadKey: string,
    alsoParking?: ReadonlySet<string>,
    wraps = true,
  ): (() => void) | null => {
    if (navigation.readOpenThreadKey() !== threadKey) {
      return null;
    }
    const shell = threadByKey.get(threadKey);
    const anchorKey = args.routeThreadKey === threadKey ? args.routeRowThreadKey : null;
    const currentIndex = orderedKeys.indexOf(anchorKey ?? threadKey);
    const candidates =
      currentIndex === -1
        ? []
        : [
            ...orderedKeys.slice(currentIndex + 1),
            ...(wraps ? orderedKeys.slice(0, currentIndex) : []),
          ].flatMap((key) => {
            const thread = threadByKey.get(key);
            const isParked =
              args.settledKeys.has(key) ||
              args.snoozedKeys.has(key) ||
              alsoParking?.has(key) === true;
            return thread === undefined || isParked
              ? []
              : [scopeThreadRef(thread.environmentId, thread.id)];
          });
    return () => {
      // Another client can delete, settle or snooze a candidate while the park is pending.
      const now = new Date().toISOString();
      const next = candidates.find((ref) => {
        const thread = readThreadShell(ref);
        return (
          thread !== null &&
          thread.settledOverride !== "settled" &&
          !effectiveSnoozed(thread, { now })
        );
      });
      if (next) {
        void navigation.openThread(next);
      } else if (shell) {
        void handleNewThread(scopeProjectRef(shell.environmentId, shell.projectId));
      } else {
        void navigation.router.navigate({ to: "/" });
      }
    };
  };

  const leaveParkedThread = (
    threadRef: ScopedThreadRef,
    action: "settle" | "snooze",
    navigateAway: (() => void) | null,
  ): void => {
    const threadKey = scopedThreadKey(threadRef);
    const shouldLeave = shouldNavigateAfterThreadPark({
      threadKey,
      currentThreadKey: navigation.readOpenThreadKey(),
      action,
      now: new Date().toISOString(),
      thread: readThreadShell(threadRef),
    });
    if (shouldLeave) {
      navigateAway?.();
    } else {
      departing.stay(threadKey);
    }
  };

  const settle = useStableCallback(
    async (
      threadRef: ScopedThreadRef,
      options: { readonly coSettlingKeys?: ReadonlySet<string> } = {},
    ): Promise<void> => {
      const threadKey = scopedThreadKey(threadRef);
      if (settlingKeysRef.current.has(threadKey)) {
        return;
      }
      settlingKeysRef.current.add(threadKey);
      const navigateAway = planForwardNavigation(threadKey, options.coSettlingKeys);
      if (navigateAway) {
        departing.depart(threadKey);
      }
      const result = await threadActions.settleThread(threadRef);
      settlingKeysRef.current.delete(threadKey);
      if (result._tag === "Failure") {
        departing.stay(threadKey);
        reportThreadFailure(gt`Failed to settle thread`, result, m);
        return;
      }
      leaveParkedThread(threadRef, "settle", navigateAway);
    },
  );
  const settleMany = useStableCallback((threadKeys: readonly string[]): void => {
    const coSettlingKeys = new Set(threadKeys);
    for (const threadKey of threadKeys) {
      const thread = threadByKey.get(threadKey);
      if (thread !== undefined && thread.settledOverride !== "settled") {
        void settle(scopeThreadRef(thread.environmentId, thread.id), { coSettlingKeys });
      }
    }
  });

  const performSnooze = async (
    threadRef: ScopedThreadRef,
    preset: Pick<SnoozePreset, "snoozedUntil">,
    coSnoozingKeys?: ReadonlySet<string>,
  ): Promise<{ readonly isSnoozed: boolean; readonly error?: unknown }> => {
    const threadKey = scopedThreadKey(threadRef);
    if (snoozingKeysRef.current.has(threadKey)) {
      return { isSnoozed: false };
    }
    snoozingKeysRef.current.add(threadKey);
    const navigateAway = planForwardNavigation(threadKey, coSnoozingKeys);
    if (navigateAway) {
      departing.depart(threadKey);
    }
    const result = await threadActions.snoozeThread(threadRef, preset.snoozedUntil);
    snoozingKeysRef.current.delete(threadKey);
    if (result._tag === "Failure") {
      departing.stay(threadKey);
      return isAtomCommandInterrupted(result)
        ? { isSnoozed: false }
        : { isSnoozed: false, error: squashAtomCommandFailure(result) };
    }
    leaveParkedThread(threadRef, "snooze", navigateAway);
    return { isSnoozed: true };
  };
  const snooze = useStableCallback(
    (threadRef: ScopedThreadRef, preset: Pick<SnoozePreset, "snoozedUntil">): void => {
      void performSnooze(threadRef, preset).then((outcome) => {
        if (outcome.error !== undefined) {
          reportThreadError(gt`Failed to snooze thread`, outcome.error, m);
        }
      });
    },
  );
  const snoozeMany = useStableCallback(
    async (
      selected: readonly EnvironmentThreadShell[],
      preset: Pick<SnoozePreset, "snoozedUntil">,
    ): Promise<void> => {
      if (!checkThreadOperations(selected, true, m)) {
        return;
      }
      const coSnoozingKeys = new Set(selected.map(threadShellKey));
      clearSelection();
      const outcomes = await Promise.all(
        selected.map((thread) =>
          performSnooze(scopeThreadRef(thread.environmentId, thread.id), preset, coSnoozingKeys),
        ),
      );
      const errors = outcomes.flatMap(({ error }) => (error === undefined ? [] : [error]));
      if (errors.length > 0) {
        reportThreadError(
          outcomes.some((outcome) => outcome.isSnoozed)
            ? gt`${plural(
                { count: errors.length },
                {
                  one: part`Failed to snooze ${{ count: errors.length }} thread`,
                  other: part`Failed to snooze ${{ count: errors.length }} threads`,
                },
              )}`
            : gt`Failed to snooze threads`,
          errors[0],
          m,
        );
      }
    },
  );

  const unsettle = useStableCallback(async (threadRef: ScopedThreadRef): Promise<void> => {
    reportThreadFailure(
      gt`Failed to un-settle thread`,
      await threadActions.unsettleThread(threadRef),
      m,
    );
  });
  const unsnooze = useStableCallback(async (threadRef: ScopedThreadRef): Promise<void> => {
    reportThreadFailure(
      gt`Failed to wake thread`,
      await threadActions.unsnoozeThread(threadRef),
      m,
    );
  });
  const pin = useStableCallback(async (threadRef: ScopedThreadRef): Promise<void> => {
    reportThreadFailure(gt`Failed to pin thread`, await threadActions.pinThread(threadRef), m);
  });
  const unpin = useStableCallback(async (threadRef: ScopedThreadRef): Promise<void> => {
    reportThreadFailure(
      gt`Failed to unpin thread`,
      await threadActions.confirmAndUnpinThread(threadRef),
      m,
    );
  });
  const reorderPins = useStableCallback(
    async (
      writes: ReadonlyArray<{ readonly id: string; readonly orderKey: string }>,
    ): Promise<boolean> => {
      for (const write of writes) {
        const ref = parseScopedThreadKey(write.id);
        if (ref === null) {
          return false;
        }
        const result = await threadActions.reorderPinnedThread(ref, write.orderKey);
        if (result._tag === "Failure") {
          reportThreadFailure(gt`Failed to reorder pinned threads`, result, m);
          return false;
        }
      }
      return true;
    },
  );

  const startRename = useStableCallback((threadRef: ScopedThreadRef, title: string): void => {
    if (readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) {
      setRenaming({ ref: threadRef, title });
      originalTitleRef.current = title;
    }
  });
  const changeRenameTitle = useStableCallback((title: string): void =>
    setRenaming((current) => (current === null ? null : { ...current, title })),
  );
  const cancelRename = useStableCallback((): void => setRenaming(null));
  const commitRename = useStableCallback(
    async (threadRef: ScopedThreadRef, title: string): Promise<void> => {
      if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) {
        return;
      }
      const trimmed = title.trim();
      setRenaming(null);
      if (trimmed === "") {
        toastManager.add({ type: "warning", title: gt`Thread title cannot be empty` });
        return;
      }
      if (trimmed !== originalTitleRef.current) {
        reportThreadFailure(
          gt`Failed to rename thread`,
          await updateThreadMetadata({
            environmentId: threadRef.environmentId,
            input: { threadId: threadRef.threadId, title: trimmed },
          }),
          m,
        );
      }
    },
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's settle handler in the module-level settleAndAdvance registry
  useEffect(() => registerSettleAndAdvance((threadRef) => void settle(threadRef)), [settle]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's snooze handler in the module-level snoozeAndAdvance registry
  useEffect(() => registerSnoozeAndAdvance(snooze), [snooze]);
  // Send-and-next stops at the end of the list (new thread) instead of wrapping to the top.
  const planNextThread = useStableCallback(
    (threadRef: ScopedThreadRef): (() => void) =>
      planForwardNavigation(scopedThreadKey(threadRef), undefined, false) ?? (() => {}),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's list order in the module-level advanceToNextThread registry
  useEffect(() => registerAdvanceToNextThread(planNextThread), [planNextThread]);

  return {
    renamingKey: renaming === null ? null : scopedThreadKey(renaming.ref),
    renamingTitle: renaming?.title ?? "",
    settle,
    settleMany,
    unsettle,
    snooze,
    snoozeMany,
    unsnooze,
    pin,
    unpin,
    reorderPins,
    startRename,
    changeRenameTitle,
    cancelRename,
    commitRename,
  };
}

export type SidebarThreadActions = ReturnType<typeof useSidebarThreadActions>;
