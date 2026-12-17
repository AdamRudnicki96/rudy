import { T, useGT } from "gt-react";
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
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import type { AttachPreviewFile } from "../media/mediaContent";
import { WorkspaceInset } from "./WorkspaceInset";
import { FileSurfaceAction } from "../files/fileSurfaceChrome";
import type { ChatFileAttachment } from "~/types";

const FilePreviewPanel = lazy(() => import("../files/FilePreviewPanel"));

export interface ChatPreviewPaneProps {
  readonly surface: ChatPreviewSurface;
  /** Receives the element the diff panel renders into while the surface is the diff. */
  readonly onDiffContentSlot: (slot: HTMLElement | null) => void;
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
  /** Narrow layouts show the preview as a sheet instead of an inline split. */
  readonly sheet?: boolean | undefined;
  /** Layout controls shown beside maximize/close while the preview covers the chat column. */
  readonly headerControls?: ReactNode | undefined;
  readonly onClose: () => void;
  readonly onToggleMaximized: () => void;
}

/** The maximize and close buttons every preview surface ends its header with. */
export function ChatPreviewPaneControls(
  props: Pick<
    ChatPreviewPaneProps,
    "headerControls" | "maximized" | "onToggleMaximized" | "onClose"
  >,
) {
  const gt = useGT();
  return (
    <>
      {props.headerControls}
      <FileSurfaceAction
        label={props.maximized ? gt`Restore preview` : gt`Maximize preview`}
        onPress={props.onToggleMaximized}
      >
        {props.maximized ? (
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
}

export function ChatPreviewPane(props: ChatPreviewPaneProps) {
  const {
    onDiffContentSlot,
    surface,
    maximized,
    collapsed = false,
    islandGapBefore = false,
    sheet = false,
  } = props;
  const attachment: ChatFileAttachment | undefined =
    surface.kind === "attachment" ? surface.attachment : undefined;
  const controls = <ChatPreviewPaneControls {...props} />;
  const body =
    surface.kind === "diff" ? (
      <div ref={onDiffContentSlot} className="flex min-h-0 flex-1 flex-col" />
    ) : (
      <Suspense fallback={null}>
        <FilePreviewPanel
          key={`${props.environmentId}:${attachment ? `attachment:${attachment.id}` : props.cwd}`}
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
    );
  if (sheet) {
    return (
      <Sheet
        open
        onOpenChange={(open, eventDetails) => {
          if (open) return;
          if (eventDetails.reason === "escape-key" && eventDetails.event.repeat) {
            return eventDetails.cancel();
          }
          props.onClose();
        }}
      >
        <SheetPopup
          side="right"
          showCloseButton={false}
          keepMounted
          className={cn(
            "min-w-0 mt-(--workspace-topbar-height) h-[calc(100%-var(--workspace-topbar-height))] max-h-[calc(100%-var(--workspace-topbar-height))]",
            maximized ? "w-screen max-w-none" : "w-[min(94vw,40rem)]",
          )}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>
              <T>File preview</T>
            </SheetTitle>
          </SheetHeader>
          <div
            data-chat-preview-pane
            data-chat-preview-maximized={maximized ? "true" : "false"}
            className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[inherit] bg-background"
          >
            <WorkspaceInset>{body}</WorkspaceInset>
          </div>
        </SheetPopup>
      </Sheet>
    );
  }
  return (
    <div
      data-chat-preview-pane
      data-chat-preview-maximized={maximized ? "true" : "false"}
      data-panel-min-width={!collapsed && !maximized ? "280" : undefined}
      data-island-split={!collapsed && !maximized ? "" : undefined}
      inert={collapsed}
      className={cn(
        "@container/preview-pane relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-background",
        collapsed
          ? "pointer-events-none w-0 flex-none border-r-0"
          : maximized
            ? "flex-1"
            : "flex-1 border-r border-border md:group-has-data-island-split/workspace:rounded-(--island-radius) md:group-has-data-island-split/workspace:border-r-0 md:group-has-data-island-split/workspace:island-ring",
        islandGapBefore &&
          !collapsed &&
          "md:group-has-data-island-split/workspace:ms-(--island-gap)",
      )}
    >
      <WorkspaceInset>{body}</WorkspaceInset>
    </div>
  );
}
