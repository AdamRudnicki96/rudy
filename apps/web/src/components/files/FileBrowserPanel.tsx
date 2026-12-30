import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { projectEntryPath, projectPanelPath } from "@t3tools/client-runtime/project-entry-path";
import { contextMenuSourceOf } from "../../contextMenuSource";

import { RefreshIcon } from "~/components/ui/refresh-icon";
import {
  type ContextMenuItem as TreeContextMenuItem,
  type ContextMenuOpenContext as TreeContextMenuOpenContext,
  FILE_TREE_TAG_NAME,
} from "@pierre/trees";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { ProjectEntry } from "@t3tools/contracts/project";
import { FileTree, useFileTree, useFileTreeSearch } from "@pierre/trees/react";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { resolveEventKeys } from "@t3tools/shared/keybindingMatching";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Cause from "effect/Cause";
import { part, plural, T, useGT, useMessages } from "gt-react";
import { ChevronsDownUpIcon, ChevronsUpDownIcon } from "lucide-react";
import {
  type ReactElement,
  type Ref,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { dismissChatOverlaysIn } from "~/components/chat/dismissChatOverlaysIn";
import { Button } from "~/components/ui/button";
import { SearchField } from "~/components/ui/search-field";
import { Skeleton } from "~/components/ui/skeleton";
import { toastManager } from "~/components/ui/toast";
import { useComposerHandleContext } from "~/composerHandleContext";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useTheme } from "~/hooks/useTheme";
import { useWorkspaceMutationRefresh } from "~/hooks/useWorkspaceMutationRefresh";
import { useFileContextMenu, type FileContextMenuAction } from "~/fileContextMenu";
import { readLocalApi } from "~/localApi";
import { T3_PIERRE_ICONS } from "~/pierre-icons";
import {
  PIERRE_TREE_UNSAFE_CSS,
  pierreTreeLabels,
  pierreTreeStyle,
  titleClippedPierreTreeRow,
} from "~/pierre-tree-theme";

import { joinHostPath } from "./filePath";
import { isMarkdownPreviewFile } from "./filePreviewMode";
import { createFileTreeDragMentionController } from "./fileTreeDragMention";
import { fileTreeGitStatus, repositoryPathPrefix, type WorkingTreeFile } from "./fileTreeGitStatus";
import {
  readExpandedDirectories,
  subscribeOncePerTask,
  writeExpandedDirectories,
} from "./fileTreeExpansion";
import {
  initialFileTree,
  listingDirectory,
  onlyChildFolders,
  parentDirectory,
  treePath,
} from "./fileTreeListings";
import {
  createFileTreeSyncState,
  isDirectoryInTree,
  openFolders,
  showFolderLoading,
  syncFileTree,
} from "./fileTreeSync";
import { keepRowInPlace, renderedTreeRows } from "./fileTreeViewport";
import { loadFileAncestors } from "./loadFileAncestors";
import { useDirectoryEntries } from "./useDirectoryEntries";
import { useFileCopy } from "./useFileCopy";
import { useFileDownload } from "./useFileDownload";
import { FileTreeGuideTrim } from "./FileTreeGuideTrim";
import { FileTreeSpeedSearchChip } from "./FileTreeSpeedSearchChip";
import { useFileTreeSpeedSearch } from "./useFileTreeSpeedSearch";
import { useProjectPathSearch } from "~/state/queries";
import { useEnvironmentQuerySelector } from "~/state/query";
import { vcsEnvironment } from "~/state/vcs";
import type { FileTabMode } from "~/rightPanelStore";
import { cn, isMacPlatform } from "~/lib/utils";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { type PreviewAction, subscribePreviewAction } from "../preview/previewActionBus";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

interface FileBrowserPanelProps {
  environmentId: EnvironmentId;
  cwd: string;
  projectName: string;
  selectedPath: string | null;
  selectedPathRevealId: number;
  onOpenFile: (relativePath: string, tabMode?: FileTabMode) => void;
  onOpenFilePreview?: (relativePath: string) => void;
  onSelectedFilesChange?: (paths: readonly string[]) => void;
  /** Host-folder entries use absolute paths. Avoid full traversal: disable expand-all and search only
   * loaded folders. */
  hostFolder?: boolean;
  onRefreshSelectedFile?: () => void;
  workspaceMutationId: string | null;
  answersPanelFind?: boolean;
}

function RefreshFilesButton(props: { isPending: boolean; onRefresh: () => void }) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={gt`Refresh workspace files`}
          onClick={props.onRefresh}
        />
      }
      label={props.isPending ? gt`Refreshing…` : gt`Refresh files`}
    >
      <RefreshIcon refreshing={props.isPending} />
    </SharedTooltipTrigger>
  );
}

