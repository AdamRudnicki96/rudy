import { T, useGT } from "gt-react";
import { GitBranch, XIcon } from "lucide-react";
import { lazy, Suspense, type ReactNode } from "react";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";

import type { ChatLeftPanelView } from "~/chatLeftPanelStore";
import type { DraftId } from "~/composerDraftStore";
import { cn } from "~/lib/utils";
import { FilesTreeIcon } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { FileExplorerPane } from "../files/FileExplorerPane";
import FileBrowserPanel from "../files/FileBrowserPanel";

const DiffPanel = lazy(() => import("../DiffPanel"));

export interface ChatLeftPanelProps {
  readonly sheet: boolean;
  readonly activeView: ChatLeftPanelView;
  readonly serverThreadRef: ScopedThreadRef | null;
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly projectName: string;
  readonly selectedPath: string | null;
  readonly selectedPathRevealId: number;
  readonly onOpenFile: (relativePath: string, tabMode?: "preview" | "kept") => void;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly workspaceMutationId: string | null;
  readonly workspaceRevision: string | null;
  readonly onSelectView: (view: ChatLeftPanelView) => void;
  readonly onClose: () => void;
}

function ChatLeftPanelContent(props: ChatLeftPanelProps) {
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
          className={cn("size-3.5 shrink-0", props.activeView === "files" && "text-primary")}
        />
      ),
    },
    {
      view: "diff",
      label: gt`Changes`,
      icon: (
        <GitBranch
          className={cn("size-3.5 shrink-0", props.activeView === "diff" && "text-primary")}
        />
      ),
    },
  ];
  const body = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[inherit] bg-background">
      <div
        className="flex h-10 min-h-10 shrink-0 items-center gap-1 bg-background px-2"
        data-chat-left-panel-header
      >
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
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Close workspace panel`}
              onClick={props.onClose}
            />
          }
          label={gt`Close workspace panel`}
        >
          <XIcon className="size-3.5" />
        </SharedTooltipTrigger>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col p-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/60 bg-(--terminal-background)">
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
            <Suspense fallback={null}>
              <DiffPanel
                mode="embedded"
                threadRef={props.serverThreadRef}
                composerDraftTarget={props.composerDraftTarget}
                workspaceMutationId={props.workspaceRevision}
                visible
              />
            </Suspense>
          )}
        </div>
      </div>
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
          className="w-[min(88vw,24rem)] min-w-0 wco:mt-(--workspace-topbar-height) wco:h-[calc(100%-var(--workspace-topbar-height))] wco:max-h-[calc(100%-var(--workspace-topbar-height))]"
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
      islandGutter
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
