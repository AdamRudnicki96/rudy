import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { selectThreadChatLeftPanelState, useChatLeftPanelStore } from "./chatLeftPanelStore";
import { useClosedViewStore } from "./closedViewStore";

const refA = scopeThreadRef(EnvironmentId.make("env-1"), ThreadId.make("thread-a"));
const refB = scopeThreadRef(EnvironmentId.make("env-1"), ThreadId.make("thread-b"));

const stateOf = (ref: typeof refA) =>
  selectThreadChatLeftPanelState(useChatLeftPanelStore.getState().byThreadKey, ref);

describe("chatLeftPanelStore", () => {
  beforeEach(() => {
    useClosedViewStore.setState({ entries: [] });
    useChatLeftPanelStore.setState({ byThreadKey: {} });
  });

  it("starts collapsed on the files view for each conversation", () => {
    expect(stateOf(refA)).toEqual({ isOpen: false, activeView: "files" });
    expect(stateOf(refB)).toEqual({ isOpen: false, activeView: "files" });
  });

  it("keeps open state and the active view per conversation", () => {
    const store = useChatLeftPanelStore.getState();
    store.openView(refA, "diff");
    expect(stateOf(refA)).toEqual({ isOpen: true, activeView: "diff" });
    expect(stateOf(refB)).toEqual({ isOpen: false, activeView: "files" });

    store.toggleView(refA, "diff");
    expect(stateOf(refA).isOpen).toBe(false);

    store.openView(refB, "files");
    expect(stateOf(refA)).toEqual({ isOpen: false, activeView: "diff" });
    expect(stateOf(refB)).toEqual({ isOpen: true, activeView: "files" });
  });

  it("records a closed view for reopen, whichever tab is active", () => {
    const store = useChatLeftPanelStore.getState();
    store.openView(refA, "diff");
    store.close(refA);
    store.openView(refA, "files");
    store.close(refA);

    expect(
      useClosedViewStore
        .getState()
        .entries.map((entry) => (entry.kind === "panel-tab" ? entry.surface : null)),
    ).toEqual([
      { id: "files", kind: "files" },
      { id: "diff", kind: "diff" },
    ]);
  });

  it("records a closed view when a toggle collapses the panel", () => {
    const store = useChatLeftPanelStore.getState();
    store.openView(refA, "files");
    store.toggle(refA);
    expect(stateOf(refA).isOpen).toBe(false);
    expect(
      useClosedViewStore
        .getState()
        .entries.map((entry) => (entry.kind === "panel-tab" ? entry.surface : null)),
    ).toEqual([{ id: "files", kind: "files" }]);
  });

  it("removes state for a deleted conversation", () => {
    const store = useChatLeftPanelStore.getState();
    store.openView(refA, "files");
    store.openView(refB, "diff");
    store.removeThread(refA);
    expect(stateOf(refA)).toEqual({ isOpen: false, activeView: "files" });
    expect(stateOf(refB)).toEqual({ isOpen: true, activeView: "diff" });
  });
});
