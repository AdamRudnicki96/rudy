import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

/**
 * The recessed, rounded card around a file or diff preview, header included, matching the
 * terminal. Dark marks content; navigation such as the file list stays on the chat surface.
 * Remapping `--background` recolors every surface inside it, shadow roots included.
 * `flat` keeps the chat surface instead, for a preview that covers the chat.
 */
export function WorkspaceInset({
  flat,
  children,
}: {
  readonly flat: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col p-1">
      <div
        data-workspace-inset
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-background",
          flat
            ? "[--code-background:var(--background)]"
            : "[--background:var(--terminal-background)] [--code-background:var(--terminal-background)]",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** Header row of a workspace section; centers on the chat header beside it, allowing for the inset's padding. */
export const WORKSPACE_ISLAND_HEADER_CLASS =
  "flex h-[calc(var(--workspace-topbar-height)-0.5rem)] shrink-0 items-center gap-2 bg-background px-2";
