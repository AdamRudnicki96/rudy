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
} from "@t3tools/shared/threadGroupRegistry";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerSettings from "../serverSettings.ts";

/**
 * The user's thread groups. Threads store only a group id, which resolves through the registry
 * in server settings, so a rename, merge or delete writes no thread.
 */
export class ThreadGroupService extends Context.Service<
  ThreadGroupService,
  {
    readonly update: (
      input: ThreadGroupsUpdateInput,
    ) => Effect.Effect<ThreadGroupsUpdateResult, ThreadGroupsUpdateError>;
    /** The group with this name, created when there is none. */
    readonly ensure: (
      name: string,
    ) => Effect.Effect<ThreadGroup, ThreadGroupNameInvalidError | ThreadGroupStorageError>;
    /**
     * The registered group for one a caller names: by id, else by name, created when there is
     * none. An id the registry lacks is never adopted, or it would bring back the threads of
     * a deleted group.
     */
    readonly register: (
      group: ThreadGroup,
    ) => Effect.Effect<ThreadGroup, ThreadGroupNameInvalidError | ThreadGroupStorageError>;
    /** The group a thread is in now, or null when its group is not registered. */
    readonly resolve: (
      group: ThreadGroup | null | undefined,
    ) => Effect.Effect<ThreadGroup | null, ThreadGroupStorageError>;
    /** Fills a registry that was never filled from the groups existing threads are in. */
    readonly seed: Effect.Effect<void, ThreadGroupStorageError>;
  }
>()("t3/threadGroups/ThreadGroupService") {}

const isServerSettingsError = Schema.is(ServerSettingsError);

const append = (registry: ThreadGroupRegistry, id: string, name: string): ThreadGroupRegistry => [
  ...registry,
  { id, name, aliases: [] },
];

/** `rows` come most recently used first, which becomes the display order. */
function seededRegistry(rows: ReadonlyArray<ThreadGroup>): ThreadGroupRegistry {
  const byName = new Map<string, { id: string; name: string; aliases: string[] }>();
  const seen = new Set<string>();
  for (const row of rows) {
    const name = normalizeThreadGroupName(row.name);
    if (name === null || seen.has(row.id)) {
      continue;
    }
    seen.add(row.id);
    const entry = byName.get(name);
    if (entry === undefined) {
      byName.set(name, { id: row.id, name, aliases: [] });
    } else {
      entry.aliases.push(row.id);
    }
  }
  return [...byName.values()];
}

function renamed(
  registry: ThreadGroupRegistry,
  entry: ThreadGroupRegistryEntry,
  name: string,
): ThreadGroupRegistry {
  const target = registry.find((other) => other.name === name && other.id !== entry.id);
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
    Effect.map((current) => current.threadGroupRegistry),
    Effect.mapError((cause) => new ThreadGroupStorageError({ operation: "read", cause })),
  );

  const readSeed = Effect.fn("ThreadGroupService.readSeed")(function* () {
    const rows = yield* sql<{ readonly id: string; readonly name: string }>`
      SELECT id, name FROM (
        SELECT
          json_extract(payload_json, '$.group.id') AS id,
          json_extract(payload_json, '$.group.name') AS name,
          MAX(updated_at) AS used_at
        FROM orchestration_v2_projection_threads
        WHERE deleted_at IS NULL AND json_valid(payload_json)
        GROUP BY 1, 2
      )
      WHERE id IS NOT NULL AND name IS NOT NULL
      ORDER BY used_at DESC, id ASC
    `.pipe(
      NodeSqliteClient.readOnly,
      Effect.mapError((cause) => new ThreadGroupStorageError({ operation: "seed", cause })),
    );
    return seededRegistry(rows);
  });

  /** Runs under the settings write lock. A change that comes before the seed seeds first. */
  const mutate = <E>(
    change: (current: ThreadGroupRegistry) => Effect.Effect<ThreadGroupRegistry, E>,
  ) =>
    settings
      .updateThreadGroupRegistry((current) =>
        (current === null ? readSeed() : Effect.succeed(current)).pipe(Effect.flatMap(change)),
      )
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

  const create = Effect.fn("ThreadGroupService.create")(function* (rawName: string) {
    const name = yield* requireName(rawName);
    const named = (entries: ThreadGroupRegistry) => entries.find((entry) => entry.name === name);
    const current = yield* registry;
    const existing = current === null ? undefined : named(current);
    if (current !== null && existing !== undefined) {
      return { registry: current, groupId: existing.id, name };
    }
    const id = yield* random
      .uuidV4()
      .pipe(Effect.mapError((cause) => new ThreadGroupStorageError({ operation: "write", cause })));
    const saved = yield* mutate((entries) =>
      Effect.succeed(named(entries) === undefined ? append(entries, id, name) : entries),
    );
    return { registry: saved, groupId: named(saved)?.id ?? id, name };
  });

  const update: ThreadGroupService["Service"]["update"] = Effect.fn("ThreadGroupService.update")(
    function* (input) {
      switch (input.type) {
        case "create": {
          const created = yield* create(input.name);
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
    function* (rawName) {
      const { groupId, name } = yield* create(rawName);
      return { id: groupId, name };
    },
  );

  const seed = Effect.gen(function* () {
    if ((yield* registry) === null) {
      yield* mutate(Effect.succeed);
    }
  }).pipe(Effect.withSpan("ThreadGroupService.seed"));

  const resolve: ThreadGroupService["Service"]["resolve"] = Effect.fn("ThreadGroupService.resolve")(
    function* (group) {
      return resolveThreadGroup(yield* registry, group);
    },
  );

  const register: ThreadGroupService["Service"]["register"] = Effect.fn(
    "ThreadGroupService.register",
  )(function* (group) {
    yield* seed;
    return (yield* resolve(group)) ?? (yield* ensure(group.name));
  });

  return ThreadGroupService.of({ update, ensure, register, resolve, seed });
});

export const layer = Layer.effect(ThreadGroupService, make);

/** Seeds beside startup, so reading the threads holds nothing up. A failure retries next start. */
export const layerSeedWorker = Layer.effectDiscard(
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService;
    yield* groups.seed.pipe(
      Effect.catch((cause) => Effect.logWarning("Failed to fill the thread groups", { cause })),
      Effect.forkScoped,
    );
  }),
);
