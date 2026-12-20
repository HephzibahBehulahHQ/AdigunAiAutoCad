const cookieName = "__Host-adigunaiautocad-account";
const guestCookieName = "__Host-adigunaiautocad-trial";
const sessionCookieName = "__Host-adigunaiautocad-session";
const sessionAge = 8 * 60 * 60;
const sessionDuration = sessionAge * 1000;
const logoutCookieName = "__Host-adigunaiautocad-local-logout";
const guestDuration = 240_000;
const guestCookieAge = 365 * 24 * 60 * 60;
const challengeTime = 10 * 60_000;
const textEncoder = new TextEncoder();

export default {
  async fetch(request, env, dependencies = {}) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/account")
      return reply(404, { error: "not-found" });
    const origin = request.headers.get("Origin");
    if (origin !== url.origin) return reply(403, { error: "origin-required" });
    if (request.method !== "POST")
      return reply(405, { error: "method-not-allowed" });
    return handleRequest(request, env, origin, dependencies);
  },
};

async function handleRequest(request, env, origin, dependencies) {
  if (
    !env.SUPABASE_URL ||
    !env.SUPABASE_PUBLISHABLE_KEY ||
    !env.ACCOUNT_SECRET ||
    !env.ACCOUNT_RPC_PROOF ||
    !env.ACCOUNT_LIMITER
  ) {
    return reply(503, { error: "account-unavailable" });
  }
  try {
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!request.headers.get("Content-Type")?.startsWith("application/json"))
      return reply(415, { error: "json-required" });
    const body = await request.json().catch(() => null);
    // Fixed categories keep native storage traffic from consuming email-code
    // or logout allowance. Every category retains the configured binding cap;
    // untrusted values can never create an unbounded limiter key.
    const operations = new Set([
      "profile-read",
      "profile-save",
      "profile-delete",
      "project-list",
      "project-read",
      "project-save",
      "project-delete",
    ]);
    const bucket =
      body?.step === "guest"
        ? "guest:"
        : ["session", "capabilities"].includes(body?.step)
          ? accountPrefix(env) + ":session:"
          : body?.step === "sign-out"
            ? accountPrefix(env) + ":logout:"
            : body?.step === "workspace"
              ? operations.has(body.payload?.operation)
                ? accountPrefix(env) +
                  ":workspace:" +
                  body.payload.operation +
                  ":"
                : accountPrefix(env) + ":workspace:invalid:"
              : "ip:";
    if (!(await env.ACCOUNT_LIMITER.limit({ key: bucket + ip })).success)
      return reply(429, { error: "wait-and-retry" });
    if (body?.step === "capabilities")
      return reply(200, {
        privateWorkspaceEnabled: env.PRIVATE_WORKSPACE_ENABLED === "true",
      });
    if (["guest", "session"].includes(body?.step)) {
      const denied = readCookie(request, logoutCookieName) === "1";
      const restored = denied ? null : await restoreSession(request, env);
      if (restored) return restored;
      if (body.step === "session")
        return reply(
          200,
          { step: "signed-out" },
          denied ? cookie("", 0, sessionCookieName) : undefined,
        );
      return guestTrial(body, request, env);
    }
    if (body?.step === "workspace") {
      if (env.PRIVATE_WORKSPACE_ENABLED !== "true")
        return reply(503, { error: "private-workspace-not-enabled" });
      if (readCookie(request, logoutCookieName) === "1")
        return reply(401, { error: "account-required" });
      const restored = await restoreSession(request, env, (session) =>
        workspaceRequest(body, session, env, dependencies),
      );
      return restored || reply(401, { error: "account-required" });
    }
    if (body?.step === "sign-out") {
      const saved = await openSession(
        env,
        readCookie(request, sessionCookieName) || "",
      );
      if (
        saved?.kind === "session" &&
        saved.origin === origin &&
        typeof saved.accessToken === "string"
      ) {
        const revoked = await provider(
          env,
          "/rest/v1/rpc/" + accountPrefix(env) + "_revoke_product_session",
          {},
          saved.accessToken,
          "public",
        );
        if (!revoked.ok)
          return reply(
            503,
            { error: "sign-out-unavailable" },
            cookie("", 0, sessionCookieName),
          );
      }
      return reply(
        200,
        { step: "signed-out" },
        cookie("", 0, sessionCookieName),
      );
    }
    if (body?.step === "begin") {
      return await begin(body, env, origin);
    }
    if (body?.step === "verify")
      return await verify(body, request, env, origin);
    return reply(400, { error: "invalid-request" });
  } catch {
    return reply(503, { error: "account-unavailable" });
  }
}

