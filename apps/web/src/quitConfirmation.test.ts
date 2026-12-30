import { type DesktopQuitResponse } from "@t3tools/contracts/ipc";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  answerQuitConfirmation,
  handleQuitRequest,
  isWorkingThreadShell,
  readQuitConfirmationState,
  startQuitConfirmation,
  subscribeQuitConfirmationHost,
} from "./quitConfirmation";

function makeBridge() {
  const responses: Array<DesktopQuitResponse> = [];
  const revealWindow = vi.fn(() => Promise.resolve());
  const bridge = {
    revealWindow,
    quitConfirmation: {
      onRequest: () => () => {},
      respond: (response: DesktopQuitResponse) => {
        responses.push(response);
        return Promise.resolve();
      },
    },
  };
  return { bridge, responses, revealWindow };
}

const unusedRegistry = {
  get: () => {
    throw new Error("Tests answer requests directly, never through the registry.");
  },
};

const working = (count: number) => () => count;

const cleanups: Array<() => void> = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
});

describe("quit confirmation", () => {
  it("counts threads that still need the app as working", () => {
    expect(isWorkingThreadShell({ status: "running" })).toBe(true);
    expect(isWorkingThreadShell({ status: "waiting" })).toBe(true);
    expect(isWorkingThreadShell({ status: "idle" })).toBe(false);
    expect(isWorkingThreadShell({ status: "completed" })).toBe(false);
  });

  it("lets the quit through at once when nothing local is working", () => {
    const { bridge, responses } = makeBridge();
    cleanups.push(startQuitConfirmation(unusedRegistry, bridge));
    cleanups.push(subscribeQuitConfirmationHost(() => {}));

    handleQuitRequest(working(0), "quit-1");

    expect(responses).toEqual([{ requestId: "quit-1", decision: "quit" }]);
    expect(readQuitConfirmationState()).toEqual({ status: "idle" });
  });

  it("lets the quit through when no dialog host can ask", () => {
    const { bridge, responses } = makeBridge();
    cleanups.push(startQuitConfirmation(unusedRegistry, bridge));

    handleQuitRequest(working(2), "quit-1");

    expect(responses).toEqual([{ requestId: "quit-1", decision: "quit" }]);
  });

  it("asks while agents work and relays the user's answer", () => {
    const { bridge, responses, revealWindow } = makeBridge();
    cleanups.push(startQuitConfirmation(unusedRegistry, bridge));
    cleanups.push(subscribeQuitConfirmationHost(() => {}));

    handleQuitRequest(working(2), "quit-1");
    expect(readQuitConfirmationState()).toEqual({ status: "confirming", requestId: "quit-1" });
    expect(revealWindow).toHaveBeenCalledOnce();

    answerQuitConfirmation("cancel");

    expect(responses).toEqual([
      { requestId: "quit-1", decision: "prompting" },
      { requestId: "quit-1", decision: "cancel" },
    ]);
    expect(readQuitConfirmationState()).toEqual({ status: "idle" });
  });

  it("cancels an open question when the last dialog host unmounts", async () => {
    const { bridge, responses } = makeBridge();
    cleanups.push(startQuitConfirmation(unusedRegistry, bridge));
    const unsubscribe = subscribeQuitConfirmationHost(() => {});

    handleQuitRequest(working(1), "quit-1");
    unsubscribe();
    await Promise.resolve();

    expect(responses.at(-1)).toEqual({ requestId: "quit-1", decision: "cancel" });
    expect(readQuitConfirmationState()).toEqual({ status: "idle" });
  });

  it("keeps the question open when its dialog host remounts", async () => {
    const { bridge, responses } = makeBridge();
    cleanups.push(startQuitConfirmation(unusedRegistry, bridge));
    const unsubscribe = subscribeQuitConfirmationHost(() => {});

    handleQuitRequest(working(1), "quit-1");
    unsubscribe();
    cleanups.push(subscribeQuitConfirmationHost(() => {}));
    await Promise.resolve();

    expect(responses).toEqual([{ requestId: "quit-1", decision: "prompting" }]);
    expect(readQuitConfirmationState()).toEqual({ status: "confirming", requestId: "quit-1" });
    answerQuitConfirmation("cancel");
  });
});
