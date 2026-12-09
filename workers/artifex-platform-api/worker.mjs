const DEFAULT_ALLOWED_ORIGINS = [
  "https://pdfly-source.github.io",
  "https://artifex-studio.pages.dev",
];
const TOKEN_PREFIX = "artx_dev_";
const TOKEN_BYTES = 32;

function allowedOrigins(env) {
  const configured = typeof env.STUDIO_ORIGINS === "string"
    ? env.STUDIO_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean)
    : [];
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
}

function corsHeaders(origin, env) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "600",
  });
  if (origin && allowedOrigins(env).has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function json(data, status, origin, env, requestId) {
  const headers = corsHeaders(origin, env);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  if (requestId) headers.set("X-Request-Id", requestId);
  return new Response(JSON.stringify(data), { status, headers });
}

function newRequestId() { return crypto.randomUUID(); }
function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function databaseReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  try { return (await db.prepare("SELECT 1 AS ok").first())?.ok === 1; }
  catch { return false; }
}
function hasD1(db) { return Boolean(db && typeof db.prepare === "function"); }
async function readJson(request, maxBytes = 4096) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > maxBytes) throw new Error("BODY_TOO_LARGE");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new Error("BODY_TOO_LARGE");
  try { return JSON.parse(raw); } catch { throw new Error("INVALID_JSON"); }
}
async function authenticate(request, env) {
  const match = /^Bearer (artx_dev_[A-Za-z0-9_-]{40,80})$/.exec(request.headers.get("Authorization") || "");
  if (!match || !hasD1(env.DB)) return null;
  const tokenHash = await sha256(match[1]);
  const row = await env.DB.prepare(
    "SELECT d.id AS device_id, d.user_id, u.status FROM anonymous_devices d JOIN users u ON u.id=d.user_id WHERE d.token_hash=? AND d.revoked_at IS NULL"
  ).bind(tokenHash).first();
  if (!row || row.status !== "active") return null;
  await env.DB.prepare("UPDATE anonymous_devices SET last_seen_at=? WHERE id=?").bind(Date.now(), row.device_id).run();
  return row;
}
function validTitle(value) { return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 120; }

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const requestId = newRequestId();
    if (request.method === "OPTIONS") {
      if (origin && !allowedOrigins(env).has(origin)) return json({ error: "Origin not allowed" }, 403, origin, env, requestId);
      return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    }
    if (origin && !allowedOrigins(env).has(origin)) return json({ error: "Origin not allowed" }, 403, origin, env, requestId);

    if (url.pathname === "/health/live" && request.method === "GET") {
      return json({ ok: true, service: "artifex-platform-api", status: "alive", r2: false }, 200, origin, env, requestId);
    }
    if (url.pathname === "/health/ready" && request.method === "GET") {
      const ready = await databaseReady(env.DB);
      return json({ ok: ready, service: "artifex-platform-api", status: ready ? "ready" : "not_configured", database: ready ? "connected" : "unavailable", r2: false }, ready ? 200 : 503, origin, env, requestId);
    }
    if (url.pathname === "/v1/meta" && request.method === "GET") {
      return json({
        service: "ARTIFEX Platform API", apiVersion: 1,
        capabilities: { anonymousDeviceAccess: "enabled", deviceProjectMetadata: "enabled", userPublishing: "not_enabled", officialStore: "not_enabled", payments: "disabled", ownerPortal: "deferred" },
        identity: { loginRequired: false, model: "anonymous_device_token", recovery: "not_enabled" },
        storage: { metadata: "cloudflare_d1", versionedProjectFiles: "github_pending", r2: false },
      }, 200, origin, env, requestId);
    }

    if (!hasD1(env.DB)) return json({ error: "Service unavailable" }, 503, origin, env, requestId);

    if (url.pathname === "/v1/device/bootstrap" && request.method === "POST") {
      try {
        const body = await readJson(request);
        if (body && Object.keys(body).length) return json({ error: "Request body must be empty" }, 400, origin, env, requestId);
        const now = Date.now();
        const userId = crypto.randomUUID();
        const deviceId = crypto.randomUUID();
        const token = TOKEN_PREFIX + bytesToBase64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
        const tokenHash = await sha256(token);
        await env.DB.batch([
          env.DB.prepare("INSERT INTO users (id,email,display_name,status,created_at,updated_at) VALUES (?,NULL,'Anonymous device','active',?,?)").bind(userId, now, now),
          env.DB.prepare("INSERT INTO anonymous_devices (id,user_id,token_hash,created_at,last_seen_at) VALUES (?,?,?,?,?)").bind(deviceId, userId, tokenHash, now, now),
        ]);
        return json({ device: { id: deviceId, createdAt: now }, accessToken: token, warning: "Save this token securely. It is shown once and cannot be recovered. No account or login exists." }, 201, origin, env, requestId);
      } catch (error) {
        const status = error.message === "BODY_TOO_LARGE" || error.message === "INVALID_JSON" ? 400 : 500;
        return json({ error: status === 400 ? error.message : "Unable to create device" }, status, origin, env, requestId);
      }
    }

    if (url.pathname === "/v1/device" && (request.method === "GET" || request.method === "DELETE")) {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Invalid or revoked device token" }, 401, origin, env, requestId);
      if (request.method === "DELETE") {
        await env.DB.prepare("UPDATE anonymous_devices SET revoked_at=? WHERE id=? AND revoked_at IS NULL").bind(Date.now(), device.device_id).run();
        return json({ ok: true, revoked: true }, 200, origin, env, requestId);
      }
      return json({ device: { id: device.device_id, access: "anonymous" } }, 200, origin, env, requestId);
    }

    if (url.pathname === "/v1/projects" && (request.method === "GET" || request.method === "POST")) {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Invalid or revoked device token" }, 401, origin, env, requestId);
      if (request.method === "GET") {
        const result = await env.DB.prepare("SELECT id,title,description,project_kind,status,created_at,updated_at FROM projects WHERE owner_user_id=? AND status!='deleted' ORDER BY updated_at DESC LIMIT 100").bind(device.user_id).all();
        return json({ projects: result.results || [] }, 200, origin, env, requestId);
      }
      try {
        const body = await readJson(request);
        if (!validTitle(body?.title)) return json({ error: "title must be 1-120 characters" }, 400, origin, env, requestId);
        if (body.description != null && (typeof body.description !== "string" || body.description.length > 2000)) return json({ error: "description must be at most 2000 characters" }, 400, origin, env, requestId);
        const id = crypto.randomUUID();
        const now = Date.now();
        await env.DB.prepare("INSERT INTO projects (id,owner_user_id,title,description,project_kind,status,created_at,updated_at) VALUES (?,?,?,?,'user','active',?,?)").bind(id, device.user_id, body.title.trim(), body.description?.trim() || null, now, now).run();
        return json({ project: { id, title: body.title.trim(), description: body.description?.trim() || null, projectKind: "user", status: "active", createdAt: now, updatedAt: now }, sourceStorage: "not_yet_connected" }, 201, origin, env, requestId);
      } catch (error) {
        const status = error.message === "BODY_TOO_LARGE" || error.message === "INVALID_JSON" ? 400 : 500;
        return json({ error: status === 400 ? error.message : "Unable to create project" }, status, origin, env, requestId);
      }
    }

    const projectMatch = /^\/v1\/projects\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (projectMatch && ["GET", "PATCH", "DELETE"].includes(request.method)) {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Invalid or revoked device token" }, 401, origin, env, requestId);
      const projectId = projectMatch[1];
      const existing = await env.DB.prepare(
        "SELECT id,title,description,project_kind,status,created_at,updated_at FROM projects WHERE id=? AND owner_user_id=? AND status!='deleted'"
      ).bind(projectId, device.user_id).first();
      if (!existing) return json({ error: "Project not found" }, 404, origin, env, requestId);
      if (request.method === "GET") return json({ project: existing }, 200, origin, env, requestId);
      if (request.method === "DELETE") {
        const now = Date.now();
        await env.DB.prepare("UPDATE projects SET status='deleted',updated_at=? WHERE id=? AND owner_user_id=?").bind(now, projectId, device.user_id).run();
        return json({ ok: true, projectId, status: "deleted" }, 200, origin, env, requestId);
      }
      try {
        const body = await readJson(request);
        if (body.title !== undefined && !validTitle(body.title)) return json({ error: "title must be 1-120 characters" }, 400, origin, env, requestId);
        if (body.description !== undefined && body.description !== null && (typeof body.description !== "string" || body.description.length > 2000)) return json({ error: "description must be at most 2000 characters" }, 400, origin, env, requestId);
        const title = body.title === undefined ? existing.title : body.title.trim();
        const description = body.description === undefined ? existing.description : (body.description?.trim() || null);
        if (body.title === undefined && body.description === undefined) return json({ error: "No supported fields to update" }, 400, origin, env, requestId);
        const now = Date.now();
        await env.DB.prepare("UPDATE projects SET title=?,description=?,updated_at=? WHERE id=? AND owner_user_id=?").bind(title, description, now, projectId, device.user_id).run();
        return json({ project: { ...existing, title, description, updated_at: now } }, 200, origin, env, requestId);
      } catch (error) {
        const status = error.message === "BODY_TOO_LARGE" || error.message === "INVALID_JSON" ? 400 : 500;
        return json({ error: status === 400 ? error.message : "Unable to update project" }, status, origin, env, requestId);
      }
    }

    return json({ error: request.method === "GET" || request.method === "POST" ? "Not found" : "Method not allowed" }, request.method === "GET" || request.method === "POST" ? 404 : 405, origin, env, requestId);
  },
};
export { allowedOrigins, databaseReady, sha256 };
