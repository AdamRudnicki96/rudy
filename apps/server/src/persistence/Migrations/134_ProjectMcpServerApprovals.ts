import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // One decision per project and server name: changing config or approving/declining replaces it.
  yield* sql`
    CREATE TABLE IF NOT EXISTS project_mcp_server_approvals (
      project_id TEXT NOT NULL,
      server_name TEXT NOT NULL,
      config_hash TEXT NOT NULL,
      decision TEXT NOT NULL,
      decided_at TEXT NOT NULL,
      PRIMARY KEY (project_id, server_name)
    )
  `;
});
