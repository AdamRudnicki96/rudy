import { needsProjectMcpDecision } from "@t3tools/client-runtime/project-mcp-servers";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import { type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  type ProjectMcpServerDecisionKind,
  type ProjectMcpServerEntry,
} from "@t3tools/contracts/agentTools";
import { getMessages, msg } from "gt-react";
import { appAtomRegistry } from "./rpc/atomRegistry";
import { serverEnvironment } from "./state/server";
import { readEnvironmentScope } from "./state/session";

export interface ProjectMcpApprovalRequest {
  /** Names this request, so an answer reaches only the request whose servers were on screen. */
  readonly id: number;
  readonly projectTitle: string;
  /** The servers awaiting a decision, with the exact config that will be decided on. */
  readonly servers: ReadonlyArray<ProjectMcpServerEntry>;
}

export type ProjectMcpApprovalAnswer = ProjectMcpServerDecisionKind | "cancelled";

/** `open` goes false on an answer while `request` stays, so the closing dialog keeps its text. */
export interface ProjectMcpApprovalState {
  readonly request: ProjectMcpApprovalRequest | null;
  readonly open: boolean;
}

let state: ProjectMcpApprovalState = { request: null, open: false };
let resolvePending: ((answer: ProjectMcpApprovalAnswer) => void) | null = null;
let lastRequestId = 0;
const listeners = new Set<() => void>();

function publish(next: ProjectMcpApprovalState): void {
  state = next;
  for (const listener of listeners) {
    listener();
  }
}

export function readProjectMcpApprovalState(): ProjectMcpApprovalState {
  return state;
}

/** Only the dialog host subscribes; when it unmounts, an open question resolves as cancelled. */
export function subscribeProjectMcpApprovalHost(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    if (!listeners.delete(listener) || listeners.size > 0) {
      return;
    }
    if (state.request !== null) {
      respondToProjectMcpApproval(state.request.id, "cancelled");
    }
  };
}

/** Answers the request `requestId` names. An answer to one that was since replaced is dropped. */
export function respondToProjectMcpApproval(
  requestId: number,
  answer: ProjectMcpApprovalAnswer,
): void {
  if (state.request?.id !== requestId) {
    return;
  }
  const resolve = resolvePending;
  resolvePending = null;
  if (state.open) {
    publish({ ...state, open: false });
  }
  resolve?.(answer);
}

function requestProjectMcpApproval(
  input: Omit<ProjectMcpApprovalRequest, "id">,
): Promise<ProjectMcpApprovalAnswer> {
  // No host to show the servers means nobody saw them; the send goes on without them.
  if (listeners.size === 0) {
    return Promise.resolve("cancelled");
  }
  resolvePending?.("cancelled");
  const request = { ...input, id: ++lastRequestId };
  return new Promise((resolve) => {
    resolvePending = resolve;
    publish({ request, open: true });
  });
}

export type ProjectMcpApprovalOutcome =
  | { readonly status: "proceed" }
  | { readonly status: "cancelled" }
  | { readonly status: "blocked"; readonly message: string };

/**
 * Before a new thread starts: when the project's `t3.json` declares MCP servers nobody has
 * decided on, shows them and records the person's answer. The server leaves undecided servers
 * out either way, so a connection that cannot decide simply starts without them.
 */
export async function ensureProjectMcpServersDecided(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly projectTitle: string;
  readonly servers: ReadonlyArray<ProjectMcpServerEntry>;
}): Promise<ProjectMcpApprovalOutcome> {
  const { environmentId, projectId } = input;
  const servers = input.servers.filter(needsProjectMcpDecision);
  if (servers.length === 0 || !readEnvironmentScope(environmentId, AuthProvidersManageScope)) {
    return { status: "proceed" };
  }
  const answer = await requestProjectMcpApproval({ projectTitle: input.projectTitle, servers });
  if (answer === "cancelled") {
    return { status: "cancelled" };
  }
  const decided = await runAtomCommand(
    appAtomRegistry,
    serverEnvironment.decideProjectMcpServers,
    {
      environmentId,
      input: {
        projectId,
        decisions: servers.map(({ name, transport }) => ({ name, transport, decision: answer })),
      },
    },
    { reportFailure: false },
  );
  if (decided._tag !== "Success" && answer === "approved") {
    const error = squashAtomCommandFailure(decided);
    return {
      status: "blocked",
      message:
        error instanceof Error
          ? error.message
          : (await getMessages())(msg("Could not approve the MCP servers.")),
    };
  }
  return { status: "proceed" };
}
