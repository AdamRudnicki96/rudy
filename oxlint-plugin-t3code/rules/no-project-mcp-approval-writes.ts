import { defineRule } from "@oxlint/plugins";

const WRITES_MODULE = /(?:^|\/)ProjectMcpServerApprovalWrites(?:\.ts)?$/u;

const message =
  "Only the client RPC a person's session calls records an approval of a project's t3.json MCP server (ws.ts). Nothing an agent can reach may import ProjectMcpServerApprovalWrites: read approvals through ProjectMcpServerApprovals instead.";

const importsWrites = (source: unknown) =>
  typeof source === "object" &&
  source !== null &&
  "value" in source &&
  typeof source.value === "string" &&
  WRITES_MODULE.test(source.value);

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep the module that records project MCP server approvals out of everything but the client RPC.",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (importsWrites(node.source)) context.report({ node, message });
      },
      ExportNamedDeclaration(node) {
        if (importsWrites(node.source)) context.report({ node, message });
      },
      ExportAllDeclaration(node) {
        if (importsWrites(node.source)) context.report({ node, message });
      },
      ImportExpression(node) {
        if (importsWrites(node.source)) context.report({ node, message });
      },
    };
  },
});
