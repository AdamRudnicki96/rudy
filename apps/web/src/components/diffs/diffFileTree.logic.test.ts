import { describe, expect, it } from "vite-plus/test";

import { diffFileTreePositions } from "@t3tools/client-runtime/diff-file-order";

import {
  buildDiffFileTreeUpdates,
  diffFileTreeModel,
  keepsSiblingOrder,
} from "./diffFileTree.logic";

describe("buildDiffFileTreeUpdates", () => {
  it("adds a new file's directories before the file", () => {
    expect(buildDiffFileTreeUpdates(["README.md"], ["README.md", "src/lib/a.ts"])).toEqual([
      { type: "add", path: "src/" },
      { type: "add", path: "src/lib/" },
      { type: "add", path: "src/lib/a.ts" },
    ]);
  });
});

describe("keepsSiblingOrder", () => {
  const keeps = (previous: ReadonlyArray<string>, next: ReadonlyArray<string>) =>
    keepsSiblingOrder(diffFileTreePositions(previous), diffFileTreePositions(next));

  it("accepts files added anywhere that leave existing siblings in order", () => {
    expect(keeps(["b/1.ts", "a/1.ts"], ["c.ts", "b/1.ts", "b/0.ts", "a/1.ts"])).toBe(true);
  });

  it("rejects a file that moves its folder ahead of a sibling folder", () => {
    expect(keeps(["e/1.ts", "d/1.ts"], ["d/0.ts", "e/1.ts", "d/1.ts"])).toBe(false);
  });
});

describe("diffFileTreeModel", () => {
  it("keeps conflict-free paths as they are", () => {
    const paths = ["src/a.ts", "README.md"];
    expect(diffFileTreeModel(paths).paths).toBe(paths);
  });

  it("aliases a file that shares a directory's path away from names in other directories", () => {
    const model = diffFileTreeModel(["docs", "docs/a.md", "lib/DOCS\u200b"]);
    expect(model.paths[0]).toBe("docs\u200b\u200b");
    expect(model.selectionPath("docs\u200b\u200b")).toBe("docs");
  });
});
