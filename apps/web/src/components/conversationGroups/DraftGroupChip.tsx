import { T, useGT } from "gt-react";
import { HashIcon, XIcon } from "lucide-react";
import { type ReactElement, useState } from "react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useConversationGroupActions, useDraftGroupNames } from "~/state/conversationGroups";
import { textDirection } from "~/textDirection";

import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { GroupPicker } from "./GroupPicker";

export interface DraftGroupChipProps {
  readonly draftId: DraftId;
}

export function DraftGroupChip({ draftId }: DraftGroupChipProps): ReactElement {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const draft = useComposerDraftStore((store) => store.getDraftSession(draftId));
  const draftGroupName = useDraftGroupNames();
  const { assignDraft } = useConversationGroupActions();
  const name = draft === null ? null : draftGroupName(draft);

  const handleSelect = (next: string | null): void => {
    void assignDraft(draftId, next);
  };
  const handleRemove = (): void => handleSelect(null);
  const handleClose = (): void => setOpen(false);

  return (
    <div className="pointer-events-auto flex min-w-0 max-w-full items-center gap-0.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              size="xs-pill"
              variant="outline"
              className="min-w-0"
              aria-label={name === null ? gt`Add a tag` : gt`Tag ${{ name }}. Change the tag`}
            />
          }
        >
          <HashIcon aria-hidden className="size-3.5 shrink-0" />
          {name === null ? (
            <T>Add tag</T>
          ) : (
            <span className="min-w-0 truncate" dir={textDirection(name)}>
              {name}
            </span>
          )}
        </PopoverTrigger>
        <PopoverPopup padding="none">
          <GroupPicker
            projects={draft === null ? [] : [draft]}
            value={name}
            onSelect={handleSelect}
            onClose={handleClose}
          />
        </PopoverPopup>
      </Popover>
      {name === null ? null : (
        <Button
          type="button"
          size="icon-xs-pill"
          variant="ghost-muted"
          aria-label={gt`Remove from #${{ name }}`}
          onClick={handleRemove}
        >
          <XIcon aria-hidden className="size-3.5" />
        </Button>
      )}
    </div>
  );
}
