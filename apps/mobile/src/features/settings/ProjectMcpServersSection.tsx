import { projectMcpServerDetailLines } from "@t3tools/client-runtime/project-mcp-servers";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { AuthFilesystemReadScope, AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { ProjectMcpServerEntry } from "@t3tools/contracts/agentTools";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { describeProjectMcpServers } from "../threads/projectMcpApproval";
import { SettingsSection } from "./components/SettingsSection";

/** The MCP servers a checkout's `t3.json` declares, and whether its agents may use them. */
export function ProjectMcpServersSection(props: {
  readonly member: EnvironmentProject;
  readonly title: string;
}) {
  const { member } = props;
  const gt = useGT();
  const canReadFiles = useEnvironmentScope(member.environmentId, AuthFilesystemReadScope);
  const canDecide = useEnvironmentScope(member.environmentId, AuthProvidersManageScope);
  const query = useEnvironmentQuery(
    canReadFiles
      ? serverEnvironment.projectMcpServers({
          environmentId: member.environmentId,
          input: { projectId: member.id },
        })
      : null,
  );
  const decide = useAtomCommand(serverEnvironment.decideProjectMcpServers, {
    reportFailure: false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const servers = query.data?.servers ?? [];
  // Most projects declare none, and then there is nothing to show.
  if (servers.length === 0) {
    return null;
  }

  const statusLabel = (server: ProjectMcpServerEntry) => {
    if (server.shadowedBy !== undefined) {
      return gt`Replaced by settings`;
    }
    if (!server.enabled || server.disabledByProjectOverride === true) {
      return gt({ context: "MCP server state: switched off" })`Off`;
    }
    if (server.status === "approved") {
      return gt`Approved`;
    }
    if (server.status === "declined") {
      return gt`Declined`;
    }
    return gt`Needs approval`;
  };

  // Approving sends the config on screen, so a file that changed since is not approved unseen.
  const save = async (server: ProjectMcpServerEntry, approve: boolean) => {
    setIsSaving(true);
    const result = await decide({
      environmentId: member.environmentId,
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
    setIsSaving(false);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      Dialog.alert(
        approve ? gt`Could not approve the server` : gt`Could not revoke the approval`,
        error instanceof Error ? error.message : gt`An error occurred.`,
      );
    }
  };

  const approve = (server: ProjectMcpServerEntry) =>
    Dialog.confirm({
      title: gt`Approve ${{ name: server.name }}?`,
      message: `${gt`Agents in this project start this command or connect to this address with your permissions and environment variables.`}\n\n${describeProjectMcpServers([server])}`,
      confirmText: gt`Approve`,
      onConfirm: () => void save(server, true),
    });

  return (
    <SettingsSection
      title={props.title}
      footer={gt`Declared in this project's t3.json. A server reaches agents only once approved, and again after its config changes.`}
    >
      {servers.map((server) => {
        const approved = server.status === "approved";
        return (
          <ListRowLayout
            key={server.name}
            icon="server.rack"
            label={server.name}
            description={projectMcpServerDetailLines(server.transport)[0]}
            meta={
              <Text
                textRole="footnote"
                className={
                  server.status === "pending" ? "text-warning-foreground" : "text-foreground-muted"
                }
              >
                {statusLabel(server)}
              </Text>
            }
            accessory={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  approved
                    ? gt`Revoke approval of ${{ name: server.name }}`
                    : gt`Approve ${{ name: server.name }}`
                }
                disabled={!canDecide || isSaving || query.isPending}
                onPress={() => (approved ? void save(server, false) : approve(server))}
                className="rounded-full border border-border bg-card px-3 py-1.5 disabled:opacity-40"
              >
                <Text className="font-t3-medium text-xs text-foreground">
                  {approved ? <T>Revoke</T> : <T>Approve</T>}
                </Text>
              </Pressable>
            }
          />
        );
      })}
    </SettingsSection>
  );
}
