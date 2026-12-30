import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { ChatFileAttachment as ChatFileAttachmentSchema } from "@t3tools/contracts/chatAttachment";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { useClosedViewStore } from "./closedViewStore";
import { resolveStorage } from "./lib/storage";
import { rightPanelHostRef } from "./panelHosts";
import { notifyPanelUserAction } from "./panelUserAction";
import type { RightPanelSurface } from "./rightPanelStore";
import type { ChatFileAttachment } from "./types";

export type ChatPreviewFileSurface = {
  id: `file:${string}`;
  kind: "file";
  relativePath: string | null;
  revealLine: number | null;
  revealRequestId: number;
  tabMode?: "preview";
  folderTrail?: string;
};

export type ChatPreviewAttachmentSurface = {
  id: `attachment:${string}`;
  kind: "attachment";
  relativePath: string;
  attachment: ChatFileAttachment;
  revealLine: null;
  revealRequestId: 0;
};

/** The diff of the scope the left Changes list shows. */
export type ChatPreviewDiffSurface = { id: "diff"; kind: "diff" };

export type ChatPreviewSurface =
  | ChatPreviewFileSurface
  | ChatPreviewAttachmentSurface
  | ChatPreviewDiffSurface;

export type ChatPreviewPanelSurface = Extract<
  RightPanelSurface,
  { kind: "file" | "files" | "diff" }
>;

export interface ThreadChatPreviewState {
  surface: ChatPreviewSurface | null;
  maximized?: true;
}

interface ChatPreviewStoreState {
  byThreadKey: Record<string, ThreadChatPreviewState>;
  userActionRevisionByThreadKey: Record<string, number>;
  getUserActionRevision: (ref: ScopedThreadRef) => number;
  markUserAction: (ref: ScopedThreadRef) => number;
  openFile: (
    ref: ScopedThreadRef,
    relativePath: string,
    line?: number,
    tabMode?: "preview" | "kept",
  ) => void;
  openAttachment: (ref: ScopedThreadRef, attachment: ChatFileAttachment) => void;
  openDiff: (ref: ScopedThreadRef) => void;
  keepFile: (ref: ScopedThreadRef, relativePath: string) => void;
  navigateFolder: (
    ref: ScopedThreadRef,
    relativePath: string,
    folderTrail: string,
    keepSource?: boolean,
  ) => void;
  close: (ref: ScopedThreadRef) => void;
  setMaximized: (ref: ScopedThreadRef, maximized: boolean) => void;
  reconcileFileSurfaces: (ref: ScopedThreadRef, workspaceAvailable: boolean) => void;
  /** Moves previews saved by the retired right-panel file tabs into the chat preview. */
  restoreMigratedSurfaces: (statesByThreadKey: Record<string, ThreadChatPreviewState>) => void;
  removeThread: (ref: ScopedThreadRef) => void;
}

const CHAT_PREVIEW_STORAGE_KEY = "t3code:chat-preview-state:v1";
const CHAT_PREVIEW_STORAGE_VERSION = 1;
const EMPTY_THREAD_STATE: ThreadChatPreviewState = { surface: null };
const DIFF_SURFACE: ChatPreviewDiffSurface = { id: "diff", kind: "diff" };

// One counter for every file preview, so a reopened preview never reuses a request a viewer already handled.
let lastFileRevealRequestId = 0;

function normalizeWorkspaceFilePath(requestedPath: string): string {
  return /^[A-Za-z]:\/+$/.test(requestedPath)
    ? requestedPath
    : requestedPath.replace(/\/+$/, "") || requestedPath;
}

function normalizeRevealLine(line: number | undefined): number | null {
  if (line === undefined || !Number.isFinite(line)) return null;
  return Math.max(1, Math.trunc(line));
}

function fileSurface(
  relativePath: string | null,
  revealLine: number | null,
  revealRequestId: number,
  tabMode?: "preview" | "kept",
  folderTrail?: string,
): ChatPreviewFileSurface {
  return {
    id: `file:${relativePath ?? ""}`,
    kind: "file",
    relativePath,
    revealLine,
    revealRequestId,
    ...(tabMode === "preview" ? { tabMode: "preview" as const } : {}),
    ...(folderTrail === undefined ? {} : { folderTrail }),
  };
}

