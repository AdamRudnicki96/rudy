import { type DesktopQuitRequest } from "@t3tools/contracts/ipc";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { QuitConfirmationBroker, type QuitRequestSender } from "./DesktopQuitConfirmation.ts";

const TIMEOUT_MS = 1_000;

interface SentRequest {
  readonly request: DesktopQuitRequest;
  readonly onRendererGone: () => void;
  detached: boolean;
}

function makeSender(): { readonly send: QuitRequestSender; readonly sent: Array<SentRequest> } {
  const sent: Array<SentRequest> = [];
  return {
    sent,
    send: (request, onRendererGone) => {
      const entry: SentRequest = { request, onRendererGone, detached: false };
      sent.push(entry);
      return () => {
        entry.detached = true;
      };
    },
  };
}

function firstSent(sent: ReadonlyArray<SentRequest>): SentRequest {
  const entry = sent[0];
  if (entry === undefined) {
    throw new Error("Expected the broker to send a quit request.");
  }
  return entry;
}

describe("QuitConfirmationBroker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("quits at once when the window says nothing is running", async () => {
    const broker = new QuitConfirmationBroker({ responseTimeoutMs: TIMEOUT_MS });
    const { send, sent } = makeSender();

    const outcome = broker.confirm(send);
    const entry = firstSent(sent);
    broker.respond({ requestId: entry.request.requestId, decision: "quit" });

    await expect(outcome).resolves.toBe("quit");
    expect(entry.detached).toBe(true);
  });

  it("quits without asking when no window can answer", async () => {
    const broker = new QuitConfirmationBroker({ responseTimeoutMs: TIMEOUT_MS });

    await expect(broker.confirm(() => null)).resolves.toBe("quit");
  });

  it("quits when the window does not answer in time", async () => {
    const broker = new QuitConfirmationBroker({ responseTimeoutMs: TIMEOUT_MS });
    const { send } = makeSender();

    const outcome = broker.confirm(send);
    vi.advanceTimersByTime(TIMEOUT_MS);

    await expect(outcome).resolves.toBe("quit");
  });

  it("waits for the user once the window is prompting, however long they take", async () => {
    const broker = new QuitConfirmationBroker({ responseTimeoutMs: TIMEOUT_MS });
    const { send, sent } = makeSender();
    const settled = vi.fn();

    const outcome = broker.confirm(send);
    void outcome.then(settled);
    const { requestId } = firstSent(sent).request;
    broker.respond({ requestId, decision: "prompting" });
    vi.advanceTimersByTime(TIMEOUT_MS * 60);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();

    broker.respond({ requestId, decision: "cancel" });
    await expect(outcome).resolves.toBe("cancel");
  });

  it("shares one request between repeated quits and ignores stale answers", async () => {
    const broker = new QuitConfirmationBroker({ responseTimeoutMs: TIMEOUT_MS });
    const { send, sent } = makeSender();

    const first = broker.confirm(send);
    const second = broker.confirm(send);
    expect(sent).toHaveLength(1);
    const { requestId } = firstSent(sent).request;
    broker.respond({ requestId, decision: "prompting" });
    broker.respond({ requestId: "quit-stale", decision: "quit" });
    broker.respond({ requestId, decision: "cancel" });

    await expect(first).resolves.toBe("cancel");
    await expect(second).resolves.toBe("cancel");
  });

  it("cancels when the window goes away mid-dialog but quits when it dies before answering", async () => {
    const broker = new QuitConfirmationBroker({ responseTimeoutMs: TIMEOUT_MS });
    const { send, sent } = makeSender();

    const dialogClosed = broker.confirm(send);
    const prompting = firstSent(sent);
    broker.respond({ requestId: prompting.request.requestId, decision: "prompting" });
    prompting.onRendererGone();
    await expect(dialogClosed).resolves.toBe("cancel");

    const crashed = broker.confirm(send);
    const unanswered = sent[1];
    if (unanswered === undefined) {
      throw new Error("Expected a second quit request.");
    }
    unanswered.onRendererGone();
    await expect(crashed).resolves.toBe("quit");
  });
});
