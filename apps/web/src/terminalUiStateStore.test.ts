import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { ThreadId } from "@t3tools/contracts";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { selectThreadTerminalUiState, useTerminalUiStateStore } from "./terminalUiStateStore";
import { DEFAULT_THREAD_TERMINAL_ID } from "./types";

const THREAD_ID = ThreadId.make("thread-1");
const THREAD_REF = scopeThreadRef("environment-a" as never, THREAD_ID);
const layout = () =>
  selectThreadTerminalUiState(
    useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
    THREAD_REF,
  );

describe("terminalUiStateStore actions", () => {
  beforeEach(() => {
    useTerminalUiStateStore.persist.clearStorage();
    useTerminalUiStateStore.setState({
      terminalUiStateByThreadKey: {},
      terminalLabelsByThreadKey: {},
      serverObservationsByThreadKey: {},
      suppressedTerminalIdsByThreadKey: {},
    });
  });

  it("resets to default and clears persisted entry when closing the last terminal", () => {
    const store = useTerminalUiStateStore.getState();
    store.newTerminal(THREAD_REF, "terminal-only");
    store.closeTerminal(THREAD_REF, "terminal-only");

    expect(
      useTerminalUiStateStore.getState().terminalUiStateByThreadKey[scopedThreadKey(THREAD_REF)],
    ).toBeUndefined();
    expect(
      selectThreadTerminalUiState(
        useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
        THREAD_REF,
      ).terminalIds,
    ).toEqual([]);
  });

  it("keeps a valid active terminal after closing an active split terminal", () => {
    const store = useTerminalUiStateStore.getState();
    store.splitTerminal(THREAD_REF, "terminal-2");
    store.splitTerminal(THREAD_REF, "terminal-3");
    store.closeTerminal(THREAD_REF, "terminal-3");

    const terminalUiState = selectThreadTerminalUiState(
      useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
      THREAD_REF,
    );
    expect(terminalUiState.activeTerminalId).toBe("terminal-2");
    expect(terminalUiState.terminalIds).toEqual(["terminal-2"]);
    expect(terminalUiState.terminalGroups).toEqual([
      { id: "group-terminal-2", terminalIds: ["terminal-2"] },
    ]);
  });

  it("should keep independent tabs in each split when switching and closing terminals", () => {
    const store = useTerminalUiStateStore.getState();
    store.setTerminalOpen(THREAD_REF, true);
    store.splitTerminal(THREAD_REF, "term-2");
    store.newTerminal(THREAD_REF, "term-3", DEFAULT_THREAD_TERMINAL_ID);
    store.newTerminal(THREAD_REF, "term-4", "term-2");

    expect(layout().terminalGroups).toEqual([
      {
        id: `group-${DEFAULT_THREAD_TERMINAL_ID}`,
        terminalIds: [DEFAULT_THREAD_TERMINAL_ID, "term-3", "term-2", "term-4"],
        panes: [
          {
            id: `pane-${DEFAULT_THREAD_TERMINAL_ID}`,
            terminalIds: [DEFAULT_THREAD_TERMINAL_ID, "term-3"],
            activeTerminalId: "term-3",
          },
          {
            id: "pane-term-2",
            terminalIds: ["term-2", "term-4"],
            activeTerminalId: "term-4",
          },
        ],
      },
    ]);

    store.setActiveTerminal(THREAD_REF, DEFAULT_THREAD_TERMINAL_ID);
    expect(layout().terminalGroups[0]?.panes).toMatchObject([
      { activeTerminalId: DEFAULT_THREAD_TERMINAL_ID },
      { activeTerminalId: "term-4" },
    ]);

    store.closeTerminal(THREAD_REF, "term-3");
    expect(layout().terminalGroups[0]?.panes).toMatchObject([
      { terminalIds: [DEFAULT_THREAD_TERMINAL_ID] },
      { terminalIds: ["term-2", "term-4"], activeTerminalId: "term-4" },
    ]);
    expect(layout().terminalIds).toEqual([DEFAULT_THREAD_TERMINAL_ID, "term-2", "term-4"]);
  });

  it("moves tabs within and between splits without closing their sessions", () => {
    const store = useTerminalUiStateStore.getState();
    store.setTerminalOpen(THREAD_REF, true);
    store.splitTerminal(THREAD_REF, "term-2");
    store.newTerminal(THREAD_REF, "term-3", DEFAULT_THREAD_TERMINAL_ID);
    store.renameTerminal(THREAD_REF, "term-2", "Server");
    const defaultPaneId = `pane-${DEFAULT_THREAD_TERMINAL_ID}`;

    store.moveTerminal(THREAD_REF, "term-3", defaultPaneId, 0);
    expect(layout().terminalGroups[0]?.panes).toEqual([
      {
        id: defaultPaneId,
        terminalIds: ["term-3", DEFAULT_THREAD_TERMINAL_ID],
        activeTerminalId: "term-3",
      },
      { id: "pane-term-2", terminalIds: ["term-2"], activeTerminalId: "term-2" },
    ]);

    store.moveTerminal(THREAD_REF, "term-2", defaultPaneId, 1);
    expect(layout()).toMatchObject({
      terminalIds: [DEFAULT_THREAD_TERMINAL_ID, "term-2", "term-3"],
      activeTerminalId: "term-2",
      terminalGroups: [
        {
          terminalIds: ["term-3", "term-2", DEFAULT_THREAD_TERMINAL_ID],
          panes: [
            {
              id: defaultPaneId,
              terminalIds: ["term-3", "term-2", DEFAULT_THREAD_TERMINAL_ID],
              activeTerminalId: "term-2",
            },
          ],
        },
      ],
    });
    const state = useTerminalUiStateStore.getState();
    expect(state.suppressedTerminalIdsByThreadKey).toEqual({});
    expect(state.terminalLabelsByThreadKey[scopedThreadKey(THREAD_REF)]).toEqual({
      "term-2": "Server",
    });
  });

  it("should persist custom terminal names and remove them when the terminal closes", () => {
    const store = useTerminalUiStateStore.getState();
    store.setTerminalOpen(THREAD_REF, true);
    store.renameTerminal(THREAD_REF, DEFAULT_THREAD_TERMINAL_ID, "  Production logs  ");

    const threadKey = scopedThreadKey(THREAD_REF);
    expect(
      useTerminalUiStateStore.getState().terminalLabelsByThreadKey[threadKey]?.[
        DEFAULT_THREAD_TERMINAL_ID
      ],
    ).toBe("Production logs");

    store.closeTerminal(THREAD_REF, DEFAULT_THREAD_TERMINAL_ID);
    expect(
      useTerminalUiStateStore.getState().terminalLabelsByThreadKey[threadKey]?.[
        DEFAULT_THREAD_TERMINAL_ID
      ],
    ).toBeUndefined();
  });

  it("does not import a closed panel terminal from stale metadata", () => {
    const store = useTerminalUiStateStore.getState();
    store.newTerminal(THREAD_REF, "term-2");
    store.closeTerminal(THREAD_REF, "term-1");

    store.reconcileTerminalIds(THREAD_REF, ["term-1", "term-2"]);

    expect(
      selectThreadTerminalUiState(
        useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
        THREAD_REF,
      ).terminalIds,
    ).toEqual(["term-2"]);

    store.newTerminal(THREAD_REF, "term-1");
    expect(
      selectThreadTerminalUiState(
        useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
        THREAD_REF,
      ).terminalIds,
    ).toEqual(["term-2", "term-1"]);
  });

  it("drops terminals the server stops reporting but keeps ones it has not reported yet", () => {
    const store = useTerminalUiStateStore.getState();
    store.setTerminalOpen(THREAD_REF, true);
    store.newTerminal(THREAD_REF, "term-2");
    store.newTerminal(THREAD_REF, "term-3");
    const terminalIds = () =>
      selectThreadTerminalUiState(
        useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
        THREAD_REF,
      ).terminalIds;

    store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID, "term-2"]);
    expect(terminalIds()).toEqual([DEFAULT_THREAD_TERMINAL_ID, "term-2", "term-3"]);

    store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID]);
    expect(terminalIds()).toEqual([DEFAULT_THREAD_TERMINAL_ID, "term-3"]);
  });

  it("preserves a vertical split while the terminals reattach to a restarted server", () => {
    const store = useTerminalUiStateStore.getState();
    const firstSnapshot = "manager-1";
    const restartSnapshot = "manager-2";
    store.setTerminalOpen(THREAD_REF, true);
    store.splitTerminalVertical(THREAD_REF, "split");
    const beforeRestart = layout();

    store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID, "split"], firstSnapshot);
    store.reconcileTerminalIds(THREAD_REF, [], restartSnapshot);
    expect(layout()).toEqual(beforeRestart);

    store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID], restartSnapshot);
    store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID, "split"], restartSnapshot);
    expect(layout()).toEqual(beforeRestart);

    store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID], restartSnapshot);
    expect(layout().terminalIds).toEqual([DEFAULT_THREAD_TERMINAL_ID]);
  });

  it.each([["unmounts right after the close", false]])(
    "keeps a reopened terminal when the drawer %s",
    (_case, staleReconcile) => {
      const store = useTerminalUiStateStore.getState();
      store.setTerminalOpen(THREAD_REF, true);
      store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID], "manager-1");
      store.closeTerminal(THREAD_REF, DEFAULT_THREAD_TERMINAL_ID);
      if (staleReconcile) {
        store.reconcileTerminalIds(THREAD_REF, [DEFAULT_THREAD_TERMINAL_ID], "manager-1");
      }
      // The drawer is gone now, so nothing reconciles the server dropping the terminal.
      store.ensureTerminal(THREAD_REF, DEFAULT_THREAD_TERMINAL_ID, { open: true });
      store.reconcileTerminalIds(THREAD_REF, [], "manager-1");

      expect(layout().terminalOpen).toBe(true);
      expect(layout().terminalIds).toEqual([DEFAULT_THREAD_TERMINAL_ID]);
    },
  );
});
