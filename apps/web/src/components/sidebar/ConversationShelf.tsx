import { THREAD_LIST_SETTLED_PAGE_COUNT } from "@t3tools/client-runtime/state/thread-list";
import { part, plural, useGT } from "gt-react";
import {
  AlarmClockIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  type LucideIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";

import type { SidebarThreads } from "./useSidebarThreads";

export type ConversationShelfKind = "snoozed" | "settled";

const SHELF_ICONS = {
  snoozed: AlarmClockIcon,
  settled: CircleCheckIcon,
} satisfies Record<ConversationShelfKind, LucideIcon>;

const SHELF_ROW_CLASS_NAME =
  "flex h-7.5 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-disabled:cursor-default";

export function conversationShelfKey(kind: ConversationShelfKind): string {
  return `shelf:${kind}`;
}

export interface ConversationShelfProps {
  readonly kind: ConversationShelfKind;
  readonly count: number;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly className?: string | undefined;
  /** Its rows; a collapsed shelf still lists the open thread. */
  readonly children: ReactNode;
}

export function ConversationShelf({
  kind,
  count,
  expanded,
  onToggle,
  className,
  children,
}: ConversationShelfProps): ReactElement {
  const gt = useGT();
  const ShelfIcon = SHELF_ICONS[kind];
  const ToggleIcon = expanded ? ChevronDownIcon : ChevronRightIcon;
  return (
    <li className={cn("list-none", className)}>
      <ul role="presentation" className="flex flex-col gap-px">
        <li className="list-none">
          <button
            type="button"
            data-sidebar-row={conversationShelfKey(kind)}
            data-testid={`sidebar-${kind}-shelf-toggle`}
            aria-expanded={expanded}
            onClick={onToggle}
            className={SHELF_ROW_CLASS_NAME}
          >
            <ShelfIcon aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 truncate">
              {kind === "snoozed"
                ? gt({ context: "sidebar section" })`Snoozed`
                : gt({ context: "sidebar section" })`Settled`}
            </span>
            <span className="text-xs tabular-nums">{count}</span>
            <ToggleIcon aria-hidden className="ms-auto size-3.5 shrink-0" />
          </button>
        </li>
        {children}
      </ul>
    </li>
  );
}

export function SettledShelfMoreRow({
  settled,
}: {
  readonly settled: SidebarThreads["settled"];
}): ReactElement {
  const gt = useGT();
  const count = Math.min(settled.hiddenCount, THREAD_LIST_SETTLED_PAGE_COUNT);
  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row="settled:more"
        data-sidebar-parent={conversationShelfKey("settled")}
        aria-disabled={settled.isLoadingMore}
        onClick={settled.showMore}
        className={SHELF_ROW_CLASS_NAME}
      >
        {/* Plus means "add", so revealing more uses a chevron. */}
        <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
        {settled.isLoadingMore
          ? gt`Loading`
          : settled.hasFailedToLoad
            ? gt`Could not load older threads. Retry`
            : gt`${plural(
                { count },
                { one: part`Show ${{ count }} more`, other: part`Show ${{ count }} more` },
              )}`}
      </button>
    </li>
  );
}
