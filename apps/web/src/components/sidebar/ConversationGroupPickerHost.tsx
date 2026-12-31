import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ReactElement } from "react";
import { create } from "zustand";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { randomUUID } from "../../lib/utils";
import { useConversationGroupActions } from "../../state/conversationGroups";
import { readThreadShell } from "../../state/entities";
import { GroupPicker } from "../conversationGroups/GroupPicker";
import { DialogWindow } from "../DialogWindow";
import { Popover, PopoverPopup } from "../ui/popover";

export interface ConversationGroupPickerRequest {
  readonly threads: readonly ScopedThreadRef[];
  readonly drafts: readonly DraftId[];
  /** The group they share now, or null. */
  readonly value: string | null;
  /** A button, or the place the menu was opened at. Left out, the picker opens mid-window. */
  readonly anchor?: Element | { readonly x: number; readonly y: number } | undefined;
}

const usePickerRequest = create<{
  readonly request:
    | (ConversationGroupPickerRequest & {
        readonly key: string;
        readonly focusedBefore: Element | null;
      })
    | null;
}>(() => ({ request: null }));

export function openConversationGroupPicker(request: ConversationGroupPickerRequest): void {
  usePickerRequest.setState({
    request: { ...request, key: randomUUID(), focusedBefore: document.activeElement },
  });
}

export function ConversationGroupPickerHost(): ReactElement | null {
  const request = usePickerRequest((state) => state.request);
  const { assign, assignDraft } = useConversationGroupActions();
  if (request === null) {
    return null;
  }

  const projects = [
    ...request.threads.flatMap((ref) => readThreadShell(ref) ?? []),
    ...request.drafts.flatMap(
      (draftId) => useComposerDraftStore.getState().getDraftSession(draftId) ?? [],
    ),
  ];
  const handleClose = (): void => {
    if (usePickerRequest.getState().request === request) {
      usePickerRequest.setState({ request: null });
    }
  };
  const handleOpenChange = (isOpen: boolean): void => {
    if (!isOpen) {
      handleClose();
    }
  };
  // The search field takes focus before Base UI looks for the element to return it to.
  const resolveFinalFocus = (): HTMLElement | false => {
    const { focusedBefore } = request;
    return focusedBefore instanceof HTMLElement && focusedBefore.isConnected
      ? focusedBefore
      : false;
  };
  const handleSelect = (name: string | null): void => {
    if (request.threads.length > 0) {
      void assign(request.threads, name);
    }
    for (const draftId of request.drafts) {
      void assignDraft(draftId, name);
    }
  };
  return (
    <DialogWindow key={request.key} onWindowClosed={handleClose}>
      <Popover open onOpenChange={handleOpenChange}>
        <PopoverPopup
          padding="none"
          align="start"
          anchor={anchorOf(request.anchor)}
          finalFocus={resolveFinalFocus}
        >
          <GroupPicker
            projects={projects}
            value={request.value}
            onSelect={handleSelect}
            onClose={handleClose}
          />
        </PopoverPopup>
      </Popover>
    </DialogWindow>
  );
}

function anchorOf(
  anchor: ConversationGroupPickerRequest["anchor"],
): Element | { getBoundingClientRect: () => DOMRect } {
  if (anchor instanceof Element) {
    return anchor;
  }
  return {
    getBoundingClientRect: () =>
      anchor === undefined
        ? new DOMRect(window.innerWidth / 2 - 120, window.innerHeight / 4, 0, 0)
        : new DOMRect(anchor.x, anchor.y, 0, 0),
  };
}