function FileSearchField({
  ref,
  ...props
}: {
  ariaLabel: string;
  name: string;
  onClose: () => void;
  onValueChange: (value: string) => void;
  ref: Ref<HTMLInputElement>;
  value: string;
}) {
  const gt = useGT();
  return (
    // Native search inputs clear on Escape even during IME composition.
    <SearchField
      dir="ltr"
      className="flex-1"
      ref={ref}
      type="text"
      role="searchbox"
      name={props.name}
      value={props.value}
      aria-label={props.ariaLabel}
      placeholder={gt`Search files`}
      data-workspace-focus-default
      spellCheck={false}
      onChange={(event) => props.onValueChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing || event.keyCode === 229)
          return;
        if (props.value || event.repeat) {
          event.preventDefault();
          event.stopPropagation();
          if (props.value) props.onClose();
          return;
        }
        props.onClose();
        event.currentTarget.blur();
      }}
    />
  );
}

interface TreeEntries {
  /** Listed entries, then search matches the listings do not hold yet. */
  readonly entries: readonly ProjectEntry[];
  readonly entriesByPath: ReadonlyMap<string, ProjectEntry>;
  readonly listedPaths: ReadonlySet<string>;
  readonly hasDirectories: boolean;
  readonly expandableDirectoryPaths: readonly string[];
  readonly isEveryFolderOpen: boolean;
}

function buildTreeEntries(
  directoryEntries: readonly ProjectEntry[],
  searchMatches: readonly ProjectEntry[],
  expandedFolders: ReadonlySet<string>,
): TreeEntries {
  const entriesByPath = new Map(directoryEntries.map((entry) => [entry.path, entry]));
  const listedPaths = new Set(entriesByPath.keys());
  for (const entry of searchMatches) {
    if (!entriesByPath.has(entry.path)) {
      entriesByPath.set(entry.path, entry);
    }
    const segments = entry.path.split("/");
    for (let index = 1; index < segments.length; index++) {
      const path = segments.slice(0, index).join("/");
      if (!entriesByPath.has(path)) {
        entriesByPath.set(path, { path, kind: "directory" });
      }
    }
  }
  const directories = directoryEntries.filter((entry) => entry.kind === "directory");
  // Expanding a folder lists it, and an ignored one such as `node_modules` can hold tens of
  // thousands, so expand all skips ignored folders. They still open by hand.
  const expandableDirectoryPaths = directories.filter((entry) => !entry.ignored).map(treePath);
  return {
    entries: [...entriesByPath.values()],
    entriesByPath,
    listedPaths,
    hasDirectories: directories.length > 0,
    expandableDirectoryPaths,
    isEveryFolderOpen:
      expandableDirectoryPaths.length > 0 &&
      expandableDirectoryPaths.every((path) => expandedFolders.has(path)),
  };
}

function isSameSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) {
    return false;
  }
  for (const value of left) {
    if (!right.has(value)) {
      return false;
    }
  }
  return true;
}

const noEntries: readonly ProjectEntry[] = [];
const noChangedFiles: readonly WorkingTreeFile[] = [];

// A symlink to its own parent lists itself as an only child without end.
const MAX_FOLDERS_OPENED_WITH_PARENT = 16;

const skeletonRows = [
  { depth: 0, width: "42%" },
  { depth: 0, width: "36%" },
  { depth: 1, width: "48%" },
  { depth: 1, width: "30%" },
  { depth: 1, width: "54%" },
  { depth: 0, width: "40%" },
  { depth: 0, width: "28%" },
  { depth: 1, width: "46%" },
  { depth: 0, width: "34%" },
  { depth: 0, width: "50%" },
  { depth: 0, width: "26%" },
  { depth: 0, width: "38%" },
];

interface FileTreeSkeletonProps {
  rowHeight: number;
}

function FileTreeSkeleton({ rowHeight }: FileTreeSkeletonProps): ReactElement {
  return (
    <div aria-hidden className="min-h-0 flex-1 overflow-hidden">
      {skeletonRows.map((row) => (
        <div
          key={row.width}
          className="flex items-center gap-1.5"
          style={{ height: rowHeight, paddingInlineStart: 13 + row.depth * 19 }}
        >
          <Skeleton className="size-3.5 shrink-0" />
          <Skeleton className="h-2.5" style={{ width: row.width }} />
        </div>
      ))}
    </div>
  );
}

