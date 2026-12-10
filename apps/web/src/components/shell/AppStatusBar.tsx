import { connectionStatusTitle } from "@t3tools/client-runtime/connection";
import { FolderIcon, GitBranchIcon } from "lucide-react";
import type { ReactElement } from "react";

import { useMessages } from "gt-react";
import { useEnvironment, useEnvironmentMachines } from "~/state/environments";

import { ConnectionStatusDot, connectionPhaseDotClassName } from "../ConnectionStatusDot";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { useShellContext } from "./useShellContext";

export function AppStatusBar(): ReactElement {
  const messages = useMessages();
  const { environmentId, branch, cwd } = useShellContext();
  const environment = useEnvironment(environmentId);
  const machineByEnvironmentId = useEnvironmentMachines();

  return (
    <div
      data-app-statusbar=""
      className="fixed inset-x-0 bottom-0 z-40 hidden h-(--app-statusbar-height) items-center gap-4 ps-(--app-statusbar-start-inset) pe-3 text-xs text-muted-foreground md:flex"
    >
      {cwd && (
        <span className="flex min-w-0 items-center gap-1.5">
          <FolderIcon className="size-3 shrink-0" />
          <span className="truncate" dir="rtl">
            <bdi dir="ltr">{cwd}</bdi>
          </span>
        </span>
      )}
      <div className="ms-auto flex shrink-0 items-center gap-4">
        {branch && (
          <span className="flex items-center gap-1.5">
            <GitBranchIcon className="size-3 shrink-0" />
            {branch}
          </span>
        )}
        {environment && (
          <span className="flex items-center gap-1.5">
            <ConnectionStatusDot
              dotClassName={connectionPhaseDotClassName(environment.connection.phase)}
              tooltipText={connectionStatusTitle(environment.connection, messages)}
            />
            <EnvironmentMachineIcon
              kind={machineByEnvironmentId.get(environment.environmentId) ?? "server"}
              className="size-3 shrink-0"
            />
            {environment.label}
          </span>
        )}
      </div>
    </div>
  );
}
