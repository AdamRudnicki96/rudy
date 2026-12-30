import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "@effect/vitest";
import * as Option from "effect/Option";
import { mSource } from "gt-i18n";
import type { M } from "gt-i18n";

import {
  BearerConnectionProfile,
  type ConnectionCatalogEntry,
  type ConnectionRoute,
} from "./catalog.ts";
import { pullRequestRoutingConnectionKey } from "./pullRequestRoutingPermissions.ts";
import { BearerConnectionTarget, SshConnectionTarget } from "./model.ts";
import {
  canEditRouteAddress,
  connectionRouteId,
  connectionRouteLabelText,
  credentialConnectionId,
  insertRoute,
  entryWithRoutes,
  mergeLearnedRoutes,
  isDirectUploadConnection,
  routeKeepsItsHost,
  routesAfterRemoving,
  sendsTokenInClear,
  upsertRoute,
  usableRoutes,
} from "./routes.ts";

const ENVIRONMENT_ID = EnvironmentId.make("environment-1");

function direct(id: string, httpBaseUrl: string): ConnectionRoute {
  return {
    target: new BearerConnectionTarget({
      environmentId: ENVIRONMENT_ID,
      label: "Desk",
      connectionId: id,
    }),
    profile: Option.some(
      new BearerConnectionProfile({
        connectionId: id,
        environmentId: ENVIRONMENT_ID,
        label: "Desk",
        httpBaseUrl,
        wsBaseUrl: httpBaseUrl.replace(/^http/, "ws"),
      }),
    ),
  };
}

const SSH: ConnectionRoute = {
  target: new SshConnectionTarget({
    environmentId: ENVIRONMENT_ID,
    label: "Desk",
    connectionId: "ssh",
  }),
  profile: Option.none(),
};
const LAN = direct("lan", "http://192.168.1.10:3773/");
const TAILNET = direct("tailnet", "https://desk.tail1234.ts.net/");
const PUBLIC = direct("public", "https://desk.example.com/");

function learned(id: string, httpBaseUrl: string): ConnectionRoute {
  const route = direct(id, httpBaseUrl);
  const profile = Option.getOrThrow(route.profile) as BearerConnectionProfile;
  return {
    target: route.target,
    profile: Option.some(new BearerConnectionProfile({ ...profile, learned: true })),
  };
}

