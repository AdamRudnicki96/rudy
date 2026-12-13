import { SearchIcon } from "lucide-react";
import type { ReactElement } from "react";

import { cn } from "~/lib/utils";

import type { SpeedSearchState } from "./useFileTreeSpeedSearch";

export interface FileTreeSpeedSearchChipProps {
  readonly search: SpeedSearchState | null;
}

/** Shows the typed text over the tree's top-right corner; the parent must be positioned. */
export function FileTreeSpeedSearchChip({
  search,
}: FileTreeSpeedSearchChipProps): ReactElement | null {
  if (search === null) {
    return null;
  }
  // Focus moves to the matching row, which is what assistive tech reads.
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-1 right-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-md border bg-popover px-1.5 py-0.5 text-xs text-popover-foreground shadow-sm",
        { "text-destructive-foreground": !search.hasMatch },
      )}
    >
      <SearchIcon className="size-3 shrink-0 opacity-70" />
      <span className="truncate whitespace-pre">{search.query}</span>
    </div>
  );
}
