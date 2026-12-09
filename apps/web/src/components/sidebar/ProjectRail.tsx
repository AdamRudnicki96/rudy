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
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { msg, type Msg, part, plural, T, useGT, useMessages } from "gt-react";
import { HouseIcon, MessagesSquareIcon } from "lucide-react";
import {
  memo,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  useRef,
} from "react";

import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectFavicon } from "../ProjectFavicon";
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "../ui/preview-card";
import {
  HOME_RAIL_KEY,
  isAttentionNeed,
  type ProjectRailNeed,
  type ProjectRailSummary,
} from "./projectRail.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const RAIL_DRAG_MODIFIERS = [restrictToVerticalAxis, restrictToFirstScrollableAncestor];
const RAIL_TILE_CLASS_NAME =
  "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-sidebar-foreground/80 outline-none transition-shadow hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
const RAIL_TILE_SELECTED_CLASS_NAME =
  "bg-sidebar-row-selected text-sidebar-foreground ring-2 ring-sidebar-foreground/70 ring-offset-2 ring-offset-sidebar";

const NEED_LABEL = {
  approval: msg({ context: "project rail: why a thread needs the user" })`Needs approval`,
  input: msg({ context: "project rail: why a thread needs the user" })`Asked a question`,
  request: msg({ context: "project rail: why a thread needs the user" })`Guest request`,
  limited: msg({ context: "project rail: why a thread needs the user" })`Usage limit`,
  failed: msg({ context: "project rail: why a thread needs the user" })`Failed`,
  unread: msg({ context: "project rail: why a thread needs the user" })`Done`,
} satisfies Record<ProjectRailNeed, string | Msg>;

const NEED_DOT_CLASS_NAME: Record<ProjectRailNeed, string> = {
  approval: "bg-warning",
  input: "bg-warning",
  request: "bg-warning",
  limited: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
};

const NEEDS_PREVIEW_LIMIT = 8;

export type ProjectRailSummaries = ReadonlyMap<string, ProjectRailSummary<EnvironmentThreadShell>>;

export interface ProjectRailProps {
  readonly pinnedProjects: ReadonlyArray<SidebarProjectSnapshot>;
  /** An unpinned project the user opened from the picker, shown until they leave it. */
  readonly visitingProject: SidebarProjectSnapshot | null;
  readonly chatProject: SidebarProjectSnapshot | null;
  readonly selectedKey: string | null;
  readonly summaries: ProjectRailSummaries;
  readonly jumpShortcutLabels: ReadonlyArray<string | null>;
  readonly environmentLabelOf: (thread: EnvironmentThreadShell) => string | null;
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
      className="flex h-full w-14 shrink-0 flex-col items-center gap-2 border-r border-sidebar-border py-2"
    >
      <RailTile
        label={gt`Home`}
        isSelected={props.selectedKey === HOME_RAIL_KEY}
        onSelect={props.onSelectHome}
      >
        <HouseIcon className="size-[18px]" aria-hidden />
      </RailTile>
      <div className="h-px w-6 shrink-0 bg-sidebar-border" aria-hidden />
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-2 overflow-y-auto overflow-x-hidden py-1 [scrollbar-width:none]">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={RAIL_DRAG_MODIFIERS}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={pinnedKeys} strategy={verticalListSortingStrategy}>
            {props.pinnedProjects.map((project, index) => (
              <SortableRailProject
                key={project.projectKey}
                project={project}
                isSelected={props.selectedKey === project.projectKey}
                summary={props.summaries.get(project.projectKey)}
                shortcutLabel={props.jumpShortcutLabels[index] ?? null}
                environmentLabelOf={props.environmentLabelOf}
                onSelect={props.onSelectProject}
                onOpenThread={props.onOpenThread}
                onContextMenu={props.onProjectContextMenu}
              />
            ))}
          </SortableContext>
        </DndContext>
        {props.visitingProject !== null && (
          <RailProject
            project={props.visitingProject}
            isSelected={props.selectedKey === props.visitingProject.projectKey}
            summary={props.summaries.get(props.visitingProject.projectKey)}
            shortcutLabel={null}
            environmentLabelOf={props.environmentLabelOf}
            onSelect={props.onSelectProject}
            onOpenThread={props.onOpenThread}
            onContextMenu={props.onProjectContextMenu}
            className="opacity-70"
          />
        )}
        {props.projectPicker}
      </div>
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
          environmentLabelOf={props.environmentLabelOf}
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
  readonly environmentLabelOf: (thread: EnvironmentThreadShell) => string | null;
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
  const sortable = useSortable({ id: props.project.projectKey });

  return <RailProject {...props} sortable={sortable} />;
}

