import type { ThreadTerminalPane } from "./types";

/**
 * Moves a terminal tab to `targetIndex` in the target pane, counted without the moved tab, and
 * makes it that pane's active tab. A source pane left empty is dropped. Returns null when
 * nothing would change or the terminal or pane is not in `panes`.
 */
export function moveTerminalBetweenPanes(
  panes: readonly ThreadTerminalPane[],
  terminalId: string,
  targetPaneId: string,
  targetIndex: number,
): ThreadTerminalPane[] | null {
  const sourcePane = panes.find((pane) => pane.terminalIds.includes(terminalId));
  const targetPane = panes.find((pane) => pane.id === targetPaneId);
  if (!sourcePane || !targetPane) {
    return null;
  }
  const sourceIndex = sourcePane.terminalIds.indexOf(terminalId);
  const remainingTargetIds = targetPane.terminalIds.filter((id) => id !== terminalId);
  const insertIndex = Math.max(0, Math.min(Math.trunc(targetIndex), remainingTargetIds.length));
  if (
    sourcePane.id === targetPane.id &&
    insertIndex === sourceIndex &&
    targetPane.activeTerminalId === terminalId
  ) {
    return null;
  }
  return panes.flatMap((pane) => {
    if (pane.id === targetPane.id) {
      const terminalIds = [...remainingTargetIds];
      terminalIds.splice(insertIndex, 0, terminalId);
      return [{ ...pane, terminalIds, activeTerminalId: terminalId }];
    }
    if (pane.id !== sourcePane.id) {
      return [pane];
    }
    const terminalIds = pane.terminalIds.filter((id) => id !== terminalId);
    if (terminalIds.length === 0) {
      return [];
    }
    return [
      {
        ...pane,
        terminalIds,
        activeTerminalId:
          pane.activeTerminalId === terminalId
            ? (terminalIds[Math.min(sourceIndex, terminalIds.length - 1)] ?? "")
            : pane.activeTerminalId,
      },
    ];
  });
}
