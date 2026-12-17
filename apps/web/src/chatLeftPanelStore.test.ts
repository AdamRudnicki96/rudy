import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { selectThreadChatLeftPanelState, useChatLeftPanelStore } from "./chatLeftPanelStore";

const refA = scopeThreadRef(EnvironmentId.make("env-1"), ThreadId.make("thread-a"));
const refB = scopeThreadRef(EnvironmentId.make("env-1"), ThreadId.make("thread-b"));

const stateOf = (ref: typeof refA) =>
  selectThreadChatLeftPanelState(useChatLeftPanelStore.getState().byThreadKey, ref);

describe("chatLeftPanelStore", () => {
  beforeEach(() => {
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

  it("removes state for a deleted conversation", () => {
    const store = useChatLeftPanelStore.getState();
    store.openView(refA, "files");
    store.openView(refB, "diff");
    store.removeThread(refA);
    expect(stateOf(refA)).toEqual({ isOpen: false, activeView: "files" });
    expect(stateOf(refB)).toEqual({ isOpen: true, activeView: "diff" });
  });
});
