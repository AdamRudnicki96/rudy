import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { useClosedViewStore } from "./closedViewStore";
import { resolveStorage } from "./lib/storage";
import { rightPanelHostRef } from "./panelHosts";

export type ChatLeftPanelView = "files" | "diff";

export interface ThreadChatLeftPanelState {
  isOpen: boolean;
  activeView: ChatLeftPanelView;
}

const DEFAULT_THREAD_STATE: ThreadChatLeftPanelState = {
  isOpen: false,
  activeView: "files",
};

interface ChatLeftPanelStoreState {
  byThreadKey: Record<string, ThreadChatLeftPanelState>;
  setOpen: (ref: ScopedThreadRef, open: boolean) => void;
  toggle: (ref: ScopedThreadRef) => void;
  close: (ref: ScopedThreadRef) => void;
  setActiveView: (ref: ScopedThreadRef, view: ChatLeftPanelView) => void;
  openView: (ref: ScopedThreadRef, view: ChatLeftPanelView) => void;
  toggleView: (ref: ScopedThreadRef, view: ChatLeftPanelView) => void;
  removeThread: (ref: ScopedThreadRef) => void;
}

const updateThreadStateMap = (
  byThreadKey: Record<string, ThreadChatLeftPanelState>,
  threadKey: string,
  updater: (current: ThreadChatLeftPanelState) => ThreadChatLeftPanelState,
): Record<string, ThreadChatLeftPanelState> => {
  const current = byThreadKey[threadKey] ?? DEFAULT_THREAD_STATE;
  const next = updater(current);
  if (next === current) return byThreadKey;
  if (!next.isOpen && next.activeView === DEFAULT_THREAD_STATE.activeView) {
    if (!(threadKey in byThreadKey)) return byThreadKey;
    const { [threadKey]: _removed, ...rest } = byThreadKey;
    return rest;
  }
  return { ...byThreadKey, [threadKey]: next };
};

const updateThread = (
  set: (
    updater: (
      state: ChatLeftPanelStoreState,
    ) => Partial<Pick<ChatLeftPanelStoreState, "byThreadKey">>,
  ) => void,
  ref: ScopedThreadRef,
  updater: (current: ThreadChatLeftPanelState) => ThreadChatLeftPanelState,
) => {
  const threadKey = scopedThreadKey(rightPanelHostRef(ref));
  set((state) => ({
    byThreadKey: updateThreadStateMap(state.byThreadKey, threadKey, updater),
  }));
};

function rememberClosedView(ref: ScopedThreadRef, view: ChatLeftPanelView): void {
  const hostRef = rightPanelHostRef(ref);
  useClosedViewStore.getState().remember({
    kind: "panel-tab",
    threadRef: hostRef,
    surface: view === "diff" ? { id: "diff", kind: "diff" } : { id: "files", kind: "files" },
  });
}

export const useChatLeftPanelStore = create<ChatLeftPanelStoreState>()(
  persist(
    (set, get) => ({
      byThreadKey: {},
      setOpen: (ref, open) =>
        updateThread(set, ref, (current) =>
          current.isOpen === open ? current : { ...current, isOpen: open },
        ),
      toggle: (ref) => {
        const current =
          get().byThreadKey[scopedThreadKey(rightPanelHostRef(ref))] ?? DEFAULT_THREAD_STATE;
        if (current.isOpen) rememberClosedView(ref, current.activeView);
        updateThread(set, ref, (state) => ({ ...state, isOpen: !state.isOpen }));
      },
      close: (ref) => {
        const current =
          get().byThreadKey[scopedThreadKey(rightPanelHostRef(ref))] ?? DEFAULT_THREAD_STATE;
        if (!current.isOpen) return;
        rememberClosedView(ref, current.activeView);
        updateThread(set, ref, (state) => (state.isOpen ? { ...state, isOpen: false } : state));
      },
      setActiveView: (ref, activeView) =>
        updateThread(set, ref, (current) =>
          current.activeView === activeView ? current : { ...current, activeView },
        ),
      openView: (ref, activeView) => updateThread(set, ref, () => ({ isOpen: true, activeView })),
      toggleView: (ref, activeView) => {
        const current =
          get().byThreadKey[scopedThreadKey(rightPanelHostRef(ref))] ?? DEFAULT_THREAD_STATE;
        if (current.isOpen && current.activeView === activeView) {
          rememberClosedView(ref, activeView);
        }
        updateThread(set, ref, (state) =>
          state.isOpen && state.activeView === activeView
            ? { ...state, isOpen: false }
            : { isOpen: true, activeView },
        );
      },
      removeThread: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          if (!(threadKey in state.byThreadKey)) return state;
          const { [threadKey]: _removed, ...byThreadKey } = state.byThreadKey;
          return { byThreadKey };
        }),
    }),
    {
      name: "t3code:chat-left-panel:v2",
      version: 1,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ byThreadKey: state.byThreadKey }),
    },
  ),
);

export function selectThreadChatLeftPanelState(
  byThreadKey: Record<string, ThreadChatLeftPanelState>,
  ref: ScopedThreadRef | null | undefined,
): ThreadChatLeftPanelState {
  if (!ref) return DEFAULT_THREAD_STATE;
  return byThreadKey[scopedThreadKey(rightPanelHostRef(ref))] ?? DEFAULT_THREAD_STATE;
}