function readCookie(request, name) {
  return request.headers
    .get("Cookie")
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(name + "="))
    ?.slice(name.length + 1);
}

async function guestTrial(body, request, env) {
  const saved = readCookie(request, guestCookieName);
  const trial = saved ? await open(env, saved) : null;
  const now = Date.now();
  if (trial?.kind === "guest" && Number.isSafeInteger(trial.expiresAt)) {
    return reply(200, {
      step: "guest",
      remainingMs: Math.max(0, trial.expiresAt - now),
      trialAvailable: false,
    });
  }
  if (saved || body.allowStart !== true)
    return reply(200, {
      step: "guest",
      remainingMs: 0,
      trialAvailable: !saved,
    });
  const value = await seal(env, {
    kind: "guest",
    expiresAt: now + guestDuration,
  });
  return reply(
    200,
    { step: "guest", remainingMs: guestDuration },
    cookie(value, guestCookieAge, guestCookieName),
  );
}

async function begin(body, env, origin) {
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const { mode, password } = body;
  if (
    !["register", "sign-in", "reset-password"].includes(mode) ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 256
  ) {
    return reply(400, { error: "invalid-email-or-password" });
  }

  if (
    !(
      await env.ACCOUNT_LIMITER.limit({
        key: "email:" + (await mac(env, "limit", email)),
      })
    ).success
  ) {
    return reply(429, { error: "wait-and-retry" });
  }

  const passwordProof = await mac(
    env,
    "product-password",
    JSON.stringify([email, password]),
  );
  if (mode === "sign-in") {
    const accepted = await rpc(env, "adigunaiautocad_check_product_password", {
      email_address: email,
      password_proof: passwordProof,
    });
    if (!accepted) return reply(401, { error: "invalid-product-credentials" });
  }
  const otpPath = new URL("/auth/v1/otp", env.SUPABASE_URL);
  otpPath.searchParams.set("redirect_to", origin);
  const sent = await provider(env, otpPath.pathname + otpPath.search, {
    email,
    create_user: mode === "register",
  });
  if (sent.status === 429) return reply(429, { error: "wait-and-retry" });
  if (!sent.ok) {
    const detail = await sent.json().catch(() => null);
    const code = detail?.error_code ?? detail?.code;
    if (
      mode !== "reset-password" ||
      !["otp_disabled", "user_not_found"].includes(code)
    ) {
      return reply(503, { error: "email-code-unavailable" });
    }
  }

  const challengeId = crypto.randomUUID();
  const challenge = await seal(env, {
    challengeId,
    mode,
    email,
    passwordProof,
    origin,
    expiresAt: Date.now() + challengeTime,
  });
  return reply(
    200,
    { step: "verify", challengeId },
    cookie(challenge, challengeTime / 1000),
  );
}

