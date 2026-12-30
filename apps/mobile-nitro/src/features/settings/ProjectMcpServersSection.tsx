import { useAtomValue } from "@effect/atom-react";
import { projectMcpServerDetailLines } from "@t3tools/client-runtime/project-mcp-servers";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { AuthFilesystemReadScope, AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { ProjectMcpServerEntry } from "@t3tools/contracts/agentTools";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { msg } from "gt-i18n";
import { useState } from "react";
import { Text } from "nitro-ui-renderer";

import { m as mNow, type MessageResolver, useMessages } from "../../i18n/messages.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { alert, confirmAlert } from "../../ui/uikit.ts";

const NO_RESULT = Atom.make(AsyncResult.initial<never, never>(false)).pipe(
  Atom.withLabel("nitro:project-mcp-servers:none"),
);

const statusLabel = (server: ProjectMcpServerEntry, m: MessageResolver) => {
  if (server.shadowedBy !== undefined) {
    return m(msg("Replaced by settings"));
  }
  if (!server.enabled || server.disabledByProjectOverride === true) {
    return m(msg({ context: "MCP server state: switched off" })`Off`);
  }
  if (server.status === "approved") {
    return m(msg("Approved"));
  }
  if (server.status === "declined") {
    return m(msg("Declined"));
  }
  return m(msg("Needs approval"));
};

/** The MCP servers a checkout's `t3.json` declares, and whether its agents may use them. */
export function ProjectMcpServersSection(props: {
  readonly member: EnvironmentProject;
  readonly title: string;
}) {
  const theme = useTheme();
  const m = useMessages();
  const { member } = props;
  const canReadFiles = useEnvironmentScope(member.environmentId, AuthFilesystemReadScope);
  const canDecide = useEnvironmentScope(member.environmentId, AuthProvidersManageScope);
  const result = useAtomValue(
    canReadFiles
      ? serverEnvironment.projectMcpServers({
          environmentId: member.environmentId,
          input: { projectId: member.id },
        })
      : NO_RESULT,
  );
  const servers = AsyncResult.getOrElse(result, () => null)?.servers ?? [];
  const [isSaving, setIsSaving] = useState(false);
  // Most projects declare none, and then there is nothing to show.
  if (servers.length === 0) {
    return null;
  }

  // Approving sends the config on screen, so a file that changed since is not approved unseen.
  const save = async (server: ProjectMcpServerEntry, approve: boolean) => {
    setIsSaving(true);
    const decided = await runAtomCommand(
      appAtomRegistry,
      serverEnvironment.decideProjectMcpServers,
      {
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
      },
      { reportFailure: false },
    );
    setIsSaving(false);
    if (decided._tag === "Failure" && !isAtomCommandInterrupted(decided)) {
      const error = squashAtomCommandFailure(decided);
      alert(
        approve
          ? mNow(msg("Could not approve the server"))
          : mNow(msg("Could not revoke the approval")),
        error instanceof Error ? error.message : mNow(msg("An error occurred.")),
      );
    }
  };

  const approve = (server: ProjectMcpServerEntry) =>
    void confirmAlert({
      title: m(msg`Approve ${{ name: server.name }}?`),
      message: `${m(
        msg(
          "Agents in this project start this command or connect to this address with your permissions and environment variables.",
        ),
      )}\n\n${projectMcpServerDetailLines(server.transport).join("\n")}`,
      confirmTitle: m(msg("Approve")),
    }).then((confirmed) => {
      if (confirmed) {
        void save(server, true);
      }
    });

  const inert = !canDecide || isSaving || result.waiting;
  return (
    <GroupedSection title={props.title}>
      {servers.map((server) => {
        const approved = server.status === "approved";
        return (
          <GroupedRow
            key={server.name}
            icon="server.rack"
            title={server.name}
            subtitle={`${projectMcpServerDetailLines(server.transport)[0] ?? ""}\n${statusLabel(server, m)}`}
            {...(server.status === "pending" ? { iconColor: theme.warningForeground } : {})}
            accessory={
              <Pressable
                onPress={() => {
                  if (inert) {
                    return;
                  }
                  if (approved) {
                    void save(server, false);
                  } else {
                    approve(server);
                  }
                }}
                layout={{ paddingLeft: 12, paddingRight: 12, paddingTop: 6, paddingBottom: 6 }}
                style={{ background: theme.card, cornerRadius: 14, opacity: inert ? 0.4 : 1 }}
              >
                <Text fontSize={12} fontWeight="medium" color={theme.foreground}>
                  {approved ? m(msg("Revoke")) : m(msg("Approve"))}
                </Text>
              </Pressable>
            }
          />
        );
      })}
    </GroupedSection>
  );
}
