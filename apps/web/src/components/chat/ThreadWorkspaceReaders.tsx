import { lazy, type ComponentProps, type ReactNode } from "react";

import {
  type ThreadWorkspace,
  useThreadFilesMutationId,
  useThreadWorkspaceRevision,
  useWorkspaceMutationId,
} from "../../hooks/useWorkspaceRevision";
import { FilePreviewDialogHost } from "../files/FilePreviewDialog";
import type { DiffPanelProps } from "../DiffPanel";
import { WorkspaceMutationIdContext } from "./ChatMarkdownMedia";
import { ChatLeftPanel, type ChatLeftPanelProps } from "./ChatLeftPanel";
import { ChatPreviewPane, type ChatPreviewPaneProps } from "./ChatPreviewPane";
import { RightPanelSurfaceContent } from "./RightPanelSurfaceContent";
import { ThreadDetailsPanel } from "./ThreadDetailsPanel";

// Each finished tool changes the workspace mutation id. These read it themselves, so the change
// renders the reader and not the chat view around it.

export function ThreadWorkspaceMutationIdProvider(props: {
  readonly workspace: ThreadWorkspace;
  readonly children: ReactNode;
}) {
  return (
    <WorkspaceMutationIdContext value={useWorkspaceMutationId(props.workspace.detailRef)}>
      {props.children}
    </WorkspaceMutationIdContext>
  );
}

export function ThreadRightPanelSurfaceContent(
  props: Omit<
    ComponentProps<typeof RightPanelSurfaceContent>,
    "workspaceMutationId" | "workspaceRevision"
  > & { readonly workspace: ThreadWorkspace; readonly filesHead: string | null },
) {
  const { workspace, filesHead, ...rest } = props;
  return (
    <RightPanelSurfaceContent
      {...rest}
      workspaceMutationId={useThreadFilesMutationId(workspace.detailRef, filesHead)}
      workspaceRevision={useThreadWorkspaceRevision(workspace)}
    />
  );
}

export function ThreadDetailsPanelHost(
  props: Omit<ComponentProps<typeof ThreadDetailsPanel>, "workspaceMutationId"> & {
    readonly workspace: ThreadWorkspace;
  },
) {
  const { workspace, ...rest } = props;
  return (
    <ThreadDetailsPanel {...rest} workspaceMutationId={useThreadWorkspaceRevision(workspace)} />
  );
}

export function ThreadFilePreviewDialogHost(
  props: Omit<ComponentProps<typeof FilePreviewDialogHost>, "workspaceMutationId"> & {
    readonly workspace: ThreadWorkspace;
    readonly filesHead: string | null;
  },
) {
  const { workspace, filesHead, ...rest } = props;
  return (
    <FilePreviewDialogHost
      {...rest}
      workspaceMutationId={useThreadFilesMutationId(workspace.detailRef, filesHead)}
    />
  );
}

export function ThreadChatLeftPanel(
  props: Omit<ChatLeftPanelProps, "workspaceMutationId"> & { readonly workspace: ThreadWorkspace },
) {
  const { workspace, ...rest } = props;
  return <ChatLeftPanel {...rest} workspaceMutationId={useThreadWorkspaceRevision(workspace)} />;
}

export function ThreadChatPreviewPane(
  props: Omit<ChatPreviewPaneProps, "workspaceMutationId"> & {
    readonly workspace: ThreadWorkspace;
  },
) {
  const { workspace, ...rest } = props;
  return <ChatPreviewPane {...rest} workspaceMutationId={useThreadWorkspaceRevision(workspace)} />;
}

const LazyDiffPanel = lazy(() => import("../DiffPanel"));

export function ThreadDiffPanel(
  props: Omit<DiffPanelProps, "workspaceMutationId"> & { readonly workspace: ThreadWorkspace },
) {
  const { workspace, ...rest } = props;
  return <LazyDiffPanel {...rest} workspaceMutationId={useThreadWorkspaceRevision(workspace)} />;
}
