import { type ProjectEntry } from "@t3tools/contracts/project";
import { describe, expect, it } from "vite-plus/test";

import { fileTreeGitStatus, repositoryPathPrefix, type WorkingTreeFile } from "./fileTreeGitStatus";

const directory = (path: string, ignored = false): ProjectEntry => ({
  path,
  kind: "directory",
  ...(ignored ? { ignored } : {}),
});
const file = (path: string): ProjectEntry => ({ path, kind: "file" });
const changed = (path: string, change?: WorkingTreeFile["change"]): WorkingTreeFile => ({
  path,
  insertions: 0,
  deletions: 0,
  ...(change === undefined ? {} : { change }),
});

describe("repositoryPathPrefix", () => {
  it("places the project folder inside its repository", () => {
    expect(repositoryPathPrefix("/repo", "/repo")).toBe("");
    expect(repositoryPathPrefix("/repo/apps/web/", "/repo")).toBe("apps/web/");
    expect(repositoryPathPrefix("C:\\Repo\\Apps\\Web", "c:/repo")).toBe("Apps/Web/");
  });

  it("gives up on folders it cannot place", () => {
    expect(repositoryPathPrefix("/repo", undefined)).toBeNull();
    expect(repositoryPathPrefix("/repository", "/repo")).toBeNull();
    expect(repositoryPathPrefix("/var/repo", "/private/var/repo")).toBeNull();
  });
});

describe("fileTreeGitStatus", () => {
  it("keeps the changes under the project folder, by tree path", () => {
    const status = fileTreeGitStatus({
      entries: [directory("node_modules", true), file("src/a.ts")],
      files: [
        changed("apps/web/src/a.ts"),
        changed("apps/web/src/b.ts", "added"),
        changed("apps/web/gone.ts", "deleted"),
        changed("apps/web/merge.ts", "conflicted"),
        changed("apps/server/x.ts", "added"),
      ],
      prefix: "apps/web/",
    });

    expect(status).toEqual([
      { path: "node_modules/", status: "ignored" },
      { path: "src/a.ts", status: "modified" },
      { path: "src/b.ts", status: "added" },
      { path: "gone.ts", status: "deleted" },
      { path: "merge.ts", status: "modified" },
    ]);
  });

  it("marks what is listed inside an untracked folder", () => {
    const status = fileTreeGitStatus({
      entries: [
        directory("drafts"),
        directory("drafts/old"),
        file("drafts/old/a.md"),
        file("b.md"),
      ],
      files: [changed("drafts/", "untracked")],
      prefix: "",
    });

    expect(status).toEqual([
      { path: "drafts/", status: "untracked" },
      { path: "drafts/old/", status: "untracked" },
      { path: "drafts/old/a.md", status: "untracked" },
    ]);
  });

  it("marks everything when the project folder is untracked", () => {
    const status = fileTreeGitStatus({
      entries: [directory("src"), file("src/a.ts")],
      files: [changed("apps/", "untracked")],
      prefix: "apps/new/",
    });

    expect(status).toEqual([
      { path: "src/", status: "untracked" },
      { path: "src/a.ts", status: "untracked" },
    ]);
  });

  it("leaves git out when the folder could not be placed", () => {
    const status = fileTreeGitStatus({
      entries: [directory("dist", true)],
      files: [changed("src/a.ts")],
      prefix: null,
    });

    expect(status).toEqual([{ path: "dist/", status: "ignored" }]);
  });
});
