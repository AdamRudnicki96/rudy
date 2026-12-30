import { mSource, type M } from "gt-react-native";

export type MessageResolver = M;

/** English-only resolver for code outside React, matching the shared source fallback. */
export const m: MessageResolver = mSource;
