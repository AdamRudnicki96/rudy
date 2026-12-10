import { useAtomValue } from "@effect/atom-react";
import { ChevronDownIcon, GitBranchIcon, SearchIcon } from "lucide-react";
import { useGT } from "gt-react";
import type { ReactElement } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { isElectron } from "~/env";
import { useEnvironmentIdentificationMode } from "~/hooks/useSettings";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { useEnvironment, useEnvironmentMachines } from "~/state/environments";

import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { ProjectFavicon } from "../ProjectFavicon";
import {
  resolveEnvironmentIdentificationPillLabel,
  resolveSidebarStageBackdropVariant,
  SidebarStageBackdrop,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { HistoryNavigationButton } from "../sidebar/SidebarChrome";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Kbd } from "../ui/kbd";
import { useShellContext } from "./useShellContext";

export function AppTitleBar(): ReactElement {
  const gt = useGT();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const stageLabel = useEnvironmentStageLabel();
  const identificationMode = useEnvironmentIdentificationMode();
  const { project, environmentId, branch } = useShellContext();
  const environment = useEnvironment(environmentId);
  const machineByEnvironmentId = useEnvironmentMachines();

  const backdropVariant = resolveSidebarStageBackdropVariant(stageLabel, identificationMode);
  const pillLabel =
    identificationMode === "pill" ? resolveEnvironmentIdentificationPillLabel(stageLabel) : null;
  const paletteShortcut = shortcutLabelForCommand(keybindings, "commandPalette.toggle");

  const handleOpenPalette = (): void => {
    openCommandPalette();
  };

  return (
    <div
      data-app-titlebar=""
      className={cn(
        "fixed inset-x-0 top-0 z-40 hidden h-(--workspace-topbar-height) items-center gap-1 bg-linear-to-b from-primary/10 to-transparent ps-(--workspace-titlebar-content-left) pe-(--app-titlebar-end-inset) md:flex",
        isElectron && "drag-region",
      )}
    >
      {backdropVariant && (
        <div className="pointer-events-none absolute inset-y-0 left-0 w-(--sidebar-width) overflow-hidden mask-r-from-60%">
          <SidebarStageBackdrop variant={backdropVariant} />
        </div>
      )}
      {isElectron && (
        <div className="relative flex shrink-0 items-center gap-0.5">
          <HistoryNavigationButton direction="back" onBackdrop={false} />
          <HistoryNavigationButton direction="forward" onBackdrop={false} />
        </div>
      )}
      {pillLabel && (
        <Badge data-environment-identification="pill" size="sm" variant="secondary">
          {pillLabel}
        </Badge>
      )}
      {project && (
        <Button
          size="sm"
          variant="ghost"
          className="relative min-w-0 [-webkit-app-region:no-drag]"
          aria-label={gt`Switch project, current project ${{ project: project.title }}`}
          onClick={handleOpenPalette}
        >
          <ProjectFavicon project={project} className="size-4" />
          <span className="truncate">{project.title}</span>
          <ChevronDownIcon className="size-3 opacity-60" />
        </Button>
      )}
      {branch && (
        <span className="relative flex min-w-0 items-center gap-1.5 px-2 text-sm font-medium text-foreground/90">
          <GitBranchIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{branch}</span>
        </span>
      )}
      {environment && (
        <span className="relative flex min-w-0 items-center gap-1.5 px-2 text-sm text-muted-foreground">
          <EnvironmentMachineIcon
            kind={machineByEnvironmentId.get(environment.environmentId) ?? "server"}
            className="size-3.5 shrink-0"
          />
          <span className="truncate">{environment.label}</span>
        </span>
      )}
      <div className="relative mx-auto flex min-w-0 max-w-sm flex-1 justify-center px-3">
        <Button
          size="sm"
          variant="outline"
          className="w-full justify-start [-webkit-app-region:no-drag]"
          aria-label={gt`Search threads, projects and commands`}
          onClick={handleOpenPalette}
        >
          <SearchIcon className="size-3.5" />
          <span className="truncate font-normal text-muted-foreground">
            {gt`Search threads, projects, commands`}
          </span>
          {paletteShortcut && <Kbd className="ms-auto">{paletteShortcut}</Kbd>}
        </Button>
      </div>
    </div>
  );
}
