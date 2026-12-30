import { EnvironmentId, type ClientConnectionMethod } from "@t3tools/contracts/baseSchemas";
import { expect } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";

import type * as RemoteEnvironmentAuthorization from "../../src/authorization/service.ts";
import * as DpopSigner from "../../src/authorization/dpopSigner.ts";
import { DpopConnectionCredential } from "../../src/connection/catalog.ts";
import type {
  ConnectionAttemptError,
  ConnectionBlockedError,
  ConnectionTransientError,
} from "../../src/connection/model.ts";
import { fetchEnvironmentSessionState } from "../../src/state/session.ts";
import type { FakeHost } from "../FakeHost.ts";
import { doStep, expectStep } from "./Actors.ts";
import { createStoryStore, type ClientStoryState, type HostRef, type StoryStep } from "./Runner.ts";

interface CountSnapshot {
  readonly descriptorFetches: number;
  readonly wsTicketFetches: number;
  readonly tokenExchanges: number;
  readonly hostHttpRequests: number;
  readonly sockets: number;
}

interface FailureExpectation {
  readonly tag?: ConnectionAttemptError["_tag"];
  readonly reason?: ConnectionBlockedError["reason"] | ConnectionTransientError["reason"];
  readonly failureCause?: string;
  readonly traceId?: string;
}

type AuthorizeOptions = (
  | {
      readonly mode: "bearer";
      readonly bearerToken?: string;
      readonly connectionMethod?: ClientConnectionMethod;
    }
  | {
      readonly mode: "direct-dpop";
      readonly connectionId?: string;
      readonly expectHttpAuthTag?: "Dpop" | "Bearer";
      readonly expectRenewedFrom?: string;
    }
) & { readonly expectFailure?: FailureExpectation };

const authStore = createStoryStore(() => ({
  attempts: new Map<string, Array<Fiber.Fiber<Exit.Exit<unknown, ConnectionAttemptError>>>>(),
  savedTokens: new Map<string, string>(),
  countBaselines: new Map<string, CountSnapshot>(),
}));

const defaultConnectionId = (ref: HostRef): string =>
  `bearer:${ref.environmentId}:${new URL(ref.options.httpBaseUrl).origin}`;

const takeCountSnapshot = (state: ClientStoryState, ref: HostRef): CountSnapshot => {
  const host = state.host(ref);
  const byPath = (path: string) => host.httpRequests.filter((r) => r.pathname === path).length;
  return {
    descriptorFetches: byPath("/.well-known/t3/environment"),
    wsTicketFetches: byPath("/api/auth/websocket-ticket/rpc"),
    tokenExchanges: byPath("/oauth/token"),
    hostHttpRequests: host.httpRequests.length,
    sockets: host.sockets.length,
  };
};

const assertFailureExit = (
  exit: Exit.Exit<unknown, ConnectionAttemptError>,
  expected?: FailureExpectation,
): void => {
  expect(Exit.isFailure(exit)).toBe(true);
  if (!Exit.isFailure(exit) || expected === undefined) return;
  const reason = exit.cause.reasons[0];
  expect(reason?._tag).toBe("Fail");
  if (reason?._tag !== "Fail") return;
  const { tag, ...rest } = expected;
  const match: Record<string, unknown> = { ...rest };
  if (tag !== undefined) match._tag = tag;
  if (Object.keys(match).length > 0) expect(reason.error).toMatchObject(match);
};

const assertDirectDpopRenewed = (
  state: ClientStoryState,
  connectionId: string,
  previousToken: string,
): void => {
  const cred = state.storage.credentials.get(connectionId);
  expect(cred?._tag).toBe("DpopConnectionCredential");
  if (cred?._tag === "DpopConnectionCredential") expect(cred.accessToken).not.toBe(previousToken);
};

