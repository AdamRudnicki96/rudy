import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import type {
  ThreadGroupRegistry,
  ThreadGroupRegistryEntry,
} from "@t3tools/contracts/threadGroups";

const NAME_MAX_LENGTH = 80;

/**
 * The name that identifies a group on every machine, such as `code-review`. Null when the text
 * has no letter or number. Combining marks stay: they are part of letters in many scripts.
 */
export function normalizeThreadGroupName(raw: string): string | null {
  const name = raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .normalize("NFC")
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{M}\p{N}-]/gu, "")
    .replace(/-{2,}/g, "-");
  let kept = "";
  for (const character of name) {
    if (kept.length + character.length > NAME_MAX_LENGTH) {
      break;
    }
    kept += character;
  }
  kept = kept.replace(/^-|-$/g, "");
  return /[\p{L}\p{N}]/u.test(kept) ? kept : null;
}

export function findThreadGroupEntry(
  registry: ThreadGroupRegistry,
  groupId: string,
): ThreadGroupRegistryEntry | undefined {
  return registry.find((entry) => entry.id === groupId || entry.aliases.includes(groupId));
}

/**
 * The group a thread is in now, under its current id and name, or null. A null registry means
 * the server keeps none (or has yet to fill it), so the thread's own copy of the name counts.
 */
export function resolveThreadGroup(
  registry: ThreadGroupRegistry | null,
  group: ThreadGroup | null | undefined,
): ThreadGroup | null {
  if (group == null) {
    return null;
  }
  if (registry === null) {
    const name = normalizeThreadGroupName(group.name);
    return name === null ? null : { id: group.id, name };
  }
  const entry = findThreadGroupEntry(registry, group.id);
  return entry === undefined ? null : { id: entry.id, name: entry.name };
}
