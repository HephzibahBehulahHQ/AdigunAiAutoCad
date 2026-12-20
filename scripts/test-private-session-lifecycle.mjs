import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const { PGlite } = await import(
  process.env.PGLITE_MODULE || "@electric-sql/pglite"
);
const source = await readFile(
  new URL(
    "../supabase/migrations/20261220135624_aiautocad_session_lifecycle.sql",
    import.meta.url,
  ),
  "utf8",
);
const db = new PGlite();
const a = "10000000-0000-4000-8000-000000000001",
  b = "10000000-0000-4000-8000-000000000002",
  sid = "20000000-0000-4000-8000-000000000001";
const prefixes = ["adigunaiautocad", "adigunaiautocad_preview"];
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
 create table auth.sessions(id uuid,user_id uuid,not_after timestamptz);
 create table auth.users(id uuid,email_confirmed_at timestamptz,is_anonymous boolean default false);
 insert into auth.users(id,email_confirmed_at) values ('${a}',now()),('${b}',now());insert into auth.sessions values ('${sid}','${a}',null);`);
  for (const prefix of prefixes)
    await db.exec(`create schema ${prefix}_private;create table ${prefix}_private.verified_sessions(session_id uuid,user_id uuid,expires_at timestamptz);
 insert into ${prefix}_private.verified_sessions values ('${sid}','${a}',now()+interval '10 minutes');
 create function ${prefix}_private.has_verified_session() returns boolean language sql stable security definer as $$select false$$;
 grant usage on schema ${prefix}_private to authenticated;grant execute on function ${prefix}_private.has_verified_session() to authenticated;`);
  await db.exec(source);
  const claim = async (fields = {}) =>
    db.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({
        session_id: sid,
        sub: a,
        is_anonymous: false,
        exp: Date.now() / 1000 + 3600,
        ...fields,
      }),
    ]);
  for (const prefix of prefixes) {
    const allowed = async () =>
      (
        await db.query(
          "select " + prefix + "_private.has_verified_session() as ok",
        )
      ).rows[0].ok;
    const revoke = async () =>
      (
        await db.query(
          "select public." + prefix + "_revoke_product_session() as ok",
        )
      ).rows[0].ok;
    await db.exec("set role anon");
    await assert.rejects(revoke(), /permission denied/);
    await db.exec("set role authenticated");
    await claim();
    assert.equal(await allowed(), true);
    for (const field of [
      { sub: b },
      { session_id: b },
      { exp: 1 },
      { exp: null },
      { exp: "invalid" },
      { is_anonymous: true },
    ]) {
      await claim(field);
      assert.equal(await allowed(), false);
      if (field.sub || field.session_id) assert.equal(await revoke(), false);
    }
    await claim();
    for (const [table, column, invalid, valid] of [
      ["auth.sessions", "not_after", "now()", "null"],
      ["auth.users", "email_confirmed_at", "null", "now()"],
      ["auth.users", "is_anonymous", "true", "false"],
      ["auth.sessions", "user_id", `'${b}'`, `'${a}'`],
      [
        prefix + "_private.verified_sessions",
        "expires_at",
        "now()",
        "now()+interval '5 minutes'",
      ],
    ]) {
      await db.exec(
        "reset role;update " +
          table +
          " set " +
          column +
          "=" +
          invalid +
          ";set role authenticated",
      );
      assert.equal(await allowed(), false);
      await db.exec(
        "reset role;update " +
          table +
          " set " +
          column +
          "=" +
          valid +
          ";set role authenticated",
      );
    }
    assert.equal(await allowed(), true);
    assert.equal(await revoke(), true);
    assert.equal(await allowed(), false);
    assert.equal(await revoke(), false);
    await db.exec("reset role");
    console.log(
      prefix +
        ": actual PostgreSQL expiry/owner/confirmation/own-revocation checks PASS",
    );
  }
  console.log(
    "SQL SHA256 " + createHash("sha256").update(source).digest("hex"),
  );
} finally {
  await db.close();
}
