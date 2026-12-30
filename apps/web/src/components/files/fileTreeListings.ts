import type { FileTreeBatchOperation, FileTreeChildPage } from "@pierre/trees";
import { type ProjectEntry } from "@t3tools/contracts/project";

/** Each listed folder's direct children, keyed by its path ("" for the root). */
export type Listings = ReadonlyMap<string, readonly ProjectEntry[]>;

export interface InitialFileTree {
  readonly paths: readonly string[];
  readonly unloadedDirectories: readonly string[];
  readonly expandedPaths: readonly string[];
  /** The listings the paths came from: those reachable from the root. */
  readonly applied: Listings;
}

export function treePath(entry: ProjectEntry): string {
  return entry.kind === "directory" ? `${entry.path}/` : entry.path;
}

/** The listing key of a folder's tree path: `src/lib/` lists as `src/lib`. */
export function listingDirectory(path: string): string {
  return path.endsWith("/") ? path.slice(0, -1) : path;
}

/** The listing key of the folder that lists `path`. */
export function parentDirectory(path: string): string {
  const directory = listingDirectory(path);
  return directory.slice(0, Math.max(0, directory.lastIndexOf("/")));
}

function depth(path: string): number {
  return listingDirectory(path).split("/").filter(Boolean).length;
}

export function childListing(
  entries: readonly ProjectEntry[],
  listings: Listings,
): FileTreeChildPage {
  return {
    paths: entries.map(treePath),
    unloadedDirectories: entries
      .filter((entry) => entry.kind === "directory" && !listings.has(entry.path))
      .map(treePath),
  };
}

/** The tree's first contents: every reachable entry, opening the saved folders already listed. */
export function initialFileTree(
  entries: readonly ProjectEntry[],
  listings: Listings,
  savedExpandedPaths: readonly string[],
): InitialFileTree {
  const applied = new Map<string, readonly ProjectEntry[]>();
  const root = listings.get("");
  if (root !== undefined) {
    applied.set("", root);
  }
  const reachable = new Set<string>();
  for (const entry of entries) {
    if (entry.kind !== "directory") {
      continue;
    }
    reachable.add(treePath(entry));
    const listing = listings.get(entry.path);
    if (listing !== undefined) {
      applied.set(entry.path, listing);
    }
  }
  return {
    paths: entries.map(treePath),
    unloadedDirectories: entries
      .filter((entry) => entry.kind === "directory" && !listings.has(entry.path))
      .map(treePath),
    expandedPaths: savedExpandedPaths.filter(
      (path) => reachable.has(path) && listings.has(listingDirectory(path)),
    ),
    applied,
  };
}

/** Folders whose listing the tree does not show yet, parents first. */
export function changedListings(
  applied: Listings,
  listings: Listings,
): Array<readonly [string, readonly ProjectEntry[]]> {
  const changed: Array<readonly [string, readonly ProjectEntry[]]> = [];
  for (const [directory, listing] of listings) {
    if (applied.get(directory) !== listing) {
      changed.push([directory, listing]);
    }
  }
  return changed.toSorted(([left], [right]) => depth(left) - depth(right));
}

/**
 * Takes the folders just opened whose listing has arrived out of `opening`, and returns the only
 * child folder of each to open next, entered in `opening` with one fewer to go. Like expand all,
 * an ignored folder such as `node_modules` opens this way only below an ignored parent.
 */
export function onlyChildFolders(
  opening: Map<string, number>,
  listings: Listings,
  entriesByPath: ReadonlyMap<string, ProjectEntry>,
): string[] {
  const children: string[] = [];
  for (const [path, remaining] of opening) {
    const directory = listingDirectory(path);
    const listing = listings.get(directory);
    if (listing === undefined) {
      continue;
    }
    opening.delete(path);
    const child = listing.length === 1 ? listing[0] : undefined;
    if (child?.kind !== "directory" || remaining === 0) {
      continue;
    }
    if (child.ignored === true && entriesByPath.get(directory)?.ignored !== true) {
      continue;
    }
    opening.set(treePath(child), remaining - 1);
    children.push(treePath(child));
  }
  return children;
}

/** Tree paths of search matches the listings do not hold, with their folders, parents first. */
export function searchAdditions(
  matches: readonly ProjectEntry[],
  listed: ReadonlySet<string>,
): string[] {
  const additions = new Set<string>();
  for (const match of matches) {
    const segments = match.path.split("/");
    for (let index = 1; index < segments.length; index++) {
      const folder = segments.slice(0, index).join("/");
      if (!listed.has(folder)) {
        additions.add(`${folder}/`);
      }
    }
    if (!listed.has(match.path)) {
      additions.add(treePath(match));
    }
  }
  return [...additions].toSorted((left, right) => depth(left) - depth(right));
}

/**
 * Removes the previous additions that are neither wanted nor listed now, then adds the wanted
 * ones the tree lacks. A removed folder takes its contents with it.
 */
export function searchAdditionUpdates(
  previous: ReadonlySet<string>,
  next: readonly string[],
  isListed: (path: string) => boolean,
  isInTree: (path: string) => boolean,
): FileTreeBatchOperation[] {
  const wanted = new Set(next);
  const removedFolders: string[] = [];
  const updates: FileTreeBatchOperation[] = [];
  const removals = [...previous]
    .filter((path) => !wanted.has(path) && !isListed(path))
    .toSorted((left, right) => depth(left) - depth(right));
  for (const path of removals) {
    if (removedFolders.some((folder) => path.startsWith(folder)) || !isInTree(path)) {
      continue;
    }
    if (path.endsWith("/")) {
      removedFolders.push(path);
      updates.push({ type: "remove", path, recursive: true });
    } else {
      updates.push({ type: "remove", path });
    }
  }
  for (const path of next) {
    if (!isInTree(path)) {
      updates.push({ type: "add", path });
    }
  }
  return updates;
}
