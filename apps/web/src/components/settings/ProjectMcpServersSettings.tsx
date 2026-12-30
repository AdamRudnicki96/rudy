import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import { type ProjectMcpServerEntry } from "@t3tools/contracts/agentTools";
import { T, useGT } from "gt-react";
import { useState } from "react";

import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { useEnvironments } from "../../state/environments";
import { useFilesystemReadAccess } from "../../state/filesystem";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProjectMcpServerConfig } from "../ProjectMcpApprovalDialogHost";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { SettingsRow, SettingsSection } from "./settingsLayout";

/** The MCP servers each checkout's `t3.json` declares, and whether its agents may use them. */
export function ProjectMcpServersSettings({
  members,
}: {
  members: ReadonlyArray<SidebarProjectGroupMember>;
}) {
  const checkouts = members.filter((member) => !member.isScratch);
  return checkouts.map((member) => (
    <CheckoutMcpServers
      key={member.physicalProjectKey}
      member={member}
      showCheckout={checkouts.length > 1}
    />
  ));
}

function ServerBadge({ server }: { server: ProjectMcpServerEntry }) {
  if (server.shadowedBy !== undefined) {
    return (
      <Badge size="sm" variant="outline">
        <T>Replaced by settings</T>
      </Badge>
    );
  }
  if (!server.enabled || server.disabledByProjectOverride === true) {
    return (
      <Badge size="sm" variant="outline">
        <T>Off</T>
      </Badge>
    );
  }
  if (server.status === "approved") {
    return (
      <Badge size="sm" variant="success">
        <T>Approved</T>
      </Badge>
    );
  }
  if (server.status === "declined") {
    return (
      <Badge size="sm" variant="outline">
        <T>Declined</T>
      </Badge>
    );
  }
  return (
    <Badge size="sm" variant="warning">
      <T>Needs approval</T>
    </Badge>
  );
}

function CheckoutMcpServers({
  member,
  showCheckout,
}: {
  member: SidebarProjectGroupMember;
  showCheckout: boolean;
}) {
  const gt = useGT();
  const environmentId = member.environmentId;
  const { environments } = useEnvironments();
  const isConnected =
    environments.find((entry) => entry.environmentId === environmentId)?.connection.phase ===
    "connected";
  const access = useFilesystemReadAccess(environmentId);
  const canDecide = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const query = useEnvironmentQuery(
    access.canReadFiles
      ? serverEnvironment.projectMcpServers({ environmentId, input: { projectId: member.id } })
      : null,
  );
  const decide = useAtomCommand(serverEnvironment.decideProjectMcpServers, {
    reportFailure: false,
  });
  const [savingName, setSavingName] = useState<string | null>(null);
  const servers = query.data?.servers ?? [];
  // A failed first read is not a project without servers.
  if (query.data === null && query.error !== null) {
    return (
      <SettingsSection id="project-mcp-servers" title={gt`Project MCP servers`}>
        <SettingsRow
          title={gt`Could not load the project's MCP servers`}
          description={query.error}
          control={
            <Button size="xs" variant="outline" onClick={query.refresh}>
              <T>Retry</T>
            </Button>
          }
        />
      </SettingsSection>
    );
  }
  // Most projects declare none, and then there is nothing to show.
  if (servers.length === 0) {
    return null;
  }

  // Approving sends the config on screen, so a file that changed since is not approved unseen.
  const save = async (server: ProjectMcpServerEntry, approve: boolean) => {
    setSavingName(server.name);
    const result = await decide({
      environmentId,
      input: {
        projectId: member.id,
        decisions: [
          {
            name: server.name,
            transport: approve ? server.transport : null,
            decision: "approved",
          },
        ],
      },
    });
    setSavingName(null);
    if (result._tag === "Failure") {
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: approve ? gt`Could not approve the server` : gt`Could not revoke the approval`,
        ...(error instanceof Error ? { description: error.message } : {}),
      });
    }
  };

  return (
    <SettingsSection id="project-mcp-servers" title={gt`Project MCP servers`}>
      <p className="px-3 py-2.5 text-xs text-muted-foreground sm:px-4">
        <T>
          This project's <code>t3.json</code> declares MCP servers for its agents. Each one reaches
          agents only as approved here: a server whose config changes needs approval again. Servers
          in this environment's or project's settings with the same name replace them.
        </T>
        {showCheckout ? (
          <span className="mt-1 block truncate">
            {member.environmentLabel ?? gt`Environment`} · {member.workspaceRoot}
          </span>
        ) : null}
      </p>
      {servers.map((server) => {
        const approved = server.status === "approved";
        return (
          <SettingsRow
            key={server.name}
            title={
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate">{server.name}</span>
                <ServerBadge server={server} />
              </span>
            }
            control={
              <Button
                size="xs"
                variant={approved ? "ghost" : "outline"}
                disabled={!canDecide || !isConnected || savingName !== null || query.isPending}
                aria-label={
                  approved
                    ? gt`Revoke approval of ${{ name: server.name }}`
                    : gt`Approve ${{ name: server.name }}`
                }
                onClick={() => void save(server, !approved)}
              >
                {approved ? <T>Revoke</T> : <T>Approve</T>}
              </Button>
            }
          >
            <div className="mb-2">
              <ProjectMcpServerConfig transport={server.transport} />
            </div>
          </SettingsRow>
        );
      })}
      {!canDecide ? (
        <p className="px-3 py-2 text-xs text-muted-foreground sm:px-4">
          <T>This connection cannot approve MCP servers. Use a client that can manage providers.</T>
        </p>
      ) : null}
      {query.error ? (
        <p role="alert" className="px-3 py-2 text-xs text-warning-foreground sm:px-4">
          {query.error}
        </p>
      ) : null}
    </SettingsSection>
  );
}