export default function FileBrowserPanel({
  environmentId,
  cwd,
  projectName,
  selectedPath: requestedPath,
  selectedPathRevealId,
  onOpenFile,
  onOpenFilePreview,
  onSelectedFilesChange,
  onRefreshSelectedFile,
  workspaceMutationId,
  hostFolder = false,
  answersPanelFind = false,
}: FileBrowserPanelProps) {
  const selectedPath =
    requestedPath && !hostFolder ? projectEntryPath(requestedPath) : requestedPath;
  const hostEntryPath = (path: string) => joinHostPath(cwd, path);
  const panelPath = hostFolder ? hostEntryPath : projectPanelPath;
  const gt = useGT();
  const messages = useMessages();
  const { resolvedTheme } = useTheme();
  const composerRef = useComposerHandleContext();
  const view = useOwnerWindow();
  const fileContextMenu = useFileContextMenu(environmentId);
  const downloadFile = useFileDownload(environmentId);
  const copyFile = useFileCopy(environmentId);
  const {
    directories,
    entries: directoryEntries,
    folderErrors,
    load,
    refresh,
    revalidate,
    ready,
    error,
    isPending,
    loadingDirectories,
  } = useDirectoryEntries(environmentId, cwd);
  const [query, setQuery] = useState("");
  const rebuildingTreeRef = useRef(false);
  const [expandAll, setExpandAll] = useState(false);
  const pathSearch = useProjectPathSearch(
    { environmentId, cwd: hostFolder ? null : cwd, query: query.trim().slice(0, 256) },
    200,
    undefined,
    messages,
  );
  const workingTree = useEnvironmentQuerySelector(
    hostFolder
      ? null
      : vcsEnvironment.status({
          environmentId,
          input: { cwd, includeRemote: false, omitWorkingTreeFiles: false },
        }),
    (result) => (AsyncResult.isSuccess(result) ? result.value.workingTree : null),
  );
  const changedFiles = workingTree?.files ?? noChangedFiles;
  const repositoryPrefix = repositoryPathPrefix(cwd, workingTree?.rootPath);
  const isSearching = query.trim().length > 0;
  // A pending search keeps its last matches, so the tree does not drop and re-add them per key.
  const searchMatches = isSearching ? pathSearch.entries : noEntries;
  const expansionRoot = `${environmentId}:${cwd}`;
  // The tree starts from the listings the panel already holds, with the saved folders among them
  // open. The rest of the saved folders open together once listed.
  const [restored] = useState(() => {
    const saved = readExpandedDirectories(expansionRoot);
    const initial = initialFileTree(directoryEntries, directories, saved);
    const opened = new Set(initial.expandedPaths);
    return {
      initial,
      sync: createFileTreeSyncState(initial.applied),
      pendingExpandedPaths: new Set(saved.filter((path) => !opened.has(path))),
    };
  });
  // Asking the tree per folder costs a path lookup each, on every tree change: quadratic in expand all.
  const [expandedFolders, setExpandedFolders] = useState<ReadonlySet<string>>(
    () => new Set(restored.initial.expandedPaths),
  );
  const {
    entries,
    entriesByPath,
    listedPaths,
    hasDirectories,
    expandableDirectoryPaths,
    isEveryFolderOpen: allDirectoriesExpanded,
  } = buildTreeEntries(directoryEntries, searchMatches, expandedFolders);
  const entriesByPathRef = useRef(entriesByPath);
  const loadingDirectoriesRef = useRef(loadingDirectories);
  const listingsRef = useRef(directories);
  const expandedPathsRef = useRef<ReadonlySet<string>>(new Set(restored.initial.expandedPaths));
  // Folders just opened and not listed yet, with how many only-child folders may open below each.
  // Pierre merges such a chain into one row that takes its open state from the last folder.
  const openingPathsRef = useRef(new Map<string, number>());
  const cancelRowAnchorRef = useRef<() => void>(() => {});
  const panelRef = useRef<HTMLDivElement>(null);
  const syncingSelectionRef = useRef(false);
  const selectedFilesRef = useRef<readonly string[]>([]);
  const treeSelectionPathRef = useRef<string | null>(null);
  const handledRevealRef = useRef<{ path: string; revealId: number } | null>(null);
  // Tree path of the revealed row. Folders restored or loaded later insert rows above it, so it
  // keeps its place on screen until the user takes over the scroll position.
  const followedRevealRef = useRef<string | null>(null);

  // Shadow-DOM row rects are unreliable; capture the composed contextmenu event's viewport position.
  const contextMenuPointerRef = useRef<{
    x: number;
    y: number;
    at: number;
    source: ContextMenuSource;
  } | null>(null);

  const showEntryContextMenu = useStableCallback(
    (item: TreeContextMenuItem, context: TreeContextMenuOpenContext) => {
      const api = readLocalApi();
      if (!api) {
        context.close();
        return;
      }
      const relativePath = item.path.replace(/\/$/, "");
      const mention = serializeComposerFileLink(panelPath(relativePath));
      const pointer = contextMenuPointerRef.current;
      const pointerIsFresh = pointer !== null && performance.now() - pointer.at < 1000;
      const anchorRect = context.anchorElement.getBoundingClientRect();
      const position = pointerIsFresh
        ? { x: pointer.x, y: pointer.y }
        : { x: anchorRect.left, y: anchorRect.bottom };
      const fileTarget = {
        environmentId,
        filePath: relativePath,
        workspaceRoot: cwd,
        isDirectory: item.kind === "directory",
      };
      const fileMenuItems = fileContextMenu.buildItems(fileTarget);
      const isFile = entriesByPathRef.current.get(relativePath)?.kind === "file";
      const selectedFiles = selectedFilesRef.current;
      const downloadPaths = selectedFiles.includes(item.path) ? selectedFiles : [item.path];
      const count = downloadPaths.length;
      const canOpenPreview =
        onOpenFilePreview !== undefined &&
        entriesByPathRef.current.get(relativePath)?.kind === "file" &&
        isMarkdownPreviewFile(relativePath);
      // The app menu owns focus; the tree's outside-click handler would dismiss it before click.
      context.close({ restoreFocus: !pointerIsFresh });
      void settlePromise(async () => {
        const clicked = await api.contextMenu.show(
          [
            ...(isFile ? [{ id: "open-in-new-tab", label: gt`Open in new tab` }] : []),
            ...(canOpenPreview ? [{ id: "open-preview", label: gt`Open preview` }] : []),
            ...fileMenuItems,
            ...(downloadFile && item.kind !== "directory"
              ? [
                  {
                    id: "download",
                    label:
                      count > 1
                        ? gt`${plural({ count }, { one: part`Download ${{ count }} file`, other: part`Download ${{ count }} files` })}`
                        : gt({ context: "verb, saves a file" })`Download`,
                  },
                ]
              : []),
            ...(copyFile && item.kind !== "directory"
              ? [{ id: "copy-file", label: gt`Copy file` }]
              : []),
            { id: "copy-path", label: gt`Copy path` },
            { id: "copy-mention", label: gt`Copy mention` },
            { id: "add-to-chat", label: gt`Add to chat` },
          ],
          position,
          pointerIsFresh ? pointer.source : undefined,
        );
        if (clicked === null) return;
        // Open-with submenu ids are absent from the top-level item list.
        const isFileMenuAction =
          fileMenuItems.some((entry) => entry.id === clicked) || clicked.startsWith("editor:");
        if (isFileMenuAction) {
          await fileContextMenu.activate(clicked as FileContextMenuAction, fileTarget);
          return;
        }
        if (clicked === "open-in-new-tab") {
          onOpenFile(panelPath(relativePath), "kept");
          return;
        }
        if (clicked === "open-preview") {
          onOpenFilePreview?.(panelPath(relativePath));
          return;
        }
        if (clicked === "download") {
          downloadFile?.(cwd, downloadPaths.map(projectPanelPath));
          return;
        }
        if (clicked === "copy-file") {
          copyFile?.(cwd, projectPanelPath(relativePath));
          return;
        }
        if (clicked === "copy-path" || clicked === "copy-mention") {
          const copyingPath = clicked === "copy-path";
          try {
            await writeTextToClipboard(copyingPath ? joinHostPath(cwd, relativePath) : mention);
          } catch (error) {
            toastManager.add({
              type: "error",
              title: copyingPath ? gt`Failed to copy path` : gt`Failed to copy mention`,
              description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
            });
          }
          return;
        }
        if (clicked === "add-to-chat") {
          const composer = composerRef?.current;
          if (!composer) {
            toastManager.add({
              type: "error",
              title: gt`Unable to add to chat`,
              description: gt`Open a chat for this project and try again.`,
            });
            return;
          }
          const inserted = composer.insertTextAtEnd(`${mention} `, { ensureLeadingBoundary: true });
          if (!inserted) {
            toastManager.add({
              type: "error",
              title: gt`Unable to add to chat`,
              description: gt`The chat isn't ready to accept input right now.`,
            });
            return;
          }
          dismissChatOverlaysIn(view);
        }
      }).then((result) => {
        if (!AsyncResult.isSuccess(result)) throw Cause.squash(result.cause);
      });
    },
  );

  const loadDirectory = useStableCallback(load);
  const revalidateDirectory = useStableCallback(revalidate);
  const stablePanelPath = useStableCallback(panelPath);
  const [dragMention] = useState(() =>
    createFileTreeDragMentionController({ mentionPath: stablePanelPath }),
  );
  const handleSelectionChange = useStableCallback((selectedPaths: ReadonlyArray<string>) => {
    // Update drag selection even for reveals so subsequent drags cannot use stale paths.
    dragMention.handleSelectionChange(selectedPaths);
    selectedFilesRef.current = selectedPaths.filter((path) => !path.endsWith("/"));
    onSelectedFilesChange?.(selectedFilesRef.current.map(panelPath));
    if (syncingSelectionRef.current) return;
    if (dragMention.isDragInProgress()) return;
    const selectedPath = selectedPaths.at(-1)?.replace(/\/$/, "");
    if (selectedPath && entriesByPathRef.current.get(selectedPath)?.kind === "file") {
      treeSelectionPathRef.current = selectedPath;
      onOpenFile(panelPath(selectedPath), "preview");
    }
  });
  const { model } = useFileTree({
    composition: {
      contextMenu: {
        triggerMode: "right-click",
        onOpen: (item, context) => {
          showEntryContextMenu(item, context);
        },
      },
    },
    dragAndDrop: { canDrop: () => false },
    density: "compact",
    fileTreeSearchMode: "hide-non-matches",
    flattenEmptyDirectories: true,
    initialExpansion: "closed",
    initialExpandedPaths: restored.initial.expandedPaths,
    icons: T3_PIERRE_ICONS,
    labels: pierreTreeLabels(gt),
    onSelectionChange: handleSelectionChange,
    paths: restored.initial.paths,
    renderRowDecoration: ({ item, row }) => {
      const path = item.path.replace(/\/$/, "");
      const open = row.kind === "directory" && row.isExpanded;
      // Pierre calls this for the rows it renders, which is the only sign of what is on screen.
      revalidateDirectory(open ? path : path.slice(0, Math.max(0, path.lastIndexOf("/"))));
      return open && loadingDirectoriesRef.current.has(path)
        ? { icon: "t3-tree-icon-loading", title: gt`Loading…` }
        : null;
    },
    search: false,
    stickyFolders: true,
    // Pierre reports a trimmed, lowercased query; only its close (Escape in the tree) changes the field.
    onSearchChange: (value) => {
      if (value === null && !rebuildingTreeRef.current) setQuery("");
    },
    unsafeCSS: PIERRE_TREE_UNSAFE_CSS,
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- makes the Pierre tree model re-render row decorations when loading directories change
  useEffect(() => {
    if (loadingDirectoriesRef.current === loadingDirectories) return;
    loadingDirectoriesRef.current = loadingDirectories;
    model.setComposition(model.getComposition());
  }, [loadingDirectories, model]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the selection lives in the Pierre tree model, which is gone once this panel unmounts
  useEffect(() => () => onSelectedFilesChange?.([]), [onSelectedFilesChange]);
  const search = useFileTreeSearch(model);
  const speedSearch = useFileTreeSpeedSearch({ model });
  // Pierre restores the unfiltered tree when a search has no matches.
  const hasNoSearchMatches = search.value.trim().length > 0 && search.matchingPaths.length === 0;
  const isTreeShown = ready && !hasNoSearchMatches;
  const collapsesAll = expandAll || allDirectoriesExpanded;
  const toggleAllDirectories = (): void => {
    const expanded = !(expandAll || allDirectoriesExpanded);
    setExpandAll(expanded);
    if (expanded) {
      openFolders(model, expandableDirectoryPaths);
    } else {
      model.setExpandedPaths([]);
    }
  };
  const closeSearch = () => {
    setQuery("");
    search.close();
  };
  const searchInputRef = useRef<HTMLInputElement>(null);
  const focusSearch = () => {
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  };
  const onPanelAction = useEffectEvent((action: PreviewAction) => {
    // Hidden panel tabs stay mounted; only the visible Files tab answers.
    if (action === "find" && searchInputRef.current?.getClientRects().length) focusSearch();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the panel find command, which fires while focus is anywhere in the right panel
  useEffect(() => {
    if (!answersPanelFind) return;
    return subscribePreviewAction(onPanelAction, view);
  }, [answersPanelFind, view]);

  const trackExpansion = useStableCallback((): void => {
    const expanded = new Set(model.getExpandedPaths());
    setExpandedFolders((current) => (isSameSet(current, expanded) ? current : expanded));
    const previous = expandedPathsRef.current;
    expandedPathsRef.current = expanded;
    let changed = false;
    for (const path of expanded) {
      if (previous.has(path)) {
        continue;
      }
      changed = true;
      restored.pendingExpandedPaths.delete(path);
      if (!openingPathsRef.current.has(path)) {
        openingPathsRef.current.set(path, MAX_FOLDERS_OPENED_WITH_PARENT);
      }
      const directory = listingDirectory(path);
      if (!listingsRef.current.has(directory)) {
        showFolderLoading(model, restored.sync, path);
        void loadDirectory(directory);
      }
    }
    for (const path of previous) {
      if (expanded.has(path)) {
        continue;
      }
      changed = true;
      openingPathsRef.current.delete(path);
      // A listing that drops an open folder closes it too, which does not end expand all.
      if (isDirectoryInTree(model, path)) {
        setExpandAll(false);
      }
    }
    if (!changed) {
      return;
    }
    writeExpandedDirectories(expansionRoot, [...expanded, ...restored.pendingExpandedPaths]);
    openFolders(
      model,
      onlyChildFolders(openingPathsRef.current, listingsRef.current, entriesByPathRef.current),
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the Pierre tree model, the only source of folders opened and closed by clicks, keys, reveals and expand all
  useEffect(() => subscribeOncePerTask(model, trackExpansion), [model, trackExpansion]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- lists the saved open folders at mount, so they reopen together rather than one level per round trip
  useEffect(() => {
    for (const path of restored.pendingExpandedPaths) {
      void loadDirectory(listingDirectory(path));
    }
  }, [loadDirectory, restored]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- applies listings, search matches, load states and pending opens to the imperative Pierre tree model before paint, keeping the row under the user's eyes in place
  useLayoutEffect(() => {
    entriesByPathRef.current = entriesByPath;
    listingsRef.current = directories;
    cancelRowAnchorRef.current = keepRowInPlace(model, followedRevealRef.current, () => {
      syncFileTree(model, restored.sync, {
        listings: directories,
        listedPaths,
        searchMatches,
        loadingDirectories,
        folderErrors,
      });
      if (!directories.has("")) {
        return;
      }
      const pending = [...restored.pendingExpandedPaths];
      // Saved folders open in one step once all of them are listed or failed.
      if (!pending.some((path) => loadingDirectories.has(listingDirectory(path)))) {
        const opened = openFolders(
          model,
          pending.filter((path) => directories.has(listingDirectory(path))),
        );
        for (const path of opened) {
          restored.pendingExpandedPaths.delete(path);
        }
        expandedPathsRef.current = new Set([...expandedPathsRef.current, ...opened]);
      }
      openFolders(model, onlyChildFolders(openingPathsRef.current, directories, entriesByPath));
      if (expandAll && !isSearching) {
        // Most folders are open already; checking each against the tree is a path lookup apiece.
        const known = expandedPathsRef.current;
        openFolders(
          model,
          expandableDirectoryPaths.filter((path) => !known.has(path)),
        );
      }
    });
  }, [
    directories,
    entriesByPath,
    expandAll,
    expandableDirectoryPaths,
    folderErrors,
    isSearching,
    listedPaths,
    loadingDirectories,
    model,
    restored,
    searchMatches,
  ]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes ignored and changed-file status into the imperative Pierre tree model before paint
  useLayoutEffect(() => {
    model.setGitStatus(
      fileTreeGitStatus({ entries, files: changedFiles, prefix: repositoryPrefix }),
    );
  }, [changedFiles, entries, model, repositoryPrefix]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the selected file's ancestor directories and aborts on cleanup
  useEffect(() => {
    if (!selectedPath) return;
    const controller = new AbortController();
    void loadFileAncestors(selectedPath, load, { signal: controller.signal });
    return () => {
      controller.abort();
    };
  }, [load, selectedPath]);
  const revalidateRenderedRows = useStableCallback((): void => {
    for (const row of renderedTreeRows(model)) {
      revalidateDirectory(row.isExpanded ? listingDirectory(row.path) : parentDirectory(row.path));
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads again the stale folders behind the rows on screen, which only the tree's shadow DOM shows and its scroll events change
  useEffect(() => {
    const root = isTreeShown
      ? panelRef.current?.querySelector(FILE_TREE_TAG_NAME)?.shadowRoot
      : undefined;
    if (!root) {
      return;
    }
    let frame: number | null = null;
    const schedule = (): void => {
      if (frame === null) {
        frame = requestAnimationFrame(() => {
          frame = null;
          revalidateRenderedRows();
        });
      }
    };
    schedule();
    root.addEventListener("scroll", schedule, { capture: true, passive: true });
    const unsubscribe = model.subscribe(schedule);
    return () => {
      root.removeEventListener("scroll", schedule, { capture: true });
      unsubscribe();
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    };
  }, [isTreeShown, model, revalidateRenderedRows]);
  // Search opens every match itself, so only a click tells which folder to list.
  const loadDirectoryOpenedInSearch = (path: string) => {
    const item = model.getItem(path);
    if (!model.isSearchOpen() || !item || !("isExpanded" in item)) return;
    if (item.isExpanded()) {
      openingPathsRef.current.delete(path);
      return;
    }
    openingPathsRef.current.set(path, MAX_FOLDERS_OPENED_WITH_PARENT);
    // A match can sit below folders that are not listed yet. The trailing slash includes the folder.
    void loadFileAncestors(path, load);
  };
  const stopFollowingReveal = () => {
    followedRevealRef.current = null;
  };
  const endRowDrag = () =>
    dragMention.handleDragEnd(
      (path) => model.getItem(path)?.deselect(),
      (path) => model.getItem(path)?.select(),
    );
  const handlePanelPointerDown = (): void => {
    stopFollowingReveal();
    speedSearch.close();
    endRowDrag();
  };
  const handleSearchValueChange = (value: string) => {
    if (value.trim().length === 0) search.close();
    else search.setValue(value);
    setQuery(value);
  };
  const refreshDirectories = (): void => {
    refresh();
    revalidateRenderedRows();
  };
  const handleRefresh = () => {
    refreshDirectories();
    if (query.trim()) pathSearch.refresh();
    onRefreshSelectedFile?.();
  };
  useWorkspaceMutationRefresh({
    mutationId: workspaceMutationId,
    refresh: () => {
      refreshDirectories();
      if (query.trim()) pathSearch.refresh();
    },
    resourceKey: `files:${environmentId}:${cwd}`,
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reveals an externally selected path in the Pierre tree model by expanding, selecting and scrolling
  useEffect(() => {
    if (!selectedPath) {
      handledRevealRef.current = null;
      followedRevealRef.current = null;
      return;
    }
    const selectedKind = entriesByPath.get(selectedPath)?.kind;
    if (selectedKind === undefined) {
      handledRevealRef.current = null;
      return;
    }
    const revealRequest = { path: selectedPath, revealId: selectedPathRevealId };
    const handledReveal = handledRevealRef.current;
    // Refresh rebuilds treePaths; replaying handled reveals would close search and steal focus.
    if (
      handledReveal?.path === revealRequest.path &&
      handledReveal.revealId === revealRequest.revealId
    ) {
      return;
    }
    const selectedTreePath = selectedKind === "directory" ? `${selectedPath}/` : selectedPath;
    const selectedItem = model.getItem(selectedTreePath);
    if (!selectedItem) return;

    // Reveal only external selections; tree selections are visible and re-revealing would close search.
    const selectedInTree = model
      .getSelectedPaths()
      .some((path) => path.replace(/\/$/, "") === selectedPath);
    if (selectedInTree && treeSelectionPathRef.current === selectedPath) {
      treeSelectionPathRef.current = null;
      handledRevealRef.current = revealRequest;
      followedRevealRef.current = null;
      return;
    }
    treeSelectionPathRef.current = null;
    handledRevealRef.current = revealRequest;

    syncingSelectionRef.current = true;
    setQuery("");
    model.closeSearch();
    for (const path of model.getSelectedPaths()) {
      model.getItem(path)?.deselect();
    }

    // Directory paths include trailing slashes; ancestor lookups must match.
    const segments = selectedPath.split("/");
    const folders = segments
      .slice(0, -1)
      .map((_, index) => `${segments.slice(0, index + 1).join("/")}/`);
    if (selectedKind === "directory") {
      folders.push(selectedTreePath);
    }
    openFolders(model, folders);
    selectedItem.select();
    // A row anchor queued in this task for rows inserted above would undo the reveal's scroll.
    cancelRowAnchorRef.current();
    model.scrollToPath(selectedTreePath, {
      focus: true,
      offset: "center",
    });
    followedRevealRef.current = selectedTreePath;
    queueMicrotask(() => {
      syncingSelectionRef.current = false;
    });
  }, [entriesByPath, model, selectedPath, selectedPathRevealId]);

  const isStatusVisible = ready && hasNoSearchMatches;

  return (
    <div
      ref={panelRef}
      className="flex min-h-0 flex-1 flex-col bg-background"
      data-file-browser-panel={`${environmentId}:${cwd}`}
      data-panel-find-responder={answersPanelFind ? "" : undefined}
      // Capture runs before the tree's shadow-internal row handler opens the menu.
      onContextMenuCapture={(event) => {
        contextMenuPointerRef.current = {
          x: event.clientX,
          y: event.clientY,
          at: event.timeStamp,
          source: contextMenuSourceOf(event),
        };
      }}
      // Capture dragstart before the tree selects the row so selection sees the drag flag.
      onDragStartCapture={(event) => dragMention.handleDragStart(event.nativeEvent)}
      // The tree cancels row drags during a search, and a cancelled drag gets no dragend.
      onDragStart={(event) => {
        if (event.isDefaultPrevented()) endRowDrag();
      }}
      onDragEnd={endRowDrag}
      onWheel={stopFollowingReveal}
      onPointerDown={handlePanelPointerDown}
      onTouchStart={stopFollowingReveal}
      onKeyDownCapture={speedSearch.handleKeyDownCapture}
      onBlur={speedSearch.handleBlur}
      onKeyDown={(event) => {
        stopFollowingReveal();
        const isModPressed = isMacPlatform(navigator.platform) ? event.metaKey : event.ctrlKey;
        if (!isModPressed || event.altKey || event.shiftKey || !resolveEventKeys(event).has("f"))
          return;
        event.preventDefault();
        focusSearch();
      }}
    >
      <div
        className="flex h-10 min-h-10 shrink-0 items-center gap-1 bg-background px-2 in-data-[preview-panel-mode=inline]:mb-1 in-data-[preview-panel-mode=inline]:h-9 in-data-[preview-panel-mode=inline]:min-h-9"
        data-surface-subheader
      >
        <RefreshFilesButton isPending={isPending} onRefresh={handleRefresh} />
        <FileSearchField
          ref={searchInputRef}
          name="project-files-search"
          ariaLabel={gt`Search ${{ projectName }} files`}
          value={query}
          onValueChange={handleSearchValueChange}
          onClose={closeSearch}
        />
        {hasDirectories && !hostFolder ? (
          <SharedTooltipTrigger
            render={
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={collapsesAll ? gt`Collapse all folders` : gt`Expand all folders`}
                onClick={toggleAllDirectories}
              />
            }
            label={collapsesAll ? gt`Collapse all folders` : gt`Expand all folders`}
          >
            {collapsesAll ? (
              <ChevronsDownUpIcon className="size-3.5" />
            ) : (
              <ChevronsUpDownIcon className="size-3.5" />
            )}
          </SharedTooltipTrigger>
        ) : null}
      </div>
      {error || pathSearch.error ? (
        <button
          type="button"
          onClick={handleRefresh}
          className="p-4 text-left text-xs leading-relaxed text-destructive-foreground"
        >
          {gt`${{ error: error ?? pathSearch.error }} Click to retry.`}
        </button>
      ) : null}
      {query.trim() && pathSearch.truncated && !pathSearch.isPending ? (
        <div className="px-3 py-1 text-xs text-muted-foreground">
          <T>More matches available. Refine your search.</T>
        </div>
      ) : null}
      {((!ready && !error) || pathSearch.isPending) && (
        <div
          role="status"
          className={cn({
            "sr-only": !isStatusVisible,
            "px-3 py-1 text-xs text-muted-foreground": isStatusVisible,
          })}
        >
          <T>Loading files…</T>
        </div>
      )}
      {!ready && !error && <FileTreeSkeleton rowHeight={model.getItemHeight()} />}
      {ready && hasNoSearchMatches ? (
        !isPending && !pathSearch.isPending && !error && !pathSearch.error ? (
          <div role="status" className="px-3 py-4 text-xs text-muted-foreground">
            <T>No matching files.</T>
          </div>
        ) : null
      ) : null}
      {isTreeShown && (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <FileTree
            model={model}
            aria-label={gt`${{ projectName }} files`}
            className="min-h-0 flex-1 overflow-hidden"
            onClickCapture={(event) => {
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey ||
                dragMention.isDragInProgress()
              ) {
                return;
              }
              const row = event.nativeEvent
                .composedPath()
                .find((node) => node instanceof HTMLElement && node.hasAttribute("data-item-path"));
              const path = row instanceof HTMLElement ? row.getAttribute("data-item-path") : null;
              if (!path) return;
              if (path.endsWith("/")) {
                loadDirectoryOpenedInSearch(path);
                return;
              }
              // Pierre emits no change for its sole selected row; read before the click to avoid double opens.
              const selected = model.getSelectedPaths();
              if (selected.length !== 1 || selected[0] !== path) return;
              if (entriesByPathRef.current.get(path)?.kind !== "file") return;
              treeSelectionPathRef.current = path;
              onOpenFile(panelPath(path), event.detail >= 2 ? "kept" : "preview");
            }}
            style={pierreTreeStyle(resolvedTheme)}
            onPointerOver={titleClippedPierreTreeRow}
          />
          <FileTreeGuideTrim model={model} />
          <FileTreeSpeedSearchChip search={speedSearch.search} />
        </div>
      )}
    </div>
  );
}
