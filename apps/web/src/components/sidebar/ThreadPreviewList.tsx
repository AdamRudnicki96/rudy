import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useParams } from "@tanstack/react-router";
import { type ReactElement, useState } from "react";

import { cn } from "~/lib/utils";
import { useClientSettings } from "../../hooks/useSettings";
import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useProjects, useServerConfigs } from "../../state/entities";
import { useEnvironmentIdentities, useEnvironmentMachines } from "../../state/environments";
import { resolveThreadRouteRef } from "../../threadRoutes";
import { groupSidebarThreadsByProject, isSidebarNestedLinkClick } from "../Sidebar.logic";
import { ScrollArea } from "../ui/scroll-area";
import { SidebarProjectFolderHeader, sidebarFolderRowId } from "./SidebarProjectFolderHeader";
import { sidebarProviderEntriesAtom } from "./sidebarProviderEntries";
import { type SidebarProviderEntry, SidebarThreadRow } from "./SidebarThreadRow";
import { resolveSidebarRowLayout } from "./sidebarRowLayout";

export type OpenThreadPreview = (threadRef: ScopedThreadRef) => void;

export interface ThreadPreviewListProps {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly onOpenThread: OpenThreadPreview;
  /** Groups the rows under the sidebar's project folders; otherwise lists only the rows. */
  readonly byProject: boolean;
  readonly className?: string | undefined;
}

const EMPTY_THREADS: readonly EnvironmentThreadShell[] = [];

/** Threads as the sidebar rows show them, outside the sidebar: rows only open their thread. */
export function ThreadPreviewList(props: ThreadPreviewListProps): ReactElement {
  const projectGroups = useSidebarProjectGroups();
  const [collapsedKeys, setCollapsedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const renderThreadRow = useThreadPreviewRow(props.onOpenThread);

  const folders = props.byProject
    ? groupSidebarThreadsByProject(projectGroups, props.threads, () => false)
    : [];
  const foldered = new Set(folders.flatMap((folder) => folder.threads.map((thread) => thread.id)));
  const unfoldered = props.threads.filter((thread) => !foldered.has(thread.id));
  const loosePlacement: ThreadRowPlacement = props.byProject ? { kind: "loose" } : { kind: "flat" };

  const toggleFolder = (group: SidebarProjectSnapshot): void => {
    setCollapsedKeys((current) => {
      const next = new Set(current);
      if (!next.delete(group.projectKey)) {
        next.add(group.projectKey);
      }
      return next;
    });
  };

  return (
    // A block wrapper: the scroll area's full height would otherwise hold the popup's old height.
    <div
      className={cn(
        "min-h-0 overflow-hidden rounded-lg bg-sidebar text-sidebar-foreground",
        props.className,
      )}
    >
      <ScrollArea scrollFade className="max-h-72">
        <ul role="presentation" className="flex flex-col gap-px p-1">
          {folders.map((folder) => {
            const collapsed = collapsedKeys.has(folder.group.projectKey);
            const folderRow = sidebarFolderRowId(folder.group.projectKey);
            return [
              <SidebarProjectFolderHeader
                key={folderRow}
                group={folder.group}
                collapsed={collapsed}
                hiddenThreads={collapsed ? folder.threads : EMPTY_THREADS}
                onToggle={toggleFolder}
                onContextMenu={noop}
              />,
              ...(collapsed
                ? []
                : folder.threads.map((thread) =>
                    renderThreadRow(thread, { kind: "folder", folderRow }),
                  )),
            ];
          })}
          {unfoldered.map((thread) => renderThreadRow(thread, loosePlacement))}
        </ul>
      </ScrollArea>
    </div>
  );
}

const EMPTY_PROVIDER_ENTRIES: ReadonlyMap<string, SidebarProviderEntry> = new Map();
const noop = (): void => {};
const readsPullRequestsInPlace = (): boolean => false;

/** `loose` rows sit beside folders; `flat` rows are the whole list and still show their status. */
type ThreadRowPlacement =
  | { readonly kind: "loose" }
  | { readonly kind: "flat" }
  | { readonly kind: "folder"; readonly folderRow: string };

type ThreadPreviewRowRenderer = (
  thread: EnvironmentThreadShell,
  placement: ThreadRowPlacement,
) => ReactElement;

function useThreadPreviewRow(onOpenThread: OpenThreadPreview): ThreadPreviewRowRenderer {
  const serverConfigs = useServerConfigs();
  const projectGroups = useSidebarProjectGroups();
  const projects = useProjects();
  const environments = useEnvironmentIdentities();
  const environmentMachineById = useEnvironmentMachines();
  const providerEntriesByEnvironment = useAtomValue(sidebarProviderEntriesAtom);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const rowLayout = resolveSidebarRowLayout(
    useClientSettings((settings) => settings.sidebarRowLayout),
  );
  const routeThreadRef = useParams({ strict: false, select: resolveThreadRouteRef });

  const routeThreadKey = routeThreadRef === null ? null : scopedThreadKey(routeThreadRef);
  const environmentLabelById = new Map(
    environments.map((environment) => [environment.environmentId, environment.label] as const),
  );
  const projectByKey = new Map(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project] as const),
  );
  const projectDisplayNameByKey = new Map(
    projectGroups.flatMap((group) =>
      group.memberProjectRefs.map(
        (project) => [`${project.environmentId}:${project.projectId}`, group.displayName] as const,
      ),
    ),
  );

  return (thread, placement) => {
    const threadKey = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    const projectKey = `${thread.environmentId}:${thread.projectId}` as const;
    return (
      <SidebarThreadRow
        key={threadKey}
        thread={thread}
        variant={placement.kind === "loose" ? "slim" : "folder"}
        layout={rowLayout}
        navigationParent={placement.kind === "folder" ? placement.folderRow : undefined}
        withoutFolderHeading={placement.kind === "flat"}
        multiplePullRequestsSupported={serverConfigs.has(thread.environmentId)}
        variantAction="settle"
        settlementSupported={false}
        snoozeSupported={false}
        pinningSupported={false}
        isPinned={thread.pinnedAt != null}
        dropVerb={null}
        dragOverPinned={false}
        sweepAction={null}
        snoozeWakeLabelText={null}
        wokeAt={null}
        isActive={routeThreadKey === threadKey}
        isRouteThread={routeThreadKey === threadKey}
        readOpensPullRequestsInRightPanel={readsPullRequestsInPlace}
        jumpLabel={null}
        environmentLabel={environmentLabelById.get(thread.environmentId) ?? null}
        environmentMachine={environmentMachineById.get(thread.environmentId) ?? "server"}
        project={projectByKey.get(projectKey) ?? null}
        projectDisplayName={projectDisplayNameByKey.get(projectKey) ?? null}
        providerEntryByInstanceId={
          providerEntriesByEnvironment.get(thread.environmentId) ?? EMPTY_PROVIDER_ENTRIES
        }
        timestampFormat={timestampFormat}
        onThreadClick={(event, threadRef) => {
          if (!isSidebarNestedLinkClick(event.target)) {
            onOpenThread(threadRef);
          }
        }}
        onThreadActivate={onOpenThread}
        onStartRename={noop}
        onRenameTitleChange={noop}
        onCommitRename={noop}
        onCancelRename={noop}
        isRenaming={false}
        renamingTitle=""
        onContextMenu={noop}
        onSettle={noop}
        onActionSweepStart={noop}
        onUnsettle={noop}
        onSnooze={noop}
        onUnsnooze={noop}
        onUnpin={noop}
        onAcknowledgeWoke={noop}
      />
    );
  };
}
