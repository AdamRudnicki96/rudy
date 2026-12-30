import { useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import type { ReactElement } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";
import { observeIntersection } from "../../lib/observeIntersection";
import type { SidebarThreads } from "./useSidebarThreads";

export interface SettledMoreRowProps {
  readonly settled: SidebarThreads["settled"];
}

/** Ends a settled list that goes on: reaching it loads more, and pressing it retries. */
export function SettledMoreRow({ settled }: SettledMoreRowProps): ReactElement {
  const gt = useGT();
  const { hasFailedToLoad, isLoadingMore, showMore } = settled;
  const canLoad = !hasFailedToLoad && !isLoadingMore;
  const loadMore = useStableCallback(showMore);
  // Observing afresh for each length reports a row that is still in view after a short page.
  const watch = (row: HTMLLIElement): (() => void) =>
    observeIntersection(
      row,
      (entry) => {
        if (entry.isIntersecting && canLoad && settled.threads.length > 0) {
          loadMore();
        }
      },
      { root: row.closest('[data-slot="scroll-area-viewport"]'), rootMargin: "240px" },
    );

  return (
    <li ref={watch} className="list-none">
      <button
        type="button"
        data-sidebar-row="settled:more"
        aria-disabled={isLoadingMore}
        onClick={showMore}
        className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-disabled:cursor-default"
      >
        <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
        {isLoadingMore
          ? gt`Loading`
          : hasFailedToLoad
            ? gt`Could not load older threads. Retry`
            : gt`Show more`}
      </button>
    </li>
  );
}
