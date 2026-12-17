import {
  GitBranchIcon,
  PanelRightIcon,
  SquareMenuIcon,
  SquareTerminalIcon,
  Maximize2Icon,
  Minimize2Icon,
} from "lucide-react";
import { useGT } from "gt-react";
import { memo, type ReactNode, useRef } from "react";

import { cn } from "~/lib/utils";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { FilesTreeIcon } from "~/components/Icons";
import { requestWorkspaceContentFocus } from "~/lib/workspaceFocus";

import type { ChatLeftPanelView } from "../../chatLeftPanelStore";
import type { ThreadPanelPresentation } from "../../rightPanelLayout";
import { PopoverCreateHandle, PopoverTrigger } from "../ui/popover";
import { useMobileSidebarSheetMounted } from "../ui/sidebar";
import { Toggle } from "../ui/toggle";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { preloadThreadTerminalDrawer } from "../PersistentThreadTerminals";

export interface PanelLayoutControlsProps {
  showThreadPanelControl?: boolean;
  showTerminalControl?: boolean;
  showRightPanelControl?: boolean;
  showLeftPanelControls?: boolean;
  /** Renders the terminal toggle ahead of the thread details toggle. */
  terminalFirst?: boolean;
  terminalAvailable: boolean;
  terminalOpen: boolean;
  /** A terminal subprocess is running; the toggle icon glows green while one is. */
  terminalRunning?: boolean;
  terminalShortcutLabel: string | null;
  threadPanelOpen: boolean;
  threadPanelPresentation: ThreadPanelPresentation;
  threadPanelPopoverHandle?: ReturnType<typeof PopoverCreateHandle>;
  threadPanelShortcutLabel: string | null;
  rightPanelAvailable: boolean;
  rightPanelOpen: boolean;
  rightPanelShortcutLabel: string | null;
  rightPanelUnavailableLabel?: string;
  leftPanelAvailable?: boolean;
  leftPanelOpen?: boolean;
  leftPanelView?: ChatLeftPanelView;
  leftPanelShortcutLabel?: string | null;
  diffShortcutLabel?: string | null;
  onToggleLeftPanelView?: (view: ChatLeftPanelView) => void;
  onToggleTerminal: () => void;
  onToggleThreadPanel: () => void;
  onToggleRightPanel: () => void;
}

