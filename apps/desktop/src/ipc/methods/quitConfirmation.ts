import { DesktopQuitResponse } from "@t3tools/contracts/ipc";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopQuitConfirmation from "../../app/DesktopQuitConfirmation.ts";
import * as IpcChannels from "../channels.ts";
import * as DesktopIpc from "../DesktopIpc.ts";

export const respond = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.QUIT_RESPONSE_CHANNEL,
  payload: DesktopQuitResponse,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.quitConfirmation.respond")(function* (response) {
    const quitConfirmation = yield* DesktopQuitConfirmation.DesktopQuitConfirmation;
    yield* quitConfirmation.respond(response);
  }),
});
