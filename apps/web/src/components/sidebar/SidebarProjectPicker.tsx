import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { type ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { T, useGT } from "gt-react";
import { CheckIcon, FolderPlusIcon, PlusIcon, SettingsIcon } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  useReducer,
  useRef,
} from "react";

import { useOrderWhileOpen } from "../../hooks/useOrderWhileOpen";
import { shortcutLabelForCommand } from "../../keybindings";
import {
  projectGroupsSpanEnvironments,
  type SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { ProjectRowActions } from "../ProjectComboboxRow";
import { ProjectEnvironmentBadge } from "../ProjectEnvironmentBadge";
import { ProjectFavicon } from "../ProjectFavicon";
import { isProjectPinShortcut, ProjectPinButton } from "../ProjectPinButton";
import {
  ADD_PROJECT_SCOPE_ITEM_VALUE,
  filterSidebarProjectScopeItems,
  reduceSidebarProjectScopeMenuState,
} from "../Sidebar.logic";
import { Button } from "../ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
  useComboboxFilter,
} from "../ui/combobox";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { TooltipScrollDismissArea } from "../ui/tooltip";
import { useVirtualizedCombobox, VirtualizedComboboxList } from "../VirtualizedComboboxList";
import type { SidebarLookups } from "./useSidebarLookups";
import type { SidebarProjects } from "./useSidebarProjects";
import type { SidebarScope } from "./useSidebarScope";

export interface SidebarProjectPickerProps {
  readonly lookups: SidebarLookups;
  readonly scope: SidebarScope;
  readonly projects: SidebarProjects;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly onOpenProject: (project: SidebarProjectSnapshot) => void;
}