async function verify(body, request, env, origin) {
  const saved = readCookie(request, cookieName);
  const challenge = await open(env, saved);
  if (
    !challenge ||
    typeof body.challengeId !== "string" ||
    body.challengeId !== challenge.challengeId ||
    challenge.origin !== origin ||
    challenge.expiresAt <= Date.now()
  )
    return reply(400, { error: "email-code-request-required" });
  if (typeof body.code !== "string" || !/^\d{6,10}$/.test(body.code))
    return reply(400, { error: "invalid-email-code" });
  const checked = await provider(env, "/auth/v1/verify", {
    email: challenge.email,
    token: body.code,
    type: "email",
  });
  if (checked.status === 429) return reply(429, { error: "wait-and-retry" });
  if (checked.status >= 500)
    return reply(503, { error: "account-unavailable" });
  if (!checked.ok)
    return reply(401, { error: "invalid-or-expired-email-code" });
  const session = await checked.json();
  if (
    !session?.access_token ||
    !session.refresh_token ||
    !session.user?.email_confirmed_at ||
    session.user.is_anonymous ||
    session.user.email?.toLowerCase() !== challenge.email
  ) {
    return reply(503, { error: "account-unavailable" });
  }

  const registration = challenge.mode === "register";
  const recovery = challenge.mode === "reset-password";
  const operation = registration
    ? "adigunaiautocad_activate_product_account"
    : recovery
      ? "adigunaiautocad_reset_product_password"
      : "adigunaiautocad_verify_product_session";
  const accepted = await rpc(
    env,
    operation,
    {
      email_address: challenge.email,
      password_proof: challenge.passwordProof,
    },
    session.access_token,
  );
  const cleared = cookie("", 0);
  if (!accepted)
    return reply(
      registration ? 409 : 401,
      { error: "product-account-not-authorized" },
      cleared,
    );
  if (registration) return reply(200, { step: "registered" }, cleared);
  if (recovery) return reply(200, { step: "password-reset" }, cleared);
  const durable = {
    kind: "session",
    origin,
    subject: session.user.id,
    loginNonce: challenge.challengeId,
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: Date.now() + sessionDuration,
  };
  if (typeof durable.subject !== "string" || !durable.subject)
    return reply(503, { error: "account-unavailable" });
  return reply(
    200,
    {
      step: "signed-in",
      remainingMs: sessionDuration,
      challengeId: challenge.challengeId,
      loginNonce: durable.loginNonce,
      user: {
        id: durable.subject,
        is_anonymous: false,
        email: session.user.email,
      },
    },
    [
      cleared,
      cookie(await sealSession(env, durable), sessionAge, sessionCookieName),
      cookie("", 0, logoutCookieName),
    ],
  );
}

function provider(env, path, data, token, schema) {
  const headers = {
    apikey: env.SUPABASE_PUBLISHABLE_KEY,
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = "Bearer " + token;
  if (schema) headers["Content-Profile"] = schema;
  return fetch(new URL(path, env.SUPABASE_URL), {
    method: "POST",
    headers,
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(10_000),
  });
}

async function rpc(env, name, data, token) {
  const prefix = env.PRODUCT_ACCOUNT_PREFIX ?? "adigunaiautocad";
  if (!["adigunaiautocad", "adigunaiautocad_preview"].includes(prefix))
    throw new Error("Invalid account namespace");
  const response = await provider(
    env,
    "/rest/v1/rpc/" + name.replace(/^adigunaiautocad/, prefix),
    { ...data, worker_proof: env.ACCOUNT_RPC_PROOF },
    token,
    "public",
  );
  if (!response.ok) throw new Error("Account authorization unavailable");
  const allowed = await response.json();
  if (typeof allowed !== "boolean")
    throw new Error("Invalid account authorization result");
  return allowed;
}

function reply(status, payload, setCookie) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const value of [setCookie].flat().filter(Boolean))
    headers.append("Set-Cookie", value);
  return Response.json(payload, { status, headers });
}

function cookie(value, expires, name = cookieName) {
  return `${name}=${value}; Path=/; Max-Age=${expires}; Secure; HttpOnly; SameSite=Lax`;
}

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function unhex(string) {
  return Uint8Array.from(string.match(/../g), (byte) => parseInt(byte, 16));
}

async function mac(env, purpose, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode("adigunaiautocad:" + purpose + ":" + env.ACCOUNT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, textEncoder.encode(value)));
}

async function sealKey(env) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    textEncoder.encode("adigunaiautocad:challenge:" + env.ACCOUNT_SECRET),
  );
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

async function seal(env, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await sealKey(env),
    textEncoder.encode(JSON.stringify(data)),
  );
  return hex(iv) + "." + hex(ciphertext);
}

