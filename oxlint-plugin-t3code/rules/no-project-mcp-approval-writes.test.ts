import { describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const rule = createOxlintRuleHarness("t3code/no-project-mcp-approval-writes");

describe("t3code/no-project-mcp-approval-writes", () => {
  rule.valid(
    "allows reading project MCP server approvals",
    `import * as ProjectMcpServerApprovals from "./ProjectMcpServerApprovals.ts";
     export const approvals = ProjectMcpServerApprovals.ProjectMcpServerApprovals;`,
  );

  rule.invalid(
    "reports an MCP toolkit importing the write side",
    `import * as ProjectMcpServerApprovalWrites from "../../ProjectMcpServerApprovalWrites.ts";
     export const writes = ProjectMcpServerApprovalWrites.ProjectMcpServerApprovalWrites;`,
  );

  rule.invalid(
    "reports a type-only import, which would still name the service to yield",
    `import type { ProjectMcpServerApprovalWrites } from "./ProjectMcpServerApprovalWrites.ts";
     export type Writes = ProjectMcpServerApprovalWrites;`,
  );

  rule.invalid("reports a re-export", `export * from "./mcp/ProjectMcpServerApprovalWrites.ts";`);

  rule.invalid(
    "reports a dynamic import",
    `export const load = () => import("./mcp/ProjectMcpServerApprovalWrites.ts");`,
  );
});
