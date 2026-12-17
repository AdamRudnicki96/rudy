import type { ReactNode } from "react";

/**
 * The recessed, rounded card that fills a workspace island, header included, matching the
 * terminal. Remapping `--background` recolors every surface inside it, shadow roots included.
 */
export function WorkspaceInset({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col p-1">
      <div
        data-workspace-inset
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-background [--background:var(--terminal-background)] [--code-background:var(--terminal-background)]"
      >
        {children}
      </div>
    </div>
  );
}

/** Header row of a workspace island; centers on the chat header beside it, allowing for the inset's padding. */
export const WORKSPACE_ISLAND_HEADER_CLASS =
  "flex h-[calc(var(--workspace-topbar-height)-0.5rem)] shrink-0 items-center gap-2 bg-background px-2";
