import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as DpopSigner from "../src/authorization/dpopSigner.ts";

export interface RecordedDpopProof {
  readonly proof: string;
  readonly method: string;
  readonly url: string;
  readonly accessToken: string | undefined;
}

export interface FakeDpopSigner {
  readonly thumbprint: string;
  readonly proofs: Array<RecordedDpopProof>;
  /** How long the proof for a socket takes to sign. Other proofs are ready at once. */
  socketProofDelay: Duration.Input;
  readonly layer: Layer.Layer<DpopSigner.DpopSigner>;
}

export const makeFakeDpopSigner = (thumbprint = "thumbprint-1"): FakeDpopSigner => {
  const proofs: Array<RecordedDpopProof> = [];
  let counter = 0;
  const service = DpopSigner.DpopSigner.of({
    thumbprint: Effect.succeed(thumbprint),
    createProof: Effect.fnUntraced(function* (input) {
      const { pathname } = new URL(input.url);
      if (pathname === "/ws") yield* Effect.sleep(signer.socketProofDelay);
      const proof = `dpop-proof-${++counter}:${input.method}:${pathname}`;
      proofs.push({
        proof,
        method: input.method,
        url: input.url,
        accessToken: input.accessToken,
      });
      return proof;
    }),
  });
  const signer: FakeDpopSigner = {
    thumbprint,
    proofs,
    socketProofDelay: 0,
    layer: Layer.succeed(DpopSigner.DpopSigner, service),
  };
  return signer;
};
