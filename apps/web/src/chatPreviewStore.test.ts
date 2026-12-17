import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { selectThreadChatPreviewState, useChatPreviewStore } from "./chatPreviewStore";
import { hostRightPanel } from "./rightPanelStore";
import type { ChatFileAttachment } from "./types";

const refA = scopeThreadRef(EnvironmentId.make("env-1"), ThreadId.make("thread-a"));
const refB = scopeThreadRef(EnvironmentId.make("env-1"), ThreadId.make("thread-b"));

const attachment: ChatFileAttachment = {
  id: "attachment-1",
  type: "file",
  name: "notes.txt",
  mimeType: "text/plain",
  sizeBytes: 5,
};

const stateOf = (ref: typeof refA) =>
  selectThreadChatPreviewState(useChatPreviewStore.getState().byThreadKey, ref);

describe("chatPreviewStore", () => {
  beforeEach(() => {
    useChatPreviewStore.setState({ byThreadKey: {}, userActionRevisionByThreadKey: {} });
  });

  it("replaces the open file, keeps edits from reverting it to preview mode, and tracks user actions", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/app.ts", 12, "preview");
    expect(stateOf(refA).surface).toMatchObject({
      id: "file:src/app.ts",
      relativePath: "src/app.ts",
      revealLine: 12,
      tabMode: "preview",
    });
    const revision = store.getUserActionRevision(refA);

    store.keepFile(refA, "src/app.ts");
    expect(stateOf(refA).surface).not.toHaveProperty("tabMode");

    store.openFile(refA, "README.md");
    expect(stateOf(refA).surface).toMatchObject({
      id: "file:README.md",
      relativePath: "README.md",
    });
    expect(store.getUserActionRevision(refA)).toBeGreaterThan(revision);
  });

  it("routes a hosted guest thread's preview to its host panel", () => {
    const unhost = hostRightPanel(refB, refA);
    try {
      useChatPreviewStore.getState().openFile(refB, "docs/guide.md");
      expect(stateOf(refB).surface).toBeNull();
      expect(stateOf(refA).surface).toMatchObject({ relativePath: "docs/guide.md" });
    } finally {
      unhost();
    }
  });

  it("navigates folders and keeps the trail for moving back down", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/components/App.tsx");
    store.navigateFolder(refA, "", "src/components");
    expect(stateOf(refA).surface).toMatchObject({
      relativePath: null,
      folderTrail: "src/components",
    });
    store.navigateFolder(refA, "src/components", "src/components");
    expect(stateOf(refA).surface).toMatchObject({ relativePath: "src/components" });
    expect(stateOf(refA).surface).not.toHaveProperty("folderTrail");
  });

  it("only maximizes an open preview and clears it when closed", () => {
    const store = useChatPreviewStore.getState();
    store.setMaximized(refA, true);
    expect(stateOf(refA)).toEqual({ surface: null });

    store.openFile(refA, "src/app.ts");
    store.setMaximized(refA, true);
    expect(stateOf(refA).maximized).toBe(true);

    store.close(refA);
    expect(stateOf(refA)).toEqual({ surface: null });
  });

  it("drops a workspace file preview when the workspace disappears but keeps attachments", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/app.ts");
    store.reconcileFileSurfaces(refA, false);
    expect(stateOf(refA).surface).toBeNull();

    store.openAttachment(refA, attachment);
    store.reconcileFileSurfaces(refA, false);
    expect(stateOf(refA).surface).toMatchObject({
      id: "attachment:attachment-1",
      kind: "attachment",
    });
  });

  it("removes all state for a deleted thread", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/app.ts");
    store.openFile(refB, "README.md");
    store.removeThread(refA);
    expect(stateOf(refA).surface).toBeNull();
    expect(stateOf(refB).surface).toMatchObject({ relativePath: "README.md" });
  });
});
