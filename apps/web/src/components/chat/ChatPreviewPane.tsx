import { T, useGT } from "gt-react";
import { Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react";
import { lazy, Suspense, type ReactNode } from "react";
import { type EditorId } from "@t3tools/contracts/editor";
import { type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import { type ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";

import type { DraftId } from "~/composerDraftStore";
import type { ChatPreviewSurface } from "~/chatPreviewStore";
import { cn } from "~/lib/utils";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import type { AttachPreviewFile } from "../media/mediaContent";
import { PreviewSplitPane } from "./PreviewSplitPane";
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
  /** The row has no room for the chat too, so the preview takes the chat's space. */
  readonly coversChat?: boolean | undefined;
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
    <div className="flex shrink-0 items-center gap-0.5">
      {props.headerControls ? (
        <>
          <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
          {props.headerControls}
          <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
        </>
      ) : null}
      <FileSurfaceAction
        corner={props.maximized}
        label={props.maximized ? gt`Restore preview` : gt`Maximize preview`}
        onPress={props.onToggleMaximized}
      >
        {props.maximized ? (
          <Minimize2Icon className="size-4" />
        ) : (
          <Maximize2Icon className="size-3.5" />
        )}
      </FileSurfaceAction>
      <FileSurfaceAction corner={props.maximized} label={gt`Close preview`} onPress={props.onClose}>
        <XIcon className={props.maximized ? "size-4" : "size-3.5"} />
      </FileSurfaceAction>
    </div>
  );
}

export function ChatPreviewPane(props: ChatPreviewPaneProps) {
  const { onDiffContentSlot, surface, maximized, collapsed = false, sheet = false } = props;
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
            "[--workspace-header-height:calc(2rem+2*var(--corner-inset))] min-w-0 mt-(--workspace-topbar-height) h-[calc(100%-var(--workspace-topbar-height))] max-h-[calc(100%-var(--workspace-topbar-height))]",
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
            <WorkspaceInset flat={maximized}>{body}</WorkspaceInset>
          </div>
        </SheetPopup>
      </Sheet>
    );
  }
  return (
    <PreviewSplitPane
      fill={maximized || props.coversChat === true}
      collapsed={collapsed}
      maximized={maximized}
    >
      <WorkspaceInset flat={maximized}>{body}</WorkspaceInset>
    </PreviewSplitPane>
  );
}
