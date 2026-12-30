import { msg, T, useMessages } from "gt-react";
import { CircleHelpIcon, SquareTerminalIcon, TriangleAlertIcon } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";

import { confirmDialogsFor, type ConfirmDialogRequest } from "../confirmDialog";
import { useOwnerWindow } from "../lib/ownerWindow";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogAction,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { ScrollArea } from "./ui/scroll-area";
import type { MessageResolver } from "../i18n/messages";

type ConfirmationCopy = {
  readonly title: string;
  readonly description: string | null;
};

// LocalApi.confirm takes one string; translated questions may end in a full-width mark.
const QUESTION_MARK = /[?？]/;
// Avoid splitting on ASCII `?` inside URLs (e.g. `https://example.com?foo=bar`).
const SENTENCE_QUESTION_MARK = /？|\?(?=\s|$)/;

export function resolveConfirmDialogCopy(
  message: string,
  resolve: MessageResolver,
): ConfirmationCopy {
  const normalizedMessage = message.trim();
  const lines = normalizedMessage.split("\n");
  const questionLineIndex = lines.findIndex((line) => QUESTION_MARK.test(line.trim().slice(-1)));

  if (questionLineIndex >= 0) {
    const title = lines[questionLineIndex]!.trim();
    const description = lines
      .filter((_, index) => index !== questionLineIndex)
      .join("\n")
      .trim();
    return { title, description: description || null };
  }

  const questionMarkIndex = normalizedMessage.search(SENTENCE_QUESTION_MARK);
  if (questionMarkIndex >= 0) {
    return {
      title: normalizedMessage.slice(0, questionMarkIndex + 1).trim(),
      description: normalizedMessage.slice(questionMarkIndex + 1).trim() || null,
    };
  }

  return {
    title: resolve(msg("Confirm action")),
    description: normalizedMessage || resolve(msg("This action requires your confirmation.")),
  };
}

function ConfirmDialogIcon({ request }: { request: ConfirmDialogRequest | null }) {
  if (request?.icon === "terminal") {
    return <SquareTerminalIcon />;
  }
  return request?.variant === "destructive" ? <TriangleAlertIcon /> : <CircleHelpIcon />;
}

export function ConfirmDialogHost() {
  const m = useMessages();
  const queue = confirmDialogsFor(useOwnerWindow());
  const state = useSyncExternalStore(queue.subscribe, queue.read, queue.read);
  // Remembering which request was checked resets the box for every new confirmation.
  const [dontAskAgainFor, setDontAskAgainFor] = useState<ConfirmDialogRequest | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const request = state.status === "idle" ? null : state;
  const copy = resolveConfirmDialogCopy(request?.message ?? "", m);
  const confirmVariant = request?.variant ?? "default";
  const focusConfirm = request?.initialFocus === "confirm";
  const dontAskAgain = request !== null && dontAskAgainFor === request;
  const confirmLabel = request?.confirmLabel ?? <T>Confirm</T>;
  const details = request?.details ?? null;
  const onCancel = () => queue.respond(state, false);
  const onConfirm = () => queue.respond(state, true, dontAskAgain);

  return (
    <AlertDialog
      open={state.status === "confirming"}
      onOpenChange={(open) => {
        if (!open) {
          onCancel();
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open) queue.completeClose(state);
      }}
    >
      <AlertDialogPopup
        className="max-w-md"
        // The checkbox comes first in the footer, so name Cancel or it would take focus.
        {...(focusConfirm && confirmVariant === "default" ? {} : { initialFocus: cancelRef })}
      >
        <AlertDialogHeader
          className={details ? "shrink-0" : undefined}
          icon={<ConfirmDialogIcon request={request} />}
          iconTone={confirmVariant === "destructive" ? "destructive" : "default"}
        >
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          {copy.description ? (
            <AlertDialogDescription className="whitespace-pre-line">
              {copy.description}
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        {details ? (
          <ScrollArea scrollFade>
            <div className="px-6 pb-4">{details}</div>
          </ScrollArea>
        ) : null}
        <AlertDialogFooter variant="strip">
          {request?.onDontAskAgain ? (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground/80 select-none sm:me-auto">
              <Checkbox
                checked={dontAskAgain}
                onCheckedChange={(checked) => setDontAskAgainFor(checked ? request : null)}
              />
              <T>Don't ask again</T>
            </label>
          ) : null}
          <AlertDialogClose ref={cancelRef} render={<Button size="sm" variant="outline" />}>
            <T>Cancel</T>
          </AlertDialogClose>
          {focusConfirm && confirmVariant === "default" ? (
            <AlertDialogAction size="sm" onClick={onConfirm}>
              {confirmLabel}
            </AlertDialogAction>
          ) : (
            <Button size="sm" variant={confirmVariant} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