/** Opens any project, also those without a place on the rail. Shift+Enter shows several at once. */
export function SidebarProjectPicker({
  lookups,
  scope,
  projects,
  keybindings,
  onOpenProject,
}: SidebarProjectPickerProps): ReactElement {
  const { environmentMachineById, projectGroupByScopeKey, projectGroups } = lookups;
  const { projectScopeKeys, scopedProjectGroups, scopeGroups, setProjectScopeKeys } = scope;
  const { canPinProject, toggleProjectPin: toggleProjectGroupPin } = projects;
  const gt = useGT();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const [projectScopeMenuState, dispatchProjectScopeMenu] = useReducer(
    reduceSidebarProjectScopeMenuState,
    { open: false, query: "" },
  );
  const projectScopeFilter = useComboboxFilter();
  const combobox = useVirtualizedCombobox();
  // Safari may click after Ctrl+click opens settings; suppress that selection until the picker reopens.
  const suppressNextScopeChangeRef = useRef(false);
  const highlightedProjectScopeKeyRef = useRef<string | null>(null);
  // Pinning from a row keeps rows in place while the menu is open.
  const projectScopeItems = useOrderWhileOpen(
    lookups.projectScopeItems,
    (item) => item.value,
    projectScopeMenuState.open,
  );

  const showProjectEnvironments = projectGroupsSpanEnvironments(projectGroups);
  const selectedProjectScopeItem =
    projectScopeKeys.length === 1
      ? (projectScopeItems.find((item) => item.value === projectScopeKeys[0]) ?? null)
      : null;
  const filteredProjectScopeItems = filterSidebarProjectScopeItems({
    items: projectScopeItems,
    query: projectScopeMenuState.query,
    matches: (item, query) =>
      projectScopeFilter.contains(item, query, (candidate) => candidate.label),
  });
  const filteredProjectScopeKeys = filteredProjectScopeItems.map((item) => item.value);
  const projectScopeItemByKey = new Map(
    filteredProjectScopeItems.map((item) => [item.value, item] as const),
  );
  const projectPickerInitialIndex = selectedProjectScopeItem
    ? filteredProjectScopeItems.findIndex((item) => item.value === selectedProjectScopeItem.value)
    : -1;
  const projectPickerLabel =
    scopedProjectGroups.length > 0
      ? gt`Projects: ${{
          projects: scopedProjectGroups.map((project) => project.displayName).join(", "),
        }}`
      : gt`Projects`;
  const handleProjectSettings = (
    event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLInputElement>,
    project: SidebarProjectSnapshot,
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    suppressNextScopeChangeRef.current = true;
    dispatchProjectScopeMenu({ type: "project-settings-opened" });
    projects.openSettings(project);
  };

  return (
    <Combobox
      items={projectScopeItems}
      filteredItems={filteredProjectScopeItems}
      autoHighlight
      virtualized
      itemToStringLabel={(item) => item.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      open={projectScopeMenuState.open}
      onOpenChange={(open, eventDetails) => {
        if (eventDetails.isCanceled) {
          return;
        }
        if (open) {
          suppressNextScopeChangeRef.current = false;
        }
        if (!open) {
          combobox.clearHighlight();
        }
        dispatchProjectScopeMenu({ type: "open-changed", open });
      }}
      onItemHighlighted={(item, eventDetails) => {
        combobox.onItemHighlighted(projectScopeMenuState.open, item?.value, eventDetails);
        highlightedProjectScopeKeyRef.current = item?.value ?? null;
      }}
      value={selectedProjectScopeItem}
      onValueChange={(item) => {
        if (suppressNextScopeChangeRef.current) {
          suppressNextScopeChangeRef.current = false;
          return;
        }
        if (!item) {
          return;
        }
        if (item.value === ADD_PROJECT_SCOPE_ITEM_VALUE) {
          dispatchProjectScopeMenu({ type: "open-changed", open: false });
          projects.addProject();
        } else {
          const project = projectGroupByScopeKey.get(item.value);
          if (project) {
            onOpenProject(project);
          }
        }
      }}
    >
      <SharedTooltipTrigger
        side="right"
        label={projectPickerLabel}
        render={
          <ComboboxTrigger
            render={
              <button
                type="button"
                aria-label={projectPickerLabel}
                className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-dashed border-sidebar-border text-sidebar-muted-foreground outline-none hover:border-sidebar-foreground/40 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:border-sidebar-foreground/40 data-popup-open:text-sidebar-foreground"
              />
            }
          />
        }
      >
        <PlusIcon className="size-4" aria-hidden />
      </SharedTooltipTrigger>
      {/* Refocusing the trigger after a pointer close shows its focus ring and opens its tooltip. */}
      <ComboboxPopup
        side="right"
        align="start"
        sideOffset={10}
        collisionAvoidance={{ side: "flip", align: "shift" }}
        className="w-[min(18rem,var(--available-width))] overflow-hidden"
        finalFocus={(closeType) => closeType === "keyboard"}
        render={<TooltipScrollDismissArea holdPositionOnExit />}
      >
        <ComboboxSearchInput
          aria-label={gt`Search projects`}
          placeholder={gt`Search projects...`}
          value={projectScopeMenuState.query}
          onKeyDown={(event) => {
            if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) {
              return;
            }
            const scopeKey = highlightedProjectScopeKeyRef.current;
            const project = scopeKey ? projectGroupByScopeKey.get(scopeKey) : null;
            // The thread pin shortcut pins the highlighted project here.
            if (project && canPinProject(project) && isProjectPinShortcut(event, keybindings)) {
              event.preventDefault();
              event.stopPropagation();
              toggleProjectGroupPin(project);
              return;
            }
            if (event.shiftKey && event.key === "Enter") {
              if (!project) {
                return;
              }
              event.preventDefault();
              setProjectScopeKeys(
                projectScopeKeys.includes(project.projectKey)
                  ? projectScopeKeys.filter((key) => key !== project.projectKey)
                  : [...projectScopeKeys, project.projectKey],
              );
              return;
            }
            if (event.ctrlKey || event.altKey || event.metaKey) {
              return;
            }
            if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
              return;
            }
            if (project) {
              handleProjectSettings(event, project);
            }
          }}
          onChange={(event) =>
            dispatchProjectScopeMenu({
              type: "query-changed",
              query: event.target.value,
            })
          }
        />
        <ComboboxEmpty>
          <T>No matching projects.</T>
        </ComboboxEmpty>
        <VirtualizedComboboxList
          items={filteredProjectScopeKeys}
          controller={combobox}
          extraData={{
            projectScopeKeys,
            showProjectEnvironments,
            primaryEnvironmentId,
            environmentMachineById,
            scopeGroups,
          }}
          initialSelectedIndex={projectPickerInitialIndex}
          searchQuery={projectScopeMenuState.query}
          renderItem={(key, index) => {
            const item = projectScopeItemByKey.get(key);
            if (item === undefined) {
              return null;
            }
            if (key === ADD_PROJECT_SCOPE_ITEM_VALUE) {
              return (
                <ComboboxItem
                  key={key}
                  index={index}
                  aria-posinset={index + 1}
                  aria-setsize={filteredProjectScopeKeys.length}
                  hideIndicator
                  value={item}
                >
                  <FolderPlusIcon className="size-4 shrink-0" />
                  <span className="min-w-0 truncate text-sm">{item.label}</span>
                  {/* Keeps "Add project" as tall as the project rows. */}
                  <span className="ml-auto size-7 shrink-0 sm:size-6" />
                </ComboboxItem>
              );
            }
            const project = projectGroupByScopeKey.get(key);
            if (project === undefined) {
              return null;
            }
            const isSelected = projectScopeKeys.includes(key);
            return (
              <ComboboxItem
                key={key}
                index={index}
                aria-posinset={index + 1}
                aria-setsize={filteredProjectScopeKeys.length}
                hideIndicator
                value={item}
                aria-selected={isSelected}
                // The icon badge marks selection; Base UI's single value would shade one row.
                data-selected={undefined}
                onContextMenu={(event) => handleProjectSettings(event, project)}
              >
                <ProjectScopeRowIcon isSelected={isSelected}>
                  <ProjectFavicon
                    project={project}
                    fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                    className="size-4 shrink-0"
                    defer
                  />
                </ProjectScopeRowIcon>
                <span className="min-w-0 truncate text-sm">{item.label}</span>
                {showProjectEnvironments ? (
                  <ProjectEnvironmentBadge
                    group={project}
                    primaryEnvironmentId={primaryEnvironmentId}
                    machineByEnvironmentId={environmentMachineById}
                  />
                ) : null}
                <ProjectRowActions
                  pin={
                    canPinProject(project) ? (
                      <ProjectPinButton
                        name={project.displayName}
                        pinned={project.pinned}
                        shortcutLabel={shortcutLabelForCommand(keybindings, "thread.pin")}
                        onToggle={() => toggleProjectGroupPin(project)}
                      />
                    ) : null
                  }
                  settings={
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      tabIndex={-1}
                      aria-hidden="true"
                      title={gt`Project settings for ${{ project: project.displayName }}`}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        void handleProjectSettings(event, project);
                      }}
                    >
                      <SettingsIcon className="size-3.5" />
                    </Button>
                  }
                />
              </ComboboxItem>
            );
          }}
        />
      </ComboboxPopup>
    </Combobox>
  );
}

function ProjectScopeRowIcon(props: {
  readonly isSelected: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <span className="relative flex shrink-0">
      {props.children}
      {props.isSelected ? (
        <span className="pointer-events-none absolute -right-1 -bottom-1 grid size-3 place-items-center rounded-full bg-primary ring-2 ring-popover">
          <CheckIcon className="size-2 text-primary-foreground" strokeWidth={4} aria-hidden />
        </span>
      ) : null}
    </span>
  );
}
