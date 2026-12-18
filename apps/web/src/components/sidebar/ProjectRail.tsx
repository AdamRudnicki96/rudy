import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card";
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ResolvedKeybindingsConfig, ScopedThreadRef } from "@t3tools/contracts";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { part, plural, useGT, useLocale } from "gt-react";
import { HouseIcon, MessagesSquareIcon } from "lucide-react";
import {
  memo,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
} from "react";

import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { beginDragCursor, endDragCursor } from "~/lib/dragCursor";
import { ProjectFavicon } from "../ProjectFavicon";
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "../ui/preview-card";
import {
  HOME_RAIL_KEY,
  type ProjectRailAttention,
  type ProjectRailAttentionNeed,
  type ProjectRailSummary,
} from "./projectRail.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useProjectJumpHintsVisible } from "../Sidebar.logic";
import { JumpHintBadge } from "./conversationRowLabels";
import { ThreadPreviewList } from "./ThreadPreviewList";

const RAIL_DRAG_MODIFIERS = [restrictToVerticalAxis, restrictToFirstScrollableAncestor];
const RAIL_TILE_CLASS_NAME =
  "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-sidebar-foreground/80 outline-none hover:bg-black/5 hover:text-sidebar-foreground active:bg-black/12 dark:hover:bg-black/30 dark:active:bg-black/45 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
// A scrolling tile's slot holds its corner badges, which sit up to 4px outside the tile, so the
// scroller never clips them, at either end or mid-drag.
const RAIL_SLOT_CLASS_NAME = "shrink-0 p-1";
const RAIL_TILE_SELECTED_CLASS_NAME =
  "bg-sidebar-row-selected text-sidebar-foreground island-ring md:bg-sidebar before:absolute before:inset-y-2 before:-left-2.5 before:w-[3px] before:rounded-r-full before:bg-primary";

// The rows' status colours, so a badge matches the rows its card lists.
const ATTENTION_BADGE_CLASS_NAME: Record<ProjectRailAttentionNeed, string> = {
  approval: "bg-warning text-black",
  input: "bg-indigo-500 text-white",
  request: "bg-guest text-white",
  limited: "bg-warning text-black",
};

export type ProjectRailSummaries = ReadonlyMap<string, ProjectRailSummary<EnvironmentThreadShell>>;

export interface ProjectRailProps {
  readonly pinnedProjects: ReadonlyArray<SidebarProjectSnapshot>;
  /** An unpinned project the user opened from the picker, shown until they leave it. */
  readonly visitingProject: SidebarProjectSnapshot | null;
  readonly chatProject: SidebarProjectSnapshot | null;
  readonly selectedKey: string | null;
  readonly summaries: ProjectRailSummaries;
  readonly jumpShortcutLabels: ReadonlyArray<string | null>;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly routeThreadRef: ScopedThreadRef | null;
  readonly projectPicker: ReactNode;
  readonly onSelectHome: () => void;
  readonly onSelectProject: (project: SidebarProjectSnapshot) => void;
  readonly onSelectChat: () => void;
  /** Without a scratch thread yet, Chat shows only where one can start. */
  readonly canStartChat: boolean;
  readonly onOpenThread: (thread: EnvironmentThreadShell, project: SidebarProjectSnapshot) => void;
  readonly onReorder: (movedKey: string, targetKey: string) => void;
  readonly onProjectContextMenu: (
    project: SidebarProjectSnapshot,
    position: { readonly x: number; readonly y: number },
  ) => void;
}

