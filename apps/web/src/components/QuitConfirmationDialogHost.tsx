import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate, useParams } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";
import { type RefObject, useRef, useState, useSyncExternalStore } from "react";

import { useClientSettings } from "../hooks/useSettings";
import { useSidebarProjectGroups } from "../hooks/useSidebarProjectGroups";
import {
  answerQuitConfirmation,
  localWorkingThreadsAtom,
  readQuitConfirmationState,
  subscribeQuitConfirmationHost,
} from "../quitConfirmation";
import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";
import { useProjects, useServerConfigs } from "../state/entities";
import { useEnvironmentIdentities, useEnvironmentMachines } from "../state/environments";
import { buildThreadRouteParams, resolveThreadRouteRef } from "../threadRoutes";
import { sidebarProviderEntriesAtom } from "./Sidebar";
import { groupSidebarThreadsByProject, isSidebarNestedLinkClick } from "./Sidebar.logic";
import {
  SidebarProjectFolderHeader,
  sidebarFolderRowId,
} from "./sidebar/SidebarProjectFolderHeader";
import { type SidebarProviderEntry, SidebarThreadRow } from "./sidebar/SidebarThreadRow";
import { resolveSidebarRowLayout } from "./sidebar/sidebarRowLayout";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";

/** Asks before the desktop app quits while its own servers still run agents. */
export function QuitConfirmationDialogHost() {
  const state = useSyncExternalStore(
    subscribeQuitConfirmationHost,
    readQuitConfirmationState,
    readQuitConfirmationState,
  );
  const open = state.status === "confirming";
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          answerQuitConfirmation("cancel");
        }
      }}
    >
      <AlertDialogPopup className="sm:max-w-lg" initialFocus={cancelRef}>
        {open ? <QuitConfirmationContent cancelRef={cancelRef} /> : null}
      </AlertDialogPopup>
    </AlertDialog>
  );
}

function QuitConfirmationContent({
  cancelRef,
}: {
  readonly cancelRef: RefObject<HTMLButtonElement | null>;
}) {
  const gt = useGT();
  const threads = useAtomValue(localWorkingThreadsAtom);
  const count = threads.length;

  return (
    <>
      <AlertDialogHeader className="shrink-0">
        <AlertDialogTitle>
          {count === 0
            ? gt`All agents finished`
            : gt`${plural(
                { count },
                {
                  one: part`${{ count }} agent is still working`,
                  other: part`${{ count }} agents are still working`,
                },
              )}`}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {count === 0 ? (
            <T>Nothing on this computer is running anymore.</T>
          ) : (
            <T>
              Quitting Rudy interrupts them. Agents on other machines keep running. Open one to
              check on it.
            </T>
          )}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {count > 0 ? <WorkingThreadFolders threads={threads} /> : null}
      <AlertDialogFooter>
        <Button ref={cancelRef} variant="outline" onClick={() => answerQuitConfirmation("cancel")}>
          <T>Cancel</T>
        </Button>
        <Button
          variant={count === 0 ? "default" : "destructive"}
          onClick={() => answerQuitConfirmation("quit")}
        >
          {count === 0 ? <T>Quit</T> : <T>Quit anyway</T>}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

const EMPTY_PROVIDER_ENTRIES: ReadonlyMap<string, SidebarProviderEntry> = new Map();
const EMPTY_THREADS: readonly EnvironmentThreadShell[] = [];
const noop = () => {};
const readsPullRequestsInPlace = () => false;

/** The working threads as the sidebar shows them: its project folders and thread rows. */
function WorkingThreadFolders({
  threads,
}: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const navigate = useNavigate();
  const serverConfigs = useServerConfigs();
  const projectGroups = useSidebarProjectGroups();
  const projects = useProjects();
  const environments = useEnvironmentIdentities();
  const environmentMachineById = useEnvironmentMachines();
  const providerEntriesByEnvironment = useAtomValue(sidebarProviderEntriesAtom);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const multiline = useClientSettings((settings) => settings.boringSidebarMultilineRows);
  const rowLayout = resolveSidebarRowLayout(
    useClientSettings((settings) => settings.sidebarRowLayout),
  );
  const routeThreadRef = useParams({ strict: false, select: resolveThreadRouteRef });
  const routeThreadKey = routeThreadRef === null ? null : scopedThreadKey(routeThreadRef);
  const [collapsedKeys, setCollapsedKeys] = useState<ReadonlySet<string>>(() => new Set());

  const folders = groupSidebarThreadsByProject(projectGroups, threads, () => false);
  const foldered = new Set(folders.flatMap((folder) => folder.threads.map((thread) => thread.id)));
  const unfoldered = threads.filter((thread) => !foldered.has(thread.id));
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

  const openThread = (threadRef: ScopedThreadRef) => {
    answerQuitConfirmation("cancel");
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(threadRef) });
  };
  const toggleFolder = (group: SidebarProjectSnapshot) =>
    setCollapsedKeys((current) => {
      const next = new Set(current);
      if (!next.delete(group.projectKey)) {
        next.add(group.projectKey);
      }
      return next;
    });

  const renderThreadRow = (thread: EnvironmentThreadShell, folderRow?: string) => {
    const threadKey = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    return (
      <SidebarThreadRow
        key={threadKey}
        thread={thread}
        variant={folderRow === undefined ? "slim" : multiline ? "folder-multiline" : "folder"}
        layout={rowLayout}
        navigationParent={folderRow}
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
        project={projectByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? null}
        projectDisplayName={
          projectDisplayNameByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? null
        }
        providerEntryByInstanceId={
          providerEntriesByEnvironment.get(thread.environmentId) ?? EMPTY_PROVIDER_ENTRIES
        }
        timestampFormat={timestampFormat}
        onThreadClick={(event, threadRef) => {
          if (!isSidebarNestedLinkClick(event.target)) {
            openThread(threadRef);
          }
        }}
        onThreadActivate={openThread}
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

  return (
    // A block wrapper: the scroll area's full height would otherwise hold the popup's old height.
    <div className="mx-6 min-h-0 overflow-hidden rounded-lg bg-sidebar text-sidebar-foreground">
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
                : folder.threads.map((thread) => renderThreadRow(thread, folderRow))),
            ];
          })}
          {unfoldered.map((thread) => renderThreadRow(thread))}
        </ul>
      </ScrollArea>
    </div>
  );
}
