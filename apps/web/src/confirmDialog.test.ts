import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  completeConfirmDialogClose,
  readConfirmDialogState,
  requestConfirmDialog,
  resetConfirmDialogForTests,
  respondToConfirmDialog,
  subscribeConfirmDialogHost,
} from "./confirmDialog";

const mountHost = () => subscribeConfirmDialogHost(() => {});

function requireConfirmation(confirmation: Promise<boolean> | undefined): Promise<boolean> {
  if (!confirmation) {
    throw new Error("Expected a registered confirmation host.");
  }
  return confirmation;
}

describe("confirm dialog coordinator", () => {
  beforeEach(() => {
    resetConfirmDialogForTests();
  });

  it("serializes concurrent confirmations", async () => {
    const unregister = mountHost();
    const first = requireConfirmation(
      requestConfirmDialog("Delete the project?", { initialFocus: "confirm" }),
    );
    const second = requireConfirmation(requestConfirmDialog("Delete the worktree too?"));

    respondToConfirmDialog(false);
    await expect(first).resolves.toBe(false);
    expect(readConfirmDialogState()).toMatchObject({
      status: "closing",
      request: { message: "Delete the project?", variant: "default", initialFocus: "confirm" },
    });

    completeConfirmDialogClose();
    expect(readConfirmDialogState()).toMatchObject({
      status: "confirming",
      request: { message: "Delete the worktree too?", variant: "default" },
    });

    respondToConfirmDialog(true);
    await expect(second).resolves.toBe(true);
    completeConfirmDialogClose();
    expect(readConfirmDialogState()).toEqual({ status: "idle" });
    unregister();
  });

  it("applies don't ask again only when the user confirms", async () => {
    const unregister = mountHost();
    let skipped = 0;
    const onDontAskAgain = () => {
      skipped += 1;
    };

    const cancelled = requireConfirmation(requestConfirmDialog("Close?", { onDontAskAgain }));
    respondToConfirmDialog(false, true);
    await expect(cancelled).resolves.toBe(false);
    completeConfirmDialogClose();
    expect(skipped).toBe(0);

    const confirmed = requireConfirmation(requestConfirmDialog("Close?", { onDontAskAgain }));
    respondToConfirmDialog(true, true);
    await expect(confirmed).resolves.toBe(true);
    completeConfirmDialogClose();
    expect(skipped).toBe(1);
    unregister();
  });
});
