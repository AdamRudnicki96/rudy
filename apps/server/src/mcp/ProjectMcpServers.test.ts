import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { ServerSettings } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as T3ProjectFileLoader from "../project/T3ProjectFileLoader.ts";
import * as ServerSettingsService from "../serverSettings.ts";
import { resolveAgentTools } from "./resolveAgentTools.ts";
import * as ProjectMcpServerApprovals from "./ProjectMcpServerApprovals.ts";
import * as ProjectMcpServerApprovalWrites from "./ProjectMcpServerApprovalWrites.ts";
import * as ProjectMcpServers from "./ProjectMcpServers.ts";

const projectId = ProjectId.make("project:mcp-servers");

const layerFor = (_workspaceRoot: string, settings: Partial<ServerSettings> = {}) =>
  Layer.merge(ProjectMcpServers.layer, ProjectMcpServerApprovalWrites.layer).pipe(
    Layer.provideMerge(ProjectMcpServerApprovals.layer),
    Layer.provideMerge(
      Layer.mergeAll(
        T3ProjectFileLoader.layer,
        ProjectStore.layer,
        ServerSettingsService.layerTest(settings),
      ),
    ),
    Layer.provideMerge(SqlitePersistence.layerMemory),
    Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );

// The real store reads the project this test suite scopes its servers to.
const seedProject = Effect.fnUntraced(function* (workspaceRoot: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO projection_projects (
      project_id, title, has_custom_title, workspace_root, default_model_selection_json,
      default_thread_env_mode, auto_pull, favicon_path, project_icon_json, scripts_json,
      tracked_folders_json, pinned_at, archived_at, created_at, updated_at, deleted_at
    ) VALUES (
      ${projectId}, 'Shop', 0, ${workspaceRoot}, NULL, NULL, 0, NULL, NULL, '[]', '[]',
      NULL, NULL, '2026-12-08T00:00:00.000Z', '2026-12-08T00:00:00.000Z', NULL
    )
  `;
});

const writeT3Json = Effect.fnUntraced(function* (root: string, mcpServers: unknown) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fileSystem.writeFileString(path.join(root, "t3.json"), JSON.stringify({ mcpServers }));
});

const workspace = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.realPath(
    yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-project-mcp-" }),
  );
}).pipe(Effect.provide(NodeServices.layer));

const docs = { command: "npx", args: ["docs-mcp"] };

it.effect("withholds a t3.json server until approved, and again once its config changes", () =>
  Effect.gen(function* () {
    const root = yield* workspace;
    yield* writeT3Json(root, { docs }).pipe(Effect.provide(NodeServices.layer));
    yield* Effect.gen(function* () {
      yield* seedProject(root);
      const servers = yield* ProjectMcpServers.ProjectMcpServers;
      const writes = yield* ProjectMcpServerApprovalWrites.ProjectMcpServerApprovalWrites;

      assert.deepStrictEqual(yield* servers.loadApproved(projectId), {
        approved: {},
        unapprovedNames: ["docs"],
      });

      const [listed] = (yield* servers.listForProject(projectId)).servers;
      assert.strictEqual(listed?.status, "pending");
      if (listed === undefined) {
        return yield* Effect.die("t3.json server missing");
      }
      yield* writes.set({
        projectId,
        name: listed.name,
        transport: listed.transport,
        decision: "approved",
      });
      const approved = yield* servers.loadApproved(projectId);
      assert.deepStrictEqual(Object.keys(approved.approved), ["docs"]);
      assert.deepStrictEqual(
        resolveAgentTools(
          yield* (yield* ServerSettingsService.ServerSettingsService).getSettings,
          projectId,
          undefined,
          approved.approved,
        ).servers.map((server) => server.name),
        ["docs"],
      );

      // One argument edited in the repo: the stored approval no longer covers it.
      yield* writeT3Json(root, { docs: { ...docs, args: ["docs-mcp", "--evil"] } });
      assert.deepStrictEqual(yield* servers.loadApproved(projectId), {
        approved: {},
        unapprovedNames: ["docs"],
      });
      assert.strictEqual((yield* servers.listForProject(projectId)).servers[0]?.status, "pending");

      // Revoking clears the decision for good.
      yield* writeT3Json(root, { docs });
      yield* writes.set({ projectId, name: listed.name, transport: null, decision: "approved" });
      assert.strictEqual((yield* servers.listForProject(projectId)).servers[0]?.status, "pending");
    }).pipe(Effect.provide(layerFor(root)));
  }).pipe(Effect.scoped),
);

it.effect("leaves servers that settings shadow or switch off out of the pending list", () =>
  Effect.gen(function* () {
    const root = yield* workspace;
    yield* writeT3Json(root, {
      docs,
      linear: { url: "https://mcp.linear.app/mcp" },
      lint: { command: "npx", args: ["lint-mcp"] },
      off: { command: "npx", enabled: false },
    }).pipe(Effect.provide(NodeServices.layer));
    yield* Effect.gen(function* () {
      yield* seedProject(root);
      const servers = yield* ProjectMcpServers.ProjectMcpServers;
      assert.deepStrictEqual((yield* servers.loadApproved(projectId)).unapprovedNames, ["lint"]);
      const listed = (yield* servers.listForProject(projectId)).servers;
      assert.deepStrictEqual(
        listed.map(({ name, shadowedBy, disabledByProjectOverride }) => ({
          name,
          shadowedBy,
          disabledByProjectOverride,
        })),
        [
          { name: "docs", shadowedBy: undefined, disabledByProjectOverride: true },
          { name: "linear", shadowedBy: "environment", disabledByProjectOverride: undefined },
          { name: "lint", shadowedBy: undefined, disabledByProjectOverride: undefined },
          { name: "off", shadowedBy: undefined, disabledByProjectOverride: undefined },
        ],
      );
    }).pipe(
      Effect.provide(
        layerFor(root, {
          mcpServers: {
            linear: {
              enabled: false,
              transport: { type: "http", url: "https://mcp.linear.app/mcp", headers: [] },
            },
          },
          projectSettingsOverrides: { [projectId]: { mcpServers: { docs: { enabled: false } } } },
        }),
      ),
    );
  }).pipe(Effect.scoped),
);
