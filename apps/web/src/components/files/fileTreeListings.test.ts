import { type ProjectEntry } from "@t3tools/contracts/project";
import { describe, expect, it } from "vite-plus/test";

import { initialFileTree, onlyChildFolders, searchAdditionUpdates } from "./fileTreeListings";

const directory = (path: string, ignored = false): ProjectEntry => ({
  path,
  kind: "directory",
  ...(ignored ? { ignored } : {}),
});
const file = (path: string): ProjectEntry => ({ path, kind: "file" });

describe("initialFileTree", () => {
  it("opens the saved folders already listed and leaves the rest unloaded", () => {
    const listings = new Map([
      ["", [directory("src"), directory("docs")]],
      ["src", [file("src/index.ts")]],
      ["gone", [file("gone/a.ts")]],
    ]);
    const tree = initialFileTree(
      [directory("src"), file("src/index.ts"), directory("docs")],
      listings,
      ["src/", "docs/", "gone/"],
    );

    expect(tree.expandedPaths).toEqual(["src/"]);
    expect(tree.unloadedDirectories).toEqual(["docs/"]);
    expect([...tree.applied.keys()]).toEqual(["", "src"]);
  });
});

describe("searchAdditionUpdates", () => {
  it("removes a dropped folder once, keeps matches a listing now holds, and adds new ones", () => {
    const listed = new Set(["lib/kept.ts"]);
    expect(
      searchAdditionUpdates(
        new Set(["src/a/", "src/a/b.ts", "src/a/c/", "lib/kept.ts"]),
        ["docs/", "docs/guide.md"],
        (path) => listed.has(path),
        (path) => !path.startsWith("docs"),
      ),
    ).toEqual([
      { type: "remove", path: "src/a/", recursive: true },
      { type: "add", path: "docs/" },
      { type: "add", path: "docs/guide.md" },
    ]);
  });
});

describe("onlyChildFolders", () => {
  it("opens an only child folder until the chain runs out or reaches an ignored folder", () => {
    const opening = new Map([
      ["a/", 1],
      ["b/", 0],
      ["c/", 3],
      ["d/", 3],
    ]);
    const listings = new Map([
      ["a", [directory("a/x")]],
      ["b", [directory("b/x")]],
      ["c", [directory("c/node_modules", true)]],
    ]);

    expect(onlyChildFolders(opening, listings, new Map())).toEqual(["a/x/"]);
    expect([...opening]).toEqual([
      ["d/", 3],
      ["a/x/", 0],
    ]);
  });
});
