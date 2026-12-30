import type { FileTree } from "@pierre/trees";
import { type ProjectEntry } from "@t3tools/contracts/project";

import {
  changedListings,
  childListing,
  listingDirectory,
  type Listings,
  parentDirectory,
  searchAdditions,
  searchAdditionUpdates,
} from "./fileTreeListings";

/** What the tree shows that the listings alone do not say. */
export interface FileTreeSyncState {
  /** The listing each folder's children came from. */
  readonly applied: Map<string, readonly ProjectEntry[]>;
  /** Search matches added outside the listings, as tree paths. */
  readonly searchAdditions: Set<string>;
  /** Folders a search match added, which hold no listing of their own. */
  readonly partialFolders: Set<string>;
  /** Folders showing Pierre's loading or failed state. */
  readonly shownLoads: Set<string>;
}

export interface FileTreeSyncArgs {
  readonly listings: Listings;
  /** Paths of every entry the listings reach from the root. */
  readonly listedPaths: ReadonlySet<string>;
  readonly searchMatches: readonly ProjectEntry[];
  readonly loadingDirectories: ReadonlySet<string>;
  readonly folderErrors: ReadonlyMap<string, string>;
}

export function createFileTreeSyncState(applied: Listings): FileTreeSyncState {
  return {
    applied: new Map(applied),
    searchAdditions: new Set(),
    partialFolders: new Set(),
    shownLoads: new Set(),
  };
}

export function isDirectoryInTree(tree: FileTree, path: string): boolean {
  return tree.getItem(path)?.isDirectory() === true;
}

function applyListings(tree: FileTree, state: FileTreeSyncState, listings: Listings): void {
  for (const directory of state.applied.keys()) {
    if (!listings.has(directory)) {
      state.applied.delete(directory);
    }
  }
  for (const [directory, listing] of changedListings(state.applied, listings)) {
    if (directory !== "" && !isDirectoryInTree(tree, `${directory}/`)) {
      continue;
    }
    tree.replaceChildren(
      directory === "" ? null : `${directory}/`,
      childListing(listing, listings),
    );
    state.applied.set(directory, listing);
  }
}

function applySearchAdditions(
  tree: FileTree,
  state: FileTreeSyncState,
  args: FileTreeSyncArgs,
): void {
  const isListed = (path: string): boolean => args.listedPaths.has(listingDirectory(path));
  const isInTree = (path: string): boolean => tree.getItem(path) !== null;
  const next = searchAdditions(args.searchMatches, args.listedPaths);
  const updates = searchAdditionUpdates(state.searchAdditions, next, isListed, isInTree);
  if (updates.length > 0) {
    tree.batch(updates);
  }
  state.searchAdditions.clear();
  for (const path of next) {
    state.searchAdditions.add(path);
  }
  for (const update of updates) {
    if (update.type === "add" && update.path.endsWith("/")) {
      state.partialFolders.add(update.path);
    }
  }
  // An added folder reads as loaded. Once no match sits inside it, it reads as unloaded again so
  // opening it lists it.
  const holdsAddition = new Set([...state.searchAdditions].map(parentDirectory));
  for (const path of state.partialFolders) {
    const directory = listingDirectory(path);
    if (args.listings.has(directory) || !isDirectoryInTree(tree, path)) {
      state.partialFolders.delete(path);
      continue;
    }
    if (holdsAddition.has(directory)) {
      continue;
    }
    state.partialFolders.delete(path);
    if (tree.getDirectoryLoadState(path) === "loaded") {
      tree.markDirectoryUnloaded(path);
    }
  }
}

/** Opens the folders among `paths` that the tree holds, in one step, and returns them. */
export function openFolders(tree: FileTree, paths: readonly string[]): readonly string[] {
  if (paths.length === 0) {
    return paths;
  }
  const expanded = new Set(tree.getExpandedPaths());
  const opening = paths.filter((path) => !expanded.has(path) && isDirectoryInTree(tree, path));
  if (opening.length > 0) {
    tree.setExpandedPaths([...expanded, ...opening]);
  }
  return opening;
}

/** Shows a folder as loading from the moment it opens until its listing or failure arrives. */
export function showFolderLoading(tree: FileTree, state: FileTreeSyncState, path: string): void {
  if (tree.getDirectoryLoadState(path) !== "loading") {
    tree.beginChildLoad(path);
  }
  state.shownLoads.add(listingDirectory(path));
}

function presentLoadStates(tree: FileTree, state: FileTreeSyncState, args: FileTreeSyncArgs): void {
  for (const [directory, message] of args.folderErrors) {
    const path = `${directory}/`;
    if (
      directory === "" ||
      args.loadingDirectories.has(directory) ||
      !isDirectoryInTree(tree, path)
    ) {
      continue;
    }
    if (tree.getDirectoryLoadState(path) !== "error") {
      tree.beginChildLoad(path).fail(message);
    }
    state.shownLoads.add(directory);
  }
  for (const directory of state.shownLoads) {
    if (args.folderErrors.has(directory) || args.loadingDirectories.has(directory)) {
      continue;
    }
    state.shownLoads.delete(directory);
    const path = `${directory}/`;
    const listing = args.listings.get(directory);
    if (listing === undefined || !isDirectoryInTree(tree, path)) {
      continue;
    }
    // A read that finds a listed folder unchanged publishes no listing to complete its load.
    const loadState = tree.getDirectoryLoadState(path);
    if (loadState === "loading" || loadState === "error") {
      tree.replaceChildren(path, childListing(listing, args.listings));
    }
  }
}

/** Brings the tree's contents and load states up to date with the listings and search matches. */
export function syncFileTree(
  tree: FileTree,
  state: FileTreeSyncState,
  args: FileTreeSyncArgs,
): void {
  applyListings(tree, state, args.listings);
  if (!args.listings.has("")) {
    return;
  }
  applySearchAdditions(tree, state, args);
  presentLoadStates(tree, state, args);
}
