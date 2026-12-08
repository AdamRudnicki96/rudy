#!/usr/bin/env node
/**
 * Re-applies the Rudy rename after an upstream sync (docs/operations/07_upstream-sync.md).
 * Only user-facing product names change; upstream identifiers (`@t3tools/*`, `t3`, `T3CODE_*`)
 * stay. Lines that already say Rudy compare the two products and are left alone.
 */
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Argument, Command } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const replacements: ReadonlyArray<readonly [RegExp, string]> = [
  [/T3 Code/g, "Rudy"],
  [/T3 Connect/g, "Rudy Connect"],
];

const skippedPaths: ReadonlyArray<RegExp> = [
  /^\.repos\//,
  /^\.agents\//,
  /^patches\//,
  /^(README|AGENTS|CLAUDE|TRADEMARK)\.md$/,
  /\/i18n\/translations\//,
  /\/testkit\/fixtures\//,
  /^apps\/marketing\/src\/pages\/(privacy-policy|terms-of-service|security-policy|legal)\.astro$/,
  /^apps\/marketing\/src\/lib\/tweets\.ts$/,
  /^apps\/desktop\/resources\/installer\.nsh$/,
  /^scripts\/rebrand(\.test)?\.ts$/,
  // Tests whose input is T3-specific text (search titles, speech vocabulary, Codex originator).
  /^packages\/shared\/src\/(paletteSearch|speech|t3McpToolPresentation)\.test\.ts$/,
  /^apps\/server\/src\/speech\/SpeechService\.test\.ts$/,
  /^apps\/server\/src\/textGeneration\/CodexTextGeneration\.test\.ts$/,
];

const keptLines: ReadonlyArray<RegExp> = [
  /Rudy/,
  /(upstream|separate from|beside) T3 Code/i,
  // Codex keys its client originator on this name.
  /CODEX_CLIENT_NAME|clientInfo: \{ name: "T3 Code"|requireOriginator: "T3 Code"/,
  // Peer link sessions created before the rebrand.
  /LEGACY_LINK_CLIENT_NAME_PREFIX/,
];

// Legacy Electron profile names, so old user data is still found.
const legacyProfileFile = /^apps\/desktop\/src\/app\/DesktopUserData(\.test)?\.ts$/;
const legacyProfileLine = /T3 Code \((Alpha|Beta|Nightly|Dev)\)/;

// Troubleshooting headings are anchors that upstream clients link to.
const keptHeadingFiles: ReadonlyArray<string> = ["docs/user/t3-connect-troubleshooting.md"];

const catalogDirectories: ReadonlyArray<string> = [
  "apps/web/src/i18n/translations",
  "apps/mobile/src/i18n/translations",
  "apps/desktop/src/i18n/translations",
];

export const rebrandLine = (line: string): string => {
  if (keptLines.some((pattern) => pattern.test(line))) {
    return line;
  }
  let result = line;
  for (const [pattern, replacement] of replacements) {
    result = result.replace(pattern, replacement);
  }
  return result;
};

const isKeptInFile = (line: string, filePath: string): boolean => {
  if (keptHeadingFiles.includes(filePath) && line.startsWith("#")) {
    return true;
  }
  return legacyProfileFile.test(filePath) && legacyProfileLine.test(line);
};

export const rebrandText = (text: string, filePath = ""): string =>
  text
    .split("\n")
    .map((line) => (isKeptInFile(line, filePath) ? line : rebrandLine(line)))
    .join("\n");

export const isRebrandedPath = (filePath: string): boolean =>
  !skippedPaths.some((pattern) => pattern.test(filePath));

const Message = Schema.Union([Schema.String, Schema.Array(Schema.Unknown)]);
export type Message = typeof Message.Type;
const Catalog = Schema.Record(Schema.String, Message);
export type Catalog = typeof Catalog.Type;
const decodeCatalog = Schema.decodeEffect(Schema.fromJsonString(Catalog));
const encodeCatalog = Schema.encodeEffect(Schema.fromJsonString(Catalog));

export interface CatalogPair {
  readonly english: Catalog;
  readonly locale: Catalog;
}

export interface CarryTranslationsArgs extends CatalogPair {
  readonly sources: ReadonlyArray<CatalogPair>;
}

export interface CarriedTranslations {
  readonly catalog: Catalog;
  readonly filled: number;
}

const messageKey = (message: unknown): string => JSON.stringify(message);

const isSeed = (value: Message | undefined, english: Message): boolean =>
  value === undefined || messageKey(value) === messageKey(english);

const rebrandMessage = (message: Message): Message =>
  typeof message === "string"
    ? rebrandLine(message)
    : message.map((part) => (typeof part === "string" ? rebrandLine(part) : part));

/** Fills keys still seeded with English, by exact key first, then by renamed English text. */
export const carryTranslations = (input: CarryTranslationsArgs): CarriedTranslations => {
  const byRenamedEnglish = new Map<string, Message>();
  for (const source of input.sources) {
    for (const [key, english] of Object.entries(source.english)) {
      const translated = source.locale[key];
      if (translated === undefined || isSeed(translated, english)) {
        continue;
      }
      const renamed = messageKey(rebrandMessage(english));
      if (!byRenamedEnglish.has(renamed)) {
        byRenamedEnglish.set(renamed, rebrandMessage(translated));
      }
    }
  }
  const catalog: Record<string, Message> = { ...input.locale };
  let filled = 0;
  for (const [key, english] of Object.entries(input.english)) {
    if (!isSeed(catalog[key], english)) {
      continue;
    }
    const exact = input.sources
      .map((source) => source.locale[key])
      .find((value): value is Message => !isSeed(value, english));
    const replacement = exact ?? byRenamedEnglish.get(messageKey(english));
    if (replacement !== undefined) {
      catalog[key] = replacement;
      filled += 1;
    }
  }
  return { catalog, filled };
};

const collectText = (
  stream: Stream.Stream<Uint8Array, PlatformError.PlatformError>,
): Effect.Effect<string, PlatformError.PlatformError> =>
  Stream.runCollect(stream).pipe(Effect.map((chunks) => Buffer.concat(chunks).toString("utf8")));

const run = Effect.fn("rebrand.run")(function* (
  cwd: string,
  command: string,
  args: ReadonlyArray<string>,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(ChildProcess.make(command, args, { cwd }));
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [collectText(handle.stdout), collectText(handle.stderr), handle.exitCode],
        { concurrency: "unbounded" },
      );
      if (exitCode !== 0) {
        return yield* Effect.fail(
          `rebrand: ${command} ${args.join(" ")} exited with ${exitCode}: ${stderr.trim()}`,
        );
      }
      return stdout;
    }),
  );
});

