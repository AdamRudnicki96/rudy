import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { PreviewSessionSnapshot } from "@t3tools/contracts/preview";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as previewRuntime from "./browser/previewRuntime";
import { useChatLeftPanelStore } from "./chatLeftPanelStore";
import { selectThreadChatPreviewState, useChatPreviewStore } from "./chatPreviewStore";
import { type ClosedViewEntry, useClosedViewStore } from "./closedViewStore";
import { __setClientSettingsForTests } from "./hooks/useSettings";
import { readThreadPreviewState, resetPreviewStateForTests } from "./previewStateStore";
import { planNextReopen, type ReopenOwnerState, reopenClosedView } from "./reopenClosedView";
import {
  selectThreadRightPanelState,
  showPanelOnPage,
  useRightPanelStore,
} from "./rightPanelStore";

const threadRef = {
  environmentId: "local" as ScopedThreadRef["environmentId"],
  threadId: "thread-1" as ScopedThreadRef["threadId"],
};
const snapshot: PreviewSessionSnapshot = {
  threadId: threadRef.threadId,
  tabId: "old-tab",
  navStatus: { _tag: "Success", url: "https://example.com", title: "Example" },
  canGoBack: false,
  canGoForward: false,
  viewport: { _tag: "freeform", width: 1200, height: 800 },
  profileId: "work",
  zoomFactor: 1.5,
  colorScheme: "dark",
  updatedAt: "2026-09-22T12:00:00.000Z",
};

beforeEach(() => {
  __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
  resetPreviewStateForTests();
  useClosedViewStore.setState({ entries: [] });
  useRightPanelStore.setState({ byThreadKey: {}, userActionRevisionByThreadKey: {} });
  useChatLeftPanelStore.setState({ byThreadKey: {} });
  useChatPreviewStore.setState({ byThreadKey: {}, userActionRevisionByThreadKey: {} });
});

describe("reopenClosedView", () => {
  it("restores the captured file preview", async () => {
    const previews = useChatPreviewStore.getState();
    previews.openFile(threadRef, "src/app.ts", 18);
    const expected = {
      kind: "file",
      id: "file:src/app.ts",
      relativePath: "src/app.ts",
      revealLine: 18,
      revealRequestId: expect.any(Number),
    };
    expect(
      selectThreadChatPreviewState(useChatPreviewStore.getState().byThreadKey, threadRef).surface,
    ).toEqual(expected);
    previews.close(threadRef);
    expect(
      selectThreadChatPreviewState(useChatPreviewStore.getState().byThreadKey, threadRef).surface,
    ).toBeNull();
    const entries = useClosedViewStore.getState().entries;
    expect(entries).toEqual([
      { id: expect.any(String), kind: "panel-tab", threadRef, surface: expected },
    ]);
    const openPreview = vi.fn();
    const reopened = await reopenClosedView(entries[0]!, {
      openPreview,
      workspaceAvailable: true,
    });
    expect(reopened).toBe(true);
    const state = selectThreadChatPreviewState(
      useChatPreviewStore.getState().byThreadKey,
      threadRef,
    );
    expect(state.surface).toEqual(expected);
    expect(openPreview).not.toHaveBeenCalled();
  });

  it("leaves going to the reopened view's thread to its caller, also from a workflow run", async () => {
    let shown = 0;
    using _page = {
      [Symbol.dispose]: showPanelOnPage(threadRef, () => (shown += 1)),
    };
    const reopen = (view: Parameters<typeof reopenClosedView>[0]) =>
      reopenClosedView(view, {
        openPreview: vi.fn(async () => AsyncResult.success({ ...snapshot, tabId: "new-tab" })),
        workspaceAvailable: true,
      });
    await reopen({ kind: "panel-tab", threadRef, surface: { id: "diff", kind: "diff" } });
    await reopen({ kind: "browser", threadRef, snapshot });
    expect(
      selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef).surfaces,
    ).toHaveLength(2);
    expect(shown).toBe(0);
  });

  it("recreates a server browser tab with its saved URL, viewport, profile, zoom and appearance, then selects its new ID", async () => {
    using _runtime = vi.spyOn(previewRuntime, "previewRuntimeFor").mockReturnValue("server");
    const openPreview = vi.fn(async () => AsyncResult.success({ ...snapshot, tabId: "new-tab" }));
    const result = await reopenClosedView(
      { kind: "browser", threadRef, snapshot },
      { openPreview, workspaceAvailable: false },
    );
    expect(result).toBe(true);
    expect(openPreview).toHaveBeenCalledWith({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        url: "https://example.com",
        viewport: snapshot.viewport,
        profileId: "work",
        runtime: "server",
        zoomFactor: 1.5,
        colorScheme: "dark",
      },
    });
    expect(readThreadPreviewState(threadRef).snapshot?.tabId).toBe("new-tab");
    expect(
      selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef)
        .activeSurfaceId,
    ).toBe("browser:new-tab");
  });
});

describe("planNextReopen", () => {
  const entries: ClosedViewEntry[] = [
    { id: "a", kind: "panel-tab", threadRef, surface: { kind: "diff", id: "diff" } },
    { id: "b", kind: "panel-tab", threadRef, surface: { kind: "files", id: "files" } },
  ];
  const known: ReopenOwnerState = {
    environmentKnown: true,
    catalogReady: true,
    ownerExists: true,
    sideChatExists: true,
    shellLive: true,
    panel: { isOpen: false, activeSurfaceId: null, surfaces: [] },
  };
  const openDiff: ReopenOwnerState = {
    ...known,
    leftPanelOpen: true,
    leftPanelView: "diff",
    previewSurfaceId: "diff",
  };

  it.each([
    ["restores the newest entry", [known, known], [], "a"],
    ["drops a tab that is already open", [openDiff, known], ["a"], "b"],
  ] as const)("%s", (_name, owners, dropped, restored) => {
    const plan = planNextReopen(
      entries.slice(0, owners.length),
      (e) => owners[entries.indexOf(e)]!,
    );
    expect(plan.drop.map((e) => e.id)).toEqual(dropped);
    expect(plan.restore?.id ?? null).toBe(restored);
  });
});