async function open(env, value) {
  if (!value || !/^[0-9a-f]{24}\.(?:[0-9a-f]{2}){17,1024}$/.test(value))
    return null;
  try {
    const [iv, ciphertext] = value.split(".");
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unhex(iv) },
      await sealKey(env),
      unhex(ciphertext),
    );
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    return null;
  }
}

function accountPrefix(env) {
  const prefix = env.PRODUCT_ACCOUNT_PREFIX || "adigunaiautocad";
  if (!["adigunaiautocad", "adigunaiautocad_preview"].includes(prefix))
    throw Error("Invalid account namespace");
  return prefix;
}
async function sessionKey(env) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    textEncoder.encode("adigunaiautocad:session:" + env.ACCOUNT_SECRET),
  );
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function unbase64url(value) {
  return Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (char) => char.charCodeAt(0),
  );
}
async function sealSession(env, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await sessionKey(env),
    textEncoder.encode(JSON.stringify(data)),
  );
  const value = base64url(iv) + "." + base64url(encrypted);
  if (value.length > 3800) throw new Error("Account session unavailable");
  return value;
}
async function openSession(env, value) {
  try {
    if (
      typeof value !== "string" ||
      value.length > 3800 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)
    )
      return null;
    const [iv, encrypted] = value.split(".");
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unbase64url(iv) },
      await sessionKey(env),
      unbase64url(encrypted),
    );
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
async function sessionMembership(env, accessToken) {
  const prefix = accountPrefix(env);
  const response = await provider(
    env,
    "/rest/v1/rpc/" + prefix + "_has_verified_product_session",
    {},
    accessToken,
    "public",
  );
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Account session unavailable");
  const result = await response.json();
  if (typeof result !== "boolean")
    throw new Error("Account session unavailable");
  return result;
}
async function restoreSession(request, env, operation) {
  const saved = readCookie(request, sessionCookieName);
  if (!saved) return null;
  const expired = () =>
    reply(200, { step: "signed-out" }, cookie("", 0, sessionCookieName));
  const value = await openSession(env, saved);
  if (
    !value ||
    value.kind !== "session" ||
    value.origin !== new URL(request.url).origin ||
    !Number.isSafeInteger(value.expiresAt) ||
    value.expiresAt <= Date.now() ||
    value.expiresAt > Date.now() + sessionDuration ||
    typeof value.loginNonce !== "string" ||
    !value.loginNonce ||
    typeof value.subject !== "string" ||
    !value.subject ||
    typeof value.accessToken !== "string" ||
    !value.accessToken ||
    typeof value.refreshToken !== "string" ||
    !value.refreshToken
  )
    return expired();
  let allowed = await sessionMembership(env, value.accessToken);
  let renewed = false;
  if (allowed === null) {
    const response = await provider(
      env,
      "/auth/v1/token?grant_type=refresh_token",
      { refresh_token: value.refreshToken },
    );
    if (response.status >= 500 || response.status === 429)
      throw new Error("Account session unavailable");
    if (!response.ok) return expired();
    const refreshed = await response.json();
    if (
      typeof refreshed.access_token !== "string" ||
      !refreshed.access_token ||
      typeof refreshed.refresh_token !== "string" ||
      !refreshed.refresh_token ||
      refreshed.user?.id !== value.subject ||
      refreshed.user?.is_anonymous ||
      !refreshed.user?.email_confirmed_at
    )
      return expired();
    value.accessToken = refreshed.access_token;
    value.refreshToken = refreshed.refresh_token;
    allowed = await sessionMembership(env, value.accessToken);
    renewed = true;
  }
  if (allowed !== true) return expired();
  const remainingMs = Math.max(0, value.expiresAt - Date.now());
  if (!remainingMs) return expired();
  if (operation) {
    const response = await operation(value);
    if (renewed)
      response.headers.append(
        "Set-Cookie",
        cookie(
          await sealSession(env, value),
          Math.ceil(remainingMs / 1000),
          sessionCookieName,
        ),
      );
    return response;
  }
  return reply(
    200,
    {
      step: "signed-in",
      remainingMs,
      loginNonce: value.loginNonce,
      user: { id: value.subject, is_anonymous: false },
    },
    renewed
      ? cookie(
          await sealSession(env, value),
          Math.ceil(remainingMs / 1000),
          sessionCookieName,
        )
      : undefined,
  );
}

