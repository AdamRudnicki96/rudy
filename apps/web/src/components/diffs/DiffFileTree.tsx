import type { GitStatusEntry } from "@pierre/trees";
import { FileTree, useFileTree } from "@pierre/trees/react";
import { T, useGT } from "gt-react";
import { ChevronsDownUpIcon, ChevronsUpDownIcon } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import {
  PIERRE_TREE_UNSAFE_CSS,
  pierreTreeLabels,
  pierreTreeStyle,
  titleClippedPierreTreeRow,
} from "~/pierre-tree-theme";

import { areAllDirectoriesExpanded, subscribeOncePerTask } from "../files/fileTreeExpansion";
import { FileTreeSpeedSearchChip } from "../files/FileTreeSpeedSearchChip";
import { FileTreeGuideTrim } from "../files/FileTreeGuideTrim";
import { openFolders } from "../files/fileTreeSync";
import { keepRowInPlace } from "../files/fileTreeViewport";
import { useFileTreeSpeedSearch } from "../files/useFileTreeSpeedSearch";
import { Button } from "../ui/button";
import {
  buildDiffFileTreeUpdates,
  collectDirectoryPaths,
  compareDiffFileTreeEntries,
  diffFileTreeModel,
  diffFileTreePositions,
  type DiffFileTreeEntry,
  keepsSiblingOrder,
} from "./diffFileTree.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export type { DiffFileTreeEntry } from "./diffFileTree.logic";

// Session-only: a remounted tree with the same expansionKey collapses the folders it left collapsed,
// including folders from later diff pages once they load again.
const collapsedDirectoriesByExpansionKey = new Map<string, ReadonlyArray<string>>();
const handledRevealsByExpansionKey = new Map<
  string,
  { path: string; revealRequestId: number | string }
>();
const MAX_HANDLED_REVEALS = 128;

function rememberHandledReveal(
  expansionKey: string,
  reveal: { path: string; revealRequestId: number | string },
) {
  handledRevealsByExpansionKey.delete(expansionKey);
  handledRevealsByExpansionKey.set(expansionKey, reveal);
  const [oldest] = handledRevealsByExpansionKey.keys();
  if (handledRevealsByExpansionKey.size > MAX_HANDLED_REVEALS && oldest !== undefined) {
    handledRevealsByExpansionKey.delete(oldest);
  }
}

interface DiffFileTreeProps {
  readonly entries: ReadonlyArray<DiffFileTreeEntry>;
  readonly expansionKey?: string | undefined;
  readonly onSelectFile: (path: string) => void;
  readonly selectedPath?: string | null;
  readonly revealRequestId?: number | string;
  readonly ariaLabel: string;
  readonly headerAccessory?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}

