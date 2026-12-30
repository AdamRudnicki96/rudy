#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";

import { fromYaml } from "@t3tools/shared/schemaYaml";
import rootPackageJson from "../package.json" with { type: "json" };
import serverPackageJson from "../apps/server/package.json" with { type: "json" };

import {
  createStagePatchedDependencies,
  createStageWorkspaceConfig,
  resolveFffNativeDependencies,
} from "./build-desktop-artifact.ts";
import { selectCliRuntimeExternalDependencies } from "./lib/cli-external-packages.ts";
import { resolveCatalogDependencies } from "./lib/resolve-catalog.ts";

const InputArch = Schema.Literals(["x64", "amd64", "arm64"]);
type InputArch = typeof InputArch.Type;
type TargetArch = "x64" | "arm64";

const WorkspaceConfig = Schema.Struct({
  catalog: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  overrides: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  patchedDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  allowBuilds: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
});

const StageWorkspaceConfig = Schema.Struct({
  supportedArchitectures: Schema.Struct({
    os: Schema.Array(Schema.String),
    cpu: Schema.Array(Schema.String),
    libc: Schema.optional(Schema.Array(Schema.String)),
  }),
  allowBuilds: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
  patchedDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  overrides: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  nodeLinker: Schema.Literals(["hoisted"]),
});

const decodeWorkspaceConfig = Schema.decodeEffect(fromYaml(WorkspaceConfig));
const encodeStageWorkspaceConfig = Schema.encodeEffect(fromYaml(StageWorkspaceConfig));
const encodeJsonString = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

export class StageServerRuntimeDepsError extends Schema.TaggedError<StageServerRuntimeDepsError>()(
  "StageServerRuntimeDepsError",
  {
    inputPath: Schema.String,
    hint: Schema.String,
  },
) {
  override get message(): string {
    return `Missing ${this.inputPath}. ${this.hint}`;
  }
}

export function normalizeLinuxArch(arch: InputArch): TargetArch {
  return arch === "amd64" ? "x64" : arch;
}

export const stageServerRuntimeDeps = Effect.fn("stageServerRuntimeDeps")(function* (input: {
  readonly outDir: string;
  readonly arch: TargetArch;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repoRoot = yield* path.fromFileUrl(new URL("..", import.meta.url));
  const outDir = path.resolve(input.outDir);

  const workspace = yield* decodeWorkspaceConfig(
    yield* fs.readFileString(path.join(repoRoot, "pnpm-workspace.yaml")),
  );
  const catalog = workspace.catalog ?? {};
  const serverDependencies = resolveCatalogDependencies(
    serverPackageJson.dependencies,
    catalog,
    "apps/server",
  );
  const fffNodeVersion = serverDependencies["@ff-labs/fff-node"];
  if (fffNodeVersion === undefined) {
    return yield* new StageServerRuntimeDepsError({
      inputPath: "apps/server/package.json#dependencies['@ff-labs/fff-node']",
      hint: "The staged runtime needs @ff-labs/fff-node to resolve the Linux glibc native binary.",
    });
  }

  const fffGnuDependencies = Object.fromEntries(
    Object.entries(resolveFffNativeDependencies("linux", input.arch, fffNodeVersion)).filter(
      ([name]) => name.endsWith("-gnu"),
    ),
  );
  const dependencies = {
    ...selectCliRuntimeExternalDependencies(serverDependencies),
    ...fffGnuDependencies,
  };
  const patchedDependencies = createStagePatchedDependencies(
    workspace.patchedDependencies ?? {},
    dependencies,
  );
  const { packageExtensions: _ignored, ...workspaceConfig } = createStageWorkspaceConfig({
    platform: "linux",
    arch: input.arch,
    ...(workspace.allowBuilds ? { allowBuilds: workspace.allowBuilds } : {}),
    patchedDependencies,
    overrides: resolveCatalogDependencies(workspace.overrides ?? {}, catalog, "apps/server"),
  });

  yield* fs.makeDirectory(outDir, { recursive: true });
  yield* fs.writeFileString(
    path.join(outDir, "package.json"),
    `${yield* encodeJsonString({
      name: "t3-runtime",
      version: serverPackageJson.version,
      private: true,
      packageManager: rootPackageJson.packageManager,
      dependencies,
    })}\n`,
  );
  yield* fs.writeFileString(
    path.join(outDir, "pnpm-workspace.yaml"),
    yield* encodeStageWorkspaceConfig({
      ...workspaceConfig,
      nodeLinker: "hoisted",
    }),
  );

  for (const patchRelativePath of new Set(Object.values(patchedDependencies))) {
    const sourcePath = path.join(repoRoot, patchRelativePath);
    const targetPath = path.join(outDir, patchRelativePath);
    yield* fs.makeDirectory(path.dirname(targetPath), { recursive: true });
    yield* fs.copyFile(sourcePath, targetPath);
  }
});

const command = Command.make(
  "stage-server-runtime-deps",
  {
    out: Flag.String("out").pipe(
      Flag.withDescription("Target directory for staged runtime files."),
    ),
    arch: Flag.Literals("arch", InputArch.literals).pipe(
      Flag.withDescription("Target Linux architecture (x64, amd64, or arm64)."),
      Flag.withDefault("x64"),
    ),
  },
  (input) =>
    stageServerRuntimeDeps({
      outDir: input.out,
      arch: normalizeLinuxArch(input.arch),
    }),
).pipe(
  Command.withDescription("Stage Rudy server runtime external dependencies for container builds."),
);

if (import.meta.main) {
  Command.run(command, { version: "0.0.0" }).pipe(
    Effect.provide(Layer.mergeAll(Logger.layer([Logger.consolePretty()]), NodeServices.layer)),
    NodeRuntime.runMain,
  );
}
