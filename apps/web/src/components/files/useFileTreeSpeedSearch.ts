import { FILE_TREE_TAG_NAME, type FileTree } from "@pierre/trees";
import { type FocusEvent, type KeyboardEvent, useEffect, useState } from "react";

import { FILE_TREE_SPEED_SEARCH_HIGHLIGHT } from "~/pierre-tree-theme";

import {
  findSpeedSearchMatch,
  isTypedCharacter,
  paintSpeedSearchMatches,
  type SpeedSearchStep,
} from "./fileTreeSpeedSearch";

export interface SpeedSearchState {
  readonly query: string;
  readonly hasMatch: boolean;
}

export interface UseFileTreeSpeedSearchArgs {
  readonly model: FileTree;
}

export interface UseFileTreeSpeedSearchResponse {
  /** Null while nobody is typing in the tree. */
  readonly search: SpeedSearchState | null;
  readonly close: () => void;
  /** Runs before the tree's own keys, so arrows move between matches while a search is open. */
  readonly handleKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void;
  /** Closes the search once focus leaves the tree. */
  readonly handleBlur: (event: FocusEvent<HTMLElement>) => void;
}

function isTreeHost(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.localName === FILE_TREE_TAG_NAME;
}

function isTreeKey(event: KeyboardEvent<HTMLElement>): boolean {
  return isTreeHost(event.target) && !event.nativeEvent.isComposing;
}

function consume(event: KeyboardEvent<HTMLElement>): void {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Typing while the tree has focus moves its focus to the next shown row whose name contains the
 * text, without opening it; Enter opens it. Matches are painted in every row on screen.
 */
export function useFileTreeSpeedSearch({
  model,
}: UseFileTreeSpeedSearchArgs): UseFileTreeSpeedSearchResponse {
  const [search, setSearch] = useState<SpeedSearchState | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints matches in the tree's shadow DOM, whose rows Pierre recycles as it scrolls and updates
  useEffect(() => {
    const host = model.getFileTreeContainer();
    const root = host?.shadowRoot;
    if (search === null || host === undefined || !root || typeof Highlight === "undefined") {
      return;
    }
    const highlight = new Highlight();
    CSS.highlights.set(FILE_TREE_SPEED_SEARCH_HIGHLIGHT, highlight);
    host.setAttribute("data-speed-search", "");
    const paint = (): void => {
      paintSpeedSearchMatches(root, search.query, highlight);
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      host.removeAttribute("data-speed-search");
      if (CSS.highlights.get(FILE_TREE_SPEED_SEARCH_HIGHLIGHT) === highlight) {
        CSS.highlights.delete(FILE_TREE_SPEED_SEARCH_HIGHLIGHT);
      }
    };
  }, [model, search]);

  const close = (): void => {
    setSearch(null);
  };
  const run = (query: string, step: SpeedSearchStep): void => {
    const path = findSpeedSearchMatch(model, query, step);
    // Unlike scrollToPath, which keeps DOM focus where it is, this scrolls the row in and focuses it.
    if (path !== null) {
      model.focusPath(path);
    }
    setSearch({ query, hasMatch: path !== null });
  };
  const handleKeyDownCapture = (event: KeyboardEvent<HTMLElement>): void => {
    if (!isTreeKey(event)) {
      return;
    }
    const typed = isTypedCharacter(event.nativeEvent);
    if (search === null) {
      if (typed && event.key !== " ") {
        consume(event);
        run(event.key, "stay");
      }
      return;
    }
    if (typed) {
      consume(event);
      run(search.query + event.key, "stay");
      return;
    }
    switch (event.key) {
      case "Backspace": {
        consume(event);
        const query = search.query.slice(0, -1);
        if (query.length === 0) {
          close();
        } else {
          run(query, "stay");
        }
        return;
      }
      case "ArrowDown":
        consume(event);
        run(search.query, "next");
        return;
      case "ArrowUp":
        consume(event);
        run(search.query, "previous");
        return;
      case "Escape":
        consume(event);
        close();
        return;
      case "Shift":
      case "Alt":
      case "AltGraph":
        return;
      default:
        // Enter opens the match and other keys move as usual, so they pass through.
        close();
    }
  };
  const handleBlur = (event: FocusEvent<HTMLElement>): void => {
    if (search !== null && isTreeHost(event.target) && event.relatedTarget !== event.target) {
      close();
    }
  };
  return { search, close, handleKeyDownCapture, handleBlur };
}
