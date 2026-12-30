import { useMessages } from "gt-react";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import type { ReactElement } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { Kbd } from "../ui/kbd";

export interface RelativeTimeLabelProps {
  readonly timestamp: string | null;
  readonly className?: string | undefined;
}

/** Subscribes to the minute tick itself, so each minute re-renders only the label. */
export function RelativeTimeLabel({
  timestamp,
  className,
}: RelativeTimeLabelProps): ReactElement | null {
  const nowMinute = useNowMinute();
  const m = useMessages();
  if (timestamp === null) {
    return null;
  }
  return (
    <span className={cn("shrink-0 text-xs text-subtle-foreground tabular-nums", className)}>
      {formatCompactRelativeTime(timestamp, m, Date.parse(`${nowMinute}:00.000Z`))}
    </span>
  );
}

export interface JumpHintBadgeProps {
  readonly label: string;
}

export function JumpHintBadge({ label }: JumpHintBadgeProps): ReactElement {
  return (
    <Kbd aria-hidden data-jump-hint>
      {label}
    </Kbd>
  );
}