const runAuthCall = <A>(
  effect: Effect.Effect<A, ConnectionAttemptError>,
  expectFailure?: FailureExpectation,
  onSuccess?: (value: A) => void,
): Effect.Effect<void, ConnectionAttemptError> =>
  expectFailure !== undefined
    ? Effect.exit(effect).pipe(Effect.map((exit) => assertFailureExit(exit, expectFailure)))
    : effect.pipe(Effect.map((value) => onSuccess?.(value)));

const COUNT_KEYS = [
  ["descriptorFetches", "descriptorFetchesDelta"],
  ["tokenExchanges", "tokenExchangesDelta"],
  ["hostHttpRequests", "hostHttpRequestsDelta"],
  ["sockets", "socketsDelta"],
] as const;

const firstSocket = (socket: RemoteEnvironmentAuthorization.AuthorizedSocket) => {
  if ("withHeaders" in socket) return socket.withHeaders;
  return Effect.succeed(socket);
};

export const Auth = {
  setIdentity(
    ref: HostRef,
    environmentId: string | null,
    options?: { readonly origin?: string },
  ): StoryStep {
    return doStep(
      `set identity for ${options?.origin ?? ref.environmentId} -> ${environmentId ?? "original"}`,
      (state) => {
        const host = state.host(ref);
        const nextId =
          environmentId === null ? ref.environmentId : EnvironmentId.make(environmentId);
        if (options?.origin !== undefined) {
          host.endpointBehavior(options.origin).descriptorOverride =
            environmentId === null ? null : { ...host.descriptor, environmentId: nextId };
        } else {
          host.descriptor = { ...host.descriptor, environmentId: nextId };
        }
      },
    );
  },

  setHostFault(
    ref: HostRef,
    patch: {
      readonly wsTicket?: Parameters<FakeHost["setWebSocketTicketFault"]>[0];
      readonly tokenExchange?: Parameters<FakeHost["setTokenExchangeBehavior"]>[0];
    },
  ): StoryStep {
    return doStep(`configure host auth fault on ${ref.environmentId}`, (state) => {
      const host = state.host(ref);
      if (patch.wsTicket !== undefined) host.setWebSocketTicketFault(patch.wsTicket);
      if (patch.tokenExchange !== undefined) host.setTokenExchangeBehavior(patch.tokenExchange);
    });
  },

  rememberCheckedDescriptor(
    ref: HostRef,
    options: {
      readonly keepHost: boolean;
      readonly environmentId?: string;
      readonly none?: boolean;
    },
  ): StoryStep {
    return doStep(`remember checked descriptor for ${ref.environmentId}`, (state) => {
      const host = state.host(ref);
      const descriptor =
        options.none === true
          ? Option.none()
          : Option.some(
              options.environmentId === undefined
                ? host.descriptor
                : {
                    ...host.descriptor,
                    environmentId: EnvironmentId.make(options.environmentId),
                  },
            );
      return state.auth().rememberCheckedDescriptor(host.httpBaseUrl, descriptor, options.keepHost);
    });
  },

  seedDirectDpop(
    ref: HostRef,
    options: {
      readonly connectionId?: string;
      readonly accessToken: string;
      readonly expiresInMs: number;
    },
  ): StoryStep {
    return doStep(`seed direct DPoP credential for ${ref.environmentId}`, (state) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        state.storage.credentials.set(
          options.connectionId ?? defaultConnectionId(ref),
          new DpopConnectionCredential({
            accessToken: options.accessToken,
            expiresAtEpochMs: now + options.expiresInMs,
          }),
        );
      }),
    );
  },

  expectDpopCache(
    ref: HostRef,
    expected: {
      readonly directRenewedFrom?: string;
      readonly connectionId?: string;
    },
  ): StoryStep {
    return expectStep(`verify cached DPoP state for ${ref.environmentId}`, (state) => {
      if (expected.directRenewedFrom !== undefined) {
        assertDirectDpopRenewed(
          state,
          expected.connectionId ?? defaultConnectionId(ref),
          expected.directRenewedFrom,
        );
      }
    });
  },

  authorize(ref: HostRef, options: AuthorizeOptions): StoryStep {
    return doStep(`authorize (${options.mode}) on ${ref.environmentId}`, (state) => {
      const host = state.host(ref);
      switch (options.mode) {
        case "bearer":
          return runAuthCall(
            state.auth().authorizeBearer({
              expectedEnvironmentId: ref.environmentId,
              httpBaseUrl: host.httpBaseUrl,
              wsBaseUrl: host.wsBaseUrl,
              bearerToken: options.bearerToken ?? "tok",
              connectionMethod: options.connectionMethod ?? "direct",
            }),
            options.expectFailure,
          );
        case "direct-dpop": {
          const connectionId = options.connectionId ?? defaultConnectionId(ref);
          return runAuthCall(
            state
              .auth()
              .authorizeDirectDpop({
                connectionId,
                expectedEnvironmentId: ref.environmentId,
                httpBaseUrl: host.httpBaseUrl,
                wsBaseUrl: host.wsBaseUrl,
              })
              .pipe(Effect.flatMap(firstSocket)),
            options.expectFailure,
            (prepared) => {
              if (options.expectHttpAuthTag !== undefined) {
                expect(prepared.httpAuthorization?._tag).toBe(options.expectHttpAuthTag);
              }
              if (options.expectRenewedFrom !== undefined) {
                assertDirectDpopRenewed(state, connectionId, options.expectRenewedFrom);
              }
            },
          );
        }
      }
    });
  },

  fetchSessionState(
    ref: HostRef,
    options: { readonly expectAuthenticated?: boolean; readonly expectFailure?: boolean },
  ): StoryStep {
    return doStep(`fetch HTTP session state on ${ref.environmentId}`, (state) =>
      Effect.gen(function* () {
        const prepared = yield* state.currentPrepared(ref.environmentId);
        if (prepared === undefined)
          throw new Error(`No prepared connection for '${ref.environmentId}'`);
        const signer = Context.get(state.runtimeContext(), DpopSigner.DpopSigner);
        const call = fetchEnvironmentSessionState({
          prepared,
          signer: Option.some(signer),
          remoteAuthorization: Option.some(state.auth()),
        }).pipe(Effect.provide(state.runtimeContext()));
        if (options.expectFailure === true) {
          expect(Exit.isFailure(yield* Effect.exit(call))).toBe(true);
          return;
        }
        const sessionState = yield* call;
        if (options.expectAuthenticated !== undefined) {
          expect(sessionState.authenticated).toBe(options.expectAuthenticated);
        }
      }),
    );
  },

  startAttempt(
    ref: HostRef,
    options: {
      readonly as: string;
      readonly count?: number;
    } & (
      | {
          readonly kind: "bearer";
          readonly bearerToken?: string;
          readonly connectionMethod?: ClientConnectionMethod;
        }
      | { readonly kind: "direct-dpop"; readonly connectionId?: string }
    ),
  ): StoryStep {
    return doStep(`start ${options.kind} auth '${options.as}' on ${ref.environmentId}`, (state) =>
      Effect.gen(function* () {
        const host = state.host(ref);
        const call: Effect.Effect<unknown, ConnectionAttemptError> =
          options.kind === "bearer"
            ? state.auth().authorizeBearer({
                expectedEnvironmentId: ref.environmentId,
                httpBaseUrl: host.httpBaseUrl,
                wsBaseUrl: host.wsBaseUrl,
                bearerToken: options.bearerToken ?? "tok",
                connectionMethod: options.connectionMethod ?? "direct",
              })
            : state
                .auth()
                .authorizeDirectDpop({
                  expectedEnvironmentId: ref.environmentId,
                  connectionId: options.connectionId ?? defaultConnectionId(ref),
                  httpBaseUrl: host.httpBaseUrl,
                  wsBaseUrl: host.wsBaseUrl,
                })
                .pipe(Effect.flatMap(firstSocket));
        const fibers = yield* Effect.forEach(Array.from({ length: options.count ?? 1 }), () =>
          call.pipe(Effect.exit, Effect.forkScoped),
        );
        authStore.get(state).attempts.set(options.as, fibers);
      }),
    );
  },

  interruptFirst(name: string): StoryStep {
    return doStep(`interrupt initiator of attempt '${name}'`, (state) =>
      Effect.gen(function* () {
        const attempts = authStore.get(state).attempts;
        const fibers = attempts.get(name);
        if (fibers === undefined) throw new Error(`Auth attempt '${name}' not found`);
        const [initiator, ...rest] = fibers;
        if (initiator === undefined) throw new Error(`Empty auth attempt '${name}'`);
        attempts.set(name, rest);
        yield* Fiber.interrupt(initiator);
      }),
    );
  },

  expectAttempt(
    name: string,
    expected: "pending" | { readonly failed: FailureExpectation },
  ): StoryStep {
    return expectStep(`verify auth attempt '${name}'`, (state) =>
      Effect.gen(function* () {
        const fibers = authStore.get(state).attempts.get(name);
        if (fibers === undefined) throw new Error(`Auth attempt '${name}' not found`);
        if (expected === "pending") {
          for (const fiber of fibers) expect(fiber.pollUnsafe()).toBeUndefined();
          return;
        }
        const exits = yield* Effect.forEach(fibers, Fiber.join);
        for (const exit of exits) assertFailureExit(exit, expected.failed);
      }),
    );
  },

  startProactiveRenewal(ref: HostRef, options?: { readonly connectionId?: string }): StoryStep {
    return doStep(`start proactive direct DPoP renewal on ${ref.environmentId}`, (state) =>
      Effect.gen(function* () {
        const connectionId = options?.connectionId ?? defaultConnectionId(ref);
        const cred = state.storage.credentials.get(connectionId);
        if (cred?._tag !== "DpopConnectionCredential") {
          throw new Error(`No cached direct DPoP token for '${ref.environmentId}'`);
        }
        yield* state
          .auth()
          .renewDpopBeforeExpiry({
            expiresAtEpochMs: cred.expiresAtEpochMs,
            directConnection: { connectionId, httpBaseUrl: state.host(ref).httpBaseUrl },
          })
          .pipe(Effect.forkScoped);
        yield* Effect.yieldNow;
      }),
    );
  },

  rememberCounts(ref: HostRef): StoryStep {
    return doStep(`remember request counts for ${ref.environmentId}`, (state) => {
      authStore.get(state).countBaselines.set(ref.environmentId, takeCountSnapshot(state, ref));
    });
  },

  expectCounts(
    ref: HostRef,
    expected: {
      readonly descriptorFetchesDelta?: number;
      readonly wsTicketFetchesDelta?: number;
      readonly tokenExchangesDelta?: number;
      readonly tokenExchangesGreaterThan?: number;
      readonly hostHttpRequestsDelta?: number;
      readonly socketsDelta?: number;
    },
  ): StoryStep {
    return expectStep(`verify request counts for ${ref.environmentId}`, (state) => {
      const ctx = authStore.get(state);
      const baseline = ctx.countBaselines.get(ref.environmentId);
      if (baseline === undefined) throw new Error("Count baseline not found");
      const current = takeCountSnapshot(state, ref);
      for (const [snapshotKey, expectedKey] of COUNT_KEYS) {
        const delta = expected[expectedKey];
        if (delta !== undefined) expect(current[snapshotKey] - baseline[snapshotKey]).toBe(delta);
      }
      if (expected.wsTicketFetchesDelta !== undefined) {
        expect(current.wsTicketFetches - baseline.wsTicketFetches).toBe(
          expected.wsTicketFetchesDelta,
        );
      }
      if (expected.tokenExchangesGreaterThan !== undefined) {
        expect(current.tokenExchanges - baseline.tokenExchanges).toBeGreaterThan(
          expected.tokenExchangesGreaterThan,
        );
      }
    });
  },
};
