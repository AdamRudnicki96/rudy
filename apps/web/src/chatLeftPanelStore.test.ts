import { beforeEach, describe, expect, it } from "vite-plus/test";

import { useChatLeftPanelStore } from "./chatLeftPanelStore";

describe("chatLeftPanelStore", () => {
  beforeEach(() => {
    useChatLeftPanelStore.setState({ isOpen: false, activeView: "files" });
  });

  it("starts collapsed on the files view", () => {
    expect(useChatLeftPanelStore.getState()).toMatchObject({
      isOpen: false,
      activeView: "files",
    });
  });

  it("opens a view on demand and toggles the active view closed", () => {
    const store = useChatLeftPanelStore.getState();
    store.openView("diff");
    expect(useChatLeftPanelStore.getState()).toMatchObject({
      isOpen: true,
      activeView: "diff",
    });

    store.toggleView("diff");
    expect(useChatLeftPanelStore.getState().isOpen).toBe(false);

    store.toggleView("diff");
    expect(useChatLeftPanelStore.getState()).toMatchObject({
      isOpen: true,
      activeView: "diff",
    });
  });
});