const repoRoot = Effect.gen(function* () {
  const path = yield* Path.Path;
  return yield* path.fromFileUrl(new URL("..", import.meta.url));
});

const isBinary = (bytes: Uint8Array): boolean => bytes.subarray(0, 8000).includes(0);

export const rebrandSource = Effect.fn("rebrand.source")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const files = (yield* run(root, "git", ["ls-files", "-z"])).split("\0").filter(Boolean);
  let changed = 0;
  for (const file of files) {
    if (!isRebrandedPath(file)) {
      continue;
    }
    const absolute = path.join(root, file);
    const info = yield* fs.stat(absolute).pipe(Effect.option);
    if (info._tag === "None" || info.value.type !== "File") {
      continue;
    }
    const bytes = yield* fs.readFile(absolute);
    if (isBinary(bytes)) {
      continue;
    }
    const before = Buffer.from(bytes).toString("utf8");
    const after = rebrandText(before, file);
    if (after !== before) {
      yield* fs.writeFileString(absolute, after);
      changed += 1;
    }
  }
  yield* Console.log(`Rebranded ${changed} files.`);
});

const readCatalogAt = Effect.fn("rebrand.readCatalogAt")(function* (
  root: string,
  ref: string,
  file: string,
) {
  return yield* run(root, "git", ["show", `${ref}:${file}`]).pipe(
    Effect.flatMap(decodeCatalog),
    Effect.orElseSucceed((): Catalog => ({})),
  );
});

export const rebrandTranslations = Effect.fn("rebrand.translations")(function* (
  refs: ReadonlyArray<string>,
) {
  if (refs.length === 0) {
    return yield* Effect.fail("rebrand: translations needs at least one git ref");
  }
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const written: Array<string> = [];
  for (const directory of catalogDirectories) {
    const englishFile = `${directory}/en.json`;
    const english = yield* decodeCatalog(yield* fs.readFileString(path.join(root, englishFile)));
    const locales = (yield* run(root, "git", ["ls-files", directory]))
      .split("\n")
      .filter((file) => file.endsWith(".json") && !file.endsWith("/en.json"));
    for (const file of locales) {
      const locale = yield* decodeCatalog(yield* fs.readFileString(path.join(root, file)));
      const sources: Array<CatalogPair> = [];
      for (const ref of refs) {
        sources.push({
          english: yield* readCatalogAt(root, ref, englishFile),
          locale: yield* readCatalogAt(root, ref, file),
        });
      }
      const { catalog, filled } = carryTranslations({ english, locale, sources });
      // Written compact; `vp fmt` below lays it out the way `gt generate` output is committed.
      yield* fs.writeFileString(path.join(root, file), `${yield* encodeCatalog(catalog)}\n`);
      written.push(file);
      yield* Console.log(`${file}: filled ${filled}`);
    }
  }
  yield* run(root, "vp", ["fmt", ...written]);
});

const sourceCommand = Command.make("source", {}, () => rebrandSource()).pipe(
  Command.withDescription("Rename T3 Code and T3 Connect to Rudy in tracked source text."),
);

const translationsCommand = Command.make(
  "translations",
  {
    refs: Argument.String("ref").pipe(
      Argument.withDescription("Git refs whose catalogs hold translations to carry, in order."),
      Argument.variadic(),
    ),
  },
  ({ refs }) => rebrandTranslations(refs),
).pipe(Command.withDescription("Fill catalog keys still seeded with English after i18n:generate."));

const rebrandCommand = Command.make("rebrand").pipe(
  Command.withDescription("Re-apply the Rudy rename after an upstream sync."),
  Command.withSubcommands([sourceCommand, translationsCommand]),
);

if (import.meta.main) {
  Command.run(rebrandCommand, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
