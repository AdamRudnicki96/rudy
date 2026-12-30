import { useAtomValue } from "@effect/atom-react";
import {
  buildProjectGroups,
  memberIconFallbacks,
  pickableProjectGroups,
  projectDisplayNamesByKey,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { useMemo } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import { useProjects, useServerConfigs } from "../../state/entities";
import {
  useEnvironmentIdentities,
  useEnvironmentMachines,
  usePrimaryEnvironmentId,
} from "../../state/environments";
import { ADD_PROJECT_SCOPE_ITEM_VALUE } from "../Sidebar.logic";
import type { ThreadSurroundings } from "./ConversationHoverCard";
import { type SidebarProviderEntry, sidebarProviderEntriesAtom } from "./sidebarProviderEntries";

const NO_PROVIDER_ENTRIES: ReadonlyMap<string, SidebarProviderEntry> = new Map();
const NO_PROJECTS: ReadonlyArray<EnvironmentProject> = [];

interface SurroundedThread {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}

/** Maps from a thread to its project, machine and provider, shared by every part of the panel. */
export function useSidebarLookups() {
  const gt = useGT();
  const projects = useProjects();
  const environments = useEnvironmentIdentities();
  const serverConfigs = useServerConfigs();
  const providerEntriesByEnvironment = useAtomValue(sidebarProviderEntriesAtom);
  const projectGroups = useSidebarProjectGroups();
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const environmentMachineById = useEnvironmentMachines();
  const environmentLabelById = new Map(
    environments.map((environment) => [environment.environmentId, environment.label] as const),
  );
  const projectByKey = new Map(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project] as const),
  );
  const projectDisplayNameByKey = projectDisplayNamesByKey(
    projects,
    projectGroups.map((group) => ({
      key: group.projectKey,
      label: group.displayName,
      memberProjectRefs: group.memberProjectRefs,
    })),
  );
  const projectGroupByScopeKey = new Map(
    projectGroups.map((project) => [project.projectKey, project] as const),
  );
  // Built from projects alone, not the sidebar's groups, which are rebuilt on every thread update
  // and would hand every row new arrays. Memoized so unrelated sidebar state (opening the
  // project picker, holding Mod for jump hints) does not re-render every row.
  // oxlint-disable-next-line t3code/no-manual-memo -- // React Compiler skips this component in the dev/test transform (gt tagged templates are only precomputed in builds), so this value is memoized by hand to keep memo rows and DndContext stable.
  const projectIconFallbacksByKey = useMemo(
    () =>
      new Map(
        buildProjectGroups({
          projects,
          settings: groupingSettings,
          preferredEnvironmentId: primaryEnvironmentId,
          groupScratchProjects: true,
        }).flatMap((group) => {
          const members = group.members.map((member) => member.project);
          return members.flatMap((member) => {
            const fallbacks = memberIconFallbacks(members, group.representative, member);
            return fallbacks.length > 0
              ? [[`${member.environmentId}:${member.id}`, fallbacks] as const]
              : [];
          });
        }),
      ),
    [groupingSettings, primaryEnvironmentId, projects],
  );
  const projectScopeItems = [
    { value: ADD_PROJECT_SCOPE_ITEM_VALUE, label: gt`Add project` },
    ...pickableProjectGroups(projectGroups).map((project) => ({
      value: project.projectKey,
      label: project.displayName,
    })),
  ];
  return {
    projects,
    serverConfigs,
    projectGroups,
    environmentLabelById,
    environmentMachineById,
    projectByKey,
    projectDisplayNameByKey,
    projectGroupByScopeKey,
    projectScopeItems,
    surroundingsOf: (thread: SurroundedThread): ThreadSurroundings => {
      const projectKey = `${thread.environmentId}:${thread.projectId}` as const;
      return {
        project: projectByKey.get(projectKey) ?? null,
        projectIconFallbacks: projectIconFallbacksByKey.get(projectKey) ?? NO_PROJECTS,
        projectDisplayName: projectDisplayNameByKey.get(projectKey) ?? null,
        environmentLabel: environmentLabelById.get(thread.environmentId) ?? null,
        environmentMachine: environmentMachineById.get(thread.environmentId) ?? "server",
        providerEntryByInstanceId:
          providerEntriesByEnvironment.get(thread.environmentId) ?? NO_PROVIDER_ENTRIES,
      };
    },
  };
}

export type SidebarLookups = ReturnType<typeof useSidebarLookups>;
