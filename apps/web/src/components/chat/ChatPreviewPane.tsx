import { useGT } from "gt-react";
import { Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react";
import { lazy, Suspense, type ReactNode } from "react";
import type {
  EditorId,
  EnvironmentId,
  ProjectId,
  ResolvedKeybindingsConfig,
  ScopedThreadRef,
} from "@t3tools/contracts";

import type { DraftId } from "~/composerDraftStore";
import type { ChatPreviewSurface } from "~/chatPreviewStore";
import { cn } from "~/lib/utils";
import type { AttachPreviewFile } from "../media/mediaContent";
import { FileSurfaceAction } from "../files/fileSurfaceChrome";
import type { ChatFileAttachment } from "~/types";

const FilePreviewPanel = lazy(() => import("../files/FilePreviewPanel"));

export interface ChatPreviewPaneProps {
  readonly surface: ChatPreviewSurface;
  readonly threadRef: ScopedThreadRef;
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly projectName: string;
  readonly projectId?: ProjectId | undefined;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly availableEditors: ReadonlyArray<EditorId>;
  readonly onAttachFile?: AttachPreviewFile | undefined;
  readonly onOpenFile: (relativePath: string, tabMode?: "preview" | "kept") => void;
  readonly onNavigateFolder: (
    relativePath: string,
    folderTrail: string,
    keepSource: boolean,
  ) => void;
  readonly onPendingChange: (relativePath: string, pending: boolean) => void;
  readonly selectedFilePending: boolean;
  readonly workspaceMutationId: string | null;
  readonly maximized: boolean;
  readonly collapsed?: boolean | undefined;
  /** Keeps the split-island gutter between this pane and an open files panel. */
  readonly islandGapBefore?: boolean | undefined;
  readonly onClose: () => void;
  readonly onToggleMaximized: () => void;
}

export function ChatPreviewPane(props: ChatPreviewPaneProps) {
  const gt = useGT();
  const { surface, maximized, collapsed = false, islandGapBefore = false } = props;
  const attachment: ChatFileAttachment | undefined =
    surface.kind === "attachment" ? surface.attachment : undefined;
  const controls: ReactNode = (
    <>
      <FileSurfaceAction
        label={maximized ? gt`Restore preview` : gt`Maximize preview`}
        onPress={props.onToggleMaximized}
      >
        {maximized ? (
          <Minimize2Icon className="size-3.5" />
        ) : (
          <Maximize2Icon className="size-3.5" />
        )}
      </FileSurfaceAction>
      <FileSurfaceAction label={gt`Close preview`} onPress={props.onClose}>
        <XIcon className="size-3.5" />
      </FileSurfaceAction>
    </>
  );
  return (
    <div
      data-chat-preview-pane
      data-chat-preview-maximized={maximized ? "true" : "false"}
      inert={collapsed}
      className={cn(
        "relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-background",
        collapsed
          ? "pointer-events-none w-0 flex-none border-r-0"
          : "flex-1 border-r border-border md:group-has-data-island-split/workspace:rounded-(--island-radius) md:group-has-data-island-split/workspace:border-r-0 md:group-has-data-island-split/workspace:island-ring",
        islandGapBefore &&
          !collapsed &&
          "md:group-has-data-island-split/workspace:ms-(--island-gap)",
      )}
    >
      <Suspense fallback={null}>
        <FilePreviewPanel
          key={`${props.environmentId}:${props.cwd}:${surface.id}`}
          environmentId={props.environmentId}
          cwd={props.cwd}
          projectName={props.projectName}
          projectId={props.projectId}
          threadRef={props.threadRef}
          composerDraftTarget={props.composerDraftTarget}
          keybindings={props.keybindings}
          availableEditors={props.availableEditors}
          openInShortcutEnabled
          relativePath={surface.relativePath}
          {...(attachment ? { attachment } : {})}
          revealLine={surface.revealLine}
          revealRequestId={surface.revealRequestId}
          onOpenFile={props.onOpenFile}
          onAttachFile={props.onAttachFile}
          onNavigateFolder={props.onNavigateFolder}
          folderTrail={surface.kind === "file" ? surface.folderTrail : undefined}
          onPendingChange={props.onPendingChange}
          selectedFilePending={props.selectedFilePending}
          workspaceMutationId={props.workspaceMutationId}
          showExplorer={false}
          paneControls={controls}
        />
      </Suspense>
    </div>
  );
}
