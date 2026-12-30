import type { ConversationCounts } from "@t3tools/client-runtime/state/conversation-panel";
import { useGT } from "gt-react";
import { AlarmClockIcon, CircleCheckIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";

import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  type ConversationListFilter,
  type ConversationShelf,
  STRIP_STATES,
  type StripState,
} from "./conversationList.logic";
import {
  CONVERSATION_STATE_CLASS_NAMES,
  StripStateIcon,
  stripStateLabel,
} from "./conversationStatusPresentation";

export interface ConversationStripProps {
  readonly counts: ConversationCounts;
  readonly snoozedCount: number;
  readonly filter: ConversationListFilter;
  readonly onToggleState: (state: StripState) => void;
  readonly onTogglePullRequests: () => void;
  readonly onToggleShelf: (shelf: ConversationShelf) => void;
}

/** What waits for the user, by kind. Each icon filters the list below. */
export function ConversationStrip({
  counts,
  snoozedCount,
  filter,
  onToggleState,
  onTogglePullRequests,
  onToggleShelf,
}: ConversationStripProps): ReactElement {
  const gt = useGT();
  const handleSnoozed = (): void => onToggleShelf("snoozed");
  const handleSettled = (): void => onToggleShelf("settled");
  return (
    <div role="group" aria-label={gt`Filter conversations`} className="flex items-center gap-0.5">
      {STRIP_STATES.map((state) => {
        const handleClick = (): void => onToggleState(state);
        return (
          <StripButton
            key={state}
            label={stripStateLabel(gt, state)}
            count={counts.states[state]}
            pressed={filter.states.has(state)}
            className={CONVERSATION_STATE_CLASS_NAMES[state]}
            onClick={handleClick}
          >
            <StripStateIcon state={state} />
          </StripButton>
        );
      })}
      <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-sidebar-border" />
      <StripButton
        label={gt`Pull requests ready for you: checks finished, no agent working`}
        count={counts.pullRequestsReady}
        pressed={filter.pullRequestsReady}
        className="text-sidebar-foreground"
        onClick={onTogglePullRequests}
      >
        <PullRequestGlyph.pullRequest aria-hidden className="size-4 shrink-0" />
      </StripButton>
      <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-sidebar-border" />
      {(snoozedCount > 0 || filter.shelf === "snoozed") && (
        <StripButton
          label={gt({ context: "snoozed conversations" })`Snoozed`}
          count={snoozedCount}
          pressed={filter.shelf === "snoozed"}
          className="text-muted-foreground"
          onClick={handleSnoozed}
        >
          <AlarmClockIcon aria-hidden className="size-4 shrink-0" />
        </StripButton>
      )}
      <StripButton
        label={gt({ context: "settled conversations" })`Settled`}
        count={null}
        pressed={filter.shelf === "settled"}
        className="text-muted-foreground"
        onClick={handleSettled}
      >
        <CircleCheckIcon aria-hidden className="size-4 shrink-0" />
      </StripButton>
    </div>
  );
}

function StripButton({
  label,
  count,
  pressed,
  className,
  onClick,
  children,
}: {
  readonly label: string;
  /** Null for a filter that counts nothing. */
  readonly count: number | null;
  readonly pressed: boolean;
  readonly className: string;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <SharedTooltipTrigger
      side="bottom"
      label={label}
      render={
        <button
          type="button"
          aria-pressed={pressed}
          aria-label={count === null ? label : `${label}, ${count}`}
          onClick={onClick}
          className={cn(
            "flex h-7.5 flex-auto cursor-pointer items-center justify-center gap-0.5 rounded-md text-sm outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            className,
            count === 0 && !pressed && "text-subtle-foreground [&_svg]:opacity-40",
            pressed && "bg-sidebar-row-hover inset-ring-2 inset-ring-current",
          )}
        />
      }
    >
      {children}
      {count !== null && count > 0 && (
        <span className="text-xs font-medium text-sidebar-foreground tabular-nums">{count}</span>
      )}
    </SharedTooltipTrigger>
  );
}