describe("connection routes", () => {
  it("knows which addresses reach the same machine on every network", () => {
    const tailnetIp = direct("ts-ip", "http://100.101.102.103:3773/");
    const profile = Option.getOrThrow(tailnetIp.profile) as BearerConnectionProfile;
    const marked = {
      target: tailnetIp.target,
      profile: Option.some(new BearerConnectionProfile({ ...profile, network: "tailscale" })),
    };
    expect(routeKeepsItsHost(PUBLIC)).toBe(true);
    expect(routeKeepsItsHost(direct("ts-tls", "https://desk.tail1234.ts.net/"))).toBe(true);
    expect(routeKeepsItsHost(direct("lo", "http://127.0.0.1:3773/"))).toBe(true);
    // With Tailscale down, a plain http tailnet address can reach another host:
    // carrier networks use 100.64.0.0/10 too, and nothing proves who answers.
    expect(routeKeepsItsHost(direct("ts", "http://desk.tail1234.ts.net:3773/"))).toBe(false);
    expect(routeKeepsItsHost(marked)).toBe(false);
    expect(routeKeepsItsHost(tailnetIp)).toBe(false);
    expect(routeKeepsItsHost(LAN)).toBe(false);
    expect(routeKeepsItsHost(direct("http", "http://desk.example.com/"))).toBe(false);
    expect(routeKeepsItsHost(SSH)).toBe(false);
  });

  it("takes large uploads on direct loopback, LAN and Tailscale routes", () => {
    const connection = (route: ConnectionRoute, httpBaseUrl: string) => ({
      target: route.target,
      httpBaseUrl,
    });
    const direct = (httpBaseUrl: string) => isDirectUploadConnection(connection(LAN, httpBaseUrl));
    expect(direct("http://127.0.0.1:3773/")).toBe(true);
    expect(direct("https://desk.tail1234.ts.net/")).toBe(true);
    expect(direct("http://100.101.102.103:3773/")).toBe(true);
    expect(direct("http://192.168.1.10:3773/")).toBe(true);
    expect(direct("http://desk:3773/")).toBe(true);
    expect(direct("https://desk.example.com/")).toBe(false);
    expect(isDirectUploadConnection(connection(LAN, "https://desk.example.com/"), true)).toBe(true);
    expect(isDirectUploadConnection(connection(SSH, "http://127.0.0.1:3773/"), true)).toBe(false);
    expect(isDirectUploadConnection(null)).toBe(false);
  });

  it("translates the Tailscale HTTPS label", () => {
    const resolve: M = (encodedMsg, options) => {
      const english = mSource(encodedMsg, options);
      return `[${english}]` as typeof english;
    };
    expect(connectionRouteLabelText(TAILNET, resolve)).toBe("[Tailscale HTTPS]");
    expect(
      connectionRouteLabelText(direct("ts", "http://desk.tail1234.ts.net:3773/"), resolve),
    ).toBe("Tailscale");
  });

  it("lets only the typed address be edited, also when it is the first route", () => {
    const entry = entryWithRoutes({ ...LAN, enabled: true } as ConnectionCatalogEntry, [
      LAN,
      learned("tailnet", "https://desk.tail1234.ts.net/"),
    ]);
    expect(canEditRouteAddress(entry, "lan")).toBe(true);
    expect(canEditRouteAddress(entry, "tailnet")).toBe(false);
  });

  it("places a new route after faster kinds and ahead of SSH", () => {
    expect(insertRoute([SSH], LAN)).toEqual([LAN, SSH]);
    expect(insertRoute([LAN, SSH], TAILNET)).toEqual([LAN, TAILNET, SSH]);
    expect(insertRoute([TAILNET], LAN)).toEqual([LAN, TAILNET]);
    expect(insertRoute([LAN, TAILNET], SSH)).toEqual([LAN, TAILNET, SSH]);
    const nas = direct("nas", "http://nas.lan:3773/");
    expect(insertRoute([TAILNET], nas)).toEqual([nas, TAILNET]);
  });

  it("puts a newly paired route ahead of saved routes of the same kind", () => {
    const pasted = direct("lan-2", "http://192.168.1.11:3773/");
    expect(upsertRoute([LAN, TAILNET], pasted)).toEqual([pasted, LAN, TAILNET]);
  });
});