function attachmentSurface(attachment: ChatFileAttachment): ChatPreviewAttachmentSurface {
  return {
    id: `attachment:${attachment.id}`,
    kind: "attachment",
    relativePath: attachment.name,
    attachment,
    revealLine: null,
    revealRequestId: 0,
  };
}

/** The right-panel surface shape a preview surface reopens, copies, and closes as. */
export function previewSurfaceAsPanelSurface(surface: ChatPreviewSurface): ChatPreviewPanelSurface {
  if (surface.kind === "diff") return surface;
  if (surface.kind === "attachment") {
    return {
      id: surface.id,
      kind: "file",
      relativePath: surface.relativePath,
      revealLine: null,
      revealRequestId: 0,
      attachment: surface.attachment,
    };
  }
  if (surface.relativePath === null) {
    return {
      id: "files",
      kind: "files",
      ...(surface.folderTrail === undefined ? {} : { folderTrail: surface.folderTrail }),
    };
  }
  return {
    id: surface.id,
    kind: "file",
    relativePath: surface.relativePath,
    revealLine: surface.revealLine,
    revealRequestId: surface.revealRequestId,
    ...(surface.tabMode === "preview" ? { tabMode: "preview" as const } : {}),
    ...(surface.folderTrail === undefined ? {} : { folderTrail: surface.folderTrail }),
  };
}

const isAttachment = Schema.is(ChatFileAttachmentSchema);

/** Rebuilds a validated preview surface from persisted or legacy data, or null when unusable. */
function decodeChatPreviewSurface(value: unknown): ChatPreviewSurface | null {
  if (!value || typeof value !== "object") return null;
  const surface = value as Record<string, unknown>;
  if (surface.kind === "attachment") {
    if (!isAttachment(surface.attachment)) return null;
    if (typeof surface.relativePath !== "string") return null;
    return attachmentSurface(surface.attachment);
  }
  if (surface.kind === "diff") return DIFF_SURFACE;
  if (surface.kind !== "file") return null;
  const relativePath =
    surface.relativePath === null
      ? null
      : typeof surface.relativePath === "string"
        ? normalizeWorkspaceFilePath(surface.relativePath)
        : undefined;
  if (relativePath === undefined) return null;
  const revealLine =
    typeof surface.revealLine === "number" ? normalizeRevealLine(surface.revealLine) : null;
  const revealRequestId =
    typeof surface.revealRequestId === "number" &&
    Number.isSafeInteger(surface.revealRequestId) &&
    surface.revealRequestId >= 0
      ? surface.revealRequestId
      : 0;
  const tabMode =
    surface.tabMode === "preview" && relativePath !== null && surface.id === `file:${relativePath}`
      ? "preview"
      : undefined;
  const folderTrail =
    typeof surface.folderTrail === "string" && surface.folderTrail.length > 0
      ? surface.folderTrail
      : undefined;
  return fileSurface(relativePath, revealLine, revealRequestId, tabMode, folderTrail);
}

/** Restores a retired right-panel file tab as an open chat preview, when it still makes sense. */
export function chatPreviewStateFromLegacyFileSurface(
  surface: Extract<RightPanelSurface, { kind: "file" }>,
): ThreadChatPreviewState | null {
  const decoded = decodeChatPreviewSurface({
    ...surface,
    kind: surface.attachment ? "attachment" : "file",
  });
  return decoded === null ? null : { surface: decoded };
}

