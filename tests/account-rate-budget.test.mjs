// Actual Worker and sealed sessions; counted synthetic binding/provider, no live email.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/index.mjs";
const origin = "https://aiautocad.synthetic.invalid",
  subject = "11111111-1111-4111-a111-111111111111",
  sid = "22222222-2222-4222-a222-222222222222";
const jwt =
  "synthetic." +
  btoa(
    JSON.stringify({
      sub: subject,
      session_id: sid,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).replace(/=/g, "") +
  ".synthetic";
test("native data budgets preserve email limits and allow logout while excessive categories remain blocked", async () => {
  const counts = new Map();
  let valid = true,
    revokeCalls = 0,
    workspaceCalls = 0;
  const env = {
    PRIVATE_WORKSPACE_ENABLED: "true",
    SUPABASE_URL: "https://provider.synthetic.invalid",
    SUPABASE_PUBLISHABLE_KEY: "synthetic-public-key",
    ACCOUNT_SECRET: "synthetic-account-secret",
    ACCOUNT_RPC_PROOF: "synthetic-proof",
    ACCOUNT_LIMITER: {
      limit: async ({ key }) => {
        const n = (counts.get(key) || 0) + 1;
        counts.set(key, n);
        return { success: n <= 10 };
      },
    },
  };
  const provider = mock.method(globalThis, "fetch", async (input, init) => {
    const u = new URL(String(input)),
      body = JSON.parse(init.body);
    if (u.pathname === "/auth/v1/otp") return Response.json({});
    if (u.pathname === "/auth/v1/verify")
      return Response.json({
        access_token: jwt,
        refresh_token: "synthetic-refresh",
        user: {
          id: subject,
          email: "owner@synthetic.invalid",
          email_confirmed_at: "2026-12-20",
          is_anonymous: false,
        },
      });
    if (u.pathname.endsWith("_has_verified_product_session"))
      return Response.json(valid);
    if (u.pathname.endsWith("_revoke_product_session")) {
      revokeCalls++;
      valid = false;
      return Response.json(true);
    }
    if (u.pathname.endsWith("_workspace")) {
      workspaceCalls++;
      assert.equal(body.expected_owner, subject);
      assert.equal(body.expected_session, sid);
      if (body.operation === "project-save")
        assert.equal(
          body.payload.document.format,
          "adigun-ai-autocad-workspace",
        );
      return Response.json({
        ok: true,
        ...(body.operation === "profile-read"
          ? { profile: null }
          : { projects: [] }),
      });
    }
    assert.equal(body.worker_proof, env.ACCOUNT_RPC_PROOF);
    return Response.json(true);
  });
  const post = (body, cookie = "") =>
    worker.fetch(
      new Request(origin + "/api/account", {
        method: "POST",
        headers: {
          Origin: origin,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
      env,
    );
  const cookies = (response) =>
    response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .filter((value) => !value.endsWith("="))
      .join("; ");
  try {
    const begin = await post({
      step: "begin",
      mode: "sign-in",
      email: "owner@synthetic.invalid",
      password: "Synthetic fixture password123",
    });
    assert.equal(begin.status, 200);
    const packet = await begin.clone().json();
    const verified = await post(
      { step: "verify", challengeId: packet.challengeId, code: "123456" },
      cookies(begin),
    );
    assert.equal(verified.status, 200);
    const session = cookies(verified),
      login = await verified.json();
    const data = (operation) =>
      post(
        {
          step: "workspace",
          expectedUserId: subject,
          expectedLoginNonce: login.loginNonce,
          payload: { operation },
        },
        session,
      );
    for (let n = 0; n < 6; n++) {
      assert.equal((await data("profile-read")).status, 200);
      assert.equal((await data("project-list")).status, 200);
    }
    assert.equal(
      workspaceCalls,
      12,
      "More than the original shared10-request budget supports the normal native journey",
    );
    await import("../cad-engine.js");
    const engine = globalThis.AdigunCADEngine,
      model = engine.createProjectModel(
        "rate-native-project",
        "Actual native validator",
      );
    const native = engine.parseProject(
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
    const saveNative = (document, id = model.id) =>
      post(
        {
          step: "workspace",
          expectedUserId: subject,
          expectedLoginNonce: login.loginNonce,
          payload: {
            operation: "project-save",
            id,
            document,
            expectedRevision: null,
          },
        },
        session,
      );
    assert.equal(
      (await saveNative(native)).status,
      200,
      "Actual asynchronous native validator must be awaited before SQL",
    );
    const afterValid = workspaceCalls;
    assert.equal((await saveNative({})).status, 400);
    assert.equal((await saveNative(native, "wrong-native-id")).status, 400);
    assert.equal(
      workspaceCalls,
      afterValid,
      "Invalid native documents never reach SQL",
    );
    for (let n = 0; n < 4; n++)
      assert.equal((await data("project-list")).status, 200);
    assert.equal(
      (await data("project-list")).status,
      429,
      "The configured cap still blocks excess data operations",
    );
    const before = workspaceCalls;
    assert.equal((await data("project-list")).status, 429);
    assert.equal(
      workspaceCalls,
      before,
      "Throttled requests do not reach private SQL",
    );
    // The fresh sign-in consumed exactly two unchanged email/IP allowance slots.
    for (let n = 0; n < 8; n++)
      assert.equal((await post({ step: "begin" })).status, 400);
    assert.equal(
      (await post({ step: "begin" })).status,
      429,
      "Existing email-code abuse cap remains unchanged",
    );
    const logout = await post({ step: "sign-out" }, session);
    assert.equal(logout.status, 200);
    assert.equal(
      revokeCalls,
      1,
      "Data/auth throttling must not prevent actual own-session revocation",
    );
    const replay = await data("project-read");
    assert.notEqual(
      (await replay.json()).step,
      "workspace",
      "Revoked session cannot read data",
    );
    for (let n = 0; n < 9; n++)
      assert.equal((await post({ step: "sign-out" }, session)).status, 200);
    assert.equal(
      (await post({ step: "sign-out" }, session)).status,
      429,
      "Logout has its own bounded category",
    );
    console.log(
      "PASS counted normal/excess data, unchanged email cap, independent bounded logout and revoked-session denial",
    );
  } finally {
    provider.mock.restore();
  }
});

test("new private operations default closed, explicit preview capability is required", async () => {
  const env = {
    SUPABASE_URL: "https://provider.synthetic.invalid",
    SUPABASE_PUBLISHABLE_KEY: "fixture",
    ACCOUNT_SECRET: "fixture",
    ACCOUNT_RPC_PROOF: "fixture",
    ACCOUNT_LIMITER: { limit: async () => ({ success: true }) },
  };
  const post = (body) =>
    worker.fetch(
      new Request(origin + "/api/account", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      env,
    );
  assert.deepEqual(await (await post({ step: "capabilities" })).json(), {
    privateWorkspaceEnabled: false,
  });
  assert.equal(
    (await post({ step: "workspace", payload: { operation: "project-list" } }))
      .status,
    503,
  );
  env.PRIVATE_WORKSPACE_ENABLED = "true";
  assert.deepEqual(await (await post({ step: "capabilities" })).json(), {
    privateWorkspaceEnabled: true,
  });
  assert.notEqual(
    (await post({ step: "workspace", payload: { operation: "project-list" } }))
      .status,
    200,
    "enabling never bypasses authentication",
  );
});