function RailProject(props: RailProjectProps): ReactElement {
  const gt = useGT();
  const m = useMessages();
  const cardActionsRef = useRef<PreviewCardPrimitive.Root.Actions | null>(null);
  const { project, summary, sortable } = props;
  const title = props.title ?? project.displayName;
  const attentionCount = summary?.attentionCount ?? 0;
  const dot = summary?.dot ?? null;
  const hasAttention = attentionCount > 0;
  const needs = summary?.needs ?? [];
  const label = hasAttention
    ? gt`${{ project: title }}, ${plural(
        { count: attentionCount },
        {
          one: part`${{ count: attentionCount }} thread needs you`,
          other: part`${{ count: attentionCount }} threads need you`,
        },
      )}`
    : dot === "failed"
      ? gt`${{ project: title }}, failed`
      : dot === "unread"
        ? gt`${{ project: title }}, done`
        : dot === "working"
          ? gt`${{ project: title }}, working`
          : title;
  const dragStyle =
    sortable === undefined
      ? undefined
      : { transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition };

  const handleClick = (): void => {
    props.onSelect(project);
  };
  const handleContextMenu = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    if (props.onContextMenu === undefined) {
      return;
    }
    event.preventDefault();
    props.onContextMenu(project, { x: event.clientX, y: event.clientY });
  };

  return (
    <PreviewCard actionsRef={cardActionsRef}>
      <PreviewCardTrigger
        delay={350}
        closeDelay={150}
        render={
          <button
            ref={sortable?.setNodeRef}
            type="button"
            aria-label={label}
            aria-current={props.isSelected ? "page" : undefined}
            onClick={handleClick}
            onContextMenu={handleContextMenu}
            style={dragStyle}
            {...sortable?.attributes}
            {...sortable?.listeners}
            className={cn(
              RAIL_TILE_CLASS_NAME,
              props.isSelected && RAIL_TILE_SELECTED_CLASS_NAME,
              sortable?.isDragging && "z-10 opacity-80",
              props.className,
            )}
          />
        }
      >
        {props.icon ?? (
          <ProjectFavicon
            project={project}
            fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
            className="size-5"
          />
        )}
        {hasAttention ? (
          <span
            aria-hidden
            className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 text-3xs font-semibold tabular-nums leading-none text-white ring-2 ring-sidebar"
          >
            {attentionCount > 9 ? "9+" : attentionCount}
          </span>
        ) : dot === "failed" || dot === "unread" ? (
          <span
            aria-hidden
            className={cn(
              "absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
              dot === "failed" ? "bg-error" : "bg-sidebar-foreground",
            )}
          />
        ) : dot === "working" ? (
          <span
            aria-hidden
            className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-info ring-2 ring-sidebar"
          />
        ) : null}
      </PreviewCardTrigger>
      <PreviewCardPopup side="right" align="start" sideOffset={10} className="w-72">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
          {props.shortcutLabel !== null && (
            <kbd className="shrink-0 text-xs text-muted-foreground">{props.shortcutLabel}</kbd>
          )}
        </div>
        {needs.length === 0 ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            <T>Nothing needs you here.</T>
          </p>
        ) : (
          <ul className="flex flex-col py-1">
            {needs.slice(0, NEEDS_PREVIEW_LIMIT).map((entry) => {
              const handleOpen = (): void => {
                cardActionsRef.current?.close();
                props.onOpenThread(entry.thread, project);
              };
              const environmentLabel =
                project.groupedProjectCount > 1 ? props.environmentLabelOf(entry.thread) : null;
              return (
                <li key={`${entry.thread.environmentId}:${entry.thread.id}`}>
                  <button
                    type="button"
                    onClick={handleOpen}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        NEED_DOT_CLASS_NAME[entry.need],
                      )}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm">{entry.thread.title}</span>
                      <span
                        className={cn(
                          "truncate text-xs",
                          isAttentionNeed(entry.need)
                            ? "text-foreground/80"
                            : "text-muted-foreground",
                        )}
                      >
                        {environmentLabel === null
                          ? m(NEED_LABEL[entry.need])
                          : gt`${{ reason: m(NEED_LABEL[entry.need]) }} · ${{ machine: environmentLabel }}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {needs.length > NEEDS_PREVIEW_LIMIT && (
              <li className="px-3 py-1 text-xs text-muted-foreground">
                {gt`${plural(
                  { count: needs.length - NEEDS_PREVIEW_LIMIT },
                  {
                    one: part`and ${{ count: needs.length - NEEDS_PREVIEW_LIMIT }} more`,
                    other: part`and ${{ count: needs.length - NEEDS_PREVIEW_LIMIT }} more`,
                  },
                )}`}
              </li>
            )}
          </ul>
        )}
      </PreviewCardPopup>
    </PreviewCard>
  );
}