describe("learned routes", () => {
  const lanEntry: ConnectionCatalogEntry = {
    target: LAN.target,
    profile: LAN.profile,
    alternateRoutes: [SSH],
    enabled: true,
  };
  const reportedLan = { httpBaseUrl: "http://192.168.1.10:3773/" };
  const ids = (routes: ReadonlyArray<ConnectionRoute> | null) =>
    routes?.map((route) => connectionRouteId(route.target)) ?? null;
  const learnOverLan = (
    entry: ConnectionCatalogEntry,
    reported: ReadonlyArray<{ readonly httpBaseUrl: string }>,
  ) => mergeLearnedRoutes({ entry, activeRoute: LAN, reported, allowInsecure: true }) ?? [];

  it("learns another LAN address over a route paired over plain HTTP, borrowing its token", () => {
    const routes = learnOverLan(lanEntry, [{ httpBaseUrl: "http://10.0.0.42:3773/" }]);
    expect(ids(routes)).toEqual([
      "lan",
      `learned:${ENVIRONMENT_ID}:http://10.0.0.42:3773@lan`,
      "ssh",
    ]);
    const learnedRoute = routes[1];
    if (learnedRoute === undefined) {
      throw new Error("Expected a learned route.");
    }
    expect(Option.getOrThrow(learnedRoute.profile)).toMatchObject({
      learned: true,
      wsBaseUrl: "ws://10.0.0.42:3773/",
    });
    expect(credentialConnectionId(connectionRouteId(learnedRoute.target))).toBe("lan");
  });

  it("replaces a learned address when the server reports a new one", () => {
    const first = learnOverLan(lanEntry, [reportedLan, { httpBaseUrl: "http://10.0.0.5:3773/" }]);
    const moved = learnOverLan(entryWithRoutes(lanEntry, first), [
      reportedLan,
      { httpBaseUrl: "http://10.0.0.42:3773/" },
    ]);
    expect(ids(moved)).toEqual([
      "lan",
      `learned:${ENVIRONMENT_ID}:http://10.0.0.42:3773@lan`,
      "ssh",
    ]);
  });

  it("leaves user routes alone and does not learn an address already saved, or any over SSH", () => {
    const merge = (activeRoute: ConnectionRoute, reported: ReadonlyArray<string>) =>
      mergeLearnedRoutes({
        entry: lanEntry,
        activeRoute,
        reported: reported.map((httpBaseUrl) => ({ httpBaseUrl })),
        allowInsecure: true,
      });
    expect(merge(LAN, ["http://192.168.1.10:3773"])).toBeNull();
    expect(merge(LAN, [])).toBeNull();
    expect(merge(SSH, ["https://desk.tail1234.ts.net/"])).toBeNull();
  });

  it("keeps a token paired over HTTPS off plain HTTP addresses outside the tailnet", () => {
    const entry = entryWithRoutes(lanEntry, [PUBLIC, SSH]);
    const routes = mergeLearnedRoutes({
      entry,
      activeRoute: PUBLIC,
      reported: [
        { kind: "lan", httpBaseUrl: "http://192.168.1.10:3773/" },
        { kind: "tailnet", httpBaseUrl: "http://100.101.102.103:3773/" },
        { kind: "tailnet", httpBaseUrl: "https://desk.tail1234.ts.net/" },
      ],
      allowInsecure: true,
    });
    expect(ids(routes)).toEqual([
      `learned:${ENVIRONMENT_ID}:http://100.101.102.103:3773@public`,
      `learned:${ENVIRONMENT_ID}:https://desk.tail1234.ts.net@public`,
      "public",
      "ssh",
    ]);
  });

  it("drops a stale plain HTTP route borrowing an HTTPS-paired token", () => {
    const lanOrigin = "http://10.0.0.42:3773";
    const stale = learned(`learned:${ENVIRONMENT_ID}:${lanOrigin}@public`, `${lanOrigin}/`);
    const entry = entryWithRoutes(lanEntry, [stale, PUBLIC, SSH]);
    expect(sendsTokenInClear([stale, PUBLIC, SSH], stale)).toBe(true);
    expect(ids(usableRoutes(entry))).toEqual(["public", "ssh"]);
    const routes = mergeLearnedRoutes({
      entry,
      activeRoute: PUBLIC,
      reported: [{ kind: "lan", httpBaseUrl: `${lanOrigin}/` }],
      allowInsecure: true,
    });
    expect(ids(routes)).toEqual(["public", "ssh"]);
  });

  it("skips plain HTTP from an HTTPS page and never learns loopback", () => {
    const merge = (allowInsecure: boolean, httpBaseUrl: string) =>
      mergeLearnedRoutes({
        entry: lanEntry,
        activeRoute: LAN,
        reported: [{ httpBaseUrl }],
        allowInsecure,
      });
    expect(merge(false, "http://10.0.0.42:3773/")).toBeNull();
    expect(merge(true, "http://127.0.0.1:3773/")).toBeNull();
  });

  it("removes learned routes along with the route whose credential they borrow", () => {
    const routes = learnOverLan(lanEntry, [{ httpBaseUrl: "https://desk.tail1234.ts.net/" }]);
    expect(ids(routesAfterRemoving(routes, "lan"))).toEqual(["ssh"]);
    expect(ids(routesAfterRemoving(routes, "ssh"))).toHaveLength(2);
  });

  it("keeps pull request routing trust when a route is learned", () => {
    const routes = learnOverLan(lanEntry, [{ httpBaseUrl: "http://10.0.0.42:3773/" }]);
    expect(routes).toHaveLength(3);
    expect(pullRequestRoutingConnectionKey(entryWithRoutes(lanEntry, routes))).toBe(
      pullRequestRoutingConnectionKey(lanEntry),
    );
  });

  it("keeps borrowing the paired token when learning over a learned route", () => {
    const first = learnOverLan(lanEntry, [{ httpBaseUrl: "http://10.0.0.42:3773/" }]);
    const active = first[1];
    if (active === undefined) {
      throw new Error("Expected a learned route.");
    }
    const next = mergeLearnedRoutes({
      entry: entryWithRoutes(lanEntry, first),
      activeRoute: active,
      reported: [
        { httpBaseUrl: "http://10.0.0.42:3773/" },
        { httpBaseUrl: "https://desk.tail1234.ts.net/" },
      ],
      allowInsecure: true,
    });
    expect(ids(next)).toEqual([
      "lan",
      `learned:${ENVIRONMENT_ID}:http://10.0.0.42:3773@lan`,
      `learned:${ENVIRONMENT_ID}:https://desk.tail1234.ts.net@lan`,
      "ssh",
    ]);
  });
});