export const ProjectRail = memo(function ProjectRail(props: ProjectRailProps): ReactElement {
  const gt = useGT();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const scrollerRef = useRef<HTMLDivElement>(null);
  const selectedKey = props.selectedKey;
  const isShowingJumpHints = useProjectJumpHintsVisible(props.keybindings, props.routeThreadRef);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the DOM so a tile selected from the picker, a jump, or a route change is on screen in a long rail
  useEffect(() => {
    if (selectedKey === null) {
      return;
    }
    scrollerRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedKey]);

  const pinnedKeys = props.pinnedProjects.map((project) => project.projectKey);
  const chatProject = props.chatProject;

  const handleDragEnd = ({ active, over }: DragEndEvent): void => {
    if (over === null || active.id === over.id) {
      return;
    }
    props.onReorder(String(active.id), String(over.id));
  };

  return (
    <nav
      aria-label={gt`Projects`}
      data-testid="project-rail"
      className="flex h-full w-14 shrink-0 flex-col items-center gap-2 py-2 [--rail-surface:var(--sidebar)] max-md:border-r max-md:border-sidebar-border md:pt-0 md:[--rail-surface:var(--app-chrome-background)]"
    >
      <RailTile
        label={gt`Home`}
        isSelected={props.selectedKey === HOME_RAIL_KEY}
        onSelect={props.onSelectHome}
      >
        <HouseIcon className="size-[18px]" aria-hidden />
      </RailTile>
      <div className="h-px w-6 shrink-0 bg-sidebar-border" aria-hidden />
      <div
        ref={scrollerRef}
        className="flex min-h-0 w-full flex-col items-center overflow-y-auto overflow-x-hidden [scrollbar-width:none]"
      >
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={RAIL_DRAG_MODIFIERS}
          onDragStart={() => beginDragCursor()}
          onDragEnd={(event) => {
            endDragCursor();
            handleDragEnd(event);
          }}
          onDragCancel={() => endDragCursor()}
        >
          <SortableContext items={pinnedKeys} strategy={verticalListSortingStrategy}>
            {props.pinnedProjects.map((project, index) => (
              <SortableRailProject
                key={project.projectKey}
                project={project}
                isSelected={props.selectedKey === project.projectKey}
                summary={props.summaries.get(project.projectKey)}
                shortcutLabel={props.jumpShortcutLabels[index] ?? null}
                isShowingJumpHint={isShowingJumpHints}
                onSelect={props.onSelectProject}
                onOpenThread={props.onOpenThread}
                onContextMenu={props.onProjectContextMenu}
              />
            ))}
          </SortableContext>
        </DndContext>
        {props.visitingProject !== null && (
          <div className={RAIL_SLOT_CLASS_NAME}>
            <RailProject
              project={props.visitingProject}
              isSelected={props.selectedKey === props.visitingProject.projectKey}
              summary={props.summaries.get(props.visitingProject.projectKey)}
              shortcutLabel={null}
              onSelect={props.onSelectProject}
              onOpenThread={props.onOpenThread}
              onContextMenu={props.onProjectContextMenu}
              className="opacity-70"
            />
          </div>
        )}
      </div>
      {props.projectPicker}
      <div className="flex-1" aria-hidden />
      {(chatProject !== null || props.canStartChat) && (
        <div className="h-px w-6 shrink-0 bg-sidebar-border" aria-hidden />
      )}
      {chatProject === null ? (
        props.canStartChat && (
          <RailTile label={gt`Chat`} isSelected={false} onSelect={props.onSelectChat}>
            <MessagesSquareIcon className="size-[18px]" aria-hidden />
          </RailTile>
        )
      ) : (
        <RailProject
          project={chatProject}
          title={gt`Chat`}
          icon={<MessagesSquareIcon className="size-[18px]" aria-hidden />}
          isSelected={props.selectedKey === chatProject.projectKey}
          summary={props.summaries.get(chatProject.projectKey)}
          shortcutLabel={null}
          onSelect={props.onSelectChat}
          onOpenThread={props.onOpenThread}
        />
      )}
    </nav>
  );
});

interface RailTileProps {
  readonly label: string;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
  readonly children: ReactNode;
}

function RailTile(props: RailTileProps): ReactElement {
  return (
    <SharedTooltipTrigger
      side="right"
      label={props.label}
      render={
        <button
          type="button"
          aria-label={props.label}
          aria-current={props.isSelected ? "page" : undefined}
          onClick={props.onSelect}
          className={cn(RAIL_TILE_CLASS_NAME, props.isSelected && RAIL_TILE_SELECTED_CLASS_NAME)}
        />
      }
    >
      {props.children}
    </SharedTooltipTrigger>
  );
}

interface RailProjectProps {
  readonly project: SidebarProjectSnapshot;
  readonly title?: string | undefined;
  readonly icon?: ReactNode;
  readonly isSelected: boolean;
  readonly summary: ProjectRailSummary<EnvironmentThreadShell> | undefined;
  readonly shortcutLabel: string | null;
  readonly isShowingJumpHint?: boolean | undefined;
  readonly onSelect: (project: SidebarProjectSnapshot) => void;
  readonly onOpenThread: (thread: EnvironmentThreadShell, project: SidebarProjectSnapshot) => void;
  readonly onContextMenu?:
    | ((
        project: SidebarProjectSnapshot,
        position: { readonly x: number; readonly y: number },
      ) => void)
    | undefined;
  readonly className?: string | undefined;
  readonly sortable?: ReturnType<typeof useSortable> | undefined;
}

function SortableRailProject(props: Omit<RailProjectProps, "sortable">): ReactElement {
  const sortable = useSortable({ id: props.project.projectKey, transition: null });

  const { setNodeRef, transform, transition, isDragging } = sortable;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(RAIL_SLOT_CLASS_NAME, isDragging && "relative z-10 opacity-80")}
    >
      <RailProject {...props} sortable={sortable} />
    </div>
  );
}

