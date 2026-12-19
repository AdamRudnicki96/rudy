import { msg, useMessages } from "gt-react";
import type { ReactElement } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import type { MessageResolver } from "../../i18n/messages";
import { cn } from "../../lib/utils";
import { formatRelativeTime } from "../../timestampFormat";
import { Kbd } from "../ui/kbd";

function compactTimeLabel(timestamp: string, nowMs: number, resolve: MessageResolver): string {
  const parts = formatRelativeTime(timestamp, nowMs, resolve);
  if (parts === null) {
    return "";
  }
  return parts.suffix === null ? resolve(msg({ context: "relative time" })`now`) : parts.value;
}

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
      {compactTimeLabel(timestamp, Date.parse(`${nowMinute}:00.000Z`), m)}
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
