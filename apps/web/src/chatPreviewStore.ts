import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";
import { rightPanelHostRef } from "./rightPanelStore";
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

export type ChatPreviewSurface = ChatPreviewFileSurface | ChatPreviewAttachmentSurface;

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
  removeThread: (ref: ScopedThreadRef) => void;
}

const CHAT_PREVIEW_STORAGE_KEY = "t3code:chat-preview-state:v1";
const CHAT_PREVIEW_STORAGE_VERSION = 1;
const EMPTY_THREAD_STATE: ThreadChatPreviewState = { surface: null };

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
        get().userActionRevisionByThreadKey[scopedThreadKey(ref)] ?? 0,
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
          return userActionOnThread(state, threadKey, () => ({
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
          userActionOnThread(state, scopedThreadKey(rightPanelHostRef(ref)), () => ({
            surface: attachmentSurface(attachment),
          })),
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
              current.surface?.revealRequestId ?? 0,
              undefined,
              trail,
            ),
          }));
        }),
      close: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(rightPanelHostRef(ref));
          if (!(threadKey in state.byThreadKey)) return state;
          return userActionOnThread(state, threadKey, () => EMPTY_THREAD_STATE);
        }),
      setMaximized: (ref, maximized) =>
        set((state) => {
          const threadKey = scopedThreadKey(rightPanelHostRef(ref));
          const current = state.byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
          if (current.surface === null) return state;
          if ((current.maximized === true) === maximized) return state;
          const { maximized: _maximized, ...rest } = current;
          return {
            byThreadKey: updateThreadStateMap(state.byThreadKey, threadKey, () =>
              maximized ? { ...rest, maximized: true } : rest,
            ),
          };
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

export function selectThreadChatPreviewState(
  byThreadKey: Record<string, ThreadChatPreviewState>,
  ref: ScopedThreadRef | null | undefined,
): ThreadChatPreviewState {
  if (!ref) return EMPTY_THREAD_STATE;
  return byThreadKey[scopedThreadKey(ref)] ?? EMPTY_THREAD_STATE;
}