function verifiedTokenSession(accessToken, subject) {
  try {
    const raw = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(raw));
    if (
      claims.sub !== subject ||
      typeof claims.session_id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(claims.session_id) ||
      typeof claims.exp !== "number" ||
      claims.exp * 1000 <= Date.now()
    )
      return null;
    return claims.session_id;
  } catch {
    return null;
  }
}
export function validRaster(photo) {
  if (photo === null) return true;
  if (typeof photo !== "string" || photo.length > 350000) return false;
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
  if (!match) return false;
  try {
    const raw = atob(match[2]);
    if (btoa(raw) !== match[2]) return false;
    if (match[1] === "png") {
      if (
        raw.length < 33 ||
        !raw.startsWith("\x89PNG\r\n\x1a\n") ||
        raw.slice(12, 16) !== "IHDR"
      )
        return false;
      const integer = (offset) =>
        raw.charCodeAt(offset) * 2 ** 24 +
        (raw.charCodeAt(offset + 1) << 16) +
        (raw.charCodeAt(offset + 2) << 8) +
        raw.charCodeAt(offset + 3);
      const width = integer(16),
        height = integer(20);
      return width > 0 && height > 0 && width <= 512 && height <= 512;
    }
    // Current private uploader always re-encodes pixels as PNG. Older unvalidated
    // JPEG/WebP payloads must be decoded and converted through that uploader.
    return false;
  } catch {
    return false;
  }
}
async function workspaceRequest(body, session, env, dependencies) {
  if (
    body.expectedUserId !== session.subject ||
    body.expectedLoginNonce !== session.loginNonce
  )
    return reply(409, { error: "account-workspace-changed" });
  const payload = body.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return reply(400, { error: "invalid-workspace-request" });
  const { operation, ...data } = payload;
  if (
    ![
      "project-list",
      "project-read",
      "project-save",
      "project-delete",
      "profile-read",
      "profile-save",
      "profile-delete",
    ].includes(operation)
  )
    return reply(400, { error: "invalid-workspace-request" });
  if (new TextEncoder().encode(JSON.stringify(data)).length > 5 * 1024 * 1024)
    return reply(413, { error: "workspace-limit" });
  if (operation === "project-save") {
    const checked = await dependencies.validateProjectImport?.(data.document);
    if (!checked?.valid || checked.project?.projectModel?.id !== data.id)
      return reply(400, { error: "invalid-native-project" });
    data.document = checked.project;
  }
  if (operation === "profile-save" && !validRaster(data.avatar))
    return reply(400, { error: "invalid-profile-photo" });
  const expectedSession = verifiedTokenSession(
    session.accessToken,
    session.subject,
  );
  if (!expectedSession) return reply(401, { error: "account-required" });
  const response = await provider(
    env,
    "/rest/v1/rpc/" + accountPrefix(env) + "_workspace",
    {
      operation,
      expected_owner: session.subject,
      expected_session: expectedSession,
      payload: data,
    },
    session.accessToken,
    "public",
  );
  if (!response.ok)
    return reply(response.status >= 500 ? 503 : 403, {
      error: "workspace-unavailable",
    });
  const result = await response.json();
  if (result?.ok !== true) {
    const error = result?.error;
    return reply(
      error === "conflict"
        ? 409
        : error === "not-found"
          ? 404
          : error === "limit"
            ? 413
            : 403,
      {
        error: [
          "unauthorized",
          "conflict",
          "invalid",
          "not-found",
          "limit",
        ].includes(error)
          ? error
          : "workspace-unavailable",
      },
    );
  }
  return reply(200, { step: "workspace", data: result });
}
