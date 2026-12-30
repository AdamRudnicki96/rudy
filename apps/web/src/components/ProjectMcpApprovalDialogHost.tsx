import { projectMcpServerDetailLines } from "@t3tools/client-runtime/project-mcp-servers";
import { type McpServerTransport } from "@t3tools/contracts/agentTools";
import { T, Var } from "gt-react";
import { useSyncExternalStore } from "react";

import {
  readProjectMcpApprovalState,
  respondToProjectMcpApproval,
  subscribeProjectMcpApprovalHost,
} from "../projectMcpApproval";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";

/** A t3.json server's config exactly as an approval covers it. */
export function ProjectMcpServerConfig({ transport }: { transport: McpServerTransport }) {
  return (
    <pre className="max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs">
      {projectMcpServerDetailLines(transport).join("\n")}
    </pre>
  );
}

/** Asks before a project's own MCP servers reach its agents, the first time or after they change. */
export function ProjectMcpApprovalDialogHost() {
  const { request, open } = useSyncExternalStore(
    subscribeProjectMcpApprovalHost,
    readProjectMcpApprovalState,
    readProjectMcpApprovalState,
  );

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && request !== null) {
          respondToProjectMcpApproval(request.id, "cancelled");
        }
      }}
    >
      <AlertDialogPopup className="max-w-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>
            <T>Give this project's agents its MCP servers?</T>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <T>
              <Var>{request?.projectTitle ?? ""}</Var> declares MCP servers in <code>t3.json</code>.
              Agents start commands on this environment's machine with your permissions and connect
              to addresses with your environment variables filled in. You are asked again whenever a
              server's config changes.
            </T>
          </AlertDialogDescription>
          <div className="flex flex-col gap-3 pt-2 text-left">
            {request?.servers.map((server) => (
              <div key={server.name} className="flex min-w-0 flex-col gap-1">
                <span className="text-xs font-medium">{server.name}</span>
                <ProjectMcpServerConfig transport={server.transport} />
              </div>
            ))}
          </div>
        </AlertDialogHeader>
        {/* New buttons for each request: a press begun on one request cannot answer the next. */}
        <AlertDialogFooter key={request?.id}>
          <AlertDialogClose render={<Button variant="ghost" />}>
            <T>Cancel</T>
          </AlertDialogClose>
          <Button
            variant="outline"
            onClick={() => {
              if (request !== null) {
                respondToProjectMcpApproval(request.id, "declined");
              }
            }}
          >
            <T>Continue without</T>
          </Button>
          <Button
            onClick={() => {
              // The request whose servers this render shows, not whichever is pending by now.
              if (request !== null) {
                respondToProjectMcpApproval(request.id, "approved");
              }
            }}
          >
            <T>Approve and continue</T>
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
