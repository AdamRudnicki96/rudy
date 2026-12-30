import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { type ContextMenuSource } from "@t3tools/contracts/ipc";
import { type ScopedProjectRef } from "@t3tools/contracts/environment";
import { useGT, useMessages } from "gt-react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useProjectPin } from "../../hooks/useProjectGroupUpdate";
import { useClientSettings } from "../../hooks/useSettings";
import { useStableCallback } from "../../hooks/useStableCallback";
import { resolveThreadActionProjectRef } from "../../lib/chatThreadActions";
import { readLocalApi } from "../../localApi";
import {
  buildSidebarProjectPickerEntries,
  getSidebarProjectSettingsKey,
  type SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { useProjects } from "../../state/entities";
import type { SidebarNavigation } from "./useSidebarNavigation";
import { reportThreadError } from "./useSidebarThreadActions";

/** What the rail and the project picker do to a project. */
export function useSidebarProjects(navigation: SidebarNavigation) {
  const gt = useGT();
  const m = useMessages();
  const projects = useProjects();
  const newThreadContext = useHandleNewThread();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const { canPinProjectGroup, setProjectGroupPinned, toggleProjectGroupPin } = useProjectPin();
  const { copyToClipboard: copyPath } = useCopyToClipboard<{ path: string }>({
    onError: (error) => reportThreadError(gt`Failed to copy path`, error, m),
  });

  const openSettings = useStableCallback(
    (group: SidebarProjectSnapshot, projectRef?: ScopedProjectRef): void => {
      navigation.closeMobileSidebar();
      void navigation.router.navigate({
        to: "/projects/$projectKey",
        params: {
          projectKey: getSidebarProjectSettingsKey(
            group,
            projectGroupingSettings,
            projects,
            projectRef,
          ),
        },
      });
    },
  );
  const startThread = (group: SidebarProjectSnapshot): void => {
    navigation.closeMobileSidebar();
    const [entry] = buildSidebarProjectPickerEntries({
      groups: [group],
      preferredProjectRef: resolveThreadActionProjectRef({
        ...newThreadContext,
        activeThread: newThreadContext.activeThread ?? undefined,
      }),
    });
    const target = entry?.targetProject ?? group;
    void newThreadContext.handleNewThread(scopeProjectRef(target.environmentId, target.id));
  };
  const showMenu = async (
    group: SidebarProjectSnapshot,
    position: { readonly x: number; readonly y: number },
    source: ContextMenuSource,
  ): Promise<void> => {
    const api = readLocalApi();
    if (!api) {
      return;
    }
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        [
          { id: "new-thread", label: gt`New thread` },
          { id: "copy-path", label: gt`Copy path` },
          ...(canPinProjectGroup(group)
            ? [
                group.pinned
                  ? { id: "unpin", label: gt`Unpin project`, icon: "pin-off" }
                  : { id: "pin", label: gt`Pin project`, icon: "pin" },
              ]
            : []),
          { id: "project-settings", label: gt`Project settings`, icon: "settings" },
        ],
        position,
        source,
      ),
    );
    if (clicked._tag === "Failure") {
      return;
    }
    switch (clicked.value) {
      case "new-thread":
        startThread(group);
        return;
      case "copy-path":
        copyPath(group.workspaceRoot, { path: group.workspaceRoot });
        return;
      case "pin":
      case "unpin":
        setProjectGroupPinned(group, clicked.value === "pin");
        return;
      case "project-settings":
        openSettings(group);
        return;
    }
  };
  return {
    newThreadContext,
    canPinProject: canPinProjectGroup,
    toggleProjectPin: toggleProjectGroupPin,
    openSettings,
    addProject: useStableCallback((): void => {
      navigation.closeMobileSidebar();
      openCommandPalette({ open: "add-project" });
    }),
    showRailMenu: useStableCallback(
      (group: SidebarProjectSnapshot, position: { readonly x: number; readonly y: number }): void =>
        void showMenu(group, position, "mouse"),
    ),
  };
}

export type SidebarProjects = ReturnType<typeof useSidebarProjects>;
