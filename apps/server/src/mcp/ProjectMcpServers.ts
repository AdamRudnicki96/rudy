import {
  McpServerConfig,
  McpServers,
  ProjectMcpApprovalError,
  ProjectMcpServerEntry,
  ToolsProjectMcpServersResult,
} from "@t3tools/contracts/agentTools";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as T3ProjectFileLoader from "../project/T3ProjectFileLoader.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ProjectMcpServerApprovals from "./ProjectMcpServerApprovals.ts";
import { mcpServerConfigHash } from "./ProjectMcpServerApprovals.ts";

export interface ApprovedProjectMcpServers {
  readonly approved: McpServers;
  readonly unapprovedNames: ReadonlyArray<string>;
}

const EMPTY_APPROVED: ApprovedProjectMcpServers = {
  approved: {},
  unapprovedNames: [],
};

/**
 * Reads `t3.json` MCP server declarations for a project and joins them against stored user
 * approvals and current settings overrides. `loadApproved` always fails closed.
 */
export class ProjectMcpServers extends Context.Service<
  ProjectMcpServers,
  {
    readonly listForProject: (
      projectId: ProjectId,
    ) => Effect.Effect<ToolsProjectMcpServersResult, ProjectMcpApprovalError>;
    readonly loadApproved: (
      projectId: ProjectId | null,
    ) => Effect.Effect<ApprovedProjectMcpServers>;
  }
>()("t3/mcp/ProjectMcpServers") {}

const readFailed = (detail: string, cause?: unknown) =>
  new ProjectMcpApprovalError({
    operation: "read",
    detail,
    ...(cause === undefined ? {} : { cause }),
  });

const make = Effect.gen(function* () {
  const projects = yield* ProjectStore.ProjectStoreV2;
  const projectFiles = yield* T3ProjectFileLoader.T3ProjectFileLoader;
  const approvals = yield* ProjectMcpServerApprovals.ProjectMcpServerApprovals;
  const digest = yield* Digest.Digest;
  const path = yield* Path.Path;
  const serverSettings = yield* Effect.serviceOption(ServerSettings.ServerSettingsService);

  const listForProject: ProjectMcpServers["Service"]["listForProject"] = Effect.fn(
    "ProjectMcpServers.listForProject",
  )(function* (projectId) {
    const project = yield* projects
      .get(projectId)
      .pipe(Effect.mapError((cause) => readFailed("Could not read project.", cause)));
    if (Option.isNone(project)) {
      return yield* readFailed(`Project ${projectId} was not found.`);
    }
    const file = yield* projectFiles
      .load(path.resolve(project.value.workspaceRoot))
      .pipe(Effect.mapError((cause) => readFailed("Could not read t3.json.", cause)));
    const declared = Option.isSome(file) ? file.value.mcpServers : undefined;
    if (declared === undefined) {
      return { servers: [] };
    }
    const settings = Option.isSome(serverSettings)
      ? yield* serverSettings.value.getSettings.pipe(
          Effect.mapError((cause) => readFailed("Could not read environment settings.", cause)),
        )
      : undefined;
    const decisions = yield* approvals.getDecisions(projectId);
    const projectOverrides = settings?.projectSettingsOverrides[projectId]?.mcpServers;
    const entries = Object.entries(declared).toSorted(([left], [right]) =>
      left.localeCompare(right),
    );
    const servers: ProjectMcpServerEntry[] = [];
    for (const [name, config] of entries) {
      const hash = yield* mcpServerConfigHash(digest, config.transport, "read");
      const stored = decisions.get(name);
      const status =
        stored !== undefined && stored.configHash === hash ? stored.decision : "pending";
      const projectOverride =
        projectOverrides !== undefined && Object.hasOwn(projectOverrides, name)
          ? projectOverrides[name]
          : undefined;
      const shadowedBy =
        projectOverride?.transport !== undefined
          ? ("project" as const)
          : settings !== undefined && Object.hasOwn(settings.mcpServers, name)
            ? ("environment" as const)
            : undefined;
      const disabledByProjectOverride =
        shadowedBy === undefined &&
        projectOverride?.transport === undefined &&
        projectOverride?.enabled === false
          ? true
          : undefined;
      servers.push({
        name,
        enabled: config.enabled,
        transport: config.transport,
        status,
        ...(shadowedBy === undefined ? {} : { shadowedBy }),
        ...(disabledByProjectOverride === undefined ? {} : { disabledByProjectOverride }),
      });
    }
    return { servers };
  });

  const loadApproved: ProjectMcpServers["Service"]["loadApproved"] = Effect.fn(
    "ProjectMcpServers.loadApproved",
  )(function* (projectId) {
    if (projectId === null) return EMPTY_APPROVED;
    return yield* Effect.gen(function* () {
      const project = yield* projects.get(projectId);
      if (Option.isNone(project)) return EMPTY_APPROVED;
      const file = yield* projectFiles
        .load(path.resolve(project.value.workspaceRoot))
        .pipe(Effect.mapError((cause) => readFailed("Could not read t3.json.", cause)));
      const declared = Option.isSome(file) ? file.value.mcpServers : undefined;
      if (declared === undefined) return EMPTY_APPROVED;
      const decisions = yield* approvals.getDecisions(projectId);
      const settings = Option.isSome(serverSettings)
        ? yield* serverSettings.value.getSettings.pipe(Effect.orElseSucceed(() => undefined))
        : undefined;
      const projectOverrides = settings?.projectSettingsOverrides[projectId]?.mcpServers;
      const approved: Record<string, McpServerConfig> = {};
      const unapprovedNames: string[] = [];
      for (const [name, config] of Object.entries(declared)) {
        const hash = yield* mcpServerConfigHash(digest, config.transport, "read");
        const stored = decisions.get(name);
        if (stored !== undefined && stored.configHash === hash && stored.decision === "approved") {
          approved[name] = config;
          continue;
        }
        const projectOverride =
          projectOverrides !== undefined && Object.hasOwn(projectOverrides, name)
            ? projectOverrides[name]
            : undefined;
        const shadowed =
          projectOverride?.transport !== undefined ||
          (settings !== undefined && Object.hasOwn(settings.mcpServers, name));
        if (config.enabled && !shadowed && projectOverride?.enabled !== false) {
          unapprovedNames.push(name);
        }
      }
      return {
        approved,
        unapprovedNames: unapprovedNames.toSorted(),
      };
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Could not load approved t3.json MCP servers; withholding them.", {
          projectId,
          cause,
        }).pipe(Effect.as(EMPTY_APPROVED)),
      ),
    );
  });

  return ProjectMcpServers.of({ listForProject, loadApproved });
});

export const layer = Layer.effect(ProjectMcpServers, make);
