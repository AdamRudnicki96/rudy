import type { EnvironmentId } from "@t3tools/contracts";

import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { useProjects } from "~/state/entities";

export type ShellProject = ReturnType<typeof useProjects>[number];

export interface ShellContext {
  readonly project: ShellProject | null;
  readonly environmentId: EnvironmentId | null;
  readonly branch: string | null;
  readonly cwd: string | null;
}

/** The project, branch and machine of the thread or draft on screen, for the window chrome. */
export function useShellContext(): ShellContext {
  const { activeDraftThread, activeThread } = useHandleNewThread();
  const projects = useProjects();
  const thread = activeThread ?? activeDraftThread;
  const project =
    thread === null || thread === undefined
      ? null
      : (projects.find(
          (candidate) =>
            candidate.environmentId === thread.environmentId && candidate.id === thread.projectId,
        ) ?? null);

  return {
    project,
    environmentId: thread?.environmentId ?? null,
    branch: thread?.branch ?? null,
    cwd: thread?.worktreePath ?? project?.workspaceRoot ?? null,
  };
}
