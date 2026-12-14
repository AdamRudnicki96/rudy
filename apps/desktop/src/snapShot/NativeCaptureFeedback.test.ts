// oxlint-disable effecttsgo/node-builtin-import -- Isolated child-process streams; no desktop session is touched.
import * as NodeEvents from "node:events";
import * as NodeStream from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

const spawn = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ spawn }));
import { startNativeCaptureFeedback } from "./NativeCaptureFeedback.ts";

const options = {
  bounds: { x: -800, y: 0, width: 800, height: 600 },
  pid: 123,
  flash: true,
};
let child: NodeEvents.EventEmitter & {
  stdin: NodeStream.PassThrough;
  stdout: NodeStream.PassThrough;
  kill: ReturnType<typeof vi.fn>;
};
let commands: string[];
beforeEach(() => {
  vi.useFakeTimers();
  commands = [];
  child = Object.assign(new NodeEvents.EventEmitter(), {
    stdin: new NodeStream.PassThrough(),
    stdout: new NodeStream.PassThrough(),
    kill: vi.fn(),
  });
  child.stdin.on("data", (value: Buffer) => commands.push(value.toString()));
  spawn.mockReturnValue(child);
});
afterEach(() => {
  child.emit("close");
  vi.useRealTimers();
});
function event(value: unknown) {
  child.stdout.write(`${JSON.stringify(value)}\n`);
}

it("waits for compositor readiness, never asks for a flight, and waits for cleanup on acknowledgement", async () => {
  const starting = startNativeCaptureFeedback("/helper", "/private", options);
  let ready = false;
  void starting.then(() => {
    ready = true;
  });
  await Promise.resolve();
  expect(ready).toBe(false);
  expect(JSON.parse(spawn.mock.calls[0]?.[1][2])).toEqual({ ...options, animate: false });
  event({ event: "ready", animate: false });
  const feedback = (await starting)!;
  let completed = false;
  const complete = feedback.complete().then(() => {
    completed = true;
  });
  expect(commands.map((line) => JSON.parse(line))).toEqual([{ command: "close" }]);
  expect(completed).toBe(false);
  child.emit("close");
  await complete;
  expect(completed).toBe(true);
  expect(child.kill).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
