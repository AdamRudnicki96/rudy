import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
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

const web = ProjectId.make("web");
const api = ProjectId.make("api");

const insertThread = Effect.fn("insertThread")(function* (input: {
  readonly id: string;
  readonly group: { readonly id: string; readonly name: string } | null;
  readonly projectId: ProjectId;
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
      ${input.id}, ${input.projectId}, 'Title', 'codex', 'full-access', 'default',
      ${at}, ${at}, ${input.deleted ? at : null}, ${JSON.stringify({ group: input.group })}
    )
  `;
});

it.effect("never makes groups out of the ones existing threads name", () =>
  Effect.gen(function* () {
    const group = { id: "a", name: "Old" };
    yield* insertThread({ id: "1", projectId: web, group, day: 1 });
    const groups = yield* ThreadGroupService.ThreadGroupService;
    yield* groups.assignProjects;
    assert.isNull(yield* groups.resolve(group, web));
    const created = yield* groups.update({ type: "create", name: "New", projectId: web });
    assert.deepEqual(
      created.registry.map((entry) => entry.name),
      ["new"],
    );
  }).pipe(Effect.provide(layerTest)),
);

it.effect("gives the groups of older versions to the projects that use them", () =>
  Effect.gen(function* () {
    const shared = { id: "shared", name: "shared" };
    const merged = { id: "merged", name: "shared" };
    const gone = { id: "gone", name: "gone" };
    yield* insertThread({ id: "1", projectId: api, group: merged, day: 1 });
    yield* insertThread({ id: "2", projectId: web, group: shared, day: 2 });
    yield* insertThread({ id: "3", projectId: web, group: gone, day: 3, deleted: true });
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const settings = yield* ServerSettings.ServerSettingsService;
    yield* settings.updateThreadGroupRegistry(() =>
      Effect.succeed([
        { ...shared, aliases: ["merged"] },
        { ...gone, aliases: [] },
      ]),
    );

    yield* groups.assignProjects;
    const { threadGroupRegistry } = yield* settings.getSettings;
    assert.deepEqual(threadGroupRegistry, [
      { ...shared, aliases: ["merged"], projectId: web },
      { id: "shared:api", name: "shared", aliases: ["shared", "merged"], projectId: api },
    ]);

    // From here on, a change in one project leaves the other alone.
    yield* groups.update({ type: "rename", groupId: "shared:api", name: "Endpoints" });
    assert.equal((yield* groups.resolve(merged, api))?.name, "endpoints");
    assert.equal((yield* groups.resolve(shared, web))?.name, "shared");
    yield* groups.update({ type: "delete", groupId: "shared" });
    assert.isNull(yield* groups.resolve(shared, web));
    assert.equal((yield* groups.resolve(shared, api))?.name, "endpoints");
  }).pipe(Effect.provide(layerTest)),
);

it.effect("keeps equal names in two projects apart", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const inWeb = yield* groups.ensure("bugs", web);
    const inApi = yield* groups.ensure("bugs", api);
    assert.notEqual(inWeb.id, inApi.id);
    assert.isNull(yield* groups.resolve(inWeb, api));
    const crashes = yield* groups.ensure("crashes", api);
    yield* groups.update({ type: "rename", groupId: inWeb.id, name: "crashes" });
    assert.deepEqual(yield* groups.resolve(inWeb, web), { id: inWeb.id, name: "crashes" });
    assert.deepEqual(yield* groups.resolve(crashes, api), crashes);
  }).pipe(Effect.provide(layerTest)),
);

it.effect("creates a name once, also when creates race", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const [first, second] = yield* Effect.all(
      [
        groups.update({ type: "create", name: "Code review", projectId: web }),
        groups.update({ type: "create", name: " #code  REVIEW ", projectId: web }),
      ],
      { concurrency: "unbounded" },
    );
    assert.equal(first.groupId, second.groupId);
    const again = yield* groups.update({ type: "create", name: "code-review", projectId: web });
    assert.equal(again.groupId, first.groupId);
    assert.lengthOf(again.registry, 1);
    const invalid = yield* groups
      .update({ type: "create", name: "# !", projectId: web })
      .pipe(Effect.flip);
    assert.equal(invalid._tag, "ThreadGroupNameInvalidError");
  }).pipe(Effect.provide(layerTest)),
);

it.effect("a rename onto another group merges, and its threads follow every later change", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    const a = yield* groups.ensure("alpha", web);
    const b = yield* groups.ensure("beta", web);
    const c = yield* groups.ensure("gamma", web);
    yield* groups.update({ type: "rename", groupId: a.id, name: "Beta" });
    const merged = yield* groups.update({ type: "rename", groupId: b.id, name: "gamma" });
    assert.equal(merged.groupId, c.id);
    assert.lengthOf(merged.registry, 1);

    yield* groups.update({ type: "rename", groupId: a.id, name: "Delta" });
    for (const group of [a, b, c]) {
      assert.deepEqual(yield* groups.resolve(group, web), { id: c.id, name: "delta" });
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
    const old = yield* groups.ensure("alpha", web);
    yield* groups.update({ type: "delete", groupId: old.id });
    assert.isNull(yield* groups.resolve(old, web));

    const reused = yield* groups.register(old, web);
    assert.equal(reused.name, "alpha");
    assert.notEqual(reused.id, old.id);
    assert.isNull(yield* groups.resolve(old, web));
    const settings = yield* ServerSettings.ServerSettingsService;
    const { threadGroupRegistry } = yield* settings.getSettings;
    assert.deepEqual(resolveThreadGroup(threadGroupRegistry, reused, web), reused);
  }).pipe(Effect.provide(layerTest)),
);

it.effect("reorders the listed groups first and keeps the rest", () =>
  Effect.gen(function* () {
    const groups = yield* ThreadGroupService.ThreadGroupService;
    yield* groups.ensure("a", web);
    const b = yield* groups.ensure("b", web);
    const c = yield* groups.ensure("c", web);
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
