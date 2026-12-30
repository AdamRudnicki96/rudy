import type { McpServerTransport, ProjectMcpServerEntry } from "@t3tools/contracts/agentTools";

/** A t3.json server that would reach agents once approved, and that nobody has decided on yet. */
export function needsProjectMcpDecision(entry: ProjectMcpServerEntry): boolean {
  return (
    entry.status === "pending" &&
    entry.enabled &&
    entry.shadowedBy === undefined &&
    entry.disabledByProjectOverride !== true
  );
}

/**
 * Everything an approval covers, as written in t3.json: `${NAME}` references stay unexpanded,
 * so what a person approves is what the repository says, not this machine's values.
 */
export function projectMcpServerDetailLines(transport: McpServerTransport): string[] {
  if (transport.type === "stdio") {
    return [
      [transport.command, ...transport.args].join(" "),
      ...transport.env.map((variable) => `${variable.name}=${variable.value}`),
    ];
  }
  return [
    transport.url,
    ...transport.headers.map((header) => `${header.name}: ${header.value}`),
    ...(transport.oauth === undefined ? [] : [`oauth.clientId: ${transport.oauth.clientId}`]),
  ];
}