export function DiffFileTree({
  entries,
  expansionKey,
  onSelectFile,
  selectedPath = null,
  revealRequestId = 0,
  ariaLabel,
  headerAccessory,
  footer,
  className,
}: DiffFileTreeProps) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const paths = entries.map((entry) => entry.path);
  const presented = diffFileTreeModel(paths);
  const modelPaths = presented.paths;
  const icons = presented.icons;
  const directoryPaths = presented.directoryPaths;
  const positions = diffFileTreePositions(modelPaths);
  const [ordering] = useState(() => {
    let currentPositions = positions;
    return {
      sort: compareDiffFileTreeEntries(() => currentPositions),
      current: () => currentPositions,
      update: (nextPositions: ReadonlyMap<string, number>) => {
        currentPositions = nextPositions;
      },
    };
  });
  const gitStatus: ReadonlyArray<GitStatusEntry> = entries.map((entry) => ({
    path: presented.modelPath(entry.path),
    status: entry.status,
  }));
  const syncingSelectionRef = useRef(false);
  const handledRevealRef = useRef<{
    path: string;
    revealRequestId: number | string;
  } | null>(null);
  const mountedPresentationRef = useRef<ReturnType<typeof diffFileTreeModel> | null>(null);
  const cancelRowAnchorRef = useRef<() => void>(() => {});

  // The tree model keeps the first selection handler it was given.
  const handleSelectionChange = useStableCallback((selectedPaths: ReadonlyArray<string>) => {
    if (syncingSelectionRef.current) return;
    const modelPath = selectedPaths.at(-1);
    if (modelPath && modelPaths.includes(modelPath)) {
      onSelectFile(presented.selectionPath(modelPath));
    }
  });

  const { model } = useFileTree({
    density: "compact",
    flattenEmptyDirectories: true,
    initialExpansion: "open",
    icons,
    labels: pierreTreeLabels(gt),
    onSelectionChange: handleSelectionChange,
    paths: modelPaths,
    search: false,
    stickyFolders: true,
    sort: ordering.sort,
    unsafeCSS: PIERRE_TREE_UNSAFE_CSS,
  });
  const speedSearch = useFileTreeSpeedSearch({ model });
  const syncedSelectionModelRef = useRef<typeof model | null>(null);
  // The folders shown under expansionKey that already have their saved state applied.
  const appliedDirectories = useRef<{ key: string; paths: ReadonlySet<string> } | null>(null);
  const rememberCollapsedDirectories = useStableCallback(() => {
    const applied = appliedDirectories.current;
    if (expansionKey === undefined || applied?.key !== expansionKey) return;
    // Folders not loaded right now keep their saved state.
    const collapsed = new Set(collapsedDirectoriesByExpansionKey.get(expansionKey));
    for (const path of applied.paths) {
      const directory = model.getItem(path);
      if (directory === null || !("isExpanded" in directory)) continue;
      if (directory.isExpanded()) collapsed.delete(path);
      else collapsed.add(path);
    }
    collapsedDirectoriesByExpansionKey.set(expansionKey, [...collapsed]);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records folder collapses from the imperative Pierre file tree model
  useEffect(
    () => subscribeOncePerTask(model, rememberCollapsedDirectories),
    [model, rememberCollapsedDirectories],
  );
  const allDirectoriesExpanded = useSyncExternalStore(
    (listener) => subscribeOncePerTask(model, listener),
    () => areAllDirectoriesExpanded(model, directoryPaths),
  );
  const toggleAllDirectories = (): void => {
    model.setExpandedPaths(allDirectoriesExpanded ? [] : directoryPaths);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes the icon set into the imperative Pierre file tree model
  useEffect(() => {
    model.setIcons(icons);
  }, [icons, model]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- applies path updates, ordering, open folders and git status to the imperative Pierre file tree model before paint
  useLayoutEffect(() => {
    const mounted = mountedPresentationRef.current;
    if (mounted?.paths === modelPaths) return;
    mountedPresentationRef.current = presented;
    // A reset can turn a file path into a directory. Carry selection, focus and closed folders
    // through real paths so paging keeps the same file without revealing it again.
    function resetTree(previous: ReturnType<typeof diffFileTreeModel>): void {
      const focusedPath = model.getFocusedPath();
      const nextFocusedPath =
        focusedPath === null ? null : presented.modelPath(previous.selectionPath(focusedPath));
      const selectedPaths = model
        .getSelectedPaths()
        .map((path) => presented.modelPath(previous.selectionPath(path)))
        .filter((path) => path.endsWith("/") || modelPaths.includes(path));
      const expanded = new Set(model.getExpandedPaths());
      const collapsed = new Set(
        collectDirectoryPaths(previous.paths).filter((path) => !expanded.has(path)),
      );
      syncingSelectionRef.current = true;
      model.resetPaths(modelPaths);
      model.setExpandedPaths(directoryPaths.filter((path) => !collapsed.has(path)));
      for (const path of model.getSelectedPaths()) model.getItem(path)?.deselect();
      for (const path of selectedPaths) model.getItem(path)?.select();
      queueMicrotask(() => {
        syncingSelectionRef.current = false;
      });
      if (
        nextFocusedPath !== null &&
        (modelPaths.includes(nextFocusedPath) || directoryPaths.includes(nextFocusedPath))
      ) {
        model.focusPath(nextFocusedPath);
      }
    }
    const anchorPath = model.getSelectedPaths().at(-1) ?? null;
    cancelRowAnchorRef.current = keepRowInPlace(model, anchorPath, () => {
      // The tree was built from the first paths, so only later ones change it.
      if (mounted !== null) {
        const previousPositions = ordering.current();
        ordering.update(positions);
        const nextPaths = new Set(modelPaths);
        // A file that gains a folder of the same name moves to an alias path, which the tree can
        // only take through a reset; so does a page that reorders the files already shown.
        const realiased = mounted.paths.some((path) => {
          const next = presented.modelPath(mounted.selectionPath(path));
          return next !== path && nextPaths.has(next);
        });
        if (realiased || !keepsSiblingOrder(previousPositions, positions)) {
          resetTree(mounted);
        } else {
          const updates = buildDiffFileTreeUpdates(mounted.paths, modelPaths);
          if (updates.length > 0) model.batch(updates);
        }
      }
      if (expansionKey !== undefined) {
        const applied = appliedDirectories.current;
        const shown = applied?.key === expansionKey ? applied.paths : new Set<string>();
        const collapsed = new Set(collapsedDirectoriesByExpansionKey.get(expansionKey));
        const expanded = new Set(model.getExpandedPaths());
        for (const path of directoryPaths) {
          if (shown.has(path)) continue;
          if (collapsed.has(path)) expanded.delete(path);
          else expanded.add(path);
        }
        model.setExpandedPaths([...expanded]);
        appliedDirectories.current = { key: expansionKey, paths: new Set(directoryPaths) };
      }
      model.setGitStatus(gitStatus);
    });
  }, [directoryPaths, expansionKey, gitStatus, model, modelPaths, ordering, positions, presented]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- expands ancestors, selects and scrolls to the requested file in the Pierre tree model
  useEffect(() => {
    if (selectedPath === null) {
      syncedSelectionModelRef.current = null;
      if (expansionKey === undefined) handledRevealRef.current = null;
      else handledRevealsByExpansionKey.delete(expansionKey);
      return;
    }
    const modelPath = presented.modelPath(selectedPath);
    const item = model.getItem(modelPath);
    if (item === null || item.isDirectory()) {
      syncedSelectionModelRef.current = null;
      if (expansionKey === undefined) handledRevealRef.current = null;
      else handledRevealsByExpansionKey.delete(expansionKey);
      return;
    }
    const handled =
      expansionKey === undefined
        ? handledRevealRef.current
        : handledRevealsByExpansionKey.get(expansionKey);
    if (handled?.path === selectedPath && handled.revealRequestId === revealRequestId) {
      if (syncedSelectionModelRef.current !== model) {
        syncedSelectionModelRef.current = model;
        if (model.getSelectedPaths().length === 0) {
          syncingSelectionRef.current = true;
          item.select();
          // Does nothing while a folder above the file is collapsed.
          model.scrollToPath(modelPath, { offset: "nearest" });
          queueMicrotask(() => {
            syncingSelectionRef.current = false;
          });
        }
      }
      return;
    }
    const nextHandled = { path: selectedPath, revealRequestId };
    if (expansionKey === undefined) handledRevealRef.current = nextHandled;
    else rememberHandledReveal(expansionKey, nextHandled);
    syncedSelectionModelRef.current = model;
    syncingSelectionRef.current = true;
    for (const path of model.getSelectedPaths()) {
      if (path !== modelPath) model.getItem(path)?.deselect();
    }
    const segments = modelPath.split("/");
    openFolders(
      model,
      segments.slice(0, -1).map((_, index) => `${segments.slice(0, index + 1).join("/")}/`),
    );
    item.select();
    // A row anchor queued in this task for rows inserted above would undo the reveal's scroll.
    cancelRowAnchorRef.current();
    model.scrollToPath(modelPath, { offset: "nearest" });
    queueMicrotask(() => {
      syncingSelectionRef.current = false;
    });
  }, [expansionKey, model, presented, revealRequestId, selectedPath]);

  return (
    <div
      className={cn("flex min-h-0 flex-1 flex-col bg-background", className)}
      onKeyDownCapture={speedSearch.handleKeyDownCapture}
      onBlur={speedSearch.handleBlur}
      onPointerDown={speedSearch.close}
    >
      <div
        className="flex h-8 min-h-8 shrink-0 items-center gap-0.5 bg-background ps-3 pe-2 text-xs text-muted-foreground in-data-[preview-panel-mode=inline]:mb-3 in-data-[preview-panel-mode=inline]:h-7 in-data-[preview-panel-mode=inline]:min-h-7"
        data-surface-subheader
      >
        <span className="px-1 font-medium text-foreground">
          <T>Files</T>
        </span>
        <span className="ms-auto me-1 tabular-nums">{entries.length}</span>
        {headerAccessory}
        {directoryPaths.length > 0 ? (
          <SharedTooltipTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={
                  allDirectoriesExpanded ? gt`Collapse all folders` : gt`Expand all folders`
                }
                onClick={toggleAllDirectories}
              />
            }
            label={allDirectoriesExpanded ? gt`Collapse all folders` : gt`Expand all folders`}
          >
            {allDirectoriesExpanded ? (
              <ChevronsDownUpIcon className="size-3.5" />
            ) : (
              <ChevronsUpDownIcon className="size-3.5" />
            )}
          </SharedTooltipTrigger>
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <FileTree
          model={model}
          aria-label={ariaLabel}
          onClickCapture={(event) => {
            if (
              event.defaultPrevented ||
              event.button !== 0 ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              event.altKey
            ) {
              return;
            }
            // Pierre emits no change for its sole selected row; read before the click to avoid double reveals.
            const selected = model.getSelectedPaths();
            const path = selected.length === 1 ? selected[0] : undefined;
            if (!path || !modelPaths.includes(path)) return;
            const clickedSelectedRow = event.nativeEvent
              .composedPath()
              .some(
                (node) =>
                  node instanceof HTMLElement && node.getAttribute("data-item-path") === path,
              );
            if (clickedSelectedRow) onSelectFile(presented.selectionPath(path));
          }}
          className="min-h-0 flex-1 overflow-hidden"
          style={pierreTreeStyle(resolvedTheme)}
          onPointerOver={titleClippedPierreTreeRow}
        />
        <FileTreeGuideTrim model={model} />
        <FileTreeSpeedSearchChip search={speedSearch.search} />
      </div>
      {footer}
    </div>
  );
}
