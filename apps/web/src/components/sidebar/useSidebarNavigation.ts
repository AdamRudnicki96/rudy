import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { type AnyRouter, type HistoryState, useRouter } from "@tanstack/react-router";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useStableCallback } from "../../hooks/useStableCallback";
import { onNavigationBlocked } from "../../lib/navigationBlockers";
import { useSidebarPendingFileDropStore } from "../../sidebarPendingFileDropStore";
import {
  buildThreadRouteParams,
  resolveActiveThreadRouteRef,
  resolveThreadRouteTarget,
} from "../../threadRoutes";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useSidebarMobile } from "../ui/sidebar";

declare module "@tanstack/react-router" {
  interface HistoryState {
    sidebarFileDropId?: string;
  }
}

let nextFileDropNavigationId = 0;

function readRouteThreadKey(router: AnyRouter): string | null {
  const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
  const draft =
    target?.kind === "draft"
      ? useComposerDraftStore.getState().getDraftSession(target.draftId)
      : null;
  const ref = resolveActiveThreadRouteRef(target, draft);
  return ref === null ? null : scopedThreadKey(ref);
}

/** Every function keeps its identity, so rows can take them. */
export function useSidebarNavigation() {
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const clearSelection = useThreadSelectionStore((store) => store.clearSelection);
  const queuePendingFileDrop = useSidebarPendingFileDropStore(
    (store) => store.queuePendingFileDrop,
  );
  const clearPendingFileDrop = useSidebarPendingFileDropStore(
    (store) => store.clearPendingFileDrop,
  );

  const closeMobileSidebar = useStableCallback(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
  });
  const openThread = useStableCallback((threadRef: ScopedThreadRef, state?: HistoryState) => {
    if (useThreadSelectionStore.getState().selectedThreadKeys.size > 0) {
      clearSelection();
    }
    closeMobileSidebar();
    return router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(threadRef),
      ...(state ? { state } : {}),
    });
  });
  const openDraft = useStableCallback((draftId: DraftId): void => {
    clearSelection();
    closeMobileSidebar();
    void router.navigate({ to: "/draft/$draftId", params: { draftId } });
  });
  const openThreadWithFiles = useStableCallback(
    async (threadRef: ScopedThreadRef, files: File[]): Promise<void> => {
      const isOpen =
        router.buildLocation({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(threadRef),
        }).pathname === router.state.location.pathname;
      if (isOpen) {
        queuePendingFileDrop({ target: threadRef, files });
        return;
      }

      // Hand files to the composer only once this drop's own history entry commits. Wait on that
      // entry, not navigate: TanStack leaves navigate pending when a blocker declines the push,
      // and settles it early when a later navigation starts.
      const navigationId = `sidebar-file-drop-${(nextFileDropNavigationId += 1)}`;
      const settled = Promise.withResolvers<void>();
      let queuedId: string | null = null;
      const unsubscribeCommit = router.history.subscribe(({ location }) => {
        if (location.state.sidebarFileDropId !== navigationId) {
          return;
        }
        if (queuedId === null) {
          queuedId = queuePendingFileDrop({ target: threadRef, files });
        }
        settled.resolve();
      });
      const unsubscribeBlocked = onNavigationBlocked(router.history, (state) => {
        if (state.sidebarFileDropId === navigationId) {
          settled.resolve();
        }
      });
      openThread(threadRef, { sidebarFileDropId: navigationId }).catch(() => {
        if (queuedId !== null) {
          clearPendingFileDrop(queuedId);
        }
        settled.resolve();
      });
      await settled.promise;
      unsubscribeCommit();
      unsubscribeBlocked();
    },
  );
  return {
    router,
    closeMobileSidebar,
    openThread,
    openDraft,
    openThreadWithFiles,
    // Continuations that outlive a render read the open thread from the router.
    readOpenThreadKey: useStableCallback(() => readRouteThreadKey(router)),
  };
}

export type SidebarNavigation = ReturnType<typeof useSidebarNavigation>;
