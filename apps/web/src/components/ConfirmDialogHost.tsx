import { msg, T, useMessages } from "gt-react";
import { CircleHelpIcon, SquareTerminalIcon, TriangleAlertIcon } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";

import {
  type ConfirmDialogRequest,
  completeConfirmDialogClose,
  readConfirmDialogState,
  respondToConfirmDialog,
  subscribeConfirmDialogHost,
} from "../confirmDialog";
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
import type { MessageResolver } from "../i18n/messages";

type ConfirmationCopy = {
  readonly title: string;
  readonly description: string | null;
};

// LocalApi.confirm takes one string; translated questions may end in a full-width mark.
const QUESTION_MARK = /[?？]/;

function resolveConfirmDialogCopy(message: string, resolve: MessageResolver): ConfirmationCopy {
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

  const questionMarkIndex = normalizedMessage.search(QUESTION_MARK);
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
  const state = useSyncExternalStore(
    subscribeConfirmDialogHost,
    readConfirmDialogState,
    readConfirmDialogState,
  );
  // Remembering which request was checked resets the box for every new confirmation.
  const [dontAskAgainFor, setDontAskAgainFor] = useState<ConfirmDialogRequest | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const request = state.status === "idle" ? null : state.request;
  const copy = resolveConfirmDialogCopy(request?.message ?? "", m);
  const confirmVariant = request?.variant ?? "default";
  const focusConfirm = request?.initialFocus === "confirm";
  const dontAskAgain = request !== null && dontAskAgainFor === request;
  const confirmLabel = request?.confirmLabel ?? <T>Confirm</T>;
  const onCancel = () => respondToConfirmDialog(false);
  const onConfirm = () => respondToConfirmDialog(true, dontAskAgain);

  return (
    <AlertDialog
      open={state.status === "confirming"}
      onOpenChange={(open) => {
        if (!open) {
          onCancel();
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          completeConfirmDialogClose();
        }
      }}
    >
      <AlertDialogPopup
        className="max-w-md"
        // The checkbox comes first in the footer, so name Cancel or it would take focus.
        {...(focusConfirm && confirmVariant === "default" ? {} : { initialFocus: cancelRef })}
      >
        <AlertDialogHeader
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
        <AlertDialogFooter variant="strip">
          {request?.onDontAskAgain ? (
            <label className="flex cursor-default items-center gap-2 text-xs text-muted-foreground select-none sm:me-auto">
              <Checkbox
                checked={dontAskAgain}
                onCheckedChange={(checked) => setDontAskAgainFor(checked ? request : null)}
              />
              <T>Don't ask again</T>
            </label>
          ) : null}
          <AlertDialogClose ref={cancelRef} render={<Button size="sm" variant="ghost" />}>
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
