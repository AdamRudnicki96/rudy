import type { GitStatus, GitStatusEntry } from "@pierre/trees";
import { type ProjectEntry } from "@t3tools/contracts/project";
import { type VcsStatusLocalResult, type VcsWorkingTreeFileChange } from "@t3tools/contracts/git";
import {
  normalizeProjectPathForComparison,
  normalizeProjectPathForDispatch,
} from "@t3tools/shared/path";

import { treePath } from "./fileTreeListings";

export type WorkingTreeFile = VcsStatusLocalResult["workingTree"]["files"][number];

// The tree has no conflict status; a conflicted file is still a changed one.
const treeStatusByChange: Readonly<Record<VcsWorkingTreeFileChange, GitStatus>> = {
  added: "added",
  deleted: "deleted",
  renamed: "renamed",
  untracked: "untracked",
  conflicted: "modified",
};

/**
 * The project folder's place in its repository as a prefix of repository paths: "" at the root,
 * "apps/web/" below it. Null when the folder is not under the root, such as through a symlink.
 */
export function repositoryPathPrefix(cwd: string, rootPath: string | undefined): string | null {
  if (rootPath === undefined) {
    return null;
  }
  // Comparison only lowercases and flips separators, so offsets match the dispatch form.
  const folder = normalizeProjectPathForDispatch(cwd);
  const comparedFolder = normalizeProjectPathForComparison(folder);
  const comparedRoot = normalizeProjectPathForComparison(rootPath);
  if (comparedFolder === comparedRoot) {
    return "";
  }
  const separator = comparedFolder.at(comparedRoot.length);
  if (!comparedFolder.startsWith(comparedRoot) || (separator !== "/" && separator !== "\\")) {
    return null;
  }
  return `${folder.slice(comparedRoot.length + 1).replaceAll("\\", "/")}/`;
}

function isInsideFolder(path: string, folders: ReadonlySet<string>): boolean {
  for (let end = path.lastIndexOf("/"); end > 0; end = path.lastIndexOf("/", end - 1)) {
    if (folders.has(path.slice(0, end + 1))) {
      return true;
    }
  }
  return false;
}

export interface FileTreeGitStatusArgs {
  readonly entries: ReadonlyArray<ProjectEntry>;
  /** Changed files by repository path, or none outside a repository. */
  readonly files: ReadonlyArray<WorkingTreeFile>;
  /** From `repositoryPathPrefix`; null leaves git changes out. */
  readonly prefix: string | null;
}

/**
 * Tree statuses: ignored entries from the listings, then the repository's changes under the
 * project folder. Git reports an untracked folder once, so its listed contents are marked here.
 */
export function fileTreeGitStatus({
  entries,
  files,
  prefix,
}: FileTreeGitStatusArgs): GitStatusEntry[] {
  const statusByPath = new Map<string, GitStatus>();
  for (const entry of entries) {
    if (entry.ignored) {
      statusByPath.set(treePath(entry), "ignored");
    }
  }
  const untrackedFolders = new Set<string>();
  let isProjectUntracked = false;
  if (prefix !== null) {
    for (const file of files) {
      const status = file.change === undefined ? "modified" : treeStatusByChange[file.change];
      if (file.path.endsWith("/") && prefix.startsWith(file.path)) {
        // The project folder is this untracked folder or lies inside it.
        isProjectUntracked ||= status === "untracked";
      } else if (file.path.startsWith(prefix)) {
        const path = file.path.slice(prefix.length);
        statusByPath.set(path, status);
        if (status === "untracked" && path.endsWith("/")) {
          untrackedFolders.add(path);
        }
      }
    }
  }
  if (isProjectUntracked || untrackedFolders.size > 0) {
    for (const entry of entries) {
      if (isProjectUntracked || isInsideFolder(entry.path, untrackedFolders)) {
        statusByPath.set(treePath(entry), "untracked");
      }
    }
  }
  return Array.from(statusByPath, ([path, status]) => ({ path, status }));
}
