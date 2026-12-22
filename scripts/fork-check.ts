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
}

const blockLines = (section: string, kind: "removed" | "forbidden"): ReadonlyArray<string> =>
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
  }));

if (!decisions.some(({ removed }) => removed.length > 0)) {
  throw new Error("FORK.md has no `removed` blocks; its format changed.");
}

const fix = process.argv.includes("--fix");
const problems: Array<string> = [];

for (const { title, removed, forbidden } of decisions) {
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
  console.log(`The repository matches the ${decisions.length} decisions in FORK.md.`);
}
