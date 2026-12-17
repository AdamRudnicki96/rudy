import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

export type ChatLeftPanelView = "files" | "diff";

interface ChatLeftPanelState {
  isOpen: boolean;
  activeView: ChatLeftPanelView;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  close: () => void;
  setActiveView: (view: ChatLeftPanelView) => void;
  openView: (view: ChatLeftPanelView) => void;
  toggleView: (view: ChatLeftPanelView) => void;
}

export const useChatLeftPanelStore = create<ChatLeftPanelState>()(
  persist(
    (set) => ({
      // Collapsed until the user opens it, matching the right panel's starting state.
      isOpen: false,
      activeView: "files",
      setOpen: (open) => set((state) => (state.isOpen === open ? state : { isOpen: open })),
      toggle: () => set((state) => ({ isOpen: !state.isOpen })),
      close: () => set((state) => (state.isOpen ? { isOpen: false } : state)),
      setActiveView: (activeView) =>
        set((state) => (state.activeView === activeView ? state : { activeView })),
      openView: (activeView) => set({ isOpen: true, activeView }),
      toggleView: (activeView) =>
        set((state) =>
          state.isOpen && state.activeView === activeView
            ? { isOpen: false }
            : { isOpen: true, activeView },
        ),
    }),
    {
      name: "t3code:chat-left-panel:v1",
      version: 1,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ isOpen: state.isOpen, activeView: state.activeView }),
    },
  ),
);
