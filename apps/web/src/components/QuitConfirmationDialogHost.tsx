import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";
import { type RefObject, useRef, useSyncExternalStore } from "react";

import {
  answerQuitConfirmation,
  localWorkingThreadsAtom,
  readQuitConfirmationState,
  subscribeQuitConfirmationHost,
} from "../quitConfirmation";
import { useProject } from "../state/entities";
import { ThreadRowLeadingStatus } from "./ThreadStatusIndicators";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";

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
      {count > 0 ? (
        <ScrollArea scrollFade className="max-h-64">
          <ul className="flex flex-col gap-0.5 px-4 pb-2">
            {threads.map((thread) => (
              <li key={`${thread.environmentId}:${thread.id}`}>
                <WorkingThreadRow thread={thread} />
              </li>
            ))}
          </ul>
        </ScrollArea>
      ) : null}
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

function WorkingThreadRow({ thread }: { readonly thread: EnvironmentThreadShell }) {
  const navigate = useNavigate();
  const project = useProject(scopeProjectRef(thread.environmentId, thread.projectId));

  return (
    <button
      type="button"
      className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
      onClick={() => {
        answerQuitConfirmation("cancel");
        void navigate({
          to: "/$environmentId/$threadId",
          params: { environmentId: thread.environmentId, threadId: thread.id },
        });
      }}
    >
      <ThreadRowLeadingStatus thread={thread} />
      <span className="min-w-0 flex-1 truncate">{thread.title}</span>
      {project ? (
        <span className="max-w-40 shrink-0 truncate text-muted-foreground text-xs">
          {project.title}
        </span>
      ) : null}
    </button>
  );
}