export function migratePersistedChatPreviewState(persistedState: unknown): {
  byThreadKey: Record<string, ThreadChatPreviewState>;
} {
  if (!persistedState || typeof persistedState !== "object") return { byThreadKey: {} };
  const rawByThreadKey =
    "byThreadKey" in persistedState
      ? (persistedState as { byThreadKey?: unknown }).byThreadKey
      : null;
  if (!rawByThreadKey || typeof rawByThreadKey !== "object") return { byThreadKey: {} };
  const byThreadKey: Record<string, ThreadChatPreviewState> = {};
  for (const [threadKey, value] of Object.entries(rawByThreadKey as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const threadState = value as { surface?: unknown; maximized?: unknown };
    const surface = decodeChatPreviewSurface(threadState.surface);
    if (surface === null) continue;
    byThreadKey[threadKey] = {
      surface,
      ...(threadState.maximized === true ? { maximized: true as const } : {}),
    };
  }
  return { byThreadKey };
}

const updateThreadStateMap = (
  byThreadKey: Record<string, ThreadChatPreviewState>,
  threadKey: string,
  updater: (current: ThreadChatPreviewState) => ThreadChatPreviewState,
): Record<string, ThreadChatPreviewState> => {
  const current = byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
  const next = updater(current);
  if (next.surface === null && next.maximized !== true) {
    if (!(threadKey in byThreadKey)) return byThreadKey;
    const { [threadKey]: _removed, ...rest } = byThreadKey;
    return rest;
  }
  if (next === current) return byThreadKey;
  return { ...byThreadKey, [threadKey]: next };
};

const userActionOnThread = (
  state: ChatPreviewStoreState,
  threadKey: string,
  updater: (current: ThreadChatPreviewState) => ThreadChatPreviewState,
): Partial<ChatPreviewStoreState> => {
  const byThreadKey = updateThreadStateMap(state.byThreadKey, threadKey, updater);
  return {
    byThreadKey,
    userActionRevisionByThreadKey: {
      ...state.userActionRevisionByThreadKey,
      [threadKey]: (state.userActionRevisionByThreadKey[threadKey] ?? 0) + 1,
    },
  };
};

export const useChatPreviewStore = create<ChatPreviewStoreState>()(
  persist(
    (set, get) => ({
      byThreadKey: {},
      userActionRevisionByThreadKey: {},
      getUserActionRevision: (ref) =>
        get().userActionRevisionByThreadKey[scopedThreadKey(rightPanelHostRef(ref))] ?? 0,
      markUserAction: (ref) => {
        const threadKey = scopedThreadKey(rightPanelHostRef(ref));
        const revision = (get().userActionRevisionByThreadKey[threadKey] ?? 0) + 1;
        set((state) => ({
          userActionRevisionByThreadKey: {
            ...state.userActionRevisionByThreadKey,
            [threadKey]: revision,
          },
        }));
        return revision;
      },
      openFile: (ref, requestedPath, line, tabMode = "kept") =>
        set((state) => {
          if (requestedPath === ".") return state;
          const threadKey = scopedThreadKey(rightPanelHostRef(ref));
          const relativePath = normalizeWorkspaceFilePath(requestedPath);
          return userActionOnThread(state, threadKey, (current) => ({
            ...(current.maximized === true ? { maximized: true as const } : {}),
            surface: fileSurface(
              relativePath,
              normalizeRevealLine(line),
              ++lastFileRevealRequestId,
              tabMode === "preview" ? "preview" : undefined,
            ),
          }));
        }),
      openAttachment: (ref, attachment) =>
        set((state) =>
          userActionOnThread(state, scopedThreadKey(rightPanelHostRef(ref)), (current) => ({
            ...(current.maximized === true ? { maximized: true as const } : {}),
            surface: attachmentSurface(attachment),
          })),
        ),
      openDiff: (ref) =>
        set((state) =>
          userActionOnThread(state, scopedThreadKey(rightPanelHostRef(ref)), (current) =>
            current.surface?.kind === "diff" ? current : { ...current, surface: DIFF_SURFACE },
          ),
        ),
      keepFile: (ref, requestedPath) =>
        set((state) => {
          const threadKey = scopedThreadKey(rightPanelHostRef(ref));
          const current = state.byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
          const surface = current.surface;
          const relativePath = normalizeWorkspaceFilePath(requestedPath);
          if (
            surface?.kind !== "file" ||
            surface.tabMode !== "preview" ||
            surface.relativePath !== relativePath
          ) {
            return state;
          }
          const { tabMode: _tabMode, ...kept } = surface;
          return {
            byThreadKey: updateThreadStateMap(state.byThreadKey, threadKey, (thread) => ({
              ...thread,
              surface: kept,
            })),
          };
        }),
      navigateFolder: (ref, relativePath, folderTrail, _keepSource = false) =>
        set((state) => {
          const threadKey = scopedThreadKey(rightPanelHostRef(ref));
          const current = state.byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
          if (current.surface?.kind !== "file") return state;
          const trail = folderTrail === relativePath ? undefined : folderTrail;
          return userActionOnThread(state, threadKey, () => ({
            ...current,
            surface: fileSurface(
              relativePath === "" ? null : relativePath,
              null,
              current.surface?.kind === "file" ? current.surface.revealRequestId : 0,
              undefined,
              trail,
            ),
          }));
        }),
      close: (ref) => {
        const hostRef = rightPanelHostRef(ref);
        const threadKey = scopedThreadKey(hostRef);
        const current = get().byThreadKey[threadKey];
        if (!current) return;
        if (current.surface !== null) {
          useClosedViewStore.getState().remember({
            kind: "panel-tab",
            threadRef: hostRef,
            surface: previewSurfaceAsPanelSurface(current.surface),
          });
        }
        set((state) => userActionOnThread(state, threadKey, () => EMPTY_THREAD_STATE));
      },
      setMaximized: (ref, maximized) =>
        set((state) => {
          const threadKey = scopedThreadKey(rightPanelHostRef(ref));
          const current = state.byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
          if (current.surface === null) return state;
          if ((current.maximized === true) === maximized) return state;
          const { maximized: _maximized, ...rest } = current;
          return userActionOnThread(state, threadKey, () =>
            maximized ? { ...rest, maximized: true } : rest,
          );
        }),
      reconcileFileSurfaces: (ref, workspaceAvailable) => {
        if (workspaceAvailable) return;
        const threadKey = scopedThreadKey(rightPanelHostRef(ref));
        const current = get().byThreadKey[threadKey];
        if (!current || current.surface?.kind !== "file") return;
        set((state) => ({
          byThreadKey: updateThreadStateMap(state.byThreadKey, threadKey, () => EMPTY_THREAD_STATE),
        }));
      },
      restoreMigratedSurfaces: (statesByThreadKey) =>
        set((state) => {
          let byThreadKey = state.byThreadKey;
          for (const [threadKey, migrated] of Object.entries(statesByThreadKey)) {
            const surface = migrated.surface;
            if (surface === null) continue;
            if (surface.kind === "file") {
              lastFileRevealRequestId = Math.max(lastFileRevealRequestId, surface.revealRequestId);
            }
            if ((byThreadKey[threadKey]?.surface ?? null) !== null) continue;
            if (byThreadKey === state.byThreadKey) byThreadKey = { ...state.byThreadKey };
            byThreadKey[threadKey] = { surface };
          }
          return byThreadKey === state.byThreadKey ? state : { byThreadKey };
        }),
      removeThread: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          if (
            !(threadKey in state.byThreadKey) &&
            !(threadKey in state.userActionRevisionByThreadKey)
          ) {
            return state;
          }
          const { [threadKey]: _removed, ...byThreadKey } = state.byThreadKey;
          const { [threadKey]: _revision, ...userActionRevisionByThreadKey } =
            state.userActionRevisionByThreadKey;
          return { byThreadKey, userActionRevisionByThreadKey };
        }),
    }),
    {
      name: CHAT_PREVIEW_STORAGE_KEY,
      version: CHAT_PREVIEW_STORAGE_VERSION,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ byThreadKey: state.byThreadKey }),
      migrate: migratePersistedChatPreviewState,
      merge: (persistedState, currentState) => {
        const persisted =
          persistedState && typeof persistedState === "object"
            ? (persistedState as Partial<Pick<ChatPreviewStoreState, "byThreadKey">>)
            : {};
        return {
          ...currentState,
          ...persisted,
          // Per-thread so a preview migrated from the right panel survives an empty persisted store.
          byThreadKey: { ...currentState.byThreadKey, ...persisted.byThreadKey },
        };
      },
      onRehydrateStorage: () => (state) => {
        for (const thread of Object.values(state?.byThreadKey ?? {})) {
          if (thread.surface?.kind === "file") {
            lastFileRevealRequestId = Math.max(
              lastFileRevealRequestId,
              thread.surface.revealRequestId,
            );
          }
        }
      },
    },
  ),
);

// Preview interactions (open, close, maximize, folder navigation) are user work the proactive
// right-panel offers must not cover.
useChatPreviewStore.subscribe((next, previous) => {
  if (next.userActionRevisionByThreadKey === previous.userActionRevisionByThreadKey) return;
  for (const [threadKey, revision] of Object.entries(next.userActionRevisionByThreadKey)) {
    if (revision === previous.userActionRevisionByThreadKey[threadKey]) continue;
    const threadRef = parseScopedThreadKey(threadKey);
    if (threadRef) notifyPanelUserAction(threadRef);
  }
});

export function selectThreadChatPreviewState(
  byThreadKey: Record<string, ThreadChatPreviewState>,
  ref: ScopedThreadRef | null | undefined,
): ThreadChatPreviewState {
  if (!ref) return EMPTY_THREAD_STATE;
  return byThreadKey[scopedThreadKey(ref)] ?? EMPTY_THREAD_STATE;
}
