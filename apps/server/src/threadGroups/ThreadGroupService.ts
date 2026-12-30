import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { ServerSettingsError } from "@t3tools/contracts/settings";
import { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import {
  ThreadGroupNameInvalidError,
  ThreadGroupNotFoundError,
  ThreadGroupRegistry,
  ThreadGroupRegistryEntry,
  ThreadGroupStorageError,
  ThreadGroupsUpdateError,
  ThreadGroupsUpdateInput,
  ThreadGroupsUpdateResult,
} from "@t3tools/contracts/threadGroups";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import {
  findThreadGroupEntry,
  normalizeThreadGroupName,
  resolveThreadGroup,
  threadGroupFitsProject,
} from "@t3tools/shared/threadGroupRegistry";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerSettings from "../serverSettings.ts";

/**
 * The user's thread groups, each for one project. Threads store only a group id, which resolves
 * through the registry in server settings, so a rename, merge or delete writes no thread.
 */
export class ThreadGroupService extends Context.Service<
  ThreadGroupService,
  {
    readonly update: (
      input: ThreadGroupsUpdateInput,
    ) => Effect.Effect<ThreadGroupsUpdateResult, ThreadGroupsUpdateError>;
    /** The project's group with this name, created when there is none. */
    readonly ensure: (
      name: string,
      projectId: ProjectId,
    ) => Effect.Effect<ThreadGroup, ThreadGroupNameInvalidError | ThreadGroupStorageError>;
    /**
     * The project's group for one a caller names: by id, else by name, created when there is
     * none. An id the registry lacks is never adopted, or it would bring back the threads of
     * a deleted group.
     */
    readonly register: (
      group: ThreadGroup,
      projectId: ProjectId,
    ) => Effect.Effect<ThreadGroup, ThreadGroupNameInvalidError | ThreadGroupStorageError>;
    /** The group a thread of the project is in now, or null when its group is not registered. */
    readonly resolve: (
      group: ThreadGroup | null | undefined,
      projectId: ProjectId,
    ) => Effect.Effect<ThreadGroup | null, ThreadGroupStorageError>;
    /**
     * Gives the groups of older versions, which fit every project, to the projects whose threads
     * are in them. One that no thread is in goes away.
     */
    readonly assignProjects: Effect.Effect<void, ThreadGroupStorageError>;
  }
>()("t3/threadGroups/ThreadGroupService") {}

const isServerSettingsError = Schema.is(ServerSettingsError);

const isUnassigned = (entry: ThreadGroupRegistryEntry): boolean => entry.projectId === undefined;

/** `rows` come most recently used first; the first project keeps the group's own id. */
function withProjects(
  registry: ThreadGroupRegistry,
  rows: ReadonlyArray<{ readonly groupId: string; readonly projectId: ProjectId }>,
): ThreadGroupRegistry {
  return registry.flatMap((entry) => {
    if (!isUnassigned(entry)) {
      return [entry];
    }
    const projectIds = new Set(
      rows
        .filter(({ groupId }) => findThreadGroupEntry([entry], groupId) !== undefined)
        .map(({ projectId }) => projectId),
    );
    return [...projectIds].map((projectId, index) =>
      index === 0
        ? { ...entry, projectId }
        : {
            ...entry,
            id: `${entry.id}:${projectId}`,
            aliases: [entry.id, ...entry.aliases],
            projectId,
          },
    );
  });
}

function renamed(
  registry: ThreadGroupRegistry,
  entry: ThreadGroupRegistryEntry,
  name: string,
): ThreadGroupRegistry {
  const target = registry.find(
    (other) => other.name === name && other.id !== entry.id && other.projectId === entry.projectId,
  );
  if (target === undefined) {
    return registry.map((other) => (other.id === entry.id ? { ...other, name } : other));
  }
  return registry
    .filter((other) => other.id !== entry.id)
    .map((other) =>
      other.id === target.id
        ? { ...other, aliases: [...other.aliases, entry.id, ...entry.aliases] }
        : other,
    );
}

function reordered(
  registry: ThreadGroupRegistry,
  groupIds: ReadonlyArray<string>,
): ThreadGroupRegistry {
  const listed = new Set<ThreadGroupRegistryEntry>();
  for (const groupId of groupIds) {
    const entry = findThreadGroupEntry(registry, groupId);
    if (entry !== undefined) {
      listed.add(entry);
    }
  }
  return [...listed, ...registry.filter((entry) => !listed.has(entry))];
}

const make = Effect.gen(function* () {
  const settings = yield* ServerSettings.ServerSettingsService;
  const sql = yield* SqlClient.SqlClient;
  const random = yield* SecureRandom.SecureRandom;

  const registry = settings.getSettings.pipe(
    Effect.map((current) => current.threadGroupRegistry ?? []),
    Effect.mapError((cause) => new ThreadGroupStorageError({ operation: "read", cause })),
  );

  /** Runs under the settings write lock. */
  const mutate = <E>(
    change: (current: ThreadGroupRegistry) => Effect.Effect<ThreadGroupRegistry, E>,
  ) =>
    settings
      .updateThreadGroupRegistry((current) => change(current ?? []))
      .pipe(
        Effect.map((saved) => saved.threadGroupRegistry ?? []),
        Effect.mapError((error): E | ThreadGroupStorageError =>
          isServerSettingsError(error)
            ? new ThreadGroupStorageError({ operation: "write", cause: error })
            : error,
        ),
      );

  const requireName = (raw: string) => {
    const name = normalizeThreadGroupName(raw);
    return name === null ? Effect.fail(new ThreadGroupNameInvalidError()) : Effect.succeed(name);
  };

  const create = Effect.fn("ThreadGroupService.create")(function* (
    rawName: string,
    projectId: ProjectId | undefined,
  ) {
    const name = yield* requireName(rawName);
    const named = (entries: ThreadGroupRegistry) =>
      entries.find((entry) => entry.name === name && threadGroupFitsProject(entry, projectId));
    const current = yield* registry;
    const existing = named(current);
    if (existing !== undefined) {
      return { registry: current, groupId: existing.id, name };
    }
    const id = yield* random
      .uuidV4()
      .pipe(Effect.mapError((cause) => new ThreadGroupStorageError({ operation: "write", cause })));
    const added: ThreadGroupRegistryEntry = {
      id,
      name,
      aliases: [],
      ...(projectId === undefined ? {} : { projectId }),
    };
    const saved = yield* mutate((entries) =>
      Effect.succeed(named(entries) === undefined ? [...entries, added] : entries),
    );
    return { registry: saved, groupId: named(saved)?.id ?? id, name };
  });

  const update: ThreadGroupService["Service"]["update"] = Effect.fn("ThreadGroupService.update")(
    function* (input) {
      switch (input.type) {
        case "create": {
          const created = yield* create(input.name, input.projectId);
          return { registry: created.registry, groupId: created.groupId };
        }
        case "rename": {
          const name = yield* requireName(input.name);
          const saved = yield* mutate((entries) => {
            const entry = findThreadGroupEntry(entries, input.groupId);
            return entry === undefined
              ? Effect.fail(new ThreadGroupNotFoundError({ groupId: input.groupId }))
              : Effect.succeed(renamed(entries, entry, name));
          });
          return {
            registry: saved,
            groupId: findThreadGroupEntry(saved, input.groupId)?.id ?? input.groupId,
          };
        }
        case "delete":
          return {
            registry: yield* mutate((entries) => {
              const entry = findThreadGroupEntry(entries, input.groupId);
              return Effect.succeed(entries.filter((other) => other !== entry));
            }),
          };
        case "reorder":
          return {
            registry: yield* mutate((entries) =>
              Effect.succeed(reordered(entries, input.groupIds)),
            ),
          };
      }
    },
  );

  const ensure: ThreadGroupService["Service"]["ensure"] = Effect.fn("ThreadGroupService.ensure")(
    function* (rawName, projectId) {
      const { groupId, name } = yield* create(rawName, projectId);
      return { id: groupId, name };
    },
  );

  const readUsage = Effect.fn("ThreadGroupService.readUsage")(function* () {
    return yield* sql<{ readonly groupId: string; readonly projectId: ProjectId }>`
      SELECT groupId, projectId FROM (
        SELECT
          json_extract(payload_json, '$.group.id') AS groupId,
          project_id AS projectId,
          MAX(updated_at) AS used_at
        FROM orchestration_v2_projection_threads
        WHERE deleted_at IS NULL AND json_valid(payload_json)
        GROUP BY 1, 2
      )
      WHERE groupId IS NOT NULL
      ORDER BY used_at DESC, projectId ASC
    `.pipe(
      NodeSqliteClient.readOnly,
      Effect.mapError((cause) => new ThreadGroupStorageError({ operation: "read", cause })),
    );
  });

  const assignProjects = Effect.gen(function* () {
    if ((yield* registry).some(isUnassigned)) {
      yield* mutate((entries) =>
        readUsage().pipe(Effect.map((rows) => withProjects(entries, rows))),
      );
    }
  }).pipe(Effect.withSpan("ThreadGroupService.assignProjects"));

  const resolve: ThreadGroupService["Service"]["resolve"] = Effect.fn("ThreadGroupService.resolve")(
    function* (group, projectId) {
      return resolveThreadGroup(yield* registry, group, projectId);
    },
  );

  const register: ThreadGroupService["Service"]["register"] = Effect.fn(
    "ThreadGroupService.register",
  )(function* (group, projectId) {
    return (yield* resolve(group, projectId)) ?? (yield* ensure(group.name, projectId));
  });

  return ThreadGroupService.of({ update, ensure, register, resolve, assignProjects });
});

export const layer = Layer.effect(ThreadGroupService, make);

/** Runs beside startup, so reading the threads holds nothing up. A failure retries next start. */
export const layerProjectAssignment = Layer.effectDiscard(
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService;
    yield* groups.assignProjects.pipe(
      Effect.catch((cause) =>
        Effect.logWarning("Failed to assign the thread groups to projects", { cause }),
      ),
      Effect.forkScoped,
    );
  }),
);
