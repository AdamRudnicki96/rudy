import { useDraggable } from "@dnd-kit/core";
import { assistantCitationsToPlainText } from "@t3tools/shared/assistantCitations";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { composerFileLinksToPlainText } from "@t3tools/shared/composerInlineTokens";
import type { ConversationStatus } from "@t3tools/client-runtime/state/conversation-panel";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { type ContextMenuSource } from "@t3tools/contracts/ipc";
import { part, plural, useGT, useMessages } from "gt-react";
import { HashIcon, XIcon } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  memo,
  type ReactElement,
} from "react";

import { terminalContextDisplayLabels } from "~/lib/terminalContext";

import {
  type ComposerThreadDraftState,
  type DraftId,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { ProjectFavicon } from "../ProjectFavicon";
import { resolveSidebarRowAccessibility } from "../Sidebar.logic";
import {
  ConversationRowLayout,
  ConversationRowSurface,
  ConversationTitle,
  RowActionButton,
} from "./ConversationRowFrame";
import { RelativeTimeLabel } from "./conversationRowLabels";
import { draftRowKey } from "./conversationList.logic";
import { ConversationStateIcon, conversationStatusLabel } from "./conversationStatusPresentation";

export interface ConversationDraftRowActions {
  readonly onOpen: (draftId: DraftId) => void;
  readonly onDiscard: (draftId: DraftId) => void;
  readonly onChooseGroup: (draftId: DraftId, anchor: HTMLElement) => void;
  readonly onContextMenu: (
    draftId: DraftId,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}

export interface ConversationDraftRowProps {
  readonly draftId: DraftId;
  readonly status: ConversationStatus;
  readonly groupName: string | null;
  readonly terminalLabel: string | null;
  readonly project: EnvironmentProject | null;
  readonly projectIconFallbacks: ReadonlyArray<EnvironmentProject>;
  readonly projectDisplayName: string | null;
  readonly navigationParent: string | undefined;
  readonly showsProject: boolean;
  readonly canGroup: boolean;
  readonly isActive: boolean;
  readonly isDragDisabled: boolean;
  readonly isDragged: boolean;
  readonly jumpLabel: string | null;
  readonly actions: ConversationDraftRowActions;
}

export const ConversationDraftRow = memo(function ConversationDraftRow({
  draftId,
  status,
  groupName,
  terminalLabel,
  project,
  projectIconFallbacks,
  projectDisplayName,
  navigationParent,
  showsProject,
  canGroup,
  isActive,
  isDragDisabled,
  isDragged,
  jumpLabel,
  actions,
}: ConversationDraftRowProps): ReactElement {
  const gt = useGT();
  const rowKey = draftRowKey(draftId);
  const title = useDraftTitle(draftId, terminalLabel);
  const { listeners, setNodeRef } = useDraggable({ id: rowKey, disabled: isDragDisabled });

  const handleOpen = (): void => actions.onOpen(draftId);
  const handleKeyDown = (event: ReactKeyboardEvent): void => {
    if (event.target !== event.currentTarget) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleOpen();
    }
  };
  const handleContextMenu = (event: ReactMouseEvent): void => {
    event.preventDefault();
    actions.onContextMenu(
      draftId,
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
  };
  const handleGroupClick = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    actions.onChooseGroup(draftId, event.currentTarget);
  };
  const handleDiscard = (event: ReactMouseEvent): void => {
    event.stopPropagation();
    actions.onDiscard(draftId);
  };

  return (
    <li data-draft-item={draftId} className="list-none">
      <ConversationRowSurface
        ref={setNodeRef}
        data-sidebar-row={rowKey}
        data-sidebar-parent={navigationParent}
        data-testid="sidebar-draft-row"
        aria-label={
          resolveSidebarRowAccessibility({
            title,
            statusLabel: conversationStatusLabel(gt, status),
            projectDisplayName,
            isActive,
          }).label
        }
        isActive={isActive}
        isDragged={isDragged}
        {...listeners}
        onClick={handleOpen}
        onKeyDown={handleKeyDown}
        onContextMenu={handleContextMenu}
      >
        <ConversationRowLayout
          icon={<ConversationStateIcon state="draft" variant="draft" />}
          title={<ConversationTitle title={title} tone="normal" isDraft />}
          time={<RelativeTimeLabel timestamp={status.since} />}
          jumpLabel={jumpLabel}
          actions={
            <>
              {canGroup && (
                <RowActionButton
                  label={groupName === null ? gt`Put in a group` : gt`Move to another group`}
                  onClick={handleGroupClick}
                >
                  <HashIcon aria-hidden className="size-3.5" />
                </RowActionButton>
              )}
              <RowActionButton label={gt`Discard draft`} onClick={handleDiscard}>
                <XIcon aria-hidden className="size-3.5" />
              </RowActionButton>
            </>
          }
          projectIcon={
            showsProject &&
            project !== null && (
              <ProjectFavicon
                project={project}
                fallbackProjects={projectIconFallbacks}
                className="size-4 shrink-0"
              />
            )
          }
        />
      </ConversationRowSurface>
    </li>
  );
});

function attachmentCount(composer: ComposerThreadDraftState): number {
  return (
    // images mirrors persistedAttachments once rehydration finishes; before
    // that only the persisted list is populated, hence max not sum.
    Math.max(composer.images.length, composer.persistedAttachments.length) +
    composer.files.length +
    composer.terminalContexts.length +
    composer.previewAnnotations.length +
    composer.reviewComments.length
  );
}

/** The first line of what was typed, else what is attached or running, else a plain name. */
function useDraftTitle(draftId: DraftId, terminalLabel: string | null): string {
  const gt = useGT();
  const m = useMessages();
  const composer = useComposerDraftStore((store) => store.draftsByThreadKey[draftId]);
  const count = composer === undefined ? 0 : attachmentCount(composer);
  const firstLine = composer === undefined ? "" : draftFirstLine(composer, m);
  if (firstLine !== "") {
    return firstLine;
  }
  if (count > 0) {
    return gt`${plural(
      { count },
      { one: part`${{ count }} attachment`, other: part`${{ count }} attachments` },
    )}`;
  }
  return terminalLabel ?? gt`New conversation`;
}

function draftFirstLine(
  composer: ComposerThreadDraftState,
  resolve: ReturnType<typeof useMessages>,
): string {
  const terminalLabels = terminalContextDisplayLabels(composer.terminalContexts, resolve);
  const text = assistantCitationsToPlainText(
    composerFileLinksToPlainText(
      replaceComposerContextReferences(
        composer.prompt,
        (occurrence) =>
          (occurrence.kind === "terminal" ? terminalLabels.get(occurrence.contextId) : undefined) ??
          occurrence.label,
      ),
    ),
  );
  return text.trim().split("\n", 1)[0] ?? "";
}
