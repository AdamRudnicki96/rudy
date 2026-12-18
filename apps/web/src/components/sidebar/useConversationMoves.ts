import { useState } from "react";

import { type ConversationMoves, NO_CONVERSATION_MOVES } from "./conversationList.logic";

// A saved change reaches the list over the event stream, after its request settles.
const LANDING_GRACE_MS = 2_000;

/** Runs when a change failed, or when its result should have reached the list by now. */
function whenDone(saved: Promise<boolean>, release: () => void): void {
  void saved.then((isSaved) => {
    if (isSaved) {
      setTimeout(release, LANDING_GRACE_MS);
    } else {
      release();
    }
  });
}

function withoutEntries<T>(
  current: ReadonlyMap<string, T>,
  released: ReadonlyMap<string, T>,
): ReadonlyMap<string, T> {
  return new Map([...current].filter(([key, value]) => released.get(key) !== value));
}

export interface ConversationMovesState {
  readonly moves: ConversationMoves;
  readonly setMoves: (moves: ConversationMoves) => void;
  readonly groupOrder: readonly string[] | null;
  readonly setGroupOrder: (names: readonly string[] | null) => void;
  readonly showGroupMove: (
    keys: readonly string[],
    name: string | null,
    saved: Promise<boolean>,
  ) => void;
  readonly showPinMove: (
    pinOrderKeys: ReadonlyMap<string, string>,
    saved: Promise<boolean>,
  ) => void;
  readonly showGroupOrder: (names: readonly string[], saved: Promise<boolean>) => void;
}

/** Shows a drop in its new place at once, while the request for it runs. */
export function useConversationMoves(): ConversationMovesState {
  const [moves, setMoves] = useState(NO_CONVERSATION_MOVES);
  const [groupOrder, setGroupOrder] = useState<readonly string[] | null>(null);
  return {
    moves,
    setMoves,
    groupOrder,
    setGroupOrder,
    showGroupMove: (keys, name, saved) => {
      const added = new Map(keys.map((key) => [key, name] as const));
      setMoves((current) => ({ ...current, groups: new Map([...current.groups, ...added]) }));
      whenDone(saved, () =>
        setMoves((current) => ({ ...current, groups: withoutEntries(current.groups, added) })),
      );
    },
    showPinMove: (added, saved) => {
      setMoves((current) => ({
        ...current,
        pinOrderKeys: new Map([...current.pinOrderKeys, ...added]),
      }));
      whenDone(saved, () =>
        setMoves((current) => ({
          ...current,
          pinOrderKeys: withoutEntries(current.pinOrderKeys, added),
        })),
      );
    },
    showGroupOrder: (names, saved) => {
      setGroupOrder(names);
      whenDone(saved, () => setGroupOrder((current) => (current === names ? null : current)));
    },
  };
}
