import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";
import { type RefObject, useRef, useSyncExternalStore } from "react";

import {
  answerQuitConfirmation,
  localWorkingThreadsAtom,
  readQuitConfirmationState,
  subscribeQuitConfirmationHost,
} from "../quitConfirmation";
import { buildThreadRouteParams } from "../threadRoutes";
import { ThreadPreviewList } from "./sidebar/ThreadPreviewList";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";

/** Asks before the desktop app quits while its own servers still run agents. */
export function QuitConfirmationDialogHost() {
  const state = useSyncExternalStore(
    subscribeQuitConfirmationHost,
    readQuitConfirmationState,
    readQuitConfirmationState,
  );
  const open = state.status === "confirming";
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          answerQuitConfirmation("cancel");
        }
      }}
    >
      <AlertDialogPopup className="sm:max-w-lg" initialFocus={cancelRef}>
        {open ? <QuitConfirmationContent cancelRef={cancelRef} /> : null}
      </AlertDialogPopup>
    </AlertDialog>
  );
}

function QuitConfirmationContent({
  cancelRef,
}: {
  readonly cancelRef: RefObject<HTMLButtonElement | null>;
}) {
  const gt = useGT();
  const threads = useAtomValue(localWorkingThreadsAtom);
  const count = threads.length;

  return (
    <>
      <AlertDialogHeader className="shrink-0">
        <AlertDialogTitle>
          {count === 0
            ? gt`All agents finished`
            : gt`${plural(
                { count },
                {
                  one: part`${{ count }} agent is still working`,
                  other: part`${{ count }} agents are still working`,
                },
              )}`}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {count === 0 ? (
            <T>Nothing on this computer is running anymore.</T>
          ) : (
            <T>
              Quitting Rudy interrupts them. Agents on other machines keep running. Open one to
              check on it.
            </T>
          )}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {count > 0 ? <WorkingThreadFolders threads={threads} /> : null}
      <AlertDialogFooter>
        <Button ref={cancelRef} variant="outline" onClick={() => answerQuitConfirmation("cancel")}>
          <T>Cancel</T>
        </Button>
        <Button
          variant={count === 0 ? "default" : "destructive"}
          onClick={() => answerQuitConfirmation("quit")}
        >
          {count === 0 ? <T>Quit</T> : <T>Quit anyway</T>}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/** The working threads as the sidebar shows them: its project folders and thread rows. */
function WorkingThreadFolders({
  threads,
}: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const navigate = useNavigate();

  const openThread = (threadRef: ScopedThreadRef) => {
    answerQuitConfirmation("cancel");
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(threadRef) });
  };

  return (
    <ThreadPreviewList byProject className="mx-6" threads={threads} onOpenThread={openThread} />
  );
}
