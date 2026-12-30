import {
  needsProjectMcpDecision,
  projectMcpServerDetailLines,
} from "@t3tools/client-runtime/project-mcp-servers";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type {
  ProjectMcpServerDecisionKind,
  ProjectMcpServerEntry,
} from "@t3tools/contracts/agentTools";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { msg } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { m } from "../../i18n/messages";
import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";

/** Each server by name with the config an approval covers, for a dialog's message. */
export function describeProjectMcpServers(servers: ReadonlyArray<ProjectMcpServerEntry>): string {
  return servers
    .map((server) => [server.name, ...projectMcpServerDetailLines(server.transport)].join("\n  "))
    .join("\n\n");
}

function askProjectMcpDecision(input: {
  readonly projectTitle: string;
  readonly servers: ReadonlyArray<ProjectMcpServerEntry>;
}): Promise<ProjectMcpServerDecisionKind | "cancelled"> {
  return new Promise((resolve) => {
    Dialog.alert(
      m(msg("Give this project's agents its MCP servers?")),
      `${m(
        msg`${{ project: input.projectTitle }} declares MCP servers in t3.json. Agents start commands on this environment's machine with your permissions and connect to addresses with your environment variables filled in.`,
      )}\n\n${describeProjectMcpServers(input.servers)}`,
      [
        { text: m(msg("Cancel")), style: "cancel", onPress: () => resolve("cancelled") },
        { text: m(msg("Continue without")), onPress: () => resolve("declined") },
        { text: m(msg("Approve and continue")), onPress: () => resolve("approved") },
      ],
      { cancelable: true, onDismiss: () => resolve("cancelled") },
    );
  });
}

/**
 * Before a new task starts: asks about the project's undecided `t3.json` MCP servers and records
 * the answer. The server leaves undecided servers out either way, so a connection that cannot
 * decide, or a failed save, still starts the task without them. False only when cancelled.
 */
export async function decideProjectMcpServersBeforeStart(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly projectTitle: string;
  readonly servers: ReadonlyArray<ProjectMcpServerEntry>;
}): Promise<boolean> {
  const servers = input.servers.filter(needsProjectMcpDecision);
  if (
    servers.length === 0 ||
    !readEnvironmentScope(input.environmentId, AuthProvidersManageScope)
  ) {
    return true;
  }
  const answer = await askProjectMcpDecision({ projectTitle: input.projectTitle, servers });
  if (answer === "cancelled") {
    return false;
  }
  const decided = await runAtomCommand(
    appAtomRegistry,
    serverEnvironment.decideProjectMcpServers,
    {
      environmentId: input.environmentId,
      input: {
        projectId: input.projectId,
        decisions: servers.map(({ name, transport }) => ({ name, transport, decision: answer })),
      },
    },
    { reportFailure: false },
  );
  if (decided._tag !== "Success" && answer === "approved") {
    Dialog.alert(
      m(msg("Could not approve the MCP servers.")),
      m(msg("The task starts without them. Approve them later in the project's settings.")),
    );
  }
  return true;
}
