import { useAtomValue } from "@effect/atom-react";
import { SearchIcon } from "lucide-react";
import { useGT } from "gt-react";
import type { ReactElement } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { isElectron } from "~/env";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";

import { HistoryNavigationButton } from "../sidebar/SidebarChrome";
import { Kbd } from "../ui/kbd";
import { searchFieldFrameClassName } from "../ui/search-field";

export function AppTitleBar(): ReactElement {
  const gt = useGT();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);

  const paletteShortcut = shortcutLabelForCommand(keybindings, "commandPalette.toggle");

  const handleOpenPalette = (): void => {
    openCommandPalette();
  };

  return (
    <div
      data-app-titlebar=""
      className={cn(
        "fixed inset-x-0 top-0 z-40 hidden h-(--workspace-topbar-height) items-center gap-1 bg-linear-to-b from-primary/10 to-transparent ps-(--workspace-titlebar-content-left) pe-(--app-titlebar-end-inset) md:flex",
        isElectron && "drag-region",
      )}
    >
      {isElectron && (
        <div className="relative flex shrink-0 items-center gap-0.5">
          <HistoryNavigationButton direction="back" onBackdrop={false} />
          <HistoryNavigationButton direction="forward" onBackdrop={false} />
        </div>
      )}
      {/* bottom-px: centre against the islands' 1px ring, which sits inside the bar's last pixel. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 bottom-px flex items-center justify-center">
        <div className="pointer-events-auto flex titlebar-search-width">
          <button
            type="button"
            className={cn(
              searchFieldFrameClassName,
              "@container cursor-pointer outline-none hover:border-foreground/20 [-webkit-app-region:no-drag]",
            )}
            aria-label={gt`Search threads, projects and commands`}
            onClick={handleOpenPalette}
          >
            <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="hidden truncate text-placeholder @xs:inline">
              {gt`Search threads, projects, commands`}
            </span>
            <span className="truncate text-placeholder @xs:hidden">
              {gt({ context: "search field placeholder" })`Search`}
            </span>
            {paletteShortcut && <Kbd className="ms-auto">{paletteShortcut}</Kbd>}
          </button>
        </div>
      </div>
    </div>
  );
}
