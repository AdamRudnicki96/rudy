import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import { resolveThreadGroup } from "@t3tools/shared/threadGroupRegistry";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ThreadGroupService from "./ThreadGroupService.ts";

const layerTest = ThreadGroupService.layer.pipe(
  Layer.provideMerge(Layer.merge(SqlitePersistence.layerMemory, ServerSettings.layerTest())),
  Layer.provide(NodeCrypto.layer),
);

const insertThread = Effect.fn("insertThread")(function* (input: {
  readonly id: string;
  readonly group: { readonly id: string; readonly name: string } | null;
  readonly day: number;
  readonly deleted?: boolean;
}) {
  const sql = yield* SqlClient.SqlClient;
  const at = `2026-01-0${input.day}T00:00:00.000Z`;
  yield* sql`
    INSERT INTO orchestration_v2_projection_threads (
      thread_id, project_id, title, default_provider, runtime_mode, interaction_mode,
      created_at, updated_at, deleted_at, payload_json
    ) VALUES (
      ${input.id}, 'project', 'Title', 'codex', 'full-access', 'default',
      ${at}, ${at}, ${input.deleted ? at : null}, ${JSON.stringify({ group: input.group })}
    )
  `;
});

it.effect("seeds once from live threads and merges equal names", () =>
  Effect.gen(function* () {
    yield* insertThread({ id: "1", group: { id: "a", name: "Code Review" }, day: 1 });
    yield* insertThread({ id: "2", group: { id: "b", name: "#code review" }, day: 3 });
    yield* insertThread({ id: "3", group: { id: "c", name: "Spot" }, day: 2 });
    yield* insertThread({ id: "4", group: { id: "d", name: "Spots" }, day: 1 });
    yield* insertThread({ id: "5", group: { id: "e", name: "Gone" }, day: 4, deleted: true });
    yield* insertThread({ id: "6", group: null, day: 4 });
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const settings = yield* ServerSettings.ServerSettingsService;

    yield* groups.seed;
    assert.deepEqual((yield* settings.getSettings).threadGroupRegistry, [
      { id: "b", name: "code-review", aliases: ["a"] },
      { id: "c", name: "spot", aliases: [] },
      { id: "d", name: "spots", aliases: [] },
    ]);

    for (const groupId of ["b", "c", "d"]) {
      yield* groups.update({ type: "delete", groupId });
    }
    yield* groups.seed;
    assert.deepEqual((yield* settings.getSettings).threadGroupRegistry, []);
  }).pipe(Effect.provide(layerTest)),
);

it.effect("a change made before the seed keeps the groups existing threads are in", () =>
  Effect.gen(function* () {
    yield* insertThread({ id: "1", group: { id: "a", name: "Old" }, day: 1 });
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const created = yield* groups.update({ type: "create", name: "New" });
    assert.deepEqual(
      created.registry.map((entry) => entry.name),
      ["old", "new"],
    );
  }).pipe(Effect.provide(layerTest)),
);

it.effect("creates a name once, also when creates race", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const [first, second] = yield* Effect.all(
      [
        groups.update({ type: "create", name: "Code review" }),
        groups.update({ type: "create", name: " #code  REVIEW " }),
      ],
      { concurrency: "unbounded" },
    );
    assert.equal(first.groupId, second.groupId);
    const again = yield* groups.update({ type: "create", name: "code-review" });
    assert.equal(again.groupId, first.groupId);
    assert.lengthOf(again.registry, 1);
    const invalid = yield* groups.update({ type: "create", name: "# !" }).pipe(Effect.flip);
    assert.equal(invalid._tag, "ThreadGroupNameInvalidError");
  }).pipe(Effect.provide(layerTest)),
);

it.effect("a rename onto another group merges, and its threads follow every later change", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const a = yield* groups.ensure("alpha");
    const b = yield* groups.ensure("beta");
    const c = yield* groups.ensure("gamma");
    yield* groups.update({ type: "rename", groupId: a.id, name: "Beta" });
    const merged = yield* groups.update({ type: "rename", groupId: b.id, name: "gamma" });
    assert.equal(merged.groupId, c.id);
    assert.lengthOf(merged.registry, 1);

    yield* groups.update({ type: "rename", groupId: a.id, name: "Delta" });
    for (const group of [a, b, c]) {
      assert.deepEqual(yield* groups.resolve(group), { id: c.id, name: "delta" });
    }

    const missing = yield* groups
      .update({ type: "rename", groupId: "missing", name: "x" })
      .pipe(Effect.flip);
    assert.equal(missing._tag, "ThreadGroupNotFoundError");
  }).pipe(Effect.provide(layerTest)),
);

it.effect("a deleted group leaves its threads ungrouped, even when its name is used again", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const old = yield* groups.ensure("alpha");
    yield* groups.update({ type: "delete", groupId: old.id });
    assert.isNull(yield* groups.resolve(old));

    const reused = yield* groups.register(old);
    assert.equal(reused.name, "alpha");
    assert.notEqual(reused.id, old.id);
    assert.isNull(yield* groups.resolve(old));
    const settings = yield* ServerSettings.ServerSettingsService;
    const { threadGroupRegistry } = yield* settings.getSettings;
    assert.deepEqual(resolveThreadGroup(threadGroupRegistry, reused), reused);
  }).pipe(Effect.provide(layerTest)),
);

it.effect("reorders the listed groups first and keeps the rest", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    yield* groups.ensure("a");
    const b = yield* groups.ensure("b");
    const c = yield* groups.ensure("c");
    const { registry } = yield* groups.update({
      type: "reorder",
      groupIds: [c.id, "unknown", b.id],
    });
    assert.deepEqual(
      registry.map((entry) => entry.name),
      ["c", "b", "a"],
    );
  }).pipe(Effect.provide(layerTest)),
);
