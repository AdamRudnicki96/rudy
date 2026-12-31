import * as Schema from "effect/Schema";

import { ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const ThreadGroupRegistryEntry = Schema.Struct({
  id: TrimmedNonEmptyString,
  /** Normalized, so equal names are the same group on every machine. */
  name: TrimmedNonEmptyString,
  /** Ids of groups merged into this one. Threads keep the id they were given. */
  aliases: Schema.Array(Schema.String),
  /** The one project the group is for. Left out by older versions, whose groups fit any project. */
  projectId: Schema.optionalKey(ProjectId),
});
export type ThreadGroupRegistryEntry = typeof ThreadGroupRegistryEntry.Type;

/** The user's groups in display order. A thread whose group id is not here has no group. */
export const ThreadGroupRegistry = Schema.Array(ThreadGroupRegistryEntry);
export type ThreadGroupRegistry = typeof ThreadGroupRegistry.Type;

export const ThreadGroupsUpdateInput = Schema.Union([
  /** Returns the project's existing group when the normalized name is taken. */
  Schema.Struct({
    type: Schema.Literal("create"),
    name: Schema.String,
    projectId: Schema.optionalKey(ProjectId),
  }),
  /** Merges into the project's group that already has the name, if one does. */
  Schema.Struct({
    type: Schema.Literal("rename"),
    groupId: TrimmedNonEmptyString,
    name: Schema.String,
  }),
  Schema.Struct({ type: Schema.Literal("delete"), groupId: TrimmedNonEmptyString }),
  /** Groups left out keep their order after the listed ones. */
  Schema.Struct({ type: Schema.Literal("reorder"), groupIds: Schema.Array(TrimmedNonEmptyString) }),
]);
export type ThreadGroupsUpdateInput = typeof ThreadGroupsUpdateInput.Type;

export const ThreadGroupsUpdateResult = Schema.Struct({
  registry: ThreadGroupRegistry,
  /** The created, reused, renamed or merged-into group. */
  groupId: Schema.optional(Schema.String),
});
export type ThreadGroupsUpdateResult = typeof ThreadGroupsUpdateResult.Type;

export class ThreadGroupNameInvalidError extends Schema.TaggedError<ThreadGroupNameInvalidError>()(
  "ThreadGroupNameInvalidError",
  {},
) {
  override get message(): string {
    return "A group name needs at least one letter or number.";
  }
}

export class ThreadGroupNotFoundError extends Schema.TaggedError<ThreadGroupNotFoundError>()(
  "ThreadGroupNotFoundError",
  { groupId: Schema.String },
) {
  override get message(): string {
    return "This group no longer exists.";
  }
}

export class ThreadGroupStorageError extends Schema.TaggedError<ThreadGroupStorageError>()(
  "ThreadGroupStorageError",
  { operation: Schema.Literals(["read", "write"]), cause: Schema.Defect() },
) {
  override get message(): string {
    return this.operation === "write" ? "Could not save the groups." : "Could not read the groups.";
  }
}

export const ThreadGroupsUpdateError = Schema.Union([
  ThreadGroupNameInvalidError,
  ThreadGroupNotFoundError,
  ThreadGroupStorageError,
]);
export type ThreadGroupsUpdateError = typeof ThreadGroupsUpdateError.Type;
