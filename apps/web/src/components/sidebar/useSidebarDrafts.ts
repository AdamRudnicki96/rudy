import { useShallow } from "zustand/react/shallow";

import {
  composerDraftHasUserContent,
  DraftId,
  type DraftSessionState,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { useTerminalLabelsByThreadKey } from "../../state/terminalSessions";

export interface SidebarDraft {
  readonly draftId: DraftId;
  readonly session: DraftSessionState;
}

export interface SidebarDrafts {
  readonly drafts: readonly SidebarDraft[];
  readonly terminalLabelOf: (session: DraftSessionState) => string | null;
}

function draftThreadKey(session: DraftSessionState): string {
  return `${session.environmentId}:${session.threadId}`;
}

/**
 * Unsent drafts with something in them: text, attachments or a terminal. The open draft is
 * listed even while empty, so a new conversation has its row from the start, unless the app
 * opened it by itself outside any group.
 */
export function useSidebarDrafts(
  scopedProjectKeys: ReadonlySet<string> | null,
  routeDraftId: string | null,
): SidebarDrafts {
  const unsent = useComposerDraftStore(
    useShallow((store) =>
      Object.values(store.draftThreadsByThreadKey).filter((session) => session.promotedTo == null),
    ),
  );
  const terminalLabels = useTerminalLabelsByThreadKey(
    [...new Set(unsent.map((session) => session.environmentId))].sort(),
    new Set(unsent.map(draftThreadKey)),
  );
  const draftThreads = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  const draftIds = useComposerDraftStore(
    useShallow((store) =>
      Object.entries(store.draftThreadsByThreadKey).flatMap(([draftKey, session]) => {
        const isInScope =
          scopedProjectKeys === null ||
          scopedProjectKeys.has(`${session.environmentId}:${session.projectId}`);
        if (session.promotedTo != null || !isInScope) {
          return [];
        }
        const isListed =
          (draftKey === routeDraftId &&
            (draftKey !== store.landingDraftId || session.group !== undefined)) ||
          terminalLabels.has(draftThreadKey(session)) ||
          composerDraftHasUserContent(store.draftsByThreadKey[draftKey]);
        return isListed ? [draftKey] : [];
      }),
    ),
  );
  return {
    drafts: draftIds.flatMap((draftKey) => {
      const session = draftThreads[draftKey];
      return session === undefined ? [] : [{ draftId: DraftId.make(draftKey), session }];
    }),
    terminalLabelOf: (session) => terminalLabels.get(draftThreadKey(session)) ?? null,
  };
}
