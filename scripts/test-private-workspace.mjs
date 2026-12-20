// Node 24, PGlite ESM. No live database, storage or account calls.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(
  process.env.PGLITE_MODULE || "@electric-sql/pglite"
);
await import("../cad-engine.js");
const engine = globalThis.AdigunCADEngine;
const model = engine.createProjectModel(
  "fixture-native-project",
  "Native electrical cabinet",
);
const original = engine.parseProject(
  engine.serializeProject({
    product: "AdigunAiAutoCad",
    project: model.name,
    projectModel: model,
    objects: [],
    sheets: [],
    sheetViews: {},
    sheetLabels: {},
    crossSheetConnections: [],
    activeSheet: null,
  }),
).project;
assert.equal(engine.validateProject(original).valid, true);
const migration = (name) =>
  readFile(new URL("../supabase/migrations/" + name, import.meta.url), "utf8");
const sql = await migration("20261220135651_aiautocad_private_workspace.sql");
const sessionSQL = await migration(
  "20261220135624_aiautocad_session_lifecycle.sql",
);
const avatar =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
const db = new PGlite();
const [a, b, sa, sb, second] = Array.from({ length: 5 }, () =>
  crypto.randomUUID(),
);
const prefixes = ["adigunaiautocad", "adigunaiautocad_preview"];
const claim = async (sub, session_id) =>
  db.query("select set_config('request.jwt.claims', $1,false)", [
    JSON.stringify({
      sub,
      session_id,
      exp: Math.floor(Date.now() / 1000) + 3600,
      is_anonymous: false,
    }),
  ]);
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims')::jsonb $$;
 create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz,is_anonymous boolean default false);
 create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);`);
  for (const uid of [a, b])
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [uid],
    );
  for (const [sid, uid] of [
    [sa, a],
    [sb, b],
    [second, a],
  ])
    await db.query("insert into auth.sessions values($1,$2,null)", [sid, uid]);
  for (const prefix of prefixes) {
    const ns = prefix + "_private";
    await db.exec(`create schema ${ns};grant usage on schema ${ns} to authenticated;
  create table ${ns}.product_accounts(user_id uuid primary key);
  create table ${ns}.verified_sessions(session_id uuid primary key,user_id uuid,expires_at timestamptz);
  insert into ${ns}.product_accounts select id from auth.users;
  insert into ${ns}.verified_sessions select id,user_id,now()+interval '1 hour' from auth.sessions;`);
  }
  await db.exec(sessionSQL);
  await db.exec(sql);
  for (const prefix of prefixes) {
    const call = async (op, payload = {}, uid = a, sid = sa) =>
      (
        await db.query(
          "select public." + prefix + "_workspace($1,$2,$3,$4) as answer",
          [op, uid, sid, JSON.stringify(payload)],
        )
      ).rows[0].answer;
    const id = original.projectModel.id;
    const create = { id, document: original, expectedRevision: null };
    await claim(a, sa);
    await db.exec("set role anon");
    await assert.rejects(call("project-list"), /permission denied/);
    await db.exec("set role authenticated");
    for (const name of ["projects", "profiles"])
      await assert.rejects(
        db.query("select * from " + prefix + "_private.workspace_" + name),
        /permission denied/,
      );
    assert.deepEqual(await call("project-list"), { ok: true, projects: [] });
    assert.equal(
      (await call("project-save", { ...create, id: "different" })).error,
      "invalid",
    );
    assert.equal(
      (
        await call("project-save", {
          ...create,
          document: { ...original, notes: "x".repeat(5242880) },
        })
      ).error,
      "invalid",
    );
    for (const invalid of [
      { ...original, version: null },
      { ...original, version: undefined },
      { ...original, version: 3 },
      { ...original, format: "other-format" },
      {
        ...original,
        projectModel: { ...original.projectModel, id: "forged-id" },
      },
    ])
      assert.equal(
        (await call("project-save", { ...create, document: invalid })).error,
        "invalid",
      );
    const first = (await call("project-save", create)).project;
    assert.deepEqual(first.document, original);
    assert.ok(Number.isSafeInteger(first.revision));
    assert.equal((await call("project-save", create)).error, "conflict");
    const list = (await call("project-list")).projects;
    assert.equal(list.length, 1);
    assert.equal("document" in list[0], false);
    const updated = {
      ...original,

      notes: "Load review",
    };
    const edit = { id, document: updated, expectedRevision: first.revision };
    const saved = (await call("project-save", edit)).project;
    assert.ok(saved.revision > first.revision);
    assert.equal((await call("project-save", edit)).error, "conflict");
    assert.equal((await call("project-delete", edit)).error, "conflict");
    const profile = {
      displayName: "Engineer A",
      avatar: null,
      expectedRevision: null,
    };
    assert.equal(
      (
        await call("profile-save", {
          ...profile,
          avatar: "data:image/svg+xml;base64,QQ==",
        })
      ).error,
      "invalid",
    );
    assert.equal(
      (
        await call("profile-save", {
          ...profile,
          avatar: "data:image/png;base64,QQ==",
        })
      ).error,
      "invalid",
    );
    const pa = (await call("profile-save", profile)).profile;
    assert.equal(pa.displayName, profile.displayName);
    assert.equal((await call("profile-save", profile)).error, "conflict");
    const editedProfile = (
      await call("profile-save", {
        ...profile,
        avatar,
        expectedRevision: pa.revision,
      })
    ).profile;
    assert.equal(editedProfile.avatar, avatar);
    assert.ok(editedProfile.revision > pa.revision);
    assert.equal(
      (await call("profile-delete", { expectedRevision: pa.revision })).error,
      "conflict",
    );
    await claim(b, sb);
    for (const op of [
      "project-list",
      "project-read",
      "project-save",
      "project-delete",
      "profile-read",
      "profile-save",
      "profile-delete",
    ])
      assert.equal((await call(op, edit)).error, "unauthorized");
    const asB = (op, body) => call(op, body, b, sb);
    assert.equal((await asB("project-read", { id })).error, "not-found");
    assert.equal(
      (await asB("project-delete", { id, expectedRevision: saved.revision }))
        .error,
      "conflict",
    );
    assert.equal((await asB("profile-read", {})).profile, null);
    assert.equal(
      (
        await asB("profile-delete", {
          expectedRevision: editedProfile.revision,
        })
      ).error,
      "conflict",
    );
    assert.equal(
      (
        await asB("project-save", {
          ...create,
          document: {
            ...original,
            project: "Independent B",
            projectModel: { ...original.projectModel, name: "Independent B" },
          },
        })
      ).ok,
      true,
    );
    await claim(a, second);
    assert.equal((await call("project-read", { id })).error, "unauthorized");
    await claim(a, sa);
    const reopened = (await call("project-read", { id })).project.document;
    assert.deepEqual(reopened, updated);
    assert.equal(engine.parseProject(JSON.stringify(reopened)).valid, true);
    assert.equal(
      (await call("profile-read")).profile.displayName,
      "Engineer A",
    );
    assert.equal(
      (
        await call("profile-delete", {
          expectedRevision: editedProfile.revision,
        })
      ).ok,
      true,
    );
    assert.equal(
      (await call("project-delete", { id, expectedRevision: saved.revision }))
        .ok,
      true,
    );
    assert.equal((await call("project-read", { id })).error, "not-found");
    for (let n = 0; n < 25; n++) {
      const id = "aiautocad-quota-" + n;
      assert.equal(
        (
          await call("project-save", {
            id,
            document: {
              ...original,
              projectModel: { ...original.projectModel, id },
            },
            expectedRevision: null,
          })
        ).ok,
        true,
      );
    }
    assert.equal((await call("project-save", create)).error, "limit");
    assert.equal((await call("project-list")).projects.length, 25);
    await db.query("select public." + prefix + "_revoke_product_session()");
    assert.equal((await call("project-save", create)).error, "unauthorized");
    await claim(b, sb);
    assert.equal(
      (await asB("project-read", { id })).project.name,
      "Independent B",
    );
    await db.exec("reset role");
    console.log(
      prefix,
      "PASS native round-trip, isolated A/B/A, profile, conflicts and revocation",
    );
  }
} finally {
  await db.close();
}
