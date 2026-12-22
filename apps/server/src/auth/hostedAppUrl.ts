import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

const invalidHostedAppUrl = new Config.ConfigError(
  new Schema.SchemaError(
    new SchemaIssue.InvalidValue({
      message: "Hosted app URL must be an absolute HTTPS origin (or HTTP loopback origin).",
    }),
  ),
);

/** The hosted web app that thread links given to outside MCP clients open in. */
export const hostedAppUrlConfig = Config.NonEmptyString("T3CODE_HOSTED_APP_URL").pipe(
  Config.withDefault(DEFAULT_HOSTED_APP_URL),
  Config.mapEffect((value) => {
    const url = URL.parse(value.trim());
    const isAllowedOrigin =
      url !== null &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === "";
    return isAllowedOrigin ? Effect.succeed(url.origin) : Effect.fail(invalidHostedAppUrl);
  }),
);