function RailProject(props: RailProjectProps): ReactElement {
  const gt = useGT();
  const locale = useLocale();
  const cardActionsRef = useRef<PreviewCardPrimitive.Root.Actions | null>(null);
  const { project, summary, sortable } = props;
  const title = props.title ?? project.displayName;
  const attentionCount = summary?.attentionCount ?? 0;
  const dot = summary?.dot ?? null;
  const hasAttention = attentionCount > 0;
  const needs = summary?.needs ?? [];
  const topAttention = summary?.attention[0]?.need ?? null;
  const attentionLabel = ({ need, count }: ProjectRailAttention): string => {
    switch (need) {
      case "approval":
        return gt`${plural(
          { count },
          {
            one: part`${{ count }} needs approval`,
            other: part`${{ count }} need approval`,
          },
        )}`;
      case "input":
        return gt`${plural(
          { count },
          { one: part`${{ count }} question`, other: part`${{ count }} questions` },
        )}`;
      case "request":
        return gt`${plural(
          { count },
          {
            one: part`${{ count }} guest request`,
            other: part`${{ count }} guest requests`,
          },
        )}`;
      case "limited":
        return gt`${plural(
          { count },
          {
            one: part`${{ count }} hit a usage limit`,
            other: part`${{ count }} hit a usage limit`,
          },
        )}`;
    }
  };
  const label = hasAttention
    ? gt`${{ project: title }}, ${{
        needs: new Intl.ListFormat(locale, { type: "unit" }).format(
          (summary?.attention ?? []).map(attentionLabel),
        ),
      }}`
    : dot === "failed"
      ? gt`${{ project: title }}, failed`
      : dot === "unread"
        ? gt`${{ project: title }}, done`
        : dot === "working"
          ? gt`${{ project: title }}, working`
          : title;
  const handleClick = (): void => {
    props.onSelect(project);
  };
  const handleOpenThread = (threadRef: ScopedThreadRef): void => {
    const entry = needs.find(
      (need) =>
        need.thread.environmentId === threadRef.environmentId &&
        need.thread.id === threadRef.threadId,
    );
    if (entry === undefined) {
      return;
    }
    cardActionsRef.current?.close();
    props.onOpenThread(entry.thread, project);
  };
  const handleContextMenu = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    if (props.onContextMenu === undefined) {
      return;
    }
    event.preventDefault();
    props.onContextMenu(project, { x: event.clientX, y: event.clientY });
  };

  const tile = (
    <button
      type="button"
      aria-label={label}
      aria-current={props.isSelected ? "page" : undefined}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      {...sortable?.attributes}
      {...sortable?.listeners}
      className={cn(
        RAIL_TILE_CLASS_NAME,
        "scroll-m-1",
        props.isSelected && RAIL_TILE_SELECTED_CLASS_NAME,
        props.className,
      )}
    />
  );
  const tileContent = (
    <>
      {props.icon ?? (
        <ProjectFavicon
          project={project}
          fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
          className="size-full rounded-lg"
        />
      )}
      {hasAttention ? (
        <span
          aria-hidden
          className={cn(
            "absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-3xs font-semibold tabular-nums leading-none ring-2 ring-(--rail-surface)",
            topAttention !== null && ATTENTION_BADGE_CLASS_NAME[topAttention],
          )}
        >
          {attentionCount > 9 ? "9+" : attentionCount}
        </span>
      ) : dot === "failed" || dot === "unread" ? (
        <span
          aria-hidden
          className={cn(
            "absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-(--rail-surface)",
            dot === "failed" ? "bg-error" : "bg-success",
          )}
        />
      ) : dot === "working" ? (
        <span
          aria-hidden
          className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-info ring-2 ring-(--rail-surface)"
        />
      ) : null}
      {props.isShowingJumpHint === true && props.shortcutLabel !== null ? (
        <span className="pointer-events-none absolute -bottom-1 -left-1">
          <JumpHintBadge label={props.shortcutLabel} />
        </span>
      ) : null}
    </>
  );

  if (needs.length === 0) {
    return (
      <SharedTooltipTrigger
        side="right"
        label={
          props.shortcutLabel === null ? (
            title
          ) : (
            <span className="flex items-center gap-2">
              {title}
              <kbd className="text-muted-foreground">{props.shortcutLabel}</kbd>
            </span>
          )
        }
        render={tile}
      >
        {tileContent}
      </SharedTooltipTrigger>
    );
  }

  return (
    <PreviewCard actionsRef={cardActionsRef}>
      <PreviewCardTrigger delay={350} closeDelay={150} render={tile}>
        {tileContent}
      </PreviewCardTrigger>
      <PreviewCardPopup side="right" align="start" sideOffset={10} className="w-80">
        <ThreadPreviewList
          byProject={false}
          className="m-1.5"
          threads={needs.map((entry) => entry.thread)}
          onOpenThread={handleOpenThread}
        />
      </PreviewCardPopup>
    </PreviewCard>
  );
}
