import { T, useGT } from "gt-react";
import { GitBranch } from "lucide-react";
import type { ReactNode } from "react";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";

import type { ChatLeftPanelView } from "~/chatLeftPanelStore";
import { cn } from "~/lib/utils";
import { FilesTreeIcon } from "~/components/Icons";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { FileExplorerPane } from "../files/FileExplorerPane";
import FileBrowserPanel from "../files/FileBrowserPanel";
import { WORKSPACE_ISLAND_HEADER_CLASS } from "./WorkspaceInset";

export interface ChatLeftPanelProps {
  readonly sheet: boolean;
  readonly activeView: ChatLeftPanelView;
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly projectName: string;
  readonly selectedPath: string | null;
  readonly selectedPathRevealId: number;
  readonly onOpenFile: (relativePath: string, tabMode?: "preview" | "kept") => void;
  readonly workspaceMutationId: string | null;
  /** Receives the element the diff panel renders its changed-file list into. */
  readonly onDiffListSlot: (slot: HTMLElement | null) => void;
  readonly onSelectView: (view: ChatLeftPanelView) => void;
  /** The files and changes toggles, which sit in this column's top-left corner while it is inline. */
  readonly cornerControls: ReactNode;
  readonly onClose: () => void;
}

function ChatLeftPanelContent(props: ChatLeftPanelProps) {
  const { onDiffListSlot } = props;
  const gt = useGT();
  const tabs: ReadonlyArray<{
    view: ChatLeftPanelView;
    label: string;
    icon: ReactNode;
  }> = [
    {
      view: "files",
      label: gt`Files`,
      icon: (
        <FilesTreeIcon
          className={cn(
            "size-3.5 shrink-0",
            props.activeView === "files" && "text-update-foreground",
          )}
        />
      ),
    },
    {
      view: "diff",
      label: gt`Changes`,
      icon: (
        <GitBranch
          className={cn(
            "size-3.5 shrink-0",
            props.activeView === "diff" && "text-update-foreground",
          )}
        />
      ),
    },
  ];
  const body = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[inherit] bg-background">
      {/* A sheet covers the chat header, so it brings its own tabs; inline, the toggles head the column. */}
      {props.sheet ? (
        <div className={WORKSPACE_ISLAND_HEADER_CLASS}>
          <div
            className="flex min-w-0 flex-1 items-center gap-1"
            role="tablist"
            aria-label={gt`Workspace`}
          >
            {tabs.map((tab) => (
              <button
                key={tab.view}
                type="button"
                role="tab"
                aria-selected={props.activeView === tab.view}
                className={cn(
                  "flex h-6 items-center gap-1.5 rounded-md px-2 text-xs transition-none",
                  props.activeView === tab.view
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
                onClick={() => props.onSelectView(tab.view)}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={WORKSPACE_ISLAND_HEADER_CLASS} data-chat-left-panel-corner>
          {props.cornerControls}
        </div>
      )}
      {props.activeView === "files" ? (
        <FileBrowserPanel
          key={`${props.environmentId}:${props.cwd}`}
          environmentId={props.environmentId}
          cwd={props.cwd}
          projectName={props.projectName}
          selectedPath={props.selectedPath}
          selectedPathRevealId={props.selectedPathRevealId}
          onOpenFile={props.onOpenFile}
          workspaceMutationId={props.workspaceMutationId}
          answersPanelFind
        />
      ) : (
        <div ref={onDiffListSlot} className="flex min-h-0 flex-1 flex-col" />
      )}
    </div>
  );
  if (props.sheet) {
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
          side="left"
          showCloseButton={false}
          keepMounted
          className="[--workspace-header-height:calc(2rem+2*var(--corner-inset))] w-[min(88vw,24rem)] min-w-0 mt-(--workspace-topbar-height) h-[calc(100%-var(--workspace-topbar-height))] max-h-[calc(100%-var(--workspace-topbar-height))]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>
              <T>Workspace panel</T>
            </SheetTitle>
          </SheetHeader>
          {body}
        </SheetPopup>
      </Sheet>
    );
  }
  return (
    <FileExplorerPane
      resizable
      side="left"
      storageKey="t3code:chat-left-panel-width"
      defaultWidth={320}
      minWidth={220}
      resizeLabel={gt`Resize workspace panel`}
    >
      {body}
    </FileExplorerPane>
  );
}

export function ChatLeftPanel(props: ChatLeftPanelProps) {
  return <ChatLeftPanelContent {...props} />;
}
