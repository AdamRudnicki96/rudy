import type {
  McpServerName,
  McpServerTransport,
  ProjectMcpApprovalError,
  ProjectMcpServerDecisionKind,
} from "@t3tools/contracts/agentTools";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { failed, mcpServerConfigHash } from "./ProjectMcpServerApprovals.ts";

/**
 * Records and clears approvals for a project's `t3.json` MCP servers. An approval lets agent
 * sessions execute or connect to that config, so only a person may give one: nothing an agent
 * can call imports this.
 */
export class ProjectMcpServerApprovalWrites extends Context.Service<
  ProjectMcpServerApprovalWrites,
  {
    /** `transport` is the exact config the person saw; null clears any stored decision. */
    readonly set: (input: {
      readonly projectId: ProjectId;
      readonly name: McpServerName;
      readonly transport: McpServerTransport | null;
      readonly decision: ProjectMcpServerDecisionKind;
    }) => Effect.Effect<void, ProjectMcpApprovalError>;
  }
>()("t3/mcp/ProjectMcpServerApprovalWrites") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const digest = yield* Digest.Digest;

  return ProjectMcpServerApprovalWrites.of({
    set: Effect.fn("ProjectMcpServerApprovalWrites.set")(function* ({
      projectId,
      name,
      transport,
      decision,
    }) {
      if (transport === null) {
        yield* sql`
          DELETE FROM project_mcp_server_approvals
          WHERE project_id = ${projectId} AND server_name = ${name}
        `.pipe(Effect.mapError(failed("decide")));
        return;
      }
      const configHash = yield* mcpServerConfigHash(digest, transport, "decide");
      const decidedAt = DateTime.formatIso(yield* DateTime.now);
      yield* sql`
        INSERT INTO project_mcp_server_approvals (
          project_id,
          server_name,
          config_hash,
          decision,
          decided_at
        )
        VALUES (${projectId}, ${name}, ${configHash}, ${decision}, ${decidedAt})
        ON CONFLICT (project_id, server_name) DO UPDATE SET
          config_hash = excluded.config_hash,
          decision = excluded.decision,
          decided_at = excluded.decided_at
      `.pipe(Effect.mapError(failed("decide")));
    }),
  });
});

export const layer = Layer.effect(ProjectMcpServerApprovalWrites, make);