export const PanelLayoutControls = memo(function PanelLayoutControls({
  showThreadPanelControl = true,
  showTerminalControl = true,
  showRightPanelControl = true,
  showLeftPanelControls = false,
  terminalFirst = false,
  terminalAvailable,
  terminalOpen,
  terminalRunning = false,
  terminalShortcutLabel,
  threadPanelOpen,
  threadPanelPresentation,
  threadPanelPopoverHandle,
  threadPanelShortcutLabel,
  rightPanelAvailable,
  rightPanelOpen,
  rightPanelShortcutLabel,
  rightPanelUnavailableLabel,
  leftPanelAvailable = false,
  leftPanelOpen = false,
  leftPanelView = "files",
  leftPanelShortcutLabel = null,
  diffShortcutLabel = null,
  onToggleLeftPanelView,
  onToggleTerminal,
  onToggleThreadPanel,
  onToggleRightPanel,
}: PanelLayoutControlsProps) {
  const gt = useGT();
  const ownerDocument = useOwnerWindow().document;
  const closeFromPanelByPointer = useRef(false);
  const threadPanelToggle = (
    <Toggle
      className="relative shrink-0 [-webkit-app-region:no-drag]"
      pressed={threadPanelOpen}
      onPressedChange={threadPanelPresentation === "popover" ? undefined : onToggleThreadPanel}
      aria-label={gt`Toggle thread details panel`}
      variant="ghost"
      size="sm"
    >
      <SquareMenuIcon className="size-4" />
    </Toggle>
  );
  const threadPanelControl = (
    <SharedTooltipTrigger
      render={<span className="flex shrink-0" data-thread-panel-toggle />}
      label={
        threadPanelShortcutLabel
          ? gt`Toggle thread details (${{ shortcut: threadPanelShortcutLabel }})`
          : gt`Toggle thread details`
      }
      side="bottom"
    >
      {threadPanelPresentation === "popover" ? (
        <PopoverTrigger handle={threadPanelPopoverHandle} render={threadPanelToggle} />
      ) : (
        threadPanelToggle
      )}
    </SharedTooltipTrigger>
  );

  const terminalControl = showTerminalControl ? (
    <SharedTooltipTrigger
      render={<span className="flex shrink-0" />}
      label={
        terminalAvailable
          ? terminalShortcutLabel
            ? gt`Toggle terminal drawer (${{ shortcut: terminalShortcutLabel }})`
            : gt`Toggle terminal drawer`
          : gt`Terminal drawer is unavailable`
      }
      side="bottom"
    >
      <Toggle
        className="shrink-0 [-webkit-app-region:no-drag]"
        pressed={terminalOpen}
        onPointerEnter={terminalAvailable ? preloadThreadTerminalDrawer : undefined}
        onFocus={terminalAvailable ? preloadThreadTerminalDrawer : undefined}
        onPressedChange={onToggleTerminal}
        aria-label={gt`Toggle terminal drawer`}
        variant="ghost"
        size="sm"
        disabled={!terminalAvailable}
      >
        <SquareTerminalIcon
          className={cn(
            "size-4",
            terminalRunning &&
              "text-success-foreground opacity-100 drop-shadow-md drop-shadow-success-foreground forced-colors:drop-shadow-none",
          )}
        />
      </Toggle>
    </SharedTooltipTrigger>
  ) : null;

  const leftPanelToggles = [
    {
      view: "files",
      label: gt`Toggle files panel`,
      shortcut: leftPanelShortcutLabel,
      icon: FilesTreeIcon,
    },
    {
      view: "diff",
      label: gt`Toggle changes panel`,
      shortcut: diffShortcutLabel,
      icon: GitBranchIcon,
    },
  ] as const;
  const leftPanelControls =
    showLeftPanelControls && onToggleLeftPanelView
      ? leftPanelToggles.map(({ view, label, shortcut, icon: ViewIcon }) => {
          const pressed = leftPanelOpen && leftPanelView === view;
          return (
            <SharedTooltipTrigger
              key={view}
              render={<span className="flex shrink-0" />}
              label={shortcut ? `${label} (${shortcut})` : label}
              side="bottom"
            >
              <Toggle
                className="shrink-0 [-webkit-app-region:no-drag]"
                pressed={pressed}
                onPressedChange={() => onToggleLeftPanelView(view)}
                aria-label={label}
                data-left-panel-toggle={view}
                variant="ghost"
                size="sm"
                disabled={!leftPanelAvailable}
              >
                <ViewIcon className={cn("size-4", pressed && "text-update-foreground")} />
              </Toggle>
            </SharedTooltipTrigger>
          );
        })
      : null;

  return (
    <div
      className="flex h-full shrink-0 items-center gap-1 [-webkit-app-region:no-drag]"
      data-panel-layout-controls
    >
      {leftPanelControls}
      {terminalFirst ? terminalControl : null}
      {showThreadPanelControl ? threadPanelControl : null}
      {terminalFirst ? null : terminalControl}
      {showRightPanelControl ? (
        <SharedTooltipTrigger
          render={<span className="flex shrink-0" />}
          label={
            rightPanelAvailable
              ? rightPanelShortcutLabel
                ? gt`Toggle right panel (${{ shortcut: rightPanelShortcutLabel }})`
                : gt`Toggle right panel`
              : (rightPanelUnavailableLabel ?? gt`Right panel is unavailable`)
          }
          side="bottom"
        >
          <Toggle
            className="shrink-0 [-webkit-app-region:no-drag]"
            pressed={rightPanelOpen}
            onPointerDown={() => {
              // The press moves focus onto this button, so read where it was first.
              closeFromPanelByPointer.current =
                rightPanelOpen &&
                ownerDocument.activeElement?.closest('[data-workspace-area="panel"]') != null;
            }}
            onPressedChange={(_pressed, { event }) => {
              // Not `instanceof MouseEvent`: a click in a thread pop-out is that window's event.
              const isPointerClick =
                "detail" in event && typeof event.detail === "number" && event.detail > 0;
              const shouldFocusChat = isPointerClick && closeFromPanelByPointer.current;
              closeFromPanelByPointer.current = false;
              onToggleRightPanel();
              if (shouldFocusChat) requestWorkspaceContentFocus(ownerDocument);
            }}
            aria-label={gt`Toggle right panel`}
            data-right-panel-toggle
            variant="ghost"
            size="sm"
            disabled={!rightPanelAvailable}
          >
            <PanelRightIcon className="size-4" />
          </Toggle>
        </SharedTooltipTrigger>
      ) : null}
    </div>
  );
});

