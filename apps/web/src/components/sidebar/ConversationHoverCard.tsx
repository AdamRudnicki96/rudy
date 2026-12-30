import { useAtomMount, useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ConversationStatus } from "@t3tools/client-runtime/state/conversation-panel";
import {
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { type EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { formatModelSlugName } from "@t3tools/shared/model";
import { n, part, plural, T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowRightLeftIcon,
  BotIcon,
  CircleAlertIcon,
  FolderGit2Icon,
  GitBranchIcon,
  HashIcon,
  SquarePenIcon,
  SquareTerminalIcon,
  UnplugIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { useSupportsMultiplePullRequests } from "~/hooks/useSupportsMultiplePullRequests";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { useThreadHasUnsentDraft } from "../../composerDraftStore";
import { shouldShowInstanceBadge } from "../../providerInstances";
import { useThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { useThreadRunningTerminalIds } from "../../state/terminalSessions";
import { threadEnvironment } from "../../state/threads";
import { vcsBranchRevalidation, vcsEnvironment } from "../../state/vcs";
import type { SidebarThreadSummary } from "../../types";
import { formatWorktreePathForDisplay } from "../../worktreeCleanup";
import { resolveLocalCheckoutBranchMismatch } from "../BranchToolbar.logic";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { getTriggerDisplayModelName } from "../chat/providerIconUtils";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { ProjectFavicon } from "../ProjectFavicon";
import { withoutRemovedCheckout } from "../Sidebar.logic";
import { ThreadHoverCard } from "../ThreadHoverCard";
import {
  terminalStatusFromRunningIds,
  ThreadPullRequestsMiniList,
} from "../ThreadStatusIndicators";
import { MiddleTruncate } from "../ui/middle-truncate";
import {
  CONVERSATION_STATE_CLASS_NAMES,
  ConversationStateIcon,
  conversationStatusLabel,
  quietPullRequestLabel,
} from "./conversationStatusPresentation";
import type { SidebarProviderEntry } from "./sidebarProviderEntries";
import { SidebarThreadHostPressureLine } from "./SidebarThreadHostPressure";

const LISTED_ISSUES_LIMIT = 3;

/** Where a thread lives, looked up once for the whole list. */
export interface ThreadSurroundings {
  readonly project: EnvironmentProject | null;
  /** Projects whose icons to try, in order, when its own checkout has none. */
  readonly projectIconFallbacks: ReadonlyArray<EnvironmentProject>;
  readonly projectDisplayName: string | null;
  readonly environmentLabel: string | null;
  readonly environmentMachine: EnvironmentMachineKind;
  readonly providerEntryByInstanceId: ReadonlyMap<string, SidebarProviderEntry>;
}

export interface ConversationHoverCardProps extends ThreadSurroundings {
  readonly thread: SidebarThreadSummary;
  readonly status: ConversationStatus | null;
  readonly groupName: string | null;
  readonly isWoke?: boolean | undefined;
}

/**
 * Everything a one-line row leaves out. The shared tooltip mounts it on hover, so the checkout
 * and terminal lookups run for that one thread only.
 */
export function ConversationHoverCard({
  thread: listedThread,
  status,
  groupName,
  isWoke,
  project,
  projectIconFallbacks,
  projectDisplayName,
  environmentLabel,
  environmentMachine,
  providerEntryByInstanceId,
}: ConversationHoverCardProps): ReactElement {
  const gt = useGT();
  const m = useMessages();
  const threadRef = scopeThreadRef(listedThread.environmentId, listedThread.id);
  const liveThread = useThreadShell(threadRef) ?? listedThread;
  const supportsMultiplePullRequests = useSupportsMultiplePullRequests(liveThread.environmentId);
  const runningTerminalIds = useThreadRunningTerminalIds({
    environmentId: liveThread.environmentId,
    threadId: liveThread.id,
  });
  const hasUnsentDraft = useThreadHasUnsentDraft(threadRef);
  const isPendingSync = useAtomValue(
    threadEnvironment.pendingSyncAtom(liveThread.environmentId),
    (threads) => threads.has(liveThread.id),
  );
  const gitCwd = liveThread.worktreePath ?? project?.workspaceRoot ?? null;
  const branchTarget =
    (liveThread.branch != null || liveThread.worktreePath !== null) && gitCwd !== null
      ? { environmentId: liveThread.environmentId, cwd: gitCwd }
      : null;
  const gitStatus = useEnvironmentQuery(
    branchTarget === null
      ? null
      : vcsEnvironment.branch({
          environmentId: branchTarget.environmentId,
          input: { cwd: branchTarget.cwd },
        }),
  ).data;
  useAtomMount(vcsBranchRevalidation(branchTarget));

  const thread = withoutRemovedCheckout(liveThread, gitStatus, project);
  const worktreePath = thread.worktreePath?.trim();
  const branchMismatch = resolveLocalCheckoutBranchMismatch({
    effectiveEnvMode: thread.worktreePath === null ? "local" : "worktree",
    activeWorktreePath: thread.worktreePath,
    activeThreadBranch: thread.branch,
    currentGitBranch: gitStatus?.refName ?? null,
  });
  const terminalStatus = terminalStatusFromRunningIds(runningTerminalIds, m);
  const terminalProcessCount = runningTerminalIds.length;
  const runningSubagents = thread.runningSubagentCount ?? 0;
  const issues = thread.issues ?? [];
  const modelInstanceId = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
  const providerEntry = providerEntryByInstanceId.get(modelInstanceId) ?? null;
  const driverKind = providerEntry?.driverKind ?? null;
  const showInstanceBadge =
    providerEntry !== null &&
    shouldShowInstanceBadge(providerEntry, providerEntryByInstanceId.values());
  const selectedModel = providerEntry?.models.find(
    (model) => model.slug === thread.modelSelection.model,
  );
  const modelLabel = selectedModel
    ? getTriggerDisplayModelName(selectedModel, providerEntry?.driverKind)
    : formatModelSlugName(thread.modelSelection.model);
  const previousProviderNames = thread.providerInstanceHistory
    .filter((instanceId) => instanceId !== modelInstanceId)
    .map((instanceId) => providerEntryByInstanceId.get(instanceId)?.displayName ?? instanceId);
  const quietPullRequest = status === null ? null : quietPullRequestLabel(gt, status);
  const connection = connectionLabel(gt, resolveThreadListRowStatus(thread));

  return (
    <ThreadHoverCard
      title={thread.title}
      footer={
        supportsMultiplePullRequests &&
        thread.pullRequests.length > 0 && (
          <div className="border-t border-border/60 pt-2 pl-0.5 text-xs text-muted-foreground">
            <ThreadPullRequestsMiniList
              environmentId={thread.environmentId}
              projectId={thread.projectId}
              pullRequests={thread.pullRequests}
            />
          </div>
        )
      }
    >
      {status !== null && (
        <div
          className={cn(
            "flex min-w-0 items-center gap-2 font-medium",
            CONVERSATION_STATE_CLASS_NAMES[status.state],
          )}
        >
          <ConversationStateIcon state={status.state} variant={status.variant} className="size-3" />
          <div className="min-w-0 truncate">{conversationStatusLabel(gt, status, isWoke)}</div>
        </div>
      )}
      {quietPullRequest !== null && <div className="min-w-0 truncate">{quietPullRequest}</div>}
      {connection !== null && (
        <CardLine icon={<UnplugIcon aria-hidden className="size-3 shrink-0" />}>
          {connection}
        </CardLine>
      )}
      {isPendingSync && (
        <div className="min-w-0 truncate">
          <T>Waiting to sync with its environment</T>
        </div>
      )}
      {groupName !== null && (
        <CardLine icon={<HashIcon aria-hidden className="size-3 shrink-0" />}>{groupName}</CardLine>
      )}
      {projectDisplayName ? (
        <div className="flex min-w-0 items-center gap-2">
          {project ? (
            <ProjectFavicon
              project={project}
              fallbackProjects={projectIconFallbacks}
              className="size-3 shrink-0"
            />
          ) : null}
          <div
            className="min-w-0 truncate text-foreground/75"
            dir={textDirection(projectDisplayName)}
          >
            {projectDisplayName}
          </div>
        </div>
      ) : null}
      {environmentLabel ? (
        <div className="flex min-w-0 items-center gap-2">
          <EnvironmentMachineIcon
            kind={environmentMachine}
            className="size-3 shrink-0 stroke-muted-foreground"
          />
          <div
            className="min-w-0 truncate text-foreground/75"
            dir={textDirection(environmentLabel)}
          >
            {environmentLabel}
          </div>
        </div>
      ) : null}
      {thread.branch ? (
        <div className="flex min-w-0 items-center gap-2">
          <GitBranchIcon className="size-3 shrink-0 stroke-muted-foreground" />
          <MiddleTruncate value={thread.branch} className="flex" />
        </div>
      ) : null}
      {worktreePath ? (
        <div className="flex min-w-0 items-center gap-2">
          <FolderGit2Icon className="size-3 shrink-0 stroke-muted-foreground" />
          <MiddleTruncate value={formatWorktreePathForDisplay(worktreePath)} className="flex" />
        </div>
      ) : null}
      <SidebarThreadHostPressureLine environmentId={thread.environmentId} threadId={thread.id} />
      {branchMismatch ? (
        <div className="flex min-w-0 items-start gap-2 text-warning-foreground">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-3 shrink-0 stroke-current" />
          <div className="min-w-0 flex-1 wrap-break-word">
            <T>You're currently checked out on another branch.</T>
          </div>
        </div>
      ) : null}
      {driverKind ? (
        <div className="flex min-w-0 items-center gap-2">
          <ProviderInstanceIcon
            driverKind={driverKind}
            displayName={
              providerEntry?.displayName ?? thread.runtime?.providerName ?? modelInstanceId
            }
            accentColor={providerEntry?.accentColor}
            acpRegistryAgentId={providerEntry?.acpRegistryAgentId}
            acpRegistryIconUrl={providerEntry?.acpRegistryIconUrl}
            showBadge={showInstanceBadge && providerEntry?.accentColor !== undefined}
            badgeContent="none"
            badgeClassName="h-2 min-w-2 px-0"
            iconClassName="size-3 shrink-0 opacity-60"
          />
          <div className="min-w-0 truncate text-foreground/75">
            {showInstanceBadge && providerEntry
              ? `${modelLabel} · ${providerEntry.displayName}`
              : modelLabel}
          </div>
        </div>
      ) : null}
      {previousProviderNames.length > 0 ? (
        <div className="flex min-w-0 items-center gap-2">
          <ArrowRightLeftIcon className="size-3 shrink-0 stroke-muted-foreground" />
          <div className="min-w-0 truncate text-foreground/75">
            <T>
              Handed off from <Var>{previousProviderNames.join(", ")}</Var>
            </T>
          </div>
        </div>
      ) : null}
      {terminalStatus ? (
        <div className="flex min-w-0 items-center gap-2">
          <SquareTerminalIcon
            aria-hidden
            className={cn("size-3 shrink-0", terminalStatus.colorClass)}
          />
          <div className="min-w-0 truncate text-foreground/75">
            {gt`${plural(
              { count: terminalProcessCount },
              {
                one: part`${n} terminal process running`,
                other: part`${n} terminal processes running`,
              },
            )}`}
          </div>
        </div>
      ) : null}
      {thread.runtime?.lastError ? (
        <div
          className={cn(
            "flex min-w-0 items-center gap-2",
            thread.runtime.lastErrorClass === "usage_limit"
              ? "text-warning-foreground"
              : "text-error-foreground",
          )}
        >
          <CircleAlertIcon className="size-3 shrink-0 stroke-current" />
          <div className="min-w-0 truncate">
            {thread.runtime.lastErrorClass === "usage_limit"
              ? gt`Usage limit reached`
              : gt`Error occurred`}
          </div>
        </div>
      ) : null}
      {runningSubagents > 0 && (
        <CardLine icon={<BotIcon aria-hidden className="size-3 shrink-0" />}>
          {gt`${plural(
            { count: runningSubagents },
            { one: part`${n} subagent running`, other: part`${n} subagents running` },
          )}`}
        </CardLine>
      )}
      {issues.slice(0, LISTED_ISSUES_LIMIT).map((issue) => (
        <div key={issue.url} className="min-w-0 truncate">
          {`${issue.displayKey} ${issue.title}`}
        </div>
      ))}
      {hasUnsentDraft && (
        <CardLine icon={<SquarePenIcon aria-hidden className="size-3 shrink-0" />}>
          <T>Unsent draft</T>
        </CardLine>
      )}
    </ThreadHoverCard>
  );
}

function CardLine({
  icon,
  children,
}: {
  readonly icon: ReactElement;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {icon}
      <div className="min-w-0 truncate">{children}</div>
    </div>
  );
}

function connectionLabel(gt: ReturnType<typeof useGT>, status: ThreadListStatus): string | null {
  switch (status) {
    case "connecting":
      return gt`Connecting`;
    case "reconnecting":
      return gt`Reconnecting`;
    case "offline":
      return gt`Offline`;
    default:
      return null;
  }
}
