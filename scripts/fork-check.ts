#!/usr/bin/env node
// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A one-shot CI check; synchronous Node APIs keep it small.
// Fails when something FORK.md lists as removed is back, usually after an upstream merge.
// `--fix` deletes the removed files; forbidden code needs an edit.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const root = NodePath.resolve(import.meta.dirname, "..");
const alwaysExcluded = [":!FORK.md", ":!.repos"];

const git = (args: ReadonlyArray<string>, okStatuses: ReadonlyArray<number>): string => {
  const result = NodeChildProcess.spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status === null || !okStatuses.includes(result.status)) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`, { cause: result.error });
  }
  return result.stdout.trim();
};

interface Decision {
  readonly title: string;
  readonly removed: ReadonlyArray<string>;
  readonly forbidden: ReadonlyArray<string>;
  readonly owned: ReadonlyArray<string>;
}

const blockLines = (
  section: string,
  kind: "removed" | "forbidden" | "owned",
): ReadonlyArray<string> =>
  [...section.matchAll(new RegExp(`^\`\`\`${kind}\\n(.*?)^\`\`\`$`, "gms"))].flatMap((match) =>
    (match[1] ?? "").split("\n").filter((line) => line.trim() !== ""),
  );

const decisions: ReadonlyArray<Decision> = NodeFS.readFileSync(
  NodePath.join(root, "FORK.md"),
  "utf8",
)
  .split(/^### /m)
  .slice(1)
  .map((section) => ({
    title: section.slice(0, section.indexOf("\n")),
    removed: blockLines(section, "removed"),
    forbidden: blockLines(section, "forbidden"),
    owned: blockLines(section, "owned"),
  }));

if (!decisions.some(({ removed }) => removed.length > 0)) {
  throw new Error("FORK.md has no `removed` blocks; its format changed.");
}

// The upstream commit being merged, or else the last one merged. CI's shallow checkout has neither.
const findUpstream = (): string | undefined => {
  const merging = git(["rev-parse", "-q", "--verify", "MERGE_HEAD"], [0, 1]);
  // Only Rudy's own commits have FORK.md.
  if (merging !== "" && git(["ls-tree", "--name-only", merging, "FORK.md"], [0]) === "") {
    return merging;
  }
  const parents = git(
    ["log", "-1", "--merges", "--grep=^Merge upstream T3 Code", "--format=%P"],
    [0],
  );
  return parents.split(" ")[1];
};

const upstream = findUpstream();
const upstreamBlobs = new Set(
  upstream === undefined
    ? []
    : git(["ls-tree", "-r", "-z", "--format=%(objectname)", upstream], [0]).split("\0"),
);

const fix = process.argv.includes("--fix");
const problems: Array<string> = [];

for (const { title, removed, forbidden, owned } of decisions) {
  if (removed.length > 0) {
    const files = git(["ls-files", "-z", "--", ...removed], [0])
      .split("\0")
      .filter((file) => file !== "");
    if (files.length > 0 && fix) {
      // An unmerged path is listed once per stage.
      git(["rm", "-qf", "--", ...new Set(files)], [0]);
      console.log(`${title}: deleted\n${files.join("\n")}\n`);
    } else if (files.length > 0) {
      problems.push(`${title}: removed files are back\n${files.join("\n")}`);
    }
  }
  if (owned.length > 0) {
    // Stage 0 only: an unmerged file always has upstream's copy as stage 3.
    const copies = git(["ls-files", "-s", "-z", "--", ...owned], [0])
      .split("\0")
      .flatMap((entry) => {
        const [, blob, file] = /^\d+ ([0-9a-f]+) 0\t(.*)$/s.exec(entry) ?? [];
        return blob !== undefined && file !== undefined && upstreamBlobs.has(blob) ? [file] : [];
      });
    if (copies.length > 0) {
      problems.push(`${title}: upstream's files are in place of Rudy's\n${copies.join("\n")}`);
    }
  }
  for (const line of forbidden) {
    const [pattern, paths] = line.split(" :: ");
    if (pattern === undefined || paths === undefined) {
      throw new Error(`FORK.md: expected "pattern :: pathspecs", got "${line}".`);
    }
    const matches = git(
      ["grep", "-nIE", "-e", pattern, "--", ...paths.trim().split(/\s+/), ...alwaysExcluded],
      // git grep exits 1 when nothing matches.
      [0, 1],
    );
    if (matches !== "") {
      problems.push(`${title}: "${pattern}" is back\n${matches}`);
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n\n"));
  console.error("\nFORK.md says what each decision means for a merge.");
  process.exitCode = 1;
} else {
  if (upstream === undefined) {
    console.log("Skipped the `owned` blocks: this checkout has no upstream merge to compare with.");
  }
  console.log(`The repository matches the ${decisions.length} decisions in FORK.md.`);
}