export const RightPanelMaximizeControl = memo(function RightPanelMaximizeControl({
  maximized,
  onToggle,
  shortcutLabel,
}: {
  maximized: boolean;
  onToggle: () => void;
  shortcutLabel: string | null;
}) {
  const gt = useGT();
  const label = maximized ? gt`Restore panel size` : gt`Maximize panel`;
  const tooltipLabel = shortcutLabel
    ? maximized
      ? gt`Restore panel size (${{ shortcut: shortcutLabel }})`
      : gt`Maximize panel (${{ shortcut: shortcutLabel }})`
    : label;
  return (
    <SharedTooltipTrigger
      render={
        <Toggle
          className="shrink-0 [-webkit-app-region:no-drag]"
          pressed={maximized}
          onPressedChange={onToggle}
          aria-label={label}
          variant="ghost"
          size="sm"
        >
          {maximized ? <Minimize2Icon className="size-4" /> : <Maximize2Icon className="size-4" />}
        </Toggle>
      }
      label={tooltipLabel}
      side="bottom"
    />
  );
});

/**
 * The files, changes, terminal and thread panel toggles at the end of the chat header, so they stay inside the
 * chat. Below `md` there is no window title bar and the right panel toggle shares this row.
 */
export function ThreadPanelHeaderControl(props: PanelLayoutControlsProps) {
  const mobileSidebarSheetMounted = useMobileSidebarSheetMounted();
  return (
    <div
      className={cn(
        "absolute top-[var(--workspace-controls-top)] right-[calc(var(--workspace-controls-right)+2rem)] z-40 flex md:right-[calc(env(safe-area-inset-right)+0.75rem)] h-[var(--workspace-topbar-height)] items-center [-webkit-app-region:no-drag]",
        mobileSidebarSheetMounted && "hidden",
      )}
      data-workspace-titlebar-controls
    >
      <PanelLayoutControls
        {...props}
        showRightPanelControl={false}
        showLeftPanelControls
        terminalFirst
      />
    </div>
  );
}

/** The window's top-right panel controls, with the maximize toggle while the panel is open. */
export function WorkspaceTitlebarControls(props: {
  readonly showMaximizeControl: boolean;
  readonly rightPanelOpen: boolean;
  readonly maximized: boolean;
  readonly onToggleMaximized: () => void;
  readonly maximizeShortcutLabel: string | null;
  readonly children: ReactNode;
}) {
  const mobileSidebarSheetMounted = useMobileSidebarSheetMounted();
  return (
    <div
      className={cn(
        "pointer-events-none fixed top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-50 mr-px flex h-[var(--workspace-topbar-height)] items-center gap-1 [-webkit-app-region:no-drag]",
        mobileSidebarSheetMounted && "hidden",
      )}
      data-workspace-titlebar-controls
    >
      {props.showMaximizeControl ? (
        <span
          aria-hidden={!props.rightPanelOpen}
          className={cn(
            "flex shrink-0",
            props.rightPanelOpen
              ? "pointer-events-auto opacity-100"
              : "pointer-events-none absolute right-full mr-1 opacity-0",
          )}
          inert={!props.rightPanelOpen}
        >
          <RightPanelMaximizeControl
            maximized={props.maximized}
            onToggle={props.onToggleMaximized}
            shortcutLabel={props.maximizeShortcutLabel}
          />
        </span>
      ) : null}
      <div className="pointer-events-auto flex h-full items-center">{props.children}</div>
    </div>
  );
}
