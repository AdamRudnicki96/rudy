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
import { ProjectFavicon } from "./ProjectFavicon";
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
          <ul className="flex flex-col px-4 pb-2">
            {groupByProject(threads).map((group) => (
              <WorkingProjectGroup key={group.key} threads={group.threads} />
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

interface WorkingProjectThreads {
  readonly key: string;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}

function groupByProject(
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<WorkingProjectThreads> {
  const groups = new Map<string, Array<EnvironmentThreadShell>>();
  for (const thread of threads) {
    const key = `${thread.environmentId}:${thread.projectId}`;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [thread]);
    } else {
      group.push(thread);
    }
  }
  return [...groups].map(([key, groupThreads]) => ({ key, threads: groupThreads }));
}

/** Mirrors the sidebar's project folder: the project's icon and name, its threads beneath. */
function WorkingProjectGroup({
  threads,
}: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const first = threads[0];
  const project = useProject(
    first === undefined ? null : scopeProjectRef(first.environmentId, first.projectId),
  );

  return (
    <li className="mt-2 list-none first:mt-0">
      {project ? (
        <div className="flex h-8 items-center gap-2.5 px-2.5">
          <ProjectFavicon project={project} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground/90">
            {project.title}
          </span>
        </div>
      ) : null}
      <ul>
        {threads.map((thread) => (
          <WorkingThreadRow key={thread.id} thread={thread} />
        ))}
      </ul>
    </li>
  );
}

function WorkingThreadRow({ thread }: { readonly thread: EnvironmentThreadShell }) {
  const navigate = useNavigate();

  return (
    <li className="list-none">
      <button
        type="button"
        className="flex h-9 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md ps-9 pe-2.5 text-left outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => {
          answerQuitConfirmation("cancel");
          void navigate({
            to: "/$environmentId/$threadId",
            params: { environmentId: thread.environmentId, threadId: thread.id },
          });
        }}
      >
        <span className="min-w-0 flex-1 truncate text-sm">{thread.title}</span>
        <span className="ml-auto flex shrink-0 items-center">
          <ThreadRowLeadingStatus thread={thread} />
        </span>
      </button>
    </li>
  );
}
