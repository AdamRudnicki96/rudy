import {
  McpServerName,
  McpServerTransport,
  ProjectMcpApprovalError,
  ProjectMcpServerApprovalStatus,
  ProjectMcpServerDecisionKind,
} from "@t3tools/contracts/agentTools";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlSchema from "effect/sql/SqlSchema";

export interface StoredProjectMcpDecision {
  readonly configHash: string;
  readonly decision: ProjectMcpServerDecisionKind;
}

/**
 * Which of a project's `t3.json` MCP servers a person approved or declined, by the hash of its
 * exact transport config. This side only reads. Recording a decision is
 * `ProjectMcpServerApprovalWrites`, which only the client RPC that a person's session calls
 * may import (t3code/no-project-mcp-approval-writes).
 */
export class ProjectMcpServerApprovals extends Context.Service<
  ProjectMcpServerApprovals,
  {
    readonly statusFor: (input: {
      readonly projectId: ProjectId;
      readonly name: McpServerName;
      readonly transport: McpServerTransport;
    }) => Effect.Effect<ProjectMcpServerApprovalStatus, ProjectMcpApprovalError>;
    readonly getDecisions: (
      projectId: ProjectId,
    ) => Effect.Effect<ReadonlyMap<string, StoredProjectMcpDecision>, ProjectMcpApprovalError>;
  }
>()("t3/mcp/ProjectMcpServerApprovals") {}

export const failed = (operation: "read" | "decide") => (cause: unknown) =>
  new ProjectMcpApprovalError({
    operation,
    detail:
      operation === "read"
        ? "Could not read the project MCP server approvals."
        : "Could not save the project MCP server approval.",
    cause,
  });

const sortedPairs = (entries: ReadonlyArray<{ readonly name: string; readonly value: string }>) =>
  entries
    .map((entry) => [entry.name, entry.value] as const)
    .toSorted(([leftName, leftValue], [rightName, rightValue]) =>
      leftName === rightName
        ? leftValue.localeCompare(rightValue)
        : leftName.localeCompare(rightName),
    );

/** Canonical JSON over the exact execution/network transport so any 1-char edit invalidates prior approval. */
function canonicalMcpServerTransportJson(transport: McpServerTransport): string {
  if (transport.type === "stdio") {
    return JSON.stringify({
      type: "stdio",
      command: transport.command,
      args: transport.args,
      env: sortedPairs(transport.env),
    });
  }
  return JSON.stringify({
    type: "http",
    url: transport.url,
    headers: sortedPairs(transport.headers),
    oauth:
      transport.oauth === undefined
        ? null
        : {
            clientId: transport.oauth.clientId,
            issuer: transport.oauth.issuer ?? null,
            tokenEndpoint: transport.oauth.tokenEndpoint ?? null,
            clientSecret: transport.oauth.clientSecret?.value ?? null,
          },
  });
}

export const mcpServerConfigHash = (
  digest: Digest.Digest["Service"],
  transport: McpServerTransport,
  operation: "read" | "decide" = "read",
) =>
  digest
    .digest(Digest.sha256, new TextEncoder().encode(canonicalMcpServerTransportJson(transport)))
    .pipe(Effect.map(Hex.encode), Effect.mapError(failed(operation)));

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const digest = yield* Digest.Digest;

  const findDecision = SqlSchema.findOneOption({
    Request: Schema.Struct({ projectId: ProjectId, serverName: Schema.String }),
    Result: Schema.Struct({
      configHash: Schema.String,
      decision: ProjectMcpServerDecisionKind,
    }),
    execute: ({ projectId, serverName }) => sql`
      SELECT
        config_hash AS "configHash",
        decision AS "decision"
      FROM project_mcp_server_approvals
      WHERE project_id = ${projectId} AND server_name = ${serverName}
    `,
  });

  const findAllForProject = SqlSchema.findAll({
    Request: Schema.Struct({ projectId: ProjectId }),
    Result: Schema.Struct({
      serverName: Schema.String,
      configHash: Schema.String,
      decision: ProjectMcpServerDecisionKind,
    }),
    execute: ({ projectId }) => sql`
      SELECT
        server_name AS "serverName",
        config_hash AS "configHash",
        decision AS "decision"
      FROM project_mcp_server_approvals
      WHERE project_id = ${projectId}
    `,
  });

  return ProjectMcpServerApprovals.of({
    statusFor: Effect.fn("ProjectMcpServerApprovals.statusFor")(function* (input) {
      const stored = yield* findDecision({
        projectId: input.projectId,
        serverName: input.name,
      }).pipe(Effect.mapError(failed("read")));
      if (stored._tag === "None") return "pending";
      const currentHash = yield* mcpServerConfigHash(digest, input.transport, "read");
      return stored.value.configHash === currentHash ? stored.value.decision : "pending";
    }),
    getDecisions: Effect.fn("ProjectMcpServerApprovals.getDecisions")(function* (projectId) {
      const rows = yield* findAllForProject({ projectId }).pipe(Effect.mapError(failed("read")));
      return new Map(
        rows.map((row) => [row.serverName, { configHash: row.configHash, decision: row.decision }]),
      );
    }),
  });
});

export const layer = Layer.effect(ProjectMcpServerApprovals, make);
