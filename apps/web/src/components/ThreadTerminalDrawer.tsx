import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { contextMenuSourceOf } from "../contextMenuSource";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useAtomMount, useAtomValue } from "@effect/atom-react";
import { mSource, msg, T, useGT, useMessages, type M } from "gt-react";
import {
  isAtomCommandInterrupted,
  executeAtomQuery,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  INITIAL_TERMINAL_OUTPUT_CURSOR,
  readTerminalOutputUpdate,
  type TerminalOutputCursor,
  type TerminalOutputUpdate,
  type TerminalSessionState,
} from "@t3tools/client-runtime/state/terminal";
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  ChevronDown,
  PencilLine,
  Plus,
  X,
  SquareSplitHorizontal,
  SquareSplitVertical,
  TerminalSquare,
} from "lucide-react";
import {
  AuthPreviewOperateScope,
  AuthFilesystemReadScope,
  AuthOrchestrationOperateScope,
  AuthTerminalOperateScope,
} from "@t3tools/contracts/auth";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { TerminalProcessChangedError, type TerminalWriteInput } from "@t3tools/contracts/terminal";
import { getTerminalLabel } from "@t3tools/shared/terminalLabelsCopy";
import * as Schema from "effect/Schema";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { createPortal } from "react-dom";
import {
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  Fragment,
  useEffect,
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { readTextFromClipboard, writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { beginDragCursor, endDragCursor } from "~/lib/dragCursor";
import { type TerminalContextSelection } from "~/lib/terminalContext";
import {
  GhosttyTerminalSurface,
  type GhosttyTerminalSurfaceOptions,
  type TerminalFindMatch,
} from "@t3tools/terminal-ghostty/surface";
import { webGhosttyHost } from "~/terminal/ghostty/host";
import { formatThreadFindCount } from "./chat/threadFind";
import { FindBar } from "./FindBar";
import { type GhosttyColor, type GhosttyTheme } from "@t3tools/terminal-ghostty/core";
import { useOpenInPreferredEditor } from "../editorPreferences";
import { isTerminalUrl, resolveTerminalLinkTarget } from "@t3tools/terminal-ghostty/links";
import {
  isDiffToggleShortcut,
  isTerminalClearShortcut,
  isTerminalFindShortcut,
  isTerminalNewShortcut,
  isTerminalCycleShortcut,
  isTerminalSplitShortcut,
  isTerminalSplitVerticalShortcut,
  isTerminalToggleShortcut,
  isThreadNavigationShortcut,
  terminalDeleteShortcutData,
  terminalNavigationShortcutData,
} from "../keybindings";
import {
  DEFAULT_THREAD_TERMINAL_HEIGHT,
  MAX_TERMINALS_PER_GROUP,
  type ThreadTerminalGroup,
  type ThreadTerminalPane,
} from "../types";
import { readLocalApi } from "~/localApi";
import { TERMINAL_LABEL_MAX_LENGTH } from "~/terminalUiStateStore";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { confirmTerminalClose } from "~/lib/terminalCloseConfirm";
import { useClientSettings } from "../hooks/useSettings";
import { getFileMetadataQueryAtom } from "../hooks/useFileMetadata";
import { FileMetadataThreadContext } from "../hooks/FileMetadataThreadProvider";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { attachedTerminalSessionAtom } from "../state/terminalSessions";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { serverEnvironment } from "../state/server";
import { hasCommandForKeyDown } from "../shortcuts/dispatcher";
import { previewEnvironment } from "../state/preview";
import { readEnvironmentScope } from "../state/session";
import { terminalEnvironment } from "../state/terminal";
import { useEnvironmentScope } from "../state/session";
import { openTerminalLinkInPreview } from "./preview/openTerminalLinkInPreview";
import { useOpenInSystemBrowser } from "../browser/useOpenInSystemBrowser";
import { isLegacyPlainWriteAbort, terminalInputWriter } from "./terminal/terminalInputWriter";
import { useAtomCommand } from "../state/use-atom-command";
import { preventTerminalCloseShortcut } from "../lib/terminalCloseShortcut";
import { observeResize } from "../lib/observeResize";
import { threadShortcutContext } from "./Sidebar.logic";
import {
  consumePendingTerminalFocus,
  focusTerminal,
  focusTerminalViewport,
  registerTerminalFocusTarget,
} from "../lib/terminalFocus";
import {
  resolveTerminalFontPreference,
  resolveTerminalFontSizePreference,
  TYPOGRAPHY_ADVANCED_STORAGE_KEY,
} from "../appearanceFonts";
import { isPressMove } from "~/lib/pressPointer";

const MIN_DRAWER_HEIGHT = 180;
const MAX_DRAWER_HEIGHT_RATIO = 0.75;

interface DrawerLayout {
  viewportHeight: number;
  chatColumnHeight?: number;
  headerHeight?: number;
  composerHeight?: number;
}

function resolveTerminalDrawerMaxHeight(input: DrawerLayout): number {
  const windowCap = Math.max(
    MIN_DRAWER_HEIGHT,
    Math.floor(input.viewportHeight * MAX_DRAWER_HEIGHT_RATIO),
  );
  if (input.chatColumnHeight === undefined) return windowCap;
  // The composer overlays the timeline, so flex layout cannot reserve its
  // height; without this cap a tall drawer pushes it into the header.
  return Math.min(
    windowCap,
    Math.max(0, input.chatColumnHeight - (input.headerHeight ?? 0) - (input.composerHeight ?? 0)),
  );
}

const DRAG_HEIGHT_PROPERTY = "--terminal-drawer-drag-height";

function clampDrawerHeight(height: number, maxHeight: number): number {
  const safeHeight = Number.isFinite(height) ? height : DEFAULT_THREAD_TERMINAL_HEIGHT;
  return Math.min(Math.max(Math.round(safeHeight), MIN_DRAWER_HEIGHT), maxHeight);
}

function chatColumnOf(drawer: HTMLElement | null): HTMLElement | null {
  return drawer?.closest<HTMLElement>("[data-chat-column], [data-chat-workspace]") ?? null;
}

function readDrawerLayout(column: HTMLElement | null): Omit<DrawerLayout, "composerHeight"> {
  // The drawer's own window: a thread pop-out has its own height.
  const view = column?.ownerDocument.defaultView ?? (typeof window === "undefined" ? null : window);
  const viewportHeight = view?.innerHeight ?? 0;
  if (!column) return { viewportHeight };
  return {
    viewportHeight,
    chatColumnHeight: column.clientHeight,
    headerHeight: column.querySelector<HTMLElement>("[data-chat-header]")?.offsetHeight ?? 0,
  };
}

function writeSystemMessage(
  terminal: Pick<GhosttyTerminalSurface, "write">,
  message: string,
): void {
  terminal.write(`\r\n[terminal] ${message}\r\n`);
}

export function writeTerminalOutputUpdate(
  terminal: Pick<GhosttyTerminalSurface, "resetAndWrite" | "write">,
  update: TerminalOutputUpdate,
): void {
  if (update.type === "reset") {
    terminal.resetAndWrite(update.data);
  } else if (update.type === "append") {
    terminal.write(update.data);
  }
}

// Full-screen apps such as vim read their own modified arrows; shell motions would break them.
export function terminalPromptNavigationData(
  terminal: Pick<GhosttyTerminalSurface, "isAlternateScreen">,
  event: KeyboardEvent,
  platform?: string,
): string | null {
  return terminal.isAlternateScreen() ? null : terminalNavigationShortcutData(event, platform);
}

// Avoid formatting unbounded scrollback selections on every output update.
const MAX_COMPARED_SELECTION_CELLS = 3_000;

export function synchronizeTerminalOutput(
  terminal: Pick<
    GhosttyTerminalSurface,
    "resetAndWrite" | "write" | "getSelection" | "getSelectionCellCount" | "clearSelection"
  >,
  session: Pick<TerminalSessionState, "output" | "version">,
  cursor: TerminalOutputCursor,
): TerminalOutputCursor {
  if (session.version === 0) return cursor;
  const update = readTerminalOutputUpdate(session.output, cursor);
  if (update.type === "none") return update.cursor;
  const cells = terminal.getSelectionCellCount();
  const compared = cells <= MAX_COMPARED_SELECTION_CELLS;
  const selection = cells > 0 && compared ? terminal.getSelection() : "";
  writeTerminalOutputUpdate(terminal, update);
  if (!compared || (cells > 0 && terminal.getSelection() !== selection)) {
    terminal.clearSelection({ source: "output" });
  }
  return update.cursor;
}

/** Writes what changed between two session notifications: new output, then the error, again after a reset. */
export function synchronizeTerminalSession(
  terminal: Parameters<typeof synchronizeTerminalOutput>[0],
  previous: Pick<TerminalSessionState, "output" | "version" | "error">,
  session: Pick<TerminalSessionState, "output" | "version" | "error">,
  cursor: TerminalOutputCursor,
  resolve: M = mSource,
): TerminalOutputCursor {
  const nextCursor =
    session.version === previous.version && session.output === previous.output
      ? cursor
      : synchronizeTerminalOutput(terminal, session, cursor);
  // An attach failure can change only the error, keeping the last buffer.
  if (
    session.error !== null &&
    (session.error !== previous.error ||
      nextCursor.generation !== cursor.generation ||
      nextCursor.resetVersion !== cursor.resetVersion)
  ) {
    writeSystemMessage(terminal, resolve(session.error));
  }
  return nextCursor;
}

function parseTerminalColor(value: string, fallback: GhosttyColor): GhosttyColor {
  if (typeof document === "undefined") return fallback;

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return fallback;

  context.clearRect(0, 0, 1, 1);
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  if (alpha === 0) return fallback;

  return {
    r: red ?? fallback.r,
    g: green ?? fallback.g,
    b: blue ?? fallback.b,
  };
}

function hexToGhosttyColor(hex: string): GhosttyColor {
  const value = Number.parseInt(hex.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

const TERMINAL_PALETTES = {
  light: [
    "#000000",
    "#cd3131",
    "#107c10",
    "#949800",
    "#0451a5",
    "#bc05bc",
    "#0598bc",
    "#555555",
    "#666666",
    "#cd3131",
    "#14ce14",
    "#b5ba00",
    "#0451a5",
    "#bc05bc",
    "#0598bc",
    "#a5a5a5",
  ].map(hexToGhosttyColor),
  dark: [
    "#000000",
    "#cd3131",
    "#0dbc79",
    "#e5e510",
    "#2472c8",
    "#bc3fbc",
    "#11a8cd",
    "#e5e5e5",
    "#666666",
    "#f14c4c",
    "#23d18b",
    "#f5f543",
    "#3b8eea",
    "#d670d6",
    "#29b8db",
    "#e5e5e5",
  ].map(hexToGhosttyColor),
};

// Read visibility when WASM finishes loading, not when setup starts.
function withLiveVisibility(
  visibleRef: { readonly current: boolean },
  options: Omit<GhosttyTerminalSurfaceOptions, "visible">,
): GhosttyTerminalSurfaceOptions {
  return {
    ...options,
    get visible() {
      return visibleRef.current;
    },
  };
}

function runtimeEnvSignature(runtimeEnv: Record<string, string> | undefined): string {
  if (!runtimeEnv) return "";
  return JSON.stringify(
    Object.entries(runtimeEnv)
      .filter(([key, value]) => key.length > 0 && typeof value === "string")
      .sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey)),
  );
}

function normalizeComputedColor(value: string | null | undefined, fallback: string): string {
  const normalizedValue = value?.trim().toLowerCase();
  if (
    !normalizedValue ||
    normalizedValue === "transparent" ||
    normalizedValue === "rgba(0, 0, 0, 0)" ||
    normalizedValue === "rgba(0 0 0 / 0)"
  ) {
    return fallback;
  }
  return value ?? fallback;
}

function readThemeColor(styles: CSSStyleDeclaration, variable: string, fallback: string): string {
  return normalizeComputedColor(styles.getPropertyValue(variable), fallback);
}

function terminalFontOptions(family: string, size: number): { family?: string; size: number } {
  const trimmed = family.trim();
  return trimmed.length > 0 ? { family: trimmed, size } : { size };
}

export function terminalThemeFromApp(mountElement?: HTMLElement | null): GhosttyTheme {
  const drawerSurface =
    mountElement?.closest("[data-thread-terminal-drawer]") ??
    document.querySelector("[data-thread-terminal-drawer]") ??
    document.body;
  const drawerStyles = getComputedStyle(drawerSurface);
  const themeStyles = mountElement ? getComputedStyle(mountElement) : drawerStyles;
  const colorScheme = themeStyles.colorScheme;
  const isDark =
    colorScheme === "dark"
      ? true
      : colorScheme === "light"
        ? false
        : document.documentElement.classList.contains("dark");
  const fallbackBackground = isDark ? "rgb(14, 18, 24)" : "rgb(255, 255, 255)";
  const fallbackForeground = isDark ? "rgb(237, 241, 247)" : "rgb(28, 33, 41)";
  const bodyStyles = getComputedStyle(document.body);
  const rootThemeStyles = getComputedStyle(document.documentElement);
  const background = normalizeComputedColor(
    drawerStyles.backgroundColor,
    normalizeComputedColor(bodyStyles.backgroundColor, fallbackBackground),
  );
  const foreground = normalizeComputedColor(
    drawerStyles.color,
    normalizeComputedColor(bodyStyles.color, fallbackForeground),
  );
  const terminalBackground = readThemeColor(
    themeStyles,
    "--terminal-background",
    readThemeColor(rootThemeStyles, "--terminal-background", background),
  );
  const terminalForeground = readThemeColor(
    themeStyles,
    "--terminal-foreground",
    readThemeColor(rootThemeStyles, "--terminal-foreground", foreground),
  );
  const terminalCursor = readThemeColor(
    themeStyles,
    "--terminal-cursor",
    isDark ? "rgb(180, 203, 255)" : "rgb(38, 56, 78)",
  );
  const terminalSelection = readThemeColor(
    themeStyles,
    "--terminal-selection-background",
    isDark ? "rgba(180, 203, 255, 0.25)" : "rgba(37, 63, 99, 0.2)",
  );
  return {
    background: parseTerminalColor(
      terminalBackground,
      isDark ? { r: 14, g: 18, b: 24 } : { r: 255, g: 255, b: 255 },
    ),
    foreground: parseTerminalColor(
      terminalForeground,
      isDark ? { r: 237, g: 241, b: 247 } : { r: 28, g: 33, b: 41 },
    ),
    cursor: parseTerminalColor(
      terminalCursor,
      isDark ? { r: 180, g: 203, b: 255 } : { r: 38, g: 56, b: 78 },
    ),
    palette: TERMINAL_PALETTES[isDark ? "dark" : "light"],
    selectionBackground: terminalSelection,
  };
}

/** Rows of a selection that hold text, from `rowsText` (one line per row): blank rows dragged over add only newlines. */
export function terminalSelectionLineRange(
  startRow: number,
  rowsText: string,
): {
  lineStart: number;
  lineEnd: number;
} {
  const lines = rowsText.replace(/\r\n/g, "\n").split("\n");
  const first = lines.findIndex((line) => line.length > 0);
  const last = lines.findLastIndex((line) => line.length > 0);
  return {
    lineStart: startRow + 1 + Math.max(0, first),
    lineEnd: startRow + 1 + Math.max(0, last),
  };
}

export type TerminalContextMenuAction =
  | "open-link"
  | "copy-link"
  | "add-to-chat"
  | "copy"
  | "paste"
  | "select-all"
  | "scroll-to-bottom";

function terminalSelectionMenuItems(
  m: M,
  options?: {
    canAddToChat?: boolean;
  },
): ContextMenuItem<"add-to-chat" | "copy">[] {
  return [
    ...(options?.canAddToChat === false
      ? []
      : ([
          { id: "add-to-chat", label: m(msg("Add to chat")) },
        ] satisfies ContextMenuItem<"add-to-chat">[])),
    { id: "copy", label: m(msg("Copy")) },
  ];
}

function terminalLinkMenuItems(
  m: M,
  options: {
    linkText: string;
    canOpen: boolean;
  },
): ContextMenuItem<"open-link" | "copy-link">[] {
  const isUrl = isTerminalUrl(options.linkText);
  return [
    ...(options.canOpen
      ? ([
          {
            id: "open-link",
            label: isUrl ? m(msg("Open link")) : m(msg("Open file")),
          },
        ] satisfies ContextMenuItem<"open-link">[])
      : []),
    { id: "copy-link", label: isUrl ? m(msg("Copy link")) : m(msg("Copy path")) },
  ];
}

function terminalContextMenuItems(
  m: M,
  options: {
    hasSelection: boolean;
    canAddToChat?: boolean;
    readOnly?: boolean;
    link?: { linkText: string; canOpen: boolean };
  },
): ContextMenuItem<TerminalContextMenuAction>[] {
  const { hasSelection, canAddToChat = true } = options;
  const linkItems = options.link ? terminalLinkMenuItems(m, options.link) : [];
  return [
    ...linkItems,
    ...terminalSelectionMenuItems(m, { canAddToChat }).map((item, index) => ({
      ...item,
      disabled: !hasSelection,
      ...(index === 0 && linkItems.length > 0 ? { separatorBefore: true } : {}),
    })),
    { id: "paste", label: m(msg("Paste")), ...(options.readOnly ? { disabled: true } : {}) },
    { id: "select-all", label: m(msg({ context: "select all terminal text" })`Select all`) },
    { id: "scroll-to-bottom", label: m(msg("Jump to latest")) },
  ];
}

const isTerminalProcessChanged = Schema.is(TerminalProcessChangedError);

/**
 * A writable session's attachment identity. A new one is a fresh PTY or
 * reconnect/re-attach that has not seen the surface's grid yet.
 */
function writableSessionGeneration(
  session: TerminalSessionState,
  canOperate: boolean,
): string | null {
  return canOperate && session.version > 0 && session.status === "running"
    ? `${session.output.generation}:${session.attachGeneration}`
    : null;
}

export function shouldHandleTerminalExit(
  current: TerminalSessionState["status"],
  synchronized: TerminalSessionState["status"] | null,
  alreadyHandled: boolean,
  version: number,
): boolean {
  return (
    version > 0 &&
    (current === "closed" || current === "exited") &&
    current !== synchronized &&
    !alreadyHandled
  );
}

interface TerminalViewportProps {
  advancedTypography: boolean;
  threadRef: ScopedThreadRef;
  threadId: ThreadId;
  terminalId: string;
  terminalLabel: string;
  cwd: string;
  worktreePath?: string | null;
  runtimeEnv?: Record<string, string>;
  providerInstanceId?: ProviderInstanceId;
  onSessionExited: () => void;
  onAddTerminalContext?: (selection: TerminalContextSelection) => void;
  /** Focuses the viewport when it mounts; otherwise focus arrives through `focusTerminal`. */
  autoFocus?: boolean;
  visible: boolean;
  keybindings: ResolvedKeybindingsConfig;
}

interface TerminalLaunchLocation {
  readonly cwd: string;
  readonly worktreePath?: string | null;
  readonly runtimeEnv?: Record<string, string>;
}

export function TerminalViewport(props: TerminalViewportProps) {
  const sessionKey = JSON.stringify([
    props.threadRef.environmentId,
    props.threadId,
    props.terminalId,
    props.cwd,
    props.worktreePath ?? null,
    runtimeEnvSignature(props.runtimeEnv),
  ]);
  return <TerminalSessionViewport key={sessionKey} {...props} />;
}

function TerminalSessionViewport({
  advancedTypography,
  threadRef,
  threadId,
  terminalId,
  terminalLabel,
  cwd,
  worktreePath,
  runtimeEnv,
  providerInstanceId,
  onSessionExited,
  onAddTerminalContext,
  autoFocus = false,
  visible,
  keybindings,
}: TerminalViewportProps) {
  const m = useMessages();
  const readMessages = useEffectEvent(() => m);
  const containerRef = useRef<HTMLDivElement>(null);
  const autoFocusedRef = useRef(false);
  const terminalRef = useRef<GhosttyTerminalSurface | null>(null);
  const visibleRef = useRef(visible);
  const environmentId = threadRef.environmentId;
  const canOperateTerminal = useEnvironmentScope(environmentId, AuthTerminalOperateScope);
  const hasTerminalWriteAccess = useEffectEvent(() =>
    readEnvironmentScope(environmentId, AuthTerminalOperateScope),
  );
  const canOpenHostEditor = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const canReadFilesystem = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  // The hovered candidate's readings, longest first.
  const [hoveredLink, setHoveredLink] = useState<ReadonlyArray<string> | null>(null);
  const gt = useGT();
  const [find, setFind] = useState<{
    readonly open: boolean;
    readonly focusId: number;
    readonly query: string;
    readonly matches: readonly TerminalFindMatch[];
    readonly active: number;
  }>({ open: false, focusId: 0, query: "", matches: [], active: -1 });
  const showFind = () =>
    setFind((current) => ({ ...current, open: true, focusId: current.focusId + 1 }));
  const openFind = useEffectEvent(showFind);
  const metadataThreadRef = useContext(FileMetadataThreadContext);
  const configAtom = serverEnvironment.configValueAtom(environmentId);
  const hostname = useAtomValue(configAtom, (config) => config?.hostname);
  const homeDirectory = useAtomValue(configAtom, (config) => config?.homeDirectory);
  const availableEditors = useAtomValue(configAtom, (config) => config?.availableEditors);
  const readHostname = useEffectEvent(() => hostname);
  const readHomeDirectory = useEffectEvent(() => homeDirectory);
  const linkMetadataQueries = (hoveredLink ?? []).map((text) =>
    canOpenHostEditor && canReadFilesystem
      ? getFileMetadataQueryAtom(
          environmentId,
          resolveTerminalLinkTarget(text, cwd, hostname, homeDirectory),
          cwd,
          metadataThreadRef,
        )
      : null,
  );
  const canActivateTerminalLink = useEffectEvent((text: string) => {
    if (isTerminalUrl(text)) return true;
    if (!readEnvironmentScope(environmentId, AuthOrchestrationOperateScope)) return false;
    const exists = (query: (typeof linkMetadataQueries)[number] | undefined) => {
      const metadata = query ? AsyncResult.getOrElse(appAtomRegistry.get(query), () => null) : null;
      return metadata?.kind === "file" || metadata?.kind === "directory";
    };
    const index = hoveredLink?.indexOf(text) ?? -1;
    // A shorter reading stands in only once every longer one is known to be no file.
    return (
      index !== -1 &&
      linkMetadataQueries
        .slice(0, index)
        .every(
          (query) =>
            (!query || AsyncResult.isSuccess(appAtomRegistry.get(query))) && !exists(query),
        ) &&
      exists(linkMetadataQueries[index])
    );
  });
  const validateTerminalLink = useEffectEvent(async (text: string) => {
    if (isTerminalUrl(text)) return true;
    if (
      !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope) ||
      !readEnvironmentScope(environmentId, AuthFilesystemReadScope)
    )
      return false;
    const query = getFileMetadataQueryAtom(
      environmentId,
      resolveTerminalLinkTarget(text, cwd, hostname, homeDirectory),
      cwd,
      metadataThreadRef,
    );
    if (!query) return false;
    const result = await executeAtomQuery(appAtomRegistry, query, { reportFailure: false });
    return (
      result._tag === "Success" &&
      (result.value?.kind === "file" || result.value?.kind === "directory")
    );
  });
  const openInPreferredEditor = useOpenInPreferredEditor(
    environmentId,
    availableEditors ?? [],
    worktreePath ?? cwd,
  );
  const openTerminalPath = useEffectEvent((target: string) => openInPreferredEditor(target));
  const openPreview = useAtomCommand(previewEnvironment.open, {
    reportFailure: false,
  });
  const runTerminalWrite = useAtomCommand(terminalEnvironment.write, {
    reportFailure: false,
  });
  // Recovery keeps the original registry-bound command after this viewport unmounts.
  const retainedTerminalWrite = useRef(runTerminalWrite);
  const runTerminalResize = useAtomCommand(terminalEnvironment.resize, {
    reportFailure: false,
  });
  const hasHandledExitRef = useRef(false);
  const selectionActionRequestIdRef = useRef(0);
  const readKeybindings = useEffectEvent(() => keybindings);
  const readThreadShortcutContext = useEffectEvent(() => threadShortcutContext(threadRef));
  const handleSessionExited = useEffectEvent(() => {
    if (hasTerminalWriteAccess()) onSessionExited();
  });
  const handleAddTerminalContext = useEffectEvent((selection: TerminalContextSelection) => {
    onAddTerminalContext?.(selection);
  });
  const canAddSelectionToChat = useEffectEvent(() => onAddTerminalContext !== undefined);
  const readTerminalLabel = useEffectEvent(() => terminalLabel);
  const terminalFontFamily = useClientSettings((settings) =>
    resolveTerminalFontPreference({
      advanced: advancedTypography,
      code: settings.fontFamilyCode,
      terminal: settings.fontFamilyTerminal,
    }),
  );
  const terminalFontSize = useClientSettings((settings) =>
    resolveTerminalFontSizePreference({
      advanced: advancedTypography,
      code: settings.fontSizeCode,
      terminal: settings.fontSizeTerminal,
    }),
  );
  const terminalFontRef = useRef({ family: terminalFontFamily, size: terminalFontSize });
  // Keyed by the launch (see TerminalViewport), so the atom is fixed for this surface.
  const terminalSessionAtom = attachedTerminalSessionAtom(environmentId, {
    threadId,
    terminalId,
    cwd,
    ...(worktreePath !== undefined ? { worktreePath } : {}),
    ...(runtimeEnv ? { env: runtimeEnv } : {}),
    ...(providerInstanceId ? { providerInstanceId } : {}),
  });
  // Attaching starts with the viewport, while the WASM surface is still loading;
  // the surface reads the session itself, so output chunks never re-render here.
  useAtomMount(terminalSessionAtom);
  const readTerminalSession = useEffectEvent(() => appAtomRegistry.get(terminalSessionAtom));
  const subscribeTerminalSession = useEffectEvent(
    (listener: (session: TerminalSessionState) => void) =>
      appAtomRegistry.subscribe(terminalSessionAtom, listener),
  );
  // The surface reports a resent grid like any other, so the next report is the retry.
  const resizeRetryGenerationRef = useRef<string | null>(null);
  const resizeTerminal = useEffectEvent(async (cols: number, rows: number) => {
    const generation = writableSessionGeneration(readTerminalSession(), hasTerminalWriteAccess());
    const retry = generation !== null && generation === resizeRetryGenerationRef.current;
    resizeRetryGenerationRef.current = null;
    if (generation === null) return;
    const result = await runTerminalResize({
      environmentId,
      input: { threadId, terminalId, cols, rows },
    });
    // Resend the current grid, not this one: a newer resize may already be queued behind it.
    if (!retry && result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      resizeRetryGenerationRef.current = generation;
      terminalRef.current?.resendSize();
    }
  });
  const outputCursorRef = useRef<TerminalOutputCursor>(INITIAL_TERMINAL_OUTPUT_CURSOR);
  // Null until a surface sees its first session, so one already closed while loading still closes.
  const synchronizedStatusRef = useRef<TerminalSessionState["status"] | null>(null);
  const synchronizeTerminalStatus = useEffectEvent(
    (terminal: GhosttyTerminalSurface, status: TerminalSessionState["status"], version: number) => {
      const synchronized = synchronizedStatusRef.current;
      if (version > 0 && status === "running") {
        hasHandledExitRef.current = false;
      } else if (
        shouldHandleTerminalExit(status, synchronized, hasHandledExitRef.current, version)
      ) {
        hasHandledExitRef.current = true;
        writeSystemMessage(
          terminal,
          status === "closed" ? m(msg("Terminal closed")) : m(msg("Process exited")),
        );
        window.setTimeout(() => {
          if (hasHandledExitRef.current) {
            handleSessionExited();
          }
        }, 0);
      }
      if (version > 0) synchronizedStatusRef.current = status;
    },
  );
  const openInSystemBrowser = useOpenInSystemBrowser(environmentId);
  const openLinkInSystemBrowser = useEffectEvent((url: string) => openInSystemBrowser(url));
  const openLinkInPreview = useEffectEvent(
    (url: string, forceBrowser: boolean, fallbackToBrowser: () => void) =>
      openTerminalLinkInPreview({ url, threadRef, openPreview, fallbackToBrowser, forceBrowser }),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sets the terminal input's readOnly from the operate grant and consumes a pending focus request
  useLayoutEffect(() => {
    if (terminalRef.current) terminalRef.current.input.readOnly = !canOperateTerminal;
    if (canOperateTerminal && visibleRef.current)
      consumePendingTerminalFocus(threadRef, terminalId);
  }, [canOperateTerminal, terminalId, threadRef]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refreshes the imperative terminal's hovered link after filesystem metadata or editor permissions change
  useEffect(() => {
    const refresh = () => terminalRef.current?.refreshLinkActivation();
    const unsubscribes = linkMetadataQueries.flatMap((query) =>
      query ? [appAtomRegistry.subscribe(query, refresh, { immediate: true })] : [],
    );
    if (unsubscribes.length === 0) refresh();
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, [linkMetadataQueries]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes visibility into the terminal surface before paint and consumes focus requests made while hidden
  useLayoutEffect(() => {
    visibleRef.current = visible;
    terminalRef.current?.setVisible(visible);
    // A request made while this viewport was hidden could not focus it.
    if (visible) consumePendingTerminalFocus(threadRef, terminalId);
  }, [terminalId, threadRef, visible]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- applies font family and size changes to the live Ghostty terminal surface
  useEffect(() => {
    const current = terminalFontRef.current;
    if (current.family === terminalFontFamily && current.size === terminalFontSize) return;
    terminalFontRef.current = { family: terminalFontFamily, size: terminalFontSize };
    void terminalRef.current?.setFont(terminalFontOptions(terminalFontFamily, terminalFontSize));
  }, [terminalFontFamily, terminalFontSize]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- creates the Ghostty terminal in the mount node and subscribes it to the terminal session
  useEffect(() => {
    const mount = containerRef.current;
    if (!mount) return;

    const localApi = readLocalApi();
    let cancelled = false;
    let teardown: (() => void) | null = null;
    let setupTerminal: GhosttyTerminalSurface | null = null;
    let setupCleanups: Array<() => void> = [];

    const setup = async (): Promise<(() => void) | null> => {
      const setupFont = terminalFontRef.current;
      const terminalOptions = withLiveVisibility(visibleRef, {
        host: webGhosttyHost,
        theme: terminalThemeFromApp(mount),
        font: terminalFontOptions(setupFont.family, setupFont.size),
        onData: (data) => handleData(data),
        onBinary: (data) =>
          void sendTerminalInput(data, readMessages()(msg("Terminal write failed")), "binary"),
        onReply: (data) =>
          void sendTerminalInput(data, readMessages()(msg("Terminal write failed")), "reply"),
        onResize: (cols, rows) => void resizeTerminal(cols, rows),
        onSelectionChange: () => {},
        beforeKey: (event) => handleBeforeKey(event),
        onLinkActivate: (text, event) => handleLinkActivate(text, event),
        canActivateLink: (text) => canActivateTerminalLink(text),
        validateLink: (text) => validateTerminalLink(text),
        onLinkHover: (text, ...fallbacks) =>
          setHoveredLink(text !== null && !isTerminalUrl(text) ? [text, ...fallbacks] : null),
        // Surface listeners start before WASM loading finishes and the terminal handler exists.
        onContextMenu: (event, linkText) => {
          if (terminalRef.current) void showTerminalContextMenu(event, linkText);
        },
      });
      const terminal = await GhosttyTerminalSurface.create(mount, terminalOptions);
      if (cancelled) {
        terminal.dispose();
        return null;
      }
      terminal.setVisible(visibleRef.current);
      // Re-read theme changes during WASM loading, before the observer was installed.
      terminal.setTheme(terminalThemeFromApp(mount));
      setupTerminal = terminal;
      terminalRef.current = terminal;
      terminal.input.setAttribute("data-workspace-focus-default", "");
      terminal.input.readOnly = !hasTerminalWriteAccess();
      // Reapply font settings hydrated during loading, when terminalRef was null.
      const currentFont = terminalFontRef.current;
      if (currentFont.family !== setupFont.family || currentFont.size !== setupFont.size) {
        void terminal.setFont(terminalFontOptions(currentFont.family, currentFont.size));
      }
      const latestSession = readTerminalSession();
      terminal.setSharedGrid(latestSession.grid);
      const initialOutput = readTerminalOutputUpdate(
        latestSession.output,
        INITIAL_TERMINAL_OUTPUT_CURSOR,
      );
      if (initialOutput.type === "reset" && initialOutput.data.length > 0) {
        writeTerminalOutputUpdate(terminal, initialOutput);
      }
      outputCursorRef.current = initialOutput.cursor;
      if (latestSession.error !== null)
        writeSystemMessage(terminal, readMessages()(latestSession.error));
      synchronizedStatusRef.current = null;
      synchronizeTerminalStatus(terminal, latestSession.status, latestSession.version);
      // Read and subscribe in one synchronous step so no output lands between them.
      let previousSession = latestSession;
      let resizeGeneration = writableSessionGeneration(latestSession, hasTerminalWriteAccess());
      setupCleanups.push(
        subscribeTerminalSession((session) => {
          const nextResizeGeneration = writableSessionGeneration(session, hasTerminalWriteAccess());
          if (nextResizeGeneration !== resizeGeneration) {
            resizeGeneration = nextResizeGeneration;
            // The first fit can precede authorization/attach; replay the grid for each writable session, including
            // reconnects.
            if (nextResizeGeneration !== null) terminal.resendSize();
          }
          const previous = previousSession;
          if (
            previous.version > 0 &&
            session.version === 0 &&
            session.error === null &&
            session.status !== "error"
          ) {
            return;
          }
          previousSession = session;
          terminal.setSharedGrid(session.grid);
          synchronizeTerminalStatus(terminal, session.status, session.version);
          outputCursorRef.current = synchronizeTerminalSession(
            terminal,
            previous,
            session,
            outputCursorRef.current,
            readMessages(),
          );
        }),
      );
      const clearSelectionAction = () => {
        selectionActionRequestIdRef.current += 1;
      };
      setupCleanups.push(clearSelectionAction);

      const readSelectionAction = (): {
        clipboardText: string;
        selection: TerminalContextSelection;
      } | null => {
        const activeTerminal = terminalRef.current;
        if (!activeTerminal || !activeTerminal.hasSelection()) {
          return null;
        }
        const selectionText = activeTerminal.getSelection();
        const selectionPosition = activeTerminal.getSelectionPosition();
        const normalizedText = selectionText.replace(/\r\n/g, "\n").replace(/^\n+|\n+$/g, "");
        if (!selectionPosition || normalizedText.length === 0) {
          return null;
        }
        const { lineStart, lineEnd } = terminalSelectionLineRange(
          selectionPosition.start.y,
          activeTerminal.getSelectionRows(),
        );
        return {
          clipboardText: selectionText,
          selection: {
            terminalId,
            terminalLabel: readTerminalLabel(),
            lineStart,
            lineEnd,
            text: normalizedText,
          },
        };
      };

      const addSelectionToChat = (clipboardText: string) => {
        // Output keeps moving the selected rows while a menu is open, so take
        // the line numbers now, and only if the same text is still selected.
        const current = readSelectionAction();
        if (current?.clipboardText !== clipboardText) return;
        handleAddTerminalContext(current.selection);
        terminalRef.current?.clearSelection();
        terminalRef.current?.focus();
      };

      const reportIfCurrent = (requestId: number, error: unknown, fallback: string) => {
        if (requestId !== selectionActionRequestIdRef.current) return;
        const activeTerminal = terminalRef.current;
        if (activeTerminal) {
          writeSystemMessage(activeTerminal, thrownErrorMessage(error, readMessages()) ?? fallback);
        }
      };

      const focusIfCurrent = (requestId: number) => {
        if (requestId === selectionActionRequestIdRef.current) {
          terminalRef.current?.focus();
        }
      };

      const copySelection = async (text: string, requestId: number) => {
        try {
          await writeTextToClipboard(text, {
            target: "terminal selection",
            unavailableMessage: msg(
              "Clipboard API is unavailable while copying terminal selection.",
            ),
            failureMessage: msg("Failed to copy terminal selection to the clipboard."),
          });
        } catch (error) {
          reportIfCurrent(
            requestId,
            error,
            readMessages()(msg("Unable to copy terminal selection")),
          );
        }
        focusIfCurrent(requestId);
      };

      const copyLink = async (text: string, requestId: number) => {
        try {
          await writeTextToClipboard(text, {
            target: "terminal link",
            unavailableMessage: msg("Clipboard API is unavailable while copying terminal link."),
            failureMessage: msg("Failed to copy terminal link to the clipboard."),
          });
        } catch (error) {
          reportIfCurrent(requestId, error, readMessages()(msg("Unable to copy terminal link")));
        }
        focusIfCurrent(requestId);
      };

      const pasteFromClipboard = async (requestId: number) => {
        if (!hasTerminalWriteAccess()) return;
        const activeTerminal = terminalRef.current;
        if (!activeTerminal) return;
        try {
          // Let the surface own clipboard reads so paste shortcuts can supersede an in-flight menu paste.
          await activeTerminal.pasteFromClipboard(
            () =>
              readTextFromClipboard({
                target: "terminal input",
                unavailableMessage: msg(
                  "Clipboard API is unavailable while reading terminal input.",
                ),
                failureMessage: msg("Failed to read terminal input from the clipboard."),
              }),
            () => requestId === selectionActionRequestIdRef.current,
          );
        } catch (error) {
          reportIfCurrent(requestId, error, readMessages()(msg("Unable to read the clipboard")));
          return;
        }
        focusIfCurrent(requestId);
      };

      const showTerminalContextMenu = async (event: MouseEvent, linkText: string | null) => {
        if (!localApi || !terminalRef.current) return;
        // Prevent default before awaits; Electron's text menu offers a permanently disabled Paste over the canvas.
        event.preventDefault();
        clearSelectionAction();
        const selectionAction = readSelectionAction();
        const requestId = selectionActionRequestIdRef.current;
        const releaseTerminal = terminalRef.current.holdForContextMenu();
        let clicked: TerminalContextMenuAction | null;
        try {
          clicked = await localApi.contextMenu.show(
            terminalContextMenuItems(readMessages(), {
              hasSelection: selectionAction !== null,
              canAddToChat: canAddSelectionToChat(),
              readOnly: !hasTerminalWriteAccess(),
              ...(linkText === null
                ? {}
                : {
                    link: {
                      linkText,
                      canOpen:
                        isTerminalUrl(linkText) ||
                        readEnvironmentScope(environmentId, AuthOrchestrationOperateScope),
                    },
                  }),
            }),
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        } catch (error) {
          releaseTerminal();
          reportIfCurrent(
            requestId,
            error,
            readMessages()(msg("Unable to open the terminal context menu")),
          );
          focusIfCurrent(requestId);
          return;
        }
        releaseTerminal();
        if (requestId !== selectionActionRequestIdRef.current || clicked === null) {
          return;
        }
        switch (clicked) {
          case "open-link":
            if (linkText !== null) {
              handleLinkActivate(linkText, event);
            }
            focusIfCurrent(requestId);
            return;
          case "copy-link":
            if (linkText !== null) {
              await copyLink(
                isTerminalUrl(linkText)
                  ? linkText
                  : resolveTerminalLinkTarget(linkText, cwd, readHostname()),
                requestId,
              );
            }
            return;
          case "add-to-chat":
            if (selectionAction && canAddSelectionToChat()) {
              addSelectionToChat(selectionAction.clipboardText);
            }
            return;
          case "copy":
            if (selectionAction) await copySelection(selectionAction.clipboardText, requestId);
            return;
          case "paste":
            await pasteFromClipboard(requestId);
            return;
          case "select-all":
            terminalRef.current?.selectAll();
            focusIfCurrent(requestId);
            return;
          case "scroll-to-bottom":
            terminalRef.current?.scrollToBottom();
            focusIfCurrent(requestId);
            return;
        }
      };

      const canWriteInput = () => readEnvironmentScope(environmentId, AuthTerminalOperateScope);
      const writeInputChunk = (
        data: string,
        kind?: "binary" | "reply",
        options?: Pick<TerminalWriteInput, "bracketedPaste" | "plainWrite" | "expectedPid">,
      ) =>
        retainedTerminalWrite.current({
          environmentId,
          input: {
            threadId,
            terminalId,
            data,
            ...(kind === undefined ? {} : { [kind]: true }),
            ...options,
          },
        });
      const sendTerminalInput = (
        data: string,
        fallbackError: string,
        kind?: "binary" | "reply",
      ) => {
        // The server rejects input until the shell runs, and each rejection would print an error.
        // Input belongs to the shell and surface it was typed into; a restart the client has seen drops what is left.
        const session = readTerminalSession();
        const generation = writableSessionGeneration(session, hasTerminalWriteAccess());
        const lifecycleVersion = session.lifecycleVersion;
        if (generation === null) return;
        const writeInput = terminalInputWriter(
          JSON.stringify([environmentId, threadId, terminalId]),
        );
        let reported = false;
        const report = (message: string) => {
          if (reported || terminalRef.current !== terminal) return;
          reported = true;
          writeSystemMessage(terminal, message);
        };
        return writeInput(
          data,
          async (chunk, framing, cancelled) => {
            if (terminalRef.current !== terminal) return "not-dispatched";
            const currentSession = appAtomRegistry.get(terminalSessionAtom);
            if (
              currentSession.lifecycleVersion !== lifecycleVersion ||
              writableSessionGeneration(currentSession, canWriteInput()) !== generation
            ) {
              return "not-dispatched";
            }
            const expectedPid =
              framing && session.supportsConditionalWrites ? session.pid : undefined;
            if (expectedPid === null) return "not-dispatched";
            const result = await writeInputChunk(chunk, kind, {
              ...(kind ? {} : framing),
              ...(expectedPid === undefined ? {} : { expectedPid }),
            });
            if (result._tag === "Success") return true;
            const error = squashAtomCommandFailure(result);
            if (isTerminalProcessChanged(error)) return "not-dispatched";
            const latestSession =
              terminalRef.current === terminal ? appAtomRegistry.get(terminalSessionAtom) : null;
            const staleSession =
              latestSession !== null &&
              latestSession.version > 0 &&
              (latestSession.lifecycleVersion !== lifecycleVersion ||
                latestSession.status === "closed" ||
                latestSession.status === "exited");
            if (
              terminalRef.current === terminal &&
              !isAtomCommandInterrupted(result) &&
              !cancelled?.() &&
              !staleSession
            ) {
              report(thrownErrorMessage(error, readMessages()) ?? fallbackError);
            }
            return false;
          },
          // The attachment's PID stays with the paste even after the viewport detaches.
          async (bracketed) => {
            if (kind || session.pid === null) return true;
            const expectedPid = session.supportsConditionalWrites ? session.pid : undefined;
            const pidGuard = expectedPid === undefined ? {} : { expectedPid };
            if (!bracketed) {
              // A full resync advances lifecycleVersion even when the same PTY still holds the paste.
              if (terminalRef.current === terminal) {
                const current = appAtomRegistry.get(terminalSessionAtom);
                if (current.version > 0) {
                  if (current.status === "closed" || current.status === "exited") return true;
                  if (current.pid !== null && current.pid !== session.pid) return true;
                }
              }
              const result = await writeInputChunk("", undefined, {
                plainWrite: "abort",
                ...pidGuard,
              });
              if (result._tag === "Success" || isLegacyPlainWriteAbort(result)) return true;
              return isTerminalProcessChanged(squashAtomCommandFailure(result));
            }
            if (!canWriteInput()) return false;
            if (!session.supportsConditionalWrites) {
              const attached =
                terminalRef.current === terminal ? appAtomRegistry.get(terminalSessionAtom) : null;
              if (attached && attached.version > 0) {
                if (attached.status === "closed" || attached.status === "exited") return true;
                if (attached.pid !== null && attached.pid !== session.pid) return true;
              }
              const metadata = appAtomRegistry.get(
                terminalEnvironment.metadata({ environmentId, input: null }),
              );
              if (!AsyncResult.isSuccess(metadata)) return false;
              const current = metadata.value.find(
                (item) => item.threadId === threadId && item.terminalId === terminalId,
              );
              if (current?.pid == null) return false;
              if (attached) {
                // An unguarded write needs both streams to agree the original PTY is running.
                if (attached.status !== "running" || attached.pid !== current.pid) return false;
              } else if (current.pid !== session.pid || current.status === "exited") {
                return true;
              }
              if (current.status !== "running" || current.pid !== session.pid) return false;
            }
            const result = await writeInputChunk("\x1b[201~", undefined, {
              bracketedPaste: "abort",
              ...pidGuard,
            });
            if (result._tag === "Success") return true;
            const error = squashAtomCommandFailure(result);
            if (isTerminalProcessChanged(error)) return true;
            if (!isAtomCommandInterrupted(result)) {
              report(
                thrownErrorMessage(error, readMessages()) ??
                  readMessages()(msg("Failed to close interrupted paste")),
              );
            }
            return false;
          },
          () =>
            report(
              readMessages()(
                msg("Terminal paste interrupted. Paste again when the terminal is ready."),
              ),
            ),
        );
      };

      function handleBeforeKey(event: KeyboardEvent): boolean {
        const currentKeybindings = readKeybindings();
        const options = { context: { ...readThreadShortcutContext(), terminalFocus: true } };
        if (preventTerminalCloseShortcut(event, currentKeybindings)) {
          return false;
        }
        if (isTerminalFindShortcut(event)) {
          event.preventDefault();
          event.stopPropagation();
          openFind();
          return false;
        }
        if (
          isTerminalToggleShortcut(event, currentKeybindings, options) ||
          isTerminalSplitShortcut(event, currentKeybindings, options) ||
          isTerminalSplitVerticalShortcut(event, currentKeybindings, options) ||
          isTerminalNewShortcut(event, currentKeybindings, options) ||
          isTerminalCycleShortcut(event, currentKeybindings, options) ||
          isDiffToggleShortcut(event, currentKeybindings, options) ||
          // Match Sidebar's context, or a key it will reject skips the shell.
          isThreadNavigationShortcut(event, currentKeybindings, options) ||
          hasCommandForKeyDown(event)
        ) {
          return false;
        }

        const activeTerminal = terminalRef.current;
        const navigationData = activeTerminal
          ? terminalPromptNavigationData(activeTerminal, event)
          : null;
        if (navigationData !== null) {
          event.preventDefault();
          event.stopPropagation();
          void sendTerminalInput(navigationData, readMessages()(msg("Failed to move cursor")));
          return false;
        }

        const deleteData = terminalDeleteShortcutData(event);
        if (deleteData !== null) {
          event.preventDefault();
          event.stopPropagation();
          void sendTerminalInput(
            deleteData,
            readMessages()(msg("Failed to delete terminal input")),
          );
          return false;
        }

        if (!isTerminalClearShortcut(event)) return true;
        event.preventDefault();
        event.stopPropagation();
        void sendTerminalInput("\u000c", readMessages()(msg("Failed to clear terminal")));
        return false;
      }

      function handleLinkActivate(text: string, event: MouseEvent): void {
        if (
          !isTerminalUrl(text) &&
          !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope)
        )
          return;
        const latestTerminal = terminalRef.current;
        if (!latestTerminal) return;
        if (isTerminalUrl(text)) {
          if (!localApi) {
            writeSystemMessage(
              latestTerminal,
              readMessages()(msg("Opening links is unavailable in this browser.")),
            );
            return;
          }
          const fallbackToBrowser = () => {
            void openLinkInSystemBrowser(text).catch((error: unknown) => {
              writeSystemMessage(
                latestTerminal,
                thrownErrorMessage(error, readMessages()) ??
                  readMessages()(msg("Unable to open link")),
              );
            });
          };
          if (!readEnvironmentScope(environmentId, AuthPreviewOperateScope)) {
            fallbackToBrowser();
            return;
          }
          void openLinkInPreview(text, event.metaKey || event.ctrlKey, fallbackToBrowser).catch(
            (error: unknown) => {
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: readMessages()(msg("Unable to open link")),
                  description:
                    thrownErrorMessage(error, readMessages()) ??
                    readMessages()(msg("An error occurred.")),
                }),
              );
            },
          );
          return;
        }
        const target = resolveTerminalLinkTarget(text, cwd, readHostname(), readHomeDirectory());
        void (async () => {
          const result = await openTerminalPath(target);
          if (result._tag === "Success" || isAtomCommandInterrupted(result)) {
            return;
          }
          const error = squashAtomCommandFailure(result);
          writeSystemMessage(
            latestTerminal,
            thrownErrorMessage(error, readMessages()) ?? readMessages()(msg("Unable to open path")),
          );
        })();
      }

      function handleData(data: string): void {
        void sendTerminalInput(data, readMessages()(msg("Terminal write failed")));
      }

      const themeObserver = new MutationObserver(() => {
        const activeTerminal = terminalRef.current;
        if (!activeTerminal) return;
        activeTerminal.setTheme(terminalThemeFromApp(containerRef.current));
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class", "style"],
      });
      setupCleanups.push(() => themeObserver.disconnect());

      const fitTimer = window.setTimeout(() => {
        const activeTerminal = terminalRef.current;
        if (!activeTerminal) return;
        const wasAtBottom = activeTerminal.isAtBottom();
        activeTerminal.fit();
        if (wasAtBottom) {
          activeTerminal.scrollToBottom();
        }
      }, 30);
      setupCleanups.push(() => window.clearTimeout(fitTimer));

      // Focusing can synchronously emit input through onData.
      if (
        hasTerminalWriteAccess() &&
        visibleRef.current &&
        mount.contains(mount.ownerDocument.activeElement)
      ) {
        terminal.focus();
      }

      const cleanups = setupCleanups;
      setupCleanups = [];
      setupTerminal = null;
      return () => {
        for (const cleanup of cleanups.toReversed()) cleanup();
        if (terminalRef.current === terminal) terminalRef.current = null;
        terminal.dispose();
      };
    };

    void setup()
      .then((nextTeardown) => {
        if (cancelled) {
          nextTeardown?.();
          return;
        }
        teardown = nextTeardown;
      })
      .catch((error: unknown) => {
        for (const cleanup of setupCleanups.toReversed()) cleanup();
        setupCleanups = [];
        if (terminalRef.current === setupTerminal) terminalRef.current = null;
        setupTerminal?.dispose();
        setupTerminal = null;
        if (cancelled) return;
        const message =
          thrownErrorMessage(error, readMessages()) ??
          readMessages()(msg("Unable to initialize libghostty-vt"));
        mount.textContent = readMessages()(
          msg`${{ message }}. Close and reopen the terminal to retry.`,
        );
      });

    return () => {
      cancelled = true;
      const hadFocus = mount.contains(mount.ownerDocument.activeElement);
      teardown?.();
      if (hasTerminalWriteAccess() && hadFocus && mount.isConnected) {
        mount.focus({ preventScroll: true });
      }
    };
  }, [cwd, environmentId, terminalId, terminalSessionAtom, threadId]);

  const attachContainer = (mount: HTMLDivElement) => {
    containerRef.current = mount;
    const focus = () =>
      focusTerminalViewport({
        mount,
        surface: terminalRef.current,
        canOperate: readEnvironmentScope(environmentId, AuthTerminalOperateScope),
        visible: visibleRef.current,
      });
    // Once per viewport: a re-attached ref (a fresh callback identity) must not
    // pull focus back on every render of a chatty terminal. As a request, it
    // waits for the grant or for the viewport to show when it cannot focus yet.
    if (autoFocus && !autoFocusedRef.current) {
      autoFocusedRef.current = true;
      focusTerminal(threadRef, terminalId);
    }
    const unregister = registerTerminalFocusTarget({
      threadRef,
      terminalId,
      element: mount,
      focus,
    });
    return () => {
      unregister();
      containerRef.current = null;
    };
  };
  const changeFindQuery = (query: string) => {
    const terminal = terminalRef.current;
    const matches = terminal?.findMatches(query) ?? [];
    // The newest match first, nearest the prompt.
    const active = matches.length - 1;
    if (active >= 0) terminal?.revealMatch(matches[active]!, query);
    else if (find.active >= 0) terminal?.clearSelection();
    setFind((current) => ({ ...current, query, matches, active }));
  };
  const stepFind = (forward: boolean) => {
    const terminal = terminalRef.current;
    if (!terminal || find.query.length === 0) return;
    // Output since the last step can add or move matches, so search again from the current one.
    const current = find.matches[find.active];
    const matches = terminal.findMatches(find.query);
    const at =
      matches === find.matches
        ? find.active
        : current
          ? matches.findIndex(
              (match) =>
                match.row > current.row ||
                (match.row === current.row && match.index >= current.index),
            )
          : -1;
    const after = at === -1 ? matches.length : at;
    const exact =
      at !== -1 && matches[at]!.row === current?.row && matches[at]!.index === current.index;
    const next = forward ? (exact ? after + 1 : after) : after - 1;
    const active = matches.length === 0 ? -1 : (next + matches.length) % matches.length;
    if (active >= 0) terminal.revealMatch(matches[active]!, find.query);
    setFind((state) => ({ ...state, matches, active }));
  };
  const closeFind = () => {
    const terminal = terminalRef.current;
    terminal?.clearFindCache();
    // A selected match would turn the next Ctrl+C into a copy.
    if (find.active >= 0) terminal?.clearSelection();
    setFind((current) => ({ ...current, open: false, query: "", matches: [], active: -1 }));
    terminal?.focus();
  };
  const findTotal = find.matches.length;

  return (
    <div
      className="relative h-full w-full"
      onKeyDown={(event) => {
        const native = event.nativeEvent;
        if (event.defaultPrevented || native.isComposing || native.keyCode === 229) return;
        if (!isTerminalFindShortcut(native)) return;
        event.preventDefault();
        event.stopPropagation();
        showFind();
      }}
    >
      <div
        ref={attachContainer}
        tabIndex={-1}
        className="relative h-full w-full overflow-hidden bg-(--terminal-background)"
      />
      {find.open ? (
        <FindBar
          label={gt`Find in terminal`}
          query={find.query}
          countLabel={find.query ? formatThreadFindCount(find.active, findTotal) : ""}
          noResults={find.query.length > 0 && findTotal === 0}
          navigationDisabled={findTotal === 0}
          focusRequestId={find.focusId}
          onQueryChange={changeFindQuery}
          onStep={stepFind}
          onClose={closeFind}
          // Over the drawer's split, new and close buttons, which share this corner.
          className="top-2 right-2"
        />
      ) : null}
    </div>
  );
}

interface ThreadTerminalDrawerProps {
  mode?: "drawer" | "panel";
  threadRef: ScopedThreadRef;
  threadId: ThreadId;
  cwd: string;
  worktreePath?: string | null;
  runtimeEnv?: Record<string, string>;
  visible?: boolean;
  height: number;
  /** Space the chat column keeps for the composer overlay; only read in drawer mode. */
  composerHeight?: number;
  terminalIds: string[];
  activeTerminalId: string;
  terminalGroups: ThreadTerminalGroup[];
  activeTerminalGroupId: string;
  onSplitTerminal: (targetTerminalId?: string) => void;
  onSplitTerminalVertical: (targetTerminalId?: string) => void;
  onNewTerminal: (targetTerminalId?: string) => void;
  onRenameTerminal: (terminalId: string, label: string) => void;
  /** Moves a tab to `targetIndex` of a split in the shown group; layout only. */
  onMoveTerminal?: (terminalId: string, targetPaneId: string, targetIndex: number) => void;
  splitShortcutLabel?: string | undefined;
  splitVerticalShortcutLabel?: string | undefined;
  newShortcutLabel?: string | undefined;
  closeShortcutLabel?: string | undefined;
  onActiveTerminalChange: (terminalId: string) => void;
  onCloseTerminal: (terminalId: string, threadRef?: ScopedThreadRef) => void;
  onHeightChange: (height: number) => void;
  onAddTerminalContext: (selection: TerminalContextSelection) => void;
  keybindings: ResolvedKeybindingsConfig;
  terminalLabelsById?: ReadonlyMap<string, string>;
  terminalLaunchLocationsById?: ReadonlyMap<string, TerminalLaunchLocation>;
}

type TerminalTabContextMenuAction =
  | "rename"
  | "split"
  | "split-vertical"
  | "move-previous"
  | "move-next"
  | "close";

interface TerminalTabDropTarget {
  paneId: string;
  /** Position among the pane's tabs, not counting the dragged one. */
  index: number;
  inTabStrip: boolean;
}

interface TerminalTabDrag {
  terminalId: string;
  target: TerminalTabDropTarget | null;
}

interface Point {
  x: number;
  y: number;
}

function rectContains(rect: DOMRect, point: Point): boolean {
  return (
    point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
  );
}

const TERMINAL_TAB_INSERTION_MARK = (
  // Negative margins cancel the strip's gap, so the mark does not push tabs aside.
  <span aria-hidden className="-mx-[3px] h-5 w-0.5 shrink-0 rounded-full bg-primary" />
);

function DraggableTerminalTab({
  terminalId,
  disabled,
  className,
  onContextMenu,
  children,
}: {
  terminalId: string;
  disabled: boolean;
  className: string;
  onContextMenu: (event: ReactMouseEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  const { listeners, setNodeRef } = useDraggable({ id: terminalId, disabled });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-terminal-tab-id={terminalId}
      className={className}
      onContextMenu={onContextMenu}
    >
      {children}
    </div>
  );
}

// Mounted only while renaming, so each rename starts from the current label. The text stays
// uncontrolled so React never rewrites it under the caret.
function TerminalTabRenameEditor({
  label,
  onCommit,
  onCancel,
  className,
}: {
  label: string;
  onCommit: (label: string) => void;
  onCancel: () => void;
  className?: string;
}) {
  const gt = useGT();
  const mountedRef = useRef(false);
  // Enter and Escape blur the editor as it unmounts; that blur must not commit again.
  const settledRef = useRef(false);
  const attachEditor = (node: HTMLSpanElement | null): void => {
    if (!node || mountedRef.current) {
      return;
    }
    mountedRef.current = true;
    node.textContent = label;
    node.focus();
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(node);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  };
  const readValue = (element: HTMLElement): string =>
    (element.textContent ?? "").slice(0, TERMINAL_LABEL_MAX_LENGTH);
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLSpanElement>): void => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      settledRef.current = true;
      onCommit(readValue(event.currentTarget));
    } else if (event.key === "Escape") {
      event.preventDefault();
      settledRef.current = true;
      onCancel();
    }
  };
  const handleBlur = (event: ReactFocusEvent<HTMLSpanElement>): void => {
    if (!settledRef.current) {
      onCommit(readValue(event.currentTarget));
    }
  };
  return (
    <span
      ref={attachEditor}
      role="textbox"
      aria-label={gt`Terminal name`}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      dir="auto"
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      className={cn(
        "block min-w-[1ch] cursor-text overflow-hidden whitespace-nowrap rounded-xs bg-foreground/10 text-foreground outline-none",
        className,
      )}
    />
  );
}

interface TerminalPaneViewProps {
  pane: ThreadTerminalPane;
  activeTerminalId: string;
  terminalLabelById: ReadonlyMap<string, string>;
  resolveLaunchLocation: (terminalId: string) => TerminalLaunchLocation;
  onActiveTerminalChange: (terminalId: string) => void;
  onCloseTerminal: (terminalId: string) => void;
  onCloseExitedTerminal: (terminalId: string, threadRef: ScopedThreadRef) => void;
  onNewTerminal: (targetTerminalId?: string) => void;
  onRenameTerminal: (terminalId: string, label: string) => void;
  onSplitTerminal: (targetTerminalId?: string) => void;
  onSplitTerminalVertical: (targetTerminalId?: string) => void;
  advancedTypography: boolean;
  threadRef: ScopedThreadRef;
  threadId: ThreadId;
  onAddTerminalContext: (selection: TerminalContextSelection) => void;
  visible: boolean;
  keybindings: ResolvedKeybindingsConfig;
  canOperateTerminal: boolean;
  hasReachedSplitLimit: boolean;
  splitTerminalActionLabel: string;
  splitTerminalVerticalActionLabel: string;
  newTerminalActionLabel: string;
  closeShortcutLabel: string | undefined;
  splitShortcutLabel: string | undefined;
  splitVerticalShortcutLabel: string | undefined;
  otherTerminalGroups: ThreadTerminalGroup[];
  splitDirection: "horizontal" | "vertical";
  previousPane: ThreadTerminalPane | null;
  nextPane: ThreadTerminalPane | null;
  onMoveTerminal: ((terminalId: string, targetPaneId: string, targetIndex: number) => void) | null;
  draggingTerminalId: string | null;
  dropTarget: TerminalTabDropTarget | null;
}

function TerminalPaneView({
  pane,
  activeTerminalId,
  terminalLabelById,
  resolveLaunchLocation,
  onActiveTerminalChange,
  onCloseTerminal,
  onCloseExitedTerminal,
  onNewTerminal,
  onRenameTerminal,
  onSplitTerminal,
  onSplitTerminalVertical,
  advancedTypography,
  threadRef,
  threadId,
  onAddTerminalContext,
  visible,
  keybindings,
  canOperateTerminal,
  hasReachedSplitLimit,
  splitTerminalActionLabel,
  splitTerminalVerticalActionLabel,
  newTerminalActionLabel,
  closeShortcutLabel,
  splitShortcutLabel,
  splitVerticalShortcutLabel,
  otherTerminalGroups,
  splitDirection,
  previousPane,
  nextPane,
  onMoveTerminal,
  draggingTerminalId,
  dropTarget,
}: TerminalPaneViewProps): ReactElement {
  const gt = useGT();
  const paneActiveTerminalId = pane.terminalIds.includes(pane.activeTerminalId)
    ? pane.activeTerminalId
    : (pane.terminalIds[0] ?? activeTerminalId);
  const isPaneActive = pane.terminalIds.includes(activeTerminalId);
  const terminalLaunchLocation = resolveLaunchLocation(paneActiveTerminalId);
  const paneLabel = terminalLabelById.get(paneActiveTerminalId) ?? gt`Terminal`;
  const hasSingleTab = pane.terminalIds.length === 1;
  const [renamingTerminalId, setRenamingTerminalId] = useState<string | null>(null);
  // The pane menu would return focus to its trigger and blur the rename input it just opened.
  const renameFromMenuRef = useRef(false);

  const selectPane = (): void => {
    if (!isPaneActive) onActiveTerminalChange(paneActiveTerminalId);
  };
  const handleNewTerminal = (): void => {
    selectPane();
    onNewTerminal(paneActiveTerminalId);
  };
  const handleSplitTerminal = (): void => {
    selectPane();
    onSplitTerminal(paneActiveTerminalId);
  };
  const handleSplitTerminalVertical = (): void => {
    selectPane();
    onSplitTerminalVertical(paneActiveTerminalId);
  };
  const handleCloseTerminal = (): void => {
    onCloseTerminal(paneActiveTerminalId);
  };
  const handlePointerDown = (): void => {
    selectPane();
  };
  const handleSessionExited = (): void => {
    // The process already exited, so no confirmation stands between it and closing.
    onCloseExitedTerminal(paneActiveTerminalId, threadRef);
  };
  const handleRenameFromMenu = (): void => {
    renameFromMenuRef.current = true;
    setRenamingTerminalId(paneActiveTerminalId);
  };
  const resolveMenuFinalFocus = (): boolean => {
    const renaming = renameFromMenuRef.current;
    renameFromMenuRef.current = false;
    return !renaming;
  };
  const cancelRename = (): void => {
    setRenamingTerminalId(null);
  };
  const commitRename = (terminalId: string, label: string): void => {
    setRenamingTerminalId(null);
    onRenameTerminal(terminalId, label);
  };
  const commitPaneRename = (label: string): void => {
    commitRename(paneActiveTerminalId, label);
  };
  const moveToPreviousPaneLabel =
    splitDirection === "vertical" ? gt`Move to Split Above` : gt`Move to Left Split`;
  const moveToNextPaneLabel =
    splitDirection === "vertical" ? gt`Move to Split Below` : gt`Move to Right Split`;
  const moveToPane = (terminalId: string, targetPane: ThreadTerminalPane | null): void => {
    if (!onMoveTerminal || !targetPane) {
      return;
    }
    onMoveTerminal(terminalId, targetPane.id, targetPane.terminalIds.length);
  };
  const handleMovePaneToPrevious = (): void => {
    moveToPane(paneActiveTerminalId, previousPane);
  };
  const handleMovePaneToNext = (): void => {
    moveToPane(paneActiveTerminalId, nextPane);
  };
  const openTabContextMenu = async (
    event: ReactMouseEvent<HTMLElement>,
    terminalId: string,
  ): Promise<void> => {
    const api = readLocalApi();
    if (!api) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const terminalLabel = terminalLabelById.get(terminalId) ?? gt`Terminal`;
    const cannotSplit = !canOperateTerminal || hasReachedSplitLimit;
    let clicked: TerminalTabContextMenuAction | null;
    try {
      clicked = await api.contextMenu.show<TerminalTabContextMenuAction>(
        [
          { id: "rename", label: gt`Rename ${{ terminal: terminalLabel }}`, icon: "pencil" },
          {
            id: "split",
            label: gt`Split Terminal Horizontally`,
            icon: "square-split-horizontal",
            ...(splitShortcutLabel ? { shortcut: splitShortcutLabel } : {}),
            disabled: cannotSplit,
            separatorBefore: true,
          },
          {
            id: "split-vertical",
            label: gt`Split Terminal Vertically`,
            icon: "square-split-vertical",
            ...(splitVerticalShortcutLabel ? { shortcut: splitVerticalShortcutLabel } : {}),
            disabled: cannotSplit,
          },
          ...(onMoveTerminal && (previousPane || nextPane)
            ? ([
                {
                  id: "move-previous",
                  label: moveToPreviousPaneLabel,
                  icon: splitDirection === "vertical" ? "arrow-up-to-line" : "arrow-left-to-line",
                  disabled: !previousPane,
                  separatorBefore: true,
                },
                {
                  id: "move-next",
                  label: moveToNextPaneLabel,
                  icon:
                    splitDirection === "vertical" ? "arrow-down-to-line" : "arrow-right-to-line",
                  disabled: !nextPane,
                },
              ] satisfies ContextMenuItem<TerminalTabContextMenuAction>[])
            : []),
          {
            id: "close",
            label: gt`Close ${{ terminal: terminalLabel }}`,
            icon: "square-terminal",
            destructive: true,
            disabled: !canOperateTerminal,
            separatorBefore: true,
          },
        ],
        { x: event.clientX, y: event.clientY },
        contextMenuSourceOf(event),
      );
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Unable to open the terminal tab menu`,
        description: thrownErrorMessage(error),
      });
      return;
    }
    switch (clicked) {
      case "rename":
        setRenamingTerminalId(terminalId);
        return;
      case "split":
        onActiveTerminalChange(terminalId);
        onSplitTerminal(terminalId);
        return;
      case "split-vertical":
        onActiveTerminalChange(terminalId);
        onSplitTerminalVertical(terminalId);
        return;
      case "move-previous":
        moveToPane(terminalId, previousPane);
        return;
      case "move-next":
        moveToPane(terminalId, nextPane);
        return;
      case "close":
        onCloseTerminal(terminalId);
        return;
      case null:
        return;
    }
  };

  const paneActions = (
    <>
      <SharedTooltipTrigger
        label={newTerminalActionLabel}
        side="bottom"
        render={
          <button
            type="button"
            disabled={!canOperateTerminal}
            aria-label={gt`New Terminal`}
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-64"
            onClick={handleNewTerminal}
          />
        }
      >
        <Plus className="size-4" />
      </SharedTooltipTrigger>
      <Menu>
        <MenuTrigger
          render={
            <button
              type="button"
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 data-popup-open:bg-background data-popup-open:text-foreground"
              aria-label={gt`Terminal pane actions`}
            />
          }
        >
          <ChevronDown className="size-3.5" />
        </MenuTrigger>
        <MenuPopup align="end" width="content" finalFocus={resolveMenuFinalFocus}>
          <MenuItem onClick={handleRenameFromMenu}>
            <PencilLine />
            <MenuItemLabel>{gt`Rename ${{ terminal: paneLabel }}`}</MenuItemLabel>
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            onClick={handleSplitTerminal}
            disabled={!canOperateTerminal || hasReachedSplitLimit}
          >
            <SquareSplitHorizontal />
            <MenuItemLabel>{splitTerminalActionLabel}</MenuItemLabel>
          </MenuItem>
          <MenuItem
            onClick={handleSplitTerminalVertical}
            disabled={!canOperateTerminal || hasReachedSplitLimit}
          >
            <SquareSplitVertical />
            <MenuItemLabel>{splitTerminalVerticalActionLabel}</MenuItemLabel>
          </MenuItem>
          {onMoveTerminal && (previousPane || nextPane) && (
            <>
              <MenuSeparator />
              <MenuItem onClick={handleMovePaneToPrevious} disabled={!previousPane}>
                {splitDirection === "vertical" ? <ArrowUpToLine /> : <ArrowLeftToLine />}
                <MenuItemLabel>{moveToPreviousPaneLabel}</MenuItemLabel>
              </MenuItem>
              <MenuItem onClick={handleMovePaneToNext} disabled={!nextPane}>
                {splitDirection === "vertical" ? <ArrowDownToLine /> : <ArrowRightToLine />}
                <MenuItemLabel>{moveToNextPaneLabel}</MenuItemLabel>
              </MenuItem>
            </>
          )}
          <MenuSeparator />
          <MenuItem
            onClick={handleCloseTerminal}
            disabled={!canOperateTerminal}
            variant="destructive"
          >
            <TerminalSquare />
            <MenuItemLabel>{gt`Close ${{ terminal: paneLabel }}`}</MenuItemLabel>
          </MenuItem>
          {otherTerminalGroups.length > 0 && (
            <>
              <MenuSeparator />
              <MenuGroup>
                <MenuGroupLabel>
                  <T>Other terminal groups</T>
                </MenuGroupLabel>
                {otherTerminalGroups.map((group) =>
                  group.terminalIds.map((terminalId) => {
                    const handleSelectOtherTerminal = (): void => {
                      onActiveTerminalChange(terminalId);
                    };
                    return (
                      <MenuItem key={terminalId} onClick={handleSelectOtherTerminal}>
                        <TerminalSquare />
                        <MenuItemLabel>
                          {terminalLabelById.get(terminalId) ?? gt`Terminal`}
                        </MenuItemLabel>
                      </MenuItem>
                    );
                  }),
                )}
              </MenuGroup>
            </>
          )}
        </MenuPopup>
      </Menu>
    </>
  );

  return (
    <section
      className="relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl bg-(--terminal-background)"
      aria-label={paneLabel}
      data-terminal-pane-id={pane.id}
      onPointerDownCapture={handlePointerDown}
      onFocusCapture={handlePointerDown}
    >
      {dropTarget && !dropTarget.inTabStrip && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-20 rounded-xl bg-primary/8 ring-2 ring-inset ring-primary/60"
        />
      )}
      {hasSingleTab ? (
        <div className="absolute right-2 top-2 z-10 flex items-center gap-0.5 rounded-md bg-(--terminal-background)">
          {renamingTerminalId === paneActiveTerminalId && (
            <TerminalTabRenameEditor
              label={paneLabel}
              onCommit={commitPaneRename}
              onCancel={cancelRename}
              className="mx-1 max-w-40 text-xs"
            />
          )}
          {paneActions}
        </div>
      ) : (
        <div className="flex h-11 shrink-0 items-center gap-1 px-2">
          <div
            className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label={gt`Terminal tabs`}
            data-terminal-tab-strip
          >
            {pane.terminalIds.map((terminalId) => {
              const isActive = terminalId === paneActiveTerminalId;
              const terminalLabel = terminalLabelById.get(terminalId) ?? gt`Terminal`;
              const closeTerminalLabel = closeShortcutLabel
                ? gt`Close ${{ terminal: terminalLabel }} (${{ shortcut: closeShortcutLabel }})`
                : gt`Close ${{ terminal: terminalLabel }}`;
              const handleSelect = (): void => {
                onActiveTerminalChange(terminalId);
              };
              const handleClose = (): void => {
                onCloseTerminal(terminalId);
              };
              const handleStartRename = (): void => {
                setRenamingTerminalId(terminalId);
              };
              const handleCommitRename = (label: string): void => {
                commitRename(terminalId, label);
              };
              const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>): void => {
                void openTabContextMenu(event, terminalId);
              };
              const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
                if (event.key === "F2") {
                  event.preventDefault();
                  handleStartRename();
                  return;
                }
                const currentIndex = pane.terminalIds.indexOf(terminalId);
                const lastIndex = pane.terminalIds.length - 1;
                if (
                  onMoveTerminal &&
                  event.altKey &&
                  event.shiftKey &&
                  (event.key === "ArrowLeft" || event.key === "ArrowRight")
                ) {
                  event.preventDefault();
                  const targetIndex = currentIndex + (event.key === "ArrowLeft" ? -1 : 1);
                  if (targetIndex < 0 || targetIndex > lastIndex) {
                    return;
                  }
                  onMoveTerminal(terminalId, pane.id, targetIndex);
                  // Reordering can move the focused tab's node, which drops its focus.
                  requestAnimationFrame(() => {
                    document.getElementById(`terminal-tab-${terminalId}`)?.focus();
                  });
                  return;
                }
                const nextIndex =
                  event.key === "ArrowRight"
                    ? (currentIndex + 1) % pane.terminalIds.length
                    : event.key === "ArrowLeft"
                      ? (currentIndex - 1 + pane.terminalIds.length) % pane.terminalIds.length
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? lastIndex
                          : null;
                if (nextIndex === null) return;
                event.preventDefault();
                const nextTerminalId = pane.terminalIds[nextIndex];
                if (!nextTerminalId) return;
                onActiveTerminalChange(nextTerminalId);
                document.getElementById(`terminal-tab-${nextTerminalId}`)?.focus();
              };
              const tabIndex = pane.terminalIds
                .filter((id) => id !== draggingTerminalId)
                .indexOf(terminalId);
              const showsInsertionMark =
                dropTarget?.inTabStrip === true &&
                terminalId !== draggingTerminalId &&
                dropTarget.index === tabIndex;
              return (
                <Fragment key={terminalId}>
                  {showsInsertionMark && TERMINAL_TAB_INSERTION_MARK}
                  <DraggableTerminalTab
                    terminalId={terminalId}
                    disabled={!onMoveTerminal || renamingTerminalId === terminalId}
                    className={cn(
                      "group/tab flex h-7 min-w-0 max-w-44 shrink-0 items-center gap-0.5 rounded-md pl-2 text-xs",
                      // The island color lifts the active tab off the darker terminal; a
                      // fainter lift marks the active tab of a split that isn't focused.
                      isActive && isPaneActive && "bg-background text-foreground",
                      isActive && !isPaneActive && "bg-background/60 text-foreground",
                      !isActive &&
                        "text-muted-foreground hover:bg-background/20 hover:text-foreground",
                      terminalId === draggingTerminalId && "opacity-50",
                    )}
                    onContextMenu={handleContextMenu}
                  >
                    <TerminalSquare className="size-3.5 shrink-0" />
                    {renamingTerminalId === terminalId ? (
                      <span className="flex min-w-0 flex-1 items-center self-stretch px-1">
                        <TerminalTabRenameEditor
                          label={terminalLabel}
                          onCommit={handleCommitRename}
                          onCancel={cancelRename}
                        />
                      </span>
                    ) : (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls={`terminal-panel-${terminalId}`}
                        id={`terminal-tab-${terminalId}`}
                        tabIndex={isActive ? 0 : -1}
                        className="min-w-0 flex-1 cursor-pointer self-stretch px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
                        onClick={handleSelect}
                        onDoubleClick={handleStartRename}
                        onKeyDown={handleKeyDown}
                      >
                        <span className="block truncate">{terminalLabel}</span>
                      </button>
                    )}
                    {canOperateTerminal && (
                      <SharedTooltipTrigger
                        label={closeTerminalLabel}
                        render={
                          <button
                            type="button"
                            aria-label={closeTerminalLabel}
                            tabIndex={isActive ? 0 : -1}
                            className={cn(
                              "mr-1 inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
                              isActive
                                ? "opacity-70 hover:opacity-100"
                                : "opacity-0 group-hover/tab:opacity-70 group-focus-within/tab:opacity-70",
                            )}
                            onClick={handleClose}
                          />
                        }
                      >
                        <X className="size-3" />
                      </SharedTooltipTrigger>
                    )}
                  </DraggableTerminalTab>
                </Fragment>
              );
            })}
            {dropTarget?.inTabStrip === true &&
              dropTarget.index >=
                pane.terminalIds.filter((id) => id !== draggingTerminalId).length &&
              TERMINAL_TAB_INSERTION_MARK}
          </div>
          {paneActions}
        </div>
      )}

      <div
        className={cn("min-h-0 min-w-0 flex-1 px-2 pb-2", hasSingleTab ? "pt-2" : "pt-0.5")}
        {...(hasSingleTab
          ? { "aria-label": paneLabel }
          : {
              role: "tabpanel",
              id: `terminal-panel-${paneActiveTerminalId}`,
              "aria-labelledby": `terminal-tab-${paneActiveTerminalId}`,
            })}
      >
        <TerminalViewport
          advancedTypography={advancedTypography}
          threadRef={threadRef}
          threadId={threadId}
          terminalId={paneActiveTerminalId}
          terminalLabel={paneLabel}
          cwd={terminalLaunchLocation.cwd}
          {...(terminalLaunchLocation.worktreePath !== undefined
            ? { worktreePath: terminalLaunchLocation.worktreePath }
            : {})}
          {...(terminalLaunchLocation.runtimeEnv
            ? { runtimeEnv: terminalLaunchLocation.runtimeEnv }
            : {})}
          onSessionExited={handleSessionExited}
          onAddTerminalContext={onAddTerminalContext}
          visible={visible}
          keybindings={keybindings}
        />
      </div>
    </section>
  );
}

interface TerminalSplitPanesProps {
  terminalGroup: ThreadTerminalGroup;
  otherTerminalGroups: ThreadTerminalGroup[];
  activeTerminalId: string;
  terminalLabelById: ReadonlyMap<string, string>;
  resolveLaunchLocation: (terminalId: string) => TerminalLaunchLocation;
  onActiveTerminalChange: (terminalId: string) => void;
  onCloseTerminal: (terminalId: string) => void;
  onCloseExitedTerminal: (terminalId: string, threadRef: ScopedThreadRef) => void;
  onNewTerminal: (targetTerminalId?: string) => void;
  onRenameTerminal: (terminalId: string, label: string) => void;
  onSplitTerminal: (targetTerminalId?: string) => void;
  onSplitTerminalVertical: (targetTerminalId?: string) => void;
  advancedTypography: boolean;
  threadRef: ScopedThreadRef;
  threadId: ThreadId;
  onAddTerminalContext: (selection: TerminalContextSelection) => void;
  visible: boolean;
  keybindings: ResolvedKeybindingsConfig;
  canOperateTerminal: boolean;
  hasReachedSplitLimit: boolean;
  splitTerminalActionLabel: string;
  splitTerminalVerticalActionLabel: string;
  newTerminalActionLabel: string;
  closeShortcutLabel: string | undefined;
  splitShortcutLabel: string | undefined;
  splitVerticalShortcutLabel: string | undefined;
  onMoveTerminal: ((terminalId: string, targetPaneId: string, targetIndex: number) => void) | null;
}

function TerminalSplitPanes(props: TerminalSplitPanesProps): ReactElement {
  const { terminalGroup, onMoveTerminal, terminalLabelById } = props;
  const gt = useGT();
  const panes =
    terminalGroup.panes ??
    terminalGroup.terminalIds.map((terminalId) => ({
      id: `pane-${terminalId}`,
      terminalIds: [terminalId],
      activeTerminalId: terminalId,
    }));
  const splitDirection = terminalGroup.splitDirection ?? "horizontal";
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<Point | null>(null);
  const [drag, setDrag] = useState<TerminalTabDrag | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // Tabs never move while dragging, so their on-screen rects are the drop geometry.
  const resolveDropTarget = (terminalId: string, point: Point): TerminalTabDropTarget | null => {
    const root = rootRef.current;
    if (!root) {
      return null;
    }
    for (const paneElement of root.querySelectorAll<HTMLElement>("[data-terminal-pane-id]")) {
      if (!rectContains(paneElement.getBoundingClientRect(), point)) {
        continue;
      }
      const pane = panes.find((entry) => entry.id === paneElement.dataset.terminalPaneId);
      if (!pane) {
        return null;
      }
      const strip = paneElement.querySelector<HTMLElement>("[data-terminal-tab-strip]");
      const inTabStrip = strip !== null && rectContains(strip.getBoundingClientRect(), point);
      let index = pane.terminalIds.filter((id) => id !== terminalId).length;
      if (strip && inTabStrip) {
        index = 0;
        for (const tab of strip.querySelectorAll<HTMLElement>("[data-terminal-tab-id]")) {
          if (tab.dataset.terminalTabId === terminalId) {
            continue;
          }
          const tabRect = tab.getBoundingClientRect();
          if (point.x > tabRect.left + tabRect.width / 2) {
            index += 1;
          }
        }
      }
      const sourceIndex = pane.terminalIds.indexOf(terminalId);
      if (sourceIndex >= 0 && (!inTabStrip || index === sourceIndex)) {
        return null;
      }
      return { paneId: pane.id, index, inTabStrip };
    }
    return null;
  };
  const dragPoint = (delta: Point): Point | null => {
    const origin = dragOriginRef.current;
    return origin ? { x: origin.x + delta.x, y: origin.y + delta.y } : null;
  };
  const handleDragStart = ({ active, activatorEvent }: DragStartEvent): void => {
    beginDragCursor();
    dragOriginRef.current =
      activatorEvent instanceof MouseEvent
        ? { x: activatorEvent.clientX, y: activatorEvent.clientY }
        : null;
    setDrag({ terminalId: String(active.id), target: null });
  };
  const handleDragMove = ({ active, delta }: DragMoveEvent): void => {
    const point = dragPoint(delta);
    const terminalId = String(active.id);
    const target = point ? resolveDropTarget(terminalId, point) : null;
    setDrag((current) =>
      current?.terminalId === terminalId &&
      current.target?.paneId === target?.paneId &&
      current.target?.index === target?.index &&
      current.target?.inTabStrip === target?.inTabStrip
        ? current
        : { terminalId, target },
    );
  };
  const endDrag = (): void => {
    endDragCursor();
    dragOriginRef.current = null;
    setDrag(null);
  };
  const handleDragEnd = ({ active, delta }: DragEndEvent): void => {
    const point = dragPoint(delta);
    const terminalId = String(active.id);
    const target = point ? resolveDropTarget(terminalId, point) : null;
    endDrag();
    if (target && onMoveTerminal) {
      onMoveTerminal(terminalId, target.paneId, target.index);
    }
  };
  const announcedTabLabel = (id: string | number): string =>
    terminalLabelById.get(String(id)) ?? gt`Terminal`;
  const draggingLabel = drag ? announcedTabLabel(drag.terminalId) : null;

  return (
    <DndContext
      sensors={sensors}
      autoScroll={false}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => gt`Picked up ${{ item: announcedTabLabel(active.id) }}.`,
          onDragOver: () => undefined,
          onDragMove: () => undefined,
          onDragEnd: ({ active }) =>
            drag?.target
              ? gt`Dropped ${{ item: announcedTabLabel(active.id) }}.`
              : gt`Put ${{ item: announcedTabLabel(active.id) }} back.`,
          onDragCancel: ({ active }) => gt`Put ${{ item: announcedTabLabel(active.id) }} back.`,
        },
      }}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={endDrag}
    >
      <div
        ref={rootRef}
        className="grid h-full w-full min-w-0 gap-1 overflow-hidden p-1"
        style={
          splitDirection === "vertical"
            ? { gridTemplateRows: `repeat(${panes.length}, minmax(0, 1fr))` }
            : { gridTemplateColumns: `repeat(${panes.length}, minmax(0, 1fr))` }
        }
      >
        {panes.map((pane, index) => (
          <TerminalPaneView
            key={pane.id}
            {...props}
            pane={pane}
            splitDirection={splitDirection}
            previousPane={panes[index - 1] ?? null}
            nextPane={panes[index + 1] ?? null}
            draggingTerminalId={drag?.terminalId ?? null}
            dropTarget={drag?.target?.paneId === pane.id ? drag.target : null}
          />
        ))}
      </div>
      {/* A transformed or clipping ancestor would offset or hide a fixed overlay. */}
      {createPortal(
        <DragOverlay className="pointer-events-none" dropAnimation={null} zIndex={100}>
          {draggingLabel !== null ? (
            <div className="flex h-7 w-fit max-w-44 items-center gap-1.5 rounded-md bg-background px-2 text-xs text-foreground shadow-lg">
              <TerminalSquare className="size-3.5 shrink-0" />
              <span className="truncate">{draggingLabel}</span>
            </div>
          ) : null}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

export default function ThreadTerminalDrawer({
  mode = "drawer",
  threadRef,
  threadId,
  cwd,
  worktreePath,
  runtimeEnv,
  visible = true,
  height,
  composerHeight = 0,
  terminalIds,
  activeTerminalId,
  terminalGroups,
  activeTerminalGroupId,
  onSplitTerminal,
  onSplitTerminalVertical,
  onNewTerminal,
  onRenameTerminal,
  onMoveTerminal,
  splitShortcutLabel,
  splitVerticalShortcutLabel,
  newShortcutLabel,
  closeShortcutLabel,
  onActiveTerminalChange,
  onCloseTerminal,
  onHeightChange,
  onAddTerminalContext,
  keybindings,
  terminalLabelsById,
  terminalLaunchLocationsById,
}: ThreadTerminalDrawerProps) {
  const view = useOwnerWindow();
  const gt = useGT();
  const messages = useMessages();
  const canOperateTerminal = useEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope);
  const terminalArea = workspaceAreaProps("terminal", 5, gt`Terminal`);
  const isPanel = mode === "panel";
  const [advancedTypography] = useLocalStorage(
    TYPOGRAPHY_ADVANCED_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  const drawerRef = useRef<HTMLElement | null>(null);
  const [drawerLayout, setDrawerLayout] = useState(() => readDrawerLayout(null));
  const maxDrawerHeight = resolveTerminalDrawerMaxHeight({ ...drawerLayout, composerHeight });
  const drawerHeight = clampDrawerHeight(height, maxDrawerHeight);
  // A drag only writes the drawer's style; the store hears the height once, at
  // pointerup. The custom property outranks the rendered height while it is set.
  const resizeStateRef = useRef<{
    pointerId: number;
    pointerType: string;
    startY: number;
    startHeight: number;
    height: number;
    drawer: HTMLElement | null;
  } | null>(null);

  const normalizedTerminalIds = (() => {
    const normalizedIds: string[] = [];
    const seen = new Set<string>();
    for (const id of terminalIds) {
      const trimmedId = id.trim();
      if (trimmedId.length === 0 || seen.has(trimmedId)) continue;
      seen.add(trimmedId);
      normalizedIds.push(trimmedId);
    }
    return normalizedIds;
  })();
  const resolvedTerminalGroups = (() => {
    if (normalizedTerminalIds.length === 0) {
      return [];
    }
    const validTerminalIdSet = new Set(normalizedTerminalIds);
    const assignedTerminalIds = new Set<string>();
    const usedGroupIds = new Set<string>();
    const nextGroups: ThreadTerminalGroup[] = [];

    const assignUniqueGroupId = (groupId: string): string => {
      if (!usedGroupIds.has(groupId)) {
        usedGroupIds.add(groupId);
        return groupId;
      }
      let suffix = 2;
      while (usedGroupIds.has(`${groupId}-${suffix}`)) {
        suffix += 1;
      }
      const uniqueGroupId = `${groupId}-${suffix}`;
      usedGroupIds.add(uniqueGroupId);
      return uniqueGroupId;
    };

    for (const terminalGroup of terminalGroups) {
      const sourceIds = terminalGroup.panes
        ? terminalGroup.panes.flatMap((pane) => pane.terminalIds)
        : terminalGroup.terminalIds;
      const availableIds: string[] = [];
      const seenGroupTerminalIds = new Set<string>();
      for (const id of sourceIds) {
        const terminalId = id.trim();
        if (terminalId.length === 0) continue;
        if (seenGroupTerminalIds.has(terminalId)) continue;
        seenGroupTerminalIds.add(terminalId);
        if (!validTerminalIdSet.has(terminalId)) continue;
        if (assignedTerminalIds.has(terminalId)) continue;
        availableIds.push(terminalId);
      }
      if (availableIds.length === 0) continue;
      const availableIdSet = new Set(availableIds);
      const panes = terminalGroup.panes?.flatMap((pane, index) => {
        const paneTerminalIds = pane.terminalIds.filter((id) => availableIdSet.has(id));
        if (paneTerminalIds.length === 0) return [];
        return [
          {
            id: pane.id || `pane-${index + 1}`,
            terminalIds: paneTerminalIds,
            activeTerminalId: paneTerminalIds.includes(pane.activeTerminalId)
              ? pane.activeTerminalId
              : (paneTerminalIds[0] ?? ""),
          },
        ];
      });
      const nextTerminalIds = panes ? panes.flatMap((pane) => pane.terminalIds) : availableIds;
      for (const terminalId of nextTerminalIds) {
        assignedTerminalIds.add(terminalId);
      }

      const baseGroupId =
        terminalGroup.id.trim().length > 0
          ? terminalGroup.id.trim()
          : `group-${nextTerminalIds[0] ?? normalizedTerminalIds[0] ?? ""}`;
      nextGroups.push({
        id: assignUniqueGroupId(baseGroupId),
        terminalIds: nextTerminalIds,
        ...(panes ? { panes } : {}),
        ...(terminalGroup.splitDirection === "vertical"
          ? { splitDirection: "vertical" as const }
          : {}),
      });
    }

    for (const terminalId of normalizedTerminalIds) {
      if (assignedTerminalIds.has(terminalId)) continue;
      nextGroups.push({
        id: assignUniqueGroupId(`group-${terminalId}`),
        terminalIds: [terminalId],
      });
    }

    const terminalOrderIndex = new Map(
      normalizedTerminalIds.map((id, index) => [id, index] as const),
    );
    nextGroups.sort((left, right) => {
      const rank = (ids: readonly string[]) =>
        Math.min(...ids.map((id) => terminalOrderIndex.get(id) ?? Number.POSITIVE_INFINITY));
      return rank(left.terminalIds) - rank(right.terminalIds);
    });

    return nextGroups;
  })();
  const groupIndexByTerminalId = (() => {
    const next = new Map<string, number>();
    for (const [index, terminalGroup] of resolvedTerminalGroups.entries()) {
      for (const terminalId of terminalGroup.terminalIds) next.set(terminalId, index);
    }
    return next;
  })();
  const terminalLabelById = (() => {
    const next = new Map<string, string>();
    for (const terminalId of normalizedTerminalIds) {
      next.set(
        terminalId,
        terminalLabelsById?.get(terminalId) ?? getTerminalLabel(terminalId, messages),
      );
    }
    return next;
  })();

  const resolvedActiveTerminalId =
    normalizedTerminalIds.length === 0
      ? ""
      : normalizedTerminalIds.includes(activeTerminalId)
        ? activeTerminalId
        : (normalizedTerminalIds[0] ?? "");

  const groupIndexById = resolvedTerminalGroups.findIndex(
    (terminalGroup) => terminalGroup.id === activeTerminalGroupId,
  );
  const resolvedActiveGroupIndex =
    groupIndexById >= 0
      ? groupIndexById
      : (groupIndexByTerminalId.get(resolvedActiveTerminalId) ?? 0);

  const resolvedActiveTerminalGroup = resolvedTerminalGroups[resolvedActiveGroupIndex] ?? {
    id: `group-${resolvedActiveTerminalId}`,
    terminalIds: normalizedTerminalIds.length > 0 ? [resolvedActiveTerminalId] : [],
  };
  const otherTerminalGroups = resolvedTerminalGroups.filter(
    (group) => group.id !== resolvedActiveTerminalGroup.id,
  );
  const splitCount =
    resolvedActiveTerminalGroup.panes?.length ?? resolvedActiveTerminalGroup.terminalIds.length;
  const hasReachedSplitLimit = splitCount >= MAX_TERMINALS_PER_GROUP;
  const resolveTerminalLaunchLocation = (terminalId: string): TerminalLaunchLocation =>
    terminalLaunchLocationsById?.get(terminalId) ?? {
      cwd,
      ...(worktreePath !== undefined ? { worktreePath } : {}),
      ...(runtimeEnv ? { runtimeEnv } : {}),
    };
  const splitTerminalActionLabel = hasReachedSplitLimit
    ? gt`Split Terminal Horizontally (max ${{ max: MAX_TERMINALS_PER_GROUP }} per group)`
    : splitShortcutLabel
      ? gt`Split Terminal Horizontally (${{ shortcut: splitShortcutLabel }})`
      : gt`Split Terminal Horizontally`;
  const splitTerminalVerticalActionLabel = hasReachedSplitLimit
    ? gt`Split Terminal Vertically (max ${{ max: MAX_TERMINALS_PER_GROUP }} per group)`
    : splitVerticalShortcutLabel
      ? gt`Split Terminal Vertically (${{ shortcut: splitVerticalShortcutLabel }})`
      : gt`Split Terminal Vertically`;
  const newTerminalActionLabel = newShortcutLabel
    ? gt`New Terminal (${{ shortcut: newShortcutLabel }})`
    : gt`New Terminal`;
  const onSplitTerminalAction = (targetTerminalId?: string) => {
    if (!canOperateTerminal || hasReachedSplitLimit) return;
    onSplitTerminal(targetTerminalId);
  };
  const onSplitTerminalVerticalAction = (targetTerminalId?: string) => {
    if (!canOperateTerminal || hasReachedSplitLimit) return;
    onSplitTerminalVertical(targetTerminalId);
  };
  const onNewTerminalAction = (targetTerminalId?: string) => {
    if (!canOperateTerminal) return;
    onNewTerminal(targetTerminalId);
  };
  const confirmCloseTerminal = (terminalId: string) => {
    if (!canOperateTerminal) return;
    const label = terminalLabelById.get(terminalId) ?? getTerminalLabel(terminalId, messages);
    void confirmTerminalClose([label], view).then((confirmed) => {
      if (confirmed && readEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope)) {
        onCloseTerminal(terminalId, threadRef);
      }
    });
  };

  const handleResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeStateRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startY: event.clientY,
      startHeight: drawerHeight,
      height: drawerHeight,
      drawer: event.currentTarget.parentElement,
    };
  };

  const handleResizePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const resizeState = resizeStateRef.current;
    if (!resizeState || !isPressMove(resizeState, event)) return;
    event.preventDefault();
    const clampedHeight = clampDrawerHeight(
      resizeState.startHeight + (resizeState.startY - event.clientY),
      maxDrawerHeight,
    );
    if (clampedHeight === resizeState.height) {
      return;
    }
    resizeState.height = clampedHeight;
    resizeState.drawer?.style.setProperty(DRAG_HEIGHT_PROPERTY, `${clampedHeight}px`);
  };

  const handleResizePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const resizeState = resizeStateRef.current;
    if (!resizeState || resizeState.pointerId !== event.pointerId) return;
    resizeStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resizeState.drawer?.style.removeProperty(DRAG_HEIGHT_PROPERTY);
    // A drag that ends where it started keeps the stored preference, which may
    // be taller than the capped height the drag started from.
    if (resizeState.height === resizeState.startHeight || resizeState.height === height) return;
    onHeightChange(resizeState.height);
  };

  const drawerLayoutRef = useRef(drawerLayout);
  const updateDrawerLayout = useEffectEvent(
    (column: HTMLElement | null, source: "window" | "column") => {
      const layout = readDrawerLayout(column);
      const previous = drawerLayoutRef.current;
      const heightBudgetChanged =
        layout.viewportHeight !== previous.viewportHeight ||
        layout.chatColumnHeight !== previous.chatColumnHeight ||
        layout.headerHeight !== previous.headerHeight;
      // The column also reports width-only changes, such as every frame of a
      // right panel drag; the surface refits itself for those.
      if (!heightBudgetChanged && source === "column") return;
      drawerLayoutRef.current = layout;
      const resizeState = resizeStateRef.current;
      if (resizeState) {
        const liveHeight = clampDrawerHeight(
          resizeState.height,
          resolveTerminalDrawerMaxHeight({ ...layout, composerHeight }),
        );
        if (liveHeight !== resizeState.height) {
          resizeState.height = liveHeight;
          resizeState.drawer?.style.setProperty(DRAG_HEIGHT_PROPERTY, `${liveHeight}px`);
        }
      }
      if (heightBudgetChanged) setDrawerLayout(layout);
    },
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the drawer before visible paint and observes window and chat column resizes while visible
  useLayoutEffect(() => {
    if (!visible) {
      return;
    }
    // The column and window may have resized while the drawer was hidden and
    // not listening, so measure before the first visible paint.
    const column = isPanel ? null : chatColumnOf(drawerRef.current);
    const onWindowResize = () => updateDrawerLayout(column, "window");
    onWindowResize();
    const header = column?.querySelector<HTMLElement>("[data-chat-header]");
    const stopObserving = column
      ? observeResize(header ? [column, header] : column, () =>
          updateDrawerLayout(column, "column"),
        )
      : undefined;
    view.addEventListener("resize", onWindowResize);
    return () => {
      stopObserving?.();
      view.removeEventListener("resize", onWindowResize);
    };
  }, [isPanel, visible, view]);

  const resizeHandle = isPanel ? null : (
    <div
      className="absolute inset-x-0 top-0 z-20 h-1.5 cursor-row-resize touch-none any-pointer-coarse:h-4"
      onPointerDown={handleResizePointerDown}
      onPointerMove={handleResizePointerMove}
      onPointerUp={handleResizePointerEnd}
      onPointerCancel={handleResizePointerEnd}
      onLostPointerCapture={handleResizePointerEnd}
    />
  );

  const handleEmptyNewTerminal = (): void => {
    onNewTerminalAction();
  };

  if (normalizedTerminalIds.length === 0) {
    return (
      <aside
        ref={drawerRef}
        {...(!isPanel && visible ? terminalArea : {})}
        data-thread-terminal-drawer
        data-terminal-owner={isPanel ? "right-panel" : "drawer"}
        className={cn(
          "relative flex min-w-0 flex-col overflow-hidden bg-background",
          isPanel ? "h-full flex-1" : "z-45 shrink-0",
        )}
        style={isPanel ? undefined : { height: `var(${DRAG_HEIGHT_PROPERTY}, ${drawerHeight}px)` }}
      >
        {resizeHandle}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 py-6 text-center text-sm text-muted-foreground">
          <p>
            <T>No terminal sessions for this thread yet.</T>
          </p>
          <Button
            size="xs"
            variant="outline"
            onClick={handleEmptyNewTerminal}
            disabled={!canOperateTerminal}
          >
            {newTerminalActionLabel}
          </Button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      ref={drawerRef}
      {...(!isPanel && visible ? terminalArea : {})}
      data-thread-terminal-drawer
      data-terminal-owner={isPanel ? "right-panel" : "drawer"}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden bg-background",
        isPanel ? "h-full flex-1" : "z-45 shrink-0",
      )}
      style={isPanel ? undefined : { height: `var(${DRAG_HEIGHT_PROPERTY}, ${drawerHeight}px)` }}
    >
      {resizeHandle}
      <div className="min-h-0 w-full flex-1">
        <TerminalSplitPanes
          terminalGroup={resolvedActiveTerminalGroup}
          otherTerminalGroups={otherTerminalGroups}
          activeTerminalId={resolvedActiveTerminalId}
          terminalLabelById={terminalLabelById}
          resolveLaunchLocation={resolveTerminalLaunchLocation}
          onActiveTerminalChange={onActiveTerminalChange}
          onCloseTerminal={confirmCloseTerminal}
          onCloseExitedTerminal={onCloseTerminal}
          onNewTerminal={onNewTerminalAction}
          onRenameTerminal={onRenameTerminal}
          onSplitTerminal={onSplitTerminalAction}
          onSplitTerminalVertical={onSplitTerminalVerticalAction}
          advancedTypography={advancedTypography}
          threadRef={threadRef}
          threadId={threadId}
          onAddTerminalContext={onAddTerminalContext}
          visible={visible}
          keybindings={keybindings}
          canOperateTerminal={canOperateTerminal}
          hasReachedSplitLimit={hasReachedSplitLimit}
          splitTerminalActionLabel={splitTerminalActionLabel}
          splitTerminalVerticalActionLabel={splitTerminalVerticalActionLabel}
          newTerminalActionLabel={newTerminalActionLabel}
          closeShortcutLabel={closeShortcutLabel}
          splitShortcutLabel={splitShortcutLabel}
          splitVerticalShortcutLabel={splitVerticalShortcutLabel}
          onMoveTerminal={onMoveTerminal ?? null}
        />
      </div>
    </aside>
  );
}
