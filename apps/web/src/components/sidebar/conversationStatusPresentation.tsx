import type {
  ConversationState,
  ConversationStatus,
} from "@t3tools/client-runtime/state/conversation-panel";
import { useGT } from "gt-react";
import {
  CircleDashedIcon,
  CircleIcon,
  CircleXIcon,
  LoaderCircleIcon,
  type LucideIcon,
  MessageCircleQuestionMarkIcon,
  MessageSquareWarningIcon,
  OctagonAlertIcon,
  PencilIcon,
  PinIcon,
  ShieldAlertIcon,
} from "lucide-react";
import type { ReactElement } from "react";

import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";

import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import type { StripState } from "./conversationList.logic";

const VARIANT_ICONS = {
  draft: PencilIcon,
  approval: ShieldAlertIcon,
  question: MessageCircleQuestionMarkIcon,
  working: LoaderCircleIcon,
  checksPending: CircleDashedIcon,
  runFailed: OctagonAlertIcon,
  conflict: PullRequestGlyph.conflicting,
  checksFailed: CircleXIcon,
  changesRequested: MessageSquareWarningIcon,
  readyToMerge: PullRequestGlyph.merged,
  unread: CircleIcon,
  pinned: PinIcon,
  idle: null,
} satisfies Record<ConversationStatus["variant"], LucideIcon | null>;

const STRIP_VARIANTS = {
  answer: "question",
  fix: "checksFailed",
  merge: "readyToMerge",
  read: "unread",
  run: "working",
} satisfies Record<StripState, ConversationStatus["variant"]>;

const UNREAD_DOT_CLASS_NAME = "scale-50 fill-current";

export const CONVERSATION_STATE_CLASS_NAMES = {
  draft: "text-primary-text",
  answer: "text-warning-foreground",
  fix: "text-error-foreground",
  merge: "text-success-foreground",
  read: "text-info-foreground",
  run: "text-muted-foreground",
  pinned: "text-muted-foreground",
  idle: "text-muted-foreground",
} satisfies Record<ConversationState, string>;

export interface ConversationStateIconProps {
  readonly state: ConversationState;
  readonly variant: ConversationStatus["variant"];
  readonly className?: string | undefined;
}

export function ConversationStateIcon({
  state,
  variant,
  className,
}: ConversationStateIconProps): ReactElement {
  const Icon = VARIANT_ICONS[variant];
  if (Icon === null) {
    return <span aria-hidden className="size-[5px] rounded-full bg-muted-foreground opacity-60" />;
  }
  const isWorking = variant === "working";
  return (
    <Icon
      ref={isWorking ? observeVisibleAnimation : undefined}
      aria-hidden
      className={cn(
        "size-4 shrink-0",
        CONVERSATION_STATE_CLASS_NAMES[state],
        isWorking && "motion-safe:visible-animate-spin",
        variant === "unread" && UNREAD_DOT_CLASS_NAME,
        className,
      )}
    />
  );
}

export interface StripStateIconProps {
  readonly state: StripState;
  readonly className?: string | undefined;
}

/** A state's icon where it stands for many conversations, so it never spins. */
export function StripStateIcon({ state, className }: StripStateIconProps): ReactElement {
  const Icon = VARIANT_ICONS[STRIP_VARIANTS[state]];
  return (
    <Icon
      aria-hidden
      className={cn(
        "size-4 shrink-0",
        CONVERSATION_STATE_CLASS_NAMES[state],
        state === "read" && UNREAD_DOT_CLASS_NAME,
        className,
      )}
    />
  );
}

export function stripStateLabel(gt: ReturnType<typeof useGT>, state: StripState): string {
  switch (state) {
    case "answer":
      return gt`Waiting for your answer`;
    case "fix":
      return gt`Something to fix`;
    case "merge":
      return gt`Ready to merge`;
    case "read":
      return gt`Finished, not opened`;
    case "run":
      return gt({ context: "conversations whose agent or checks are running" })`Running`;
  }
}

/** What the state icon means for this conversation, in a few words. */
export function conversationStatusLabel(
  gt: ReturnType<typeof useGT>,
  status: ConversationStatus,
  isWoke = false,
): string {
  if (isWoke) {
    return gt`Woke from snooze`;
  }
  switch (status.variant) {
    case "draft":
      return gt`Not sent yet`;
    case "approval":
      return gt`Needs your permission`;
    case "question":
      return gt`Asked you a question`;
    case "working":
      return gt`Agent working`;
    case "runFailed":
      return gt`Run failed`;
    case "checksPending":
      return gt`Checks running on #${{ number: status.pullRequest.number }}`;
    case "conflict":
      return status.reason === "conflicting"
        ? gt`#${{ number: status.pullRequest.number }} has conflicts`
        : gt`#${{ number: status.pullRequest.number }} needs a rebase`;
    case "checksFailed":
      return gt`Checks failed on #${{ number: status.pullRequest.number }}`;
    case "changesRequested":
      return gt`Changes requested on #${{ number: status.pullRequest.number }}`;
    case "readyToMerge":
      return gt`#${{ number: status.pullRequest.number }} is ready to merge`;
    case "unread":
      return gt`Finished, not opened yet`;
    case "pinned":
      return gt({ context: "a pinned conversation" })`Pinned`;
    case "idle":
      return gt`Nothing to do`;
  }
}

/** Why an open pull request asks for nothing yet, or null when there is none. */
export function quietPullRequestLabel(
  gt: ReturnType<typeof useGT>,
  status: ConversationStatus,
): string | null {
  if (status.state !== "read" && status.state !== "pinned" && status.state !== "idle") {
    return null;
  }
  const { pullRequest } = status;
  switch (pullRequest?.status) {
    case "checksUnknown":
      return gt`Checks unknown on #${{ number: pullRequest.number }}`;
    case "reviewRequired":
      return gt`#${{ number: pullRequest.number }} waits for a review`;
    case "draft":
      return gt`#${{ number: pullRequest.number }} is a draft`;
    case undefined:
      return null;
  }
}
