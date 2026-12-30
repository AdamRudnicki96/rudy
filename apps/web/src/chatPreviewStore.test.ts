import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  type ChatPreviewFileSurface,
  migratePersistedChatPreviewState,
  selectThreadChatPreviewState,
  useChatPreviewStore,
} from "./chatPreviewStore";
import { hostRightPanel, useRightPanelStore } from "./rightPanelStore";
import { useClosedViewStore } from "./closedViewStore";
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
    useClosedViewStore.setState({ entries: [] });
    useRightPanelStore.setState({
      byThreadKey: {},
      userActionRevisionByThreadKey: {},
    });
    useChatPreviewStore.setState({ byThreadKey: {}, userActionRevisionByThreadKey: {} });
  });

  it("replaces the open file, keeps edits from reverting it to preview mode, and tracks user actions", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/app.ts/", 12, "preview");
    expect(stateOf(refA).surface).toMatchObject({
      id: "file:src/app.ts",
      relativePath: "src/app.ts",
      revealLine: 12,
      tabMode: "preview",
    });
    const firstSurface = stateOf(refA).surface;
    const firstRequestId = firstSurface?.kind === "file" ? firstSurface.revealRequestId : 0;
    const revision = store.getUserActionRevision(refA);

    store.keepFile(refA, "src/app.ts/");
    expect(stateOf(refA).surface).not.toHaveProperty("tabMode");

    store.openFile(refA, "README.md");
    expect(stateOf(refA).surface).toMatchObject({
      id: "file:README.md",
      relativePath: "README.md",
    });
    expect(store.getUserActionRevision(refA)).toBeGreaterThan(revision);
    // Reopening mints a new reveal request, so the viewer scrolls to the new line.
    store.openFile(refA, "README.md", 40);
    expect(stateOf(refA).surface).toMatchObject({ revealLine: 40 });
    const reopened = stateOf(refA).surface;
    if (reopened?.kind === "file") {
      expect(reopened.revealRequestId).toBeGreaterThan(firstRequestId);
    }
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
    store.navigateFolder(refA, "src/components", "src/components");
    expect(stateOf(refA).surface).toMatchObject({
      relativePath: "src/components",
    });
    expect(stateOf(refA).surface).not.toHaveProperty("folderTrail");

    store.navigateFolder(refA, "", "src/components");
    expect(stateOf(refA).surface).toMatchObject({
      relativePath: null,
      folderTrail: "src/components",
    });

    store.navigateFolder(refA, "src/components", "src/components");
    expect(stateOf(refA).surface).toMatchObject({ relativePath: "src/components" });
    expect(stateOf(refA).surface).not.toHaveProperty("folderTrail");
  });

  it("only maximizes an open preview and keeps maximized across file switches", () => {
    const store = useChatPreviewStore.getState();
    store.setMaximized(refA, true);
    expect(stateOf(refA)).toEqual({ surface: null });

    store.openFile(refA, "src/app.ts");
    store.setMaximized(refA, true);
    expect(stateOf(refA).maximized).toBe(true);

    store.openFile(refA, "src/other.ts");
    expect(stateOf(refA).surface).toMatchObject({ relativePath: "src/other.ts" });
    expect(stateOf(refA).maximized).toBe(true);

    store.openAttachment(refA, attachment);
    expect(stateOf(refA).surface).toMatchObject({ id: "attachment:attachment-1" });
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

  it("removes all state for a deleted thread, hosted guests included", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/app.ts");
    store.openFile(refB, "README.md");
    expect(store.getUserActionRevision(refA)).toBeGreaterThan(0);
    store.removeThread(refA);
    expect(stateOf(refA).surface).toBeNull();
    expect(store.getUserActionRevision(refA)).toBe(0);
    expect(stateOf(refB).surface).toMatchObject({ relativePath: "README.md" });
  });

  it("reads a hosted guest's revision through its host", () => {
    const store = useChatPreviewStore.getState();
    const unhost = hostRightPanel(refB, refA);
    try {
      store.openFile(refB, "src/app.ts");
      expect(store.getUserActionRevision(refB)).toBe(store.getUserActionRevision(refA));
      expect(store.getUserActionRevision(refB)).toBeGreaterThan(0);
    } finally {
      unhost();
    }
  });

  it("records a closed preview for reopen, with its folder trail", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/components/App.tsx");
    store.navigateFolder(refA, "src/components", "src/components");
    store.navigateFolder(refA, "", "src/components");
    store.close(refA);

    const entries = useClosedViewStore.getState().entries;
    expect(entries).toEqual([
      {
        id: expect.any(String),
        kind: "panel-tab",
        threadRef: refA,
        surface: { id: "files", kind: "files", folderTrail: "src/components" },
      },
    ]);
  });

  it("records a closed file or attachment preview for reopen", () => {
    const store = useChatPreviewStore.getState();
    store.openAttachment(refA, attachment);
    store.close(refA);
    store.openFile(refA, "src/app.ts", 12);
    store.close(refA);

    const entries = useClosedViewStore.getState().entries;
    expect(entries.map((entry) => (entry.kind === "panel-tab" ? entry.surface.id : null))).toEqual([
      "file:src/app.ts",
      "attachment:attachment-1",
    ]);
    expect(entries[0]).toMatchObject({
      kind: "panel-tab",
      threadRef: refA,
      surface: {
        kind: "file",
        relativePath: "src/app.ts",
        revealLine: 12,
        revealRequestId: expect.any(Number),
      },
    });
  });

  it("bumps the right panel's user-action revision so proactive offers yield to preview work", () => {
    const revision = useRightPanelStore.getState().getUserActionRevision(refA);
    useChatPreviewStore.getState().openFile(refA, "src/app.ts");
    expect(useRightPanelStore.getState().getUserActionRevision(refA)).toBeGreaterThan(revision);
    useChatPreviewStore.getState().setMaximized(refA, true);
    expect(useRightPanelStore.getState().getUserActionRevision(refA)).toBeGreaterThan(revision + 1);
  });

  it("validates persisted previews and drops unusable ones", () => {
    const migrated = migratePersistedChatPreviewState({
      byThreadKey: {
        "env-1:thread-a": {
          surface: {
            id: "file:src/app.ts",
            kind: "file",
            relativePath: "src/app.ts",
            revealLine: 1.5,
            revealRequestId: 7,
            tabMode: "bogus",
            folderTrail: "",
          },
          maximized: true,
        },
        "env-1:thread-b": {
          surface: {
            id: "file:src/kept.ts",
            kind: "file",
            relativePath: "src/kept.ts",
            revealLine: null,
            revealRequestId: 2,
            tabMode: "preview",
          },
          maximized: "yes",
        },
        "env-1:thread-c": { surface: null },
        "env-1:thread-d": { surface: { id: "weird", kind: "hologram" } },
        "env-1:thread-e": {
          surface: {
            id: "file:src/",
            kind: "file",
            relativePath: "src/",
            revealLine: null,
            revealRequestId: 0,
          },
        },
      },
    });
    expect(migrated.byThreadKey["env-1:thread-a"]).toEqual({
      surface: {
        id: "file:src/app.ts",
        kind: "file",
        relativePath: "src/app.ts",
        revealLine: 1,
        revealRequestId: 7,
      },
      maximized: true,
    });
    expect(migrated.byThreadKey["env-1:thread-b"]?.maximized).toBeUndefined();
    expect(migrated.byThreadKey["env-1:thread-c"]).toBeUndefined();
    expect(migrated.byThreadKey["env-1:thread-d"]).toBeUndefined();
    expect(migrated.byThreadKey["env-1:thread-e"]?.surface).toMatchObject({
      id: "file:src",
      relativePath: "src",
    });
  });

  it("restores migrated right-panel previews without replacing previews already open", () => {
    const store = useChatPreviewStore.getState();
    store.openFile(refA, "src/current.ts");
    store.restoreMigratedSurfaces({
      [scopedThreadKey(refA)]: { surface: surfaceFromFile("src/migrated.ts") },
      [scopedThreadKey(refB)]: { surface: surfaceFromFile("src/migrated.ts") },
    });
    expect(stateOf(refA).surface).toMatchObject({ relativePath: "src/current.ts" });
    expect(stateOf(refB).surface).toMatchObject({ relativePath: "src/migrated.ts" });
    // Later opens mint reveal requests that cannot collide with a restored one.
    const restored = stateOf(refB).surface;
    const restoredRequestId = restored?.kind === "file" ? restored.revealRequestId : 0;
    store.openFile(refB, "src/next.ts");
    const next = stateOf(refB).surface;
    expect(next?.kind === "file" ? next.revealRequestId : 0).toBeGreaterThan(restoredRequestId);
  });
});

function surfaceFromFile(relativePath: string): ChatPreviewFileSurface {
  return {
    id: `file:${relativePath}`,
    kind: "file",
    relativePath,
    revealLine: null,
    revealRequestId: 100,
  };
}
