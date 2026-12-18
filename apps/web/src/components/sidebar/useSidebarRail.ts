import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  PROJECT_JUMP_KEYBINDING_COMMANDS,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { useEffect } from "react";

import { useScratchProject } from "../../hooks/useScratchProject";
import { useStableCallback } from "../../hooks/useStableCallback";
import { shortcutLabelForCommand } from "../../keybindings";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useUiStateStore } from "../../uiStateStore";
import { resolveScopedNewThreadProjectRef } from "../Sidebar.logic";
import { threadShellKey } from "./conversationList.logic";
import type { ProjectRailProps } from "./ProjectRail";
import {
  HOME_RAIL_KEY,
  moveRailProject,
  orderRailProjects,
  resolveProjectReturnThread,
} from "./projectRail.logic";
import { useProjectRailSummaries } from "./useProjectRailSummaries";
import type { SidebarLookups } from "./useSidebarLookups";
import type { SidebarNavigation } from "./useSidebarNavigation";
import type { SidebarProjects } from "./useSidebarProjects";
import type { SidebarScope } from "./useSidebarScope";

export interface UseSidebarRailArgs {
  readonly scope: SidebarScope;
  readonly navigation: SidebarNavigation;
  readonly projects: SidebarProjects;
  readonly serverConfigs: SidebarLookups["serverConfigs"];
  readonly keybindings: ResolvedKeybindingsConfig;
}

export interface SidebarRail {
  readonly props: Omit<ProjectRailProps, "projectPicker">;
  readonly openProject: (project: SidebarProjectSnapshot) => void;
  readonly openProjectByIndex: (index: number) => boolean;
  readonly startScratchThread: (group: string | null) => void;
}

export function useSidebarRail({
  scope,
  navigation,
  projects,
  serverConfigs,
  keybindings,
}: UseSidebarRailArgs): SidebarRail {
  const {
    logicalProjectKeys,
    projectScopeKeys,
    routeRowThread,
    routeRowThreadKey,
    scopedProjectGroups,
    scopeGroups,
    setProjectScopeKeys,
  } = scope;
  const { newThreadContext } = projects;
  const railProjectOrder = useUiStateStore((store) => store.railProjectOrder);
  const setRailProjectOrder = useUiStateStore((store) => store.setRailProjectOrder);
  const lastThreadByProject = useUiStateStore((store) => store.railLastThreadByProject);
  const setRailLastThread = useUiStateStore((store) => store.setRailLastThread);
  const scratchProject = useScratchProject();
  const { summaries, openThreadsByProject } = useProjectRailSummaries({
    threads: scope.listedThreads,
    delegatedUnderParent: scope.delegatedUnderParent,
    environmentLookup: serverConfigs,
    logicalProjectKeys,
  });

  const pinnedProjects = orderRailProjects(scopeGroups, railProjectOrder);
  const chatProject = scopeGroups.find((project) => project.isScratch) ?? null;
  const scopedProject = scopedProjectGroups.length === 1 ? scopedProjectGroups[0] : undefined;
  const isVisiting =
    scopedProject !== undefined && !scopedProject.pinned && !scopedProject.isScratch;
  const routeProjectKey =
    routeRowThread === null
      ? undefined
      : logicalProjectKeys.get(`${routeRowThread.environmentId}:${routeRowThread.projectId}`);
  // Threads open from links, history, search and the palette as well as the rail, so the
  // route is the one place that sees every visit.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records the open route thread as its project's last thread for the rail
  useEffect(() => {
    if (routeProjectKey !== undefined && routeRowThreadKey !== null) {
      setRailLastThread(routeProjectKey, routeRowThreadKey);
    }
  }, [routeRowThreadKey, routeProjectKey, setRailLastThread]);

  const scratchEnvironmentId = scratchProject.scratchEnvironmentId(
    newThreadContext.activeThread?.environmentId ??
      newThreadContext.activeDraftThread?.environmentId ??
      null,
  );
  const startScratchThread = (group: string | null): void => {
    navigation.closeMobileSidebar();
    if (scratchEnvironmentId !== null) {
      void scratchProject.startScratchThread(scratchEnvironmentId, { group });
    }
  };
  const openProject = (project: SidebarProjectSnapshot): void => {
    setProjectScopeKeys([project.projectKey]);
    if (routeProjectKey === project.projectKey) {
      return;
    }
    const returnThread = resolveProjectReturnThread(
      openThreadsByProject.get(project.projectKey) ?? [],
      lastThreadByProject[project.projectKey],
      threadShellKey,
    );
    if (returnThread !== null) {
      void navigation.openThread(scopeThreadRef(returnThread.environmentId, returnThread.id));
      return;
    }
    const projectRef = resolveScopedNewThreadProjectRef({
      shiftKey: false,
      scopedProjectGroups: [project],
      viewed: newThreadContext.activeThread ?? newThreadContext.activeDraftThread,
    });
    if (projectRef !== null) {
      void newThreadContext.handleNewThread(projectRef);
    }
  };
  const openProjectByIndex = useStableCallback((index: number): boolean => {
    const project = pinnedProjects[index];
    if (project === undefined) {
      return false;
    }
    openProject(project);
    return true;
  });

  return {
    props: {
      pinnedProjects,
      visitingProject: isVisiting ? scopedProject : null,
      chatProject,
      selectedKey:
        projectScopeKeys.length === 0
          ? HOME_RAIL_KEY
          : projectScopeKeys.length === 1
            ? (projectScopeKeys[0] ?? null)
            : null,
      summaries,
      jumpShortcutLabels: PROJECT_JUMP_KEYBINDING_COMMANDS.map(
        (command) => shortcutLabelForCommand(keybindings, command) ?? null,
      ),
      keybindings,
      routeThreadRef: scope.routeThreadRef,
      onSelectHome: () => setProjectScopeKeys([]),
      onSelectProject: openProject,
      onSelectChat: () => {
        if (chatProject === null) {
          startScratchThread(null);
        } else {
          openProject(chatProject);
        }
      },
      canStartChat: scratchEnvironmentId !== null,
      onOpenThread: (thread: EnvironmentThreadShell, project: SidebarProjectSnapshot) => {
        setProjectScopeKeys([project.projectKey]);
        void navigation.openThread(scopeThreadRef(thread.environmentId, thread.id));
      },
      onReorder: (movedKey: string, targetKey: string) =>
        setRailProjectOrder(
          moveRailProject(
            pinnedProjects.map((project) => project.projectKey),
            movedKey,
            targetKey,
          ),
        ),
      onProjectContextMenu: projects.showRailMenu,
    },
    openProject,
    openProjectByIndex,
    startScratchThread,
  };
}
