// oxlint-disable effecttsgo/node-builtin-import -- Short-lived native helper with private stdio, no shell.
// oxlint-disable effecttsgo/global-timers -- Deadlines bound a native child/overlay; progress is receipt-driven.
import * as NodeChildProcess from "node:child_process";
import * as Schema from "effect/Schema";
import type { LinuxWindowMetadata } from "./LinuxSnapShot.ts";

const decodeEvent = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ event: Schema.Literal("ready"), animate: Schema.Boolean }),
      Schema.Struct({ event: Schema.Literals(["landed", "done"]) }),
    ]),
  ),
);

/** Ready is the compositor's receipt that the flash overlay is up. */
export async function startNativeCaptureFeedback(
  executable: string,
  directory: string,
  options: { bounds: LinuxWindowMetadata["bounds"]; pid: number; flash: boolean },
) {
  // The helpers can also fly the capture into Rudy; Rudy never asks them to animate.
  const child = NodeChildProcess.spawn(
    executable,
    ["feedback", directory, JSON.stringify({ ...options, animate: false })],
    {
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
  const ready = Promise.withResolvers<boolean>();
  const exited = Promise.withResolvers<void>();
  let closed = false;
  let closing = false;
  let buffer = "";
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    if (closing || closed) return;
    closing = true;
    ready.resolve(false);
    child.stdin.end('{"command":"close"}\n');
    killTimer = setTimeout(() => child.kill(), 1000);
    killTimer.unref();
  };
  const deadline = setTimeout(close, 10_000);
  deadline.unref();
  const readyDeadline = setTimeout(close, 2000);
  readyDeadline.unref();
  child.stdin.on("error", close);
  child.once("error", close);
  child.once("close", () => {
    closed = true;
    clearTimeout(deadline);
    clearTimeout(readyDeadline);
    if (killTimer) clearTimeout(killTimer);
    ready.resolve(false);
    exited.resolve();
  });
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    if (buffer.length > 4096) return close();
    let end: number;
    while ((end = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      try {
        const event = decodeEvent(line);
        switch (event.event) {
          case "ready":
            clearTimeout(readyDeadline);
            ready.resolve(true);
            break;
          case "landed":
            break;
          case "done":
            close();
            break;
        }
      } catch {
        close();
      }
    }
  });
  if (!(await ready.promise)) {
    close();
    await exited.promise;
    return undefined;
  }
  return {
    closed: exited.promise,
    async complete() {
      close();
      await exited.promise;
    },
    close,
  };
}
