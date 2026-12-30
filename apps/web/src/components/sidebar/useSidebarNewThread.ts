import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { type ScopedProjectRef } from "@t3tools/contracts/environment";
import type { MouseEvent as ReactMouseEvent } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useStableCallback } from "../../hooks/useStableCallback";
import {
  resolveThreadActionProjectRef,
  startNewThreadFromContext,
} from "../../lib/chatThreadActions";
import { useConversationGroupNames } from "../../state/conversationGroups";
import {
  resolveScopedNewThreadProjectRef,
  shouldCreateNewThreadInCurrentProject,
} from "../Sidebar.logic";
import type { SidebarNavigation } from "./useSidebarNavigation";
import type { SidebarProjects } from "./useSidebarProjects";
import type { SidebarRail } from "./useSidebarRail";
import type { SidebarScope } from "./useSidebarScope";

export interface UseSidebarNewThreadArgs {
  readonly scope: Pick<SidebarScope, "scopedProjectGroups" | "scopeGroups">;
  readonly projectGroupCount: number;
  readonly projects: SidebarProjects;
  readonly navigation: SidebarNavigation;
  readonly startScratchThread: SidebarRail["startScratchThread"];
  /** The conversations in scope, for the project a group works in. */
  readonly threads: readonly EnvironmentThreadShell[];
  /** The new conversation must show in the list, whatever it hides now. */
  readonly onStart: (group: string | null) => void;
}

export function useSidebarNewThread(args: UseSidebarNewThreadArgs) {
  const { navigation, projects, projectGroupCount, scope } = args;
  const { scopedProjectGroups, scopeGroups } = scope;
  const context = projects.newThreadContext;
  const groupNameOf = useConversationGroupNames();
  const viewed = context.activeThread ?? context.activeDraftThread;

  const start = (projectRef: ScopedProjectRef, group: string | null): void => {
    navigation.closeMobileSidebar();
    args.onStart(group);
    void context.handleNewThread(projectRef, { group });
  };
  const askForProject = (group: string | null): void => {
    navigation.closeMobileSidebar();
    openCommandPalette({ open: "new-thread-in", group });
  };
  const isScratchScope = scopedProjectGroups.length === 1 && scopedProjectGroups[0]?.isScratch;

  return {
    startsInCurrentProject: shouldCreateNewThreadInCurrentProject(
      false,
      scopeGroups.length,
      projectGroupCount,
    ),
    handleClick: useStableCallback((event: ReactMouseEvent): void => {
      const { shiftKey } = event;
      const group = context.readActiveGroup();
      if (isScratchScope && !shiftKey) {
        args.onStart(group);
        args.startScratchThread(group);
        return;
      }
      const scopedProjectRef = resolveScopedNewThreadProjectRef({
        shiftKey,
        scopedProjectGroups,
        viewed,
      });
      if (scopedProjectRef) {
        start(scopedProjectRef, group);
        return;
      }
      if (!shouldCreateNewThreadInCurrentProject(shiftKey, scopeGroups.length, projectGroupCount)) {
        askForProject(group);
        return;
      }
      navigation.closeMobileSidebar();
      args.onStart(group);
      void startNewThreadFromContext({
        activeDraftThread: context.activeDraftThread,
        activeThread: context.activeThread ?? undefined,
        defaultProjectRef: context.defaultProjectRef,
        handleNewThread: context.handleNewThread,
        group,
      }).then((hasStarted) => {
        // With no current or open project, such as when every project is archived, pick one.
        if (!hasStarted) {
          openCommandPalette({ open: "new-thread-in", group });
        }
      });
    }),
    startInGroup: useStableCallback((group: string): void => {
      const latest = args.threads
        .filter((thread) => groupNameOf(thread) === group)
        .reduce<EnvironmentThreadShell | null>(
          (newest, thread) =>
            newest === null || thread.createdAt > newest.createdAt ? thread : newest,
          null,
        );
      const viewedInGroup = context.readActiveGroup() === group ? viewed : null;
      const source = viewedInGroup ?? latest;
      const projectRef =
        resolveScopedNewThreadProjectRef({ shiftKey: false, scopedProjectGroups, viewed }) ??
        (source
          ? scopeProjectRef(source.environmentId, source.projectId)
          : resolveThreadActionProjectRef({
              ...context,
              activeThread: context.activeThread ?? undefined,
            }));
      if (projectRef === null) {
        askForProject(group);
      } else {
        start(projectRef, group);
      }
    }),
  };
}
