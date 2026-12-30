import {
  type AgentToolsList,
  type AgentToolsMcpServer,
  type AgentToolsSkill,
  type McpServers,
  type ResolvedMcpServer,
  type ThreadToolOverrides,
  mcpServerTransportSummary,
} from "@t3tools/contracts/agentTools";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ServerSettings } from "@t3tools/contracts/settings";
import {
  applyThreadToolOverrides,
  isSkillDisabled,
  isT3McpServer,
  mcpServerStartsEagerly,
} from "@t3tools/shared/agentTools";
import { mergeEffectiveMcpServers, resolveProjectSettings } from "@t3tools/shared/projectSettings";

import type { McpProviderSessionTools } from "@t3tools/provider-core/server/mcpSession";

function effectiveToolsWithProjectFile(
  settings: ServerSettings,
  projectId: ProjectId | null,
  approvedProjectFileMcpServers?: McpServers,
) {
  const project = resolveProjectSettings(settings, projectId).settings;
  if (approvedProjectFileMcpServers === undefined) return project;
  const projectOverrides =
    projectId === null ? undefined : settings.projectSettingsOverrides[projectId]?.mcpServers;
  return {
    ...project,
    mcpServers: mergeEffectiveMcpServers({
      projectFile: approvedProjectFileMcpServers,
      environment: settings.mcpServers,
      project: projectOverrides,
    }),
  };
}

/**
 * A thread's tools from secret-materialized settings: project overrides, then
 * the thread's own, disabled servers dropped. The fingerprint covers the full
 * config (a rotated secret counts) and is only compared, never sent.
 */
export function resolveAgentTools(
  settings: ServerSettings,
  projectId: ProjectId | null,
  threadOverrides?: ThreadToolOverrides,
  approvedProjectFileMcpServers?: McpServers,
): McpProviderSessionTools {
  const effective = applyThreadToolOverrides(
    effectiveToolsWithProjectFile(settings, projectId, approvedProjectFileMcpServers),
    threadOverrides,
  );
  const servers: ResolvedMcpServer[] = Object.entries(effective.mcpServers)
    .filter(([, server]) => server.enabled)
    .map(([name, { transport }]) => ({
      name,
      transport,
      ...(transport.type === "stdio" && mcpServerStartsEagerly(settings, projectId, name)
        ? { eager: true }
        : {}),
    }))
    .toSorted((left, right) => left.name.localeCompare(right.name));
  // A server T3 itself gives the agent has its own switch; the list only reaches the agent's own.
  const agentServersOff = settings.disabledAgentMcpServers.filter(
    (name) => !isT3McpServer(settings, name),
  );
  return agentTools(servers, effective.disabledSkills, agentServersOff);
}

export function agentTools(
  servers: ReadonlyArray<ResolvedMcpServer>,
  skills: ReadonlyArray<string>,
  agentServersOff: ReadonlyArray<string> = [],
): McpProviderSessionTools {
  const disabledSkills = [...new Set(skills)].toSorted();
  const disabledAgentMcpServers = [...new Set(agentServersOff)].toSorted();
  const fingerprint =
    servers.length === 0 && disabledSkills.length === 0 && disabledAgentMcpServers.length === 0
      ? ""
      : JSON.stringify({ servers, disabledSkills, disabledAgentMcpServers });
  return {
    servers,
    disabledSkills,
    ...(disabledAgentMcpServers.length === 0 ? {} : { disabledAgentMcpServers }),
    fingerprint,
  };
}

const byName = (left: { readonly name: string }, right: { readonly name: string }) =>
  left.name.localeCompare(right.name);

/**
 * What a thread's sessions get, for a client to show. Skills come from the
 * providers' own scans; one a provider's config already turns off is left out,
 * since T3 can only add "off" rules.
 */
export function listAgentTools(input: {
  readonly settings: ServerSettings;
  readonly projectId: ProjectId | null;
  readonly overrides: ThreadToolOverrides | undefined;
  readonly providers: ReadonlyArray<ServerProvider>;
  /** The folder the thread's agents work in; its scanned skills replace the machine's, as in the composer. */
  readonly cwd?: string | undefined;
  readonly approvedProjectFileMcpServers?: McpServers | undefined;
}): AgentToolsList {
  const project = effectiveToolsWithProjectFile(
    input.settings,
    input.projectId,
    input.approvedProjectFileMcpServers,
  );
  const effective = applyThreadToolOverrides(project, input.overrides);
  const projectEntries =
    input.projectId === null
      ? undefined
      : input.settings.projectSettingsOverrides[input.projectId]?.mcpServers;
  const mcpServers = Object.entries(project.mcpServers)
    .map(([name, server]): AgentToolsMcpServer => {
      const own =
        projectEntries !== undefined && Object.hasOwn(projectEntries, name)
          ? projectEntries[name]
          : undefined;
      const definedBy: AgentToolsMcpServer["definedBy"] =
        own?.transport !== undefined
          ? "project"
          : Object.hasOwn(input.settings.mcpServers, name)
            ? "settings"
            : "t3.json";
      return {
        name,
        summary: mcpServerTransportSummary(server.transport),
        definedBy,
        settingsEnabled: server.enabled,
        enabled: effective.mcpServers[name]!.enabled,
      };
    })
    .toSorted(byName);
  const skills = new Map<
    string,
    { name: string; description?: string; providers: ProviderInstanceId[] }
  >();
  for (const provider of input.providers) {
    const workspace = provider.workspaceSnapshots?.find((snapshot) => snapshot.cwd === input.cwd);
    for (const skill of workspace?.skills ?? provider.skills) {
      if (!skill.enabled) continue;
      const key = skill.name.toLowerCase();
      const entry = skills.get(key) ?? {
        name: skill.name,
        ...(skill.description === undefined ? {} : { description: skill.description }),
        providers: [],
      };
      if (!entry.providers.includes(provider.instanceId)) entry.providers.push(provider.instanceId);
      skills.set(key, entry);
    }
  }
  return {
    mcpServers,
    skills: [...skills.values()]
      .map((skill): AgentToolsSkill => ({
        ...skill,
        settingsEnabled: !isSkillDisabled(project.disabledSkills, skill.name),
        enabled: !isSkillDisabled(effective.disabledSkills, skill.name),
      }))
      .toSorted(byName),
  };
}
