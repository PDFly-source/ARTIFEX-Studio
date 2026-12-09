const DEFAULT_ALLOWED_ORIGINS = [
  "https://pdfly-source.github.io",
  "https://artifex-studio.pages.dev",
];
const TOKEN_PREFIX = "artx_dev_";
const TOKEN_BYTES = 32;
const MAX_SOURCE_BYTES = 900_000;
const MAX_SOURCE_FILES = 40;
const RESERVED_SLUGS = new Set(["api", "health", "v1", "p", "admin", "store", "assets"]);
function validSlug(value) {
  return typeof value === "string" && /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])?$/.test(value) && !RESERVED_SLUGS.has(value);
}
function validProjectPath(value) {
  return typeof value === "string" && value.length <= 180 && !value.startsWith("/") &&
    !value.includes("\\") && /^[A-Za-z0-9._/-]+$/.test(value) &&
    value.split("/").every((part) => part && part !== "." && part !== "..");
}
function projectMime(path) {
  const ext = path.split(".").pop().toLowerCase();
  return ({
    html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8",
    css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8",
    json: "application/json; charset=utf-8", svg: "image/svg+xml",
    txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8",
    webmanifest: "application/manifest+json; charset=utf-8",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
    webp: "image/webp", ico: "image/x-icon", woff: "font/woff", woff2: "font/woff2",
  })[ext] || "application/octet-stream";
}
function validProjectFiles(files) {
  if (!files || typeof files !== "object" || Array.isArray(files)) return null;
  const entries = Object.entries(files);
  if (!entries.length || entries.length > MAX_SOURCE_FILES || !Object.hasOwn(files, "index.html")) return null;
  let total = 0;
  const clean = {};
  for (const [path, value] of entries) {
    if (!validProjectPath(path) || !value || typeof value !== "object" ||
        typeof value.content !== "string" || !["utf8", "base64"].includes(value.encoding || "utf8")) return null;
    const encoding = value.encoding || "utf8";
    if (encoding === "base64" && !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.content)) return null;
    const bytes = encoding === "base64" ? Math.floor(value.content.length * 3 / 4) : new TextEncoder().encode(value.content).byteLength;
    total += bytes;
    if (total > MAX_SOURCE_BYTES) return null;
    clean[path] = { content: value.content, encoding };
  }
  if (clean["index.html"].encoding !== "utf8") return null;
  return { files: clean, totalBytes: total, fileCount: entries.length };
}
async function servePublishedProject(env, slug, path) {
  if (!hasD1(env.DB) || !env.PROJECT_ASSETS) return new Response("Publishing is not configured", { status: 503 });
  const publication = await env.DB.prepare(
    "SELECT p.id AS publication_id,p.public_slug,p.active_revision_id,r.source_key FROM publications p JOIN project_revisions r ON r.id=p.active_revision_id JOIN projects pr ON pr.id=p.project_id WHERE p.public_slug=? AND p.status='published' AND pr.status='active'"
  ).bind(slug).first();
  if (!publication?.source_key) return new Response("Project not found", { status: 404 });
  const raw = await env.PROJECT_ASSETS.get(publication.source_key);
  if (!raw) return new Response("Project content is unavailable", { status: 404 });
  let bundle;
  try { bundle = JSON.parse(raw); } catch { return new Response("Project content is invalid", { status: 500 }); }
  const filePath = path || "index.html";
  const file = bundle.files?.[filePath];
  if (!file) return new Response("File not found", { status: 404 });
  let body;
  if (file.encoding === "base64") {
    const binary = atob(file.content);
    body = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) body[i] = binary.charCodeAt(i);
  } else body = file.content;
  const headers = new Headers({
    "Content-Type": projectMime(filePath), "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer", "Cache-Control": "public, max-age=60",
    "Access-Control-Allow-Origin": "*",
  });
  if (filePath === "index.html" || filePath.endsWith(".html") || filePath.endsWith(".htm")) {
    headers.set("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-popups allow-modals; default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; script-src * data: blob: 'unsafe-inline' 'unsafe-eval'; style-src * data: blob: 'unsafe-inline'; img-src * data: blob:; connect-src * data: blob:; object-src 'none'; base-uri 'none'");
    headers.set("X-Frame-Options", "DENY");
  }
  return new Response(body, { status: 200, headers });
}


function allowedOrigins(env) {
  const configured = typeof env.STUDIO_ORIGINS === "string"
    ? env.STUDIO_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean)
    : [];
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
}

function corsHeaders(origin, env) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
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

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}
function ownerAuthorized(request, env) {
  const expected = env.OWNER_API_KEY;
  const actual = request.headers.get("Authorization") || "";
  return Boolean(expected && constantTimeEqual(actual, "Bearer " + expected));
}
function safeProduct(row) {
  return {
    id: row.id, slug: row.slug, title: row.title, summary: row.summary,
    description: row.description, category: row.category, accessModel: row.access_model,
    priceMinor: row.price_minor, currency: row.currency, billingInterval: row.billing_interval,
    licenseText: row.license_text, version: row.version_number, changelog: row.changelog,
    createdAt: row.created_at, publishedAt: row.published_at,
    checkoutAvailable: false
  };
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

    const publicMatch = /^\/p\/([a-z0-9-]{3,50})(?:\/(.*))?$/.exec(url.pathname);
    if (publicMatch && request.method === "GET") {
      return servePublishedProject(env, publicMatch[1], publicMatch[2] || "");
    }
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
        capabilities: { anonymousDeviceAccess: "enabled", deviceProjectMetadata: "enabled", userPublishing: "enabled", officialStore: "free_claims_and_owner_drafts", payments: "disabled_until_provider_setup", ownerPortal: "deferred" },
        identity: { loginRequired: false, model: "anonymous_device_token", recovery: "device_export_import" },
        storage: { metadata: "cloudflare_d1", versionedProjectFiles: env.PROJECT_ASSETS ? "cloudflare_kv" : "not_configured", r2: false },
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
        const result = await env.DB.prepare("SELECT p.id,p.title,p.description,p.project_kind,p.status,p.created_at,p.updated_at,pub.public_url,pub.status AS publication_status FROM projects p LEFT JOIN publications pub ON pub.project_id=p.id AND pub.updated_at=(SELECT MAX(p2.updated_at) FROM publications p2 WHERE p2.project_id=p.id) WHERE p.owner_user_id=? AND p.status!='deleted' ORDER BY p.updated_at DESC LIMIT 100").bind(device.user_id).all();
        return json({ projects: result.results || [] }, 200, origin, env, requestId);
      }
      try {
        const body = await readJson(request);
        if (!validTitle(body?.title)) return json({ error: "title must be 1-120 characters" }, 400, origin, env, requestId);
        if (body.description != null && (typeof body.description !== "string" || body.description.length > 2000)) return json({ error: "description must be at most 2000 characters" }, 400, origin, env, requestId);
        const id = crypto.randomUUID();
        const now = Date.now();
        await env.DB.prepare("INSERT INTO projects (id,owner_user_id,title,description,project_kind,status,created_at,updated_at) VALUES (?,?,?,?,'user','active',?,?)").bind(id, device.user_id, body.title.trim(), body.description?.trim() || null, now, now).run();
        return json({ project: { id, title: body.title.trim(), description: body.description?.trim() || null, projectKind: "user", status: "active", createdAt: now, updatedAt: now }, sourceStorage: env.PROJECT_ASSETS ? "cloudflare_kv" : "not_configured" }, 201, origin, env, requestId);
      } catch (error) {
        const status = error.message === "BODY_TOO_LARGE" || error.message === "INVALID_JSON" ? 400 : 500;
        return json({ error: status === 400 ? error.message : "Unable to create project" }, status, origin, env, requestId);
      }
    }



    const projectSourceMatch = /^\\/v1\\/projects\\/([0-9a-f-]{36})\\/source$/i.exec(url.pathname);
    if (projectSourceMatch && request.method === "GET") {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Invalid or revoked device token" }, 401, origin, env, requestId);
      const revision = await env.DB.prepare("SELECT r.source_key FROM project_revisions r JOIN projects p ON p.id=r.project_id WHERE r.project_id=? AND p.owner_user_id=? AND p.status='active' ORDER BY r.revision_number DESC LIMIT 1").bind(projectSourceMatch[1], device.user_id).first();
      if (!revision?.source_key) return json({ error: "Project source not found" }, 404, origin, env, requestId);
      const bundle = await env.PROJECT_ASSETS.get(revision.source_key);
      if (!bundle) return json({ error: "Project source is unavailable" }, 404, origin, env, requestId);
      return new Response(bundle, { status: 200, headers: { ...Object.fromEntries(corsHeaders(origin, env)), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }

    const sourceMatch = /^\/v1\/projects\/([0-9a-f-]{36})\/source$/i.exec(url.pathname);
    const publishMatch = /^\/v1\/projects\/([0-9a-f-]{36})\/publish$/i.exec(url.pathname);
    const unpublishMatch = /^\/v1\/projects\/([0-9a-f-]{36})\/publication$/i.exec(url.pathname);

    if (sourceMatch && request.method === "PUT") {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Invalid or revoked device token" }, 401, origin, env, requestId);
      if (!env.PROJECT_ASSETS) return json({ error: "Project file storage is not configured" }, 503, origin, env, requestId);
      const projectId = sourceMatch[1];
      const project = await env.DB.prepare("SELECT id FROM projects WHERE id=? AND owner_user_id=? AND status='active'").bind(projectId, device.user_id).first();
      if (!project) return json({ error: "Project not found" }, 404, origin, env, requestId);
      try {
        const body = await readJson(request, MAX_SOURCE_BYTES + 64_000);
        const validated = validProjectFiles(body?.files);
        if (!validated) return json({ error: "Project files are invalid. Include index.html and use at most 40 files / 900 KB total." }, 400, origin, env, requestId);
        const bundle = JSON.stringify({ version: 1, files: validated.files });
        const hash = await sha256(bundle);
        const latest = await env.DB.prepare("SELECT COALESCE(MAX(revision_number),0) AS latest FROM project_revisions WHERE project_id=?").bind(projectId).first();
        const revisionNumber = (latest?.latest || 0) + 1;
        const revisionId = crypto.randomUUID();
        const sourceKey = "projects/" + projectId + "/revisions/" + revisionId + ".json";
        await env.PROJECT_ASSETS.put(sourceKey, bundle, { metadata: { projectId, revisionId, sha256: hash, totalBytes: validated.totalBytes } });
        const now = Date.now();
        await env.DB.prepare("INSERT INTO project_revisions (id,project_id,revision_number,repository_id,repository_path,commit_sha,manifest_sha256,total_bytes,file_count,created_at,source_key) VALUES (?,?,?,'cloudflare-kv',?,?,?,?,?,?,?)")
          .bind(revisionId, projectId, revisionNumber, sourceKey, hash, hash, validated.totalBytes, validated.fileCount, now, sourceKey).run();
        await env.DB.prepare("UPDATE projects SET updated_at=? WHERE id=?").bind(now, projectId).run();
        return json({ revision: { id: revisionId, revisionNumber, sha256: hash, totalBytes: validated.totalBytes, fileCount: validated.fileCount }, sourceStorage: "cloudflare_kv", published: false }, 201, origin, env, requestId);
      } catch (error) {
        const status = error.message === "BODY_TOO_LARGE" || error.message === "INVALID_JSON" ? 400 : 500;
        return json({ error: status === 400 ? error.message : "Unable to save project files" }, status, origin, env, requestId);
      }
    }

    if (publishMatch && request.method === "POST") {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Invalid or revoked device token" }, 401, origin, env, requestId);
      if (!env.PROJECT_ASSETS) return json({ error: "Project file storage is not configured" }, 503, origin, env, requestId);
      const projectId = publishMatch[1];
      const project = await env.DB.prepare("SELECT id,title FROM projects WHERE id=? AND owner_user_id=? AND status='active'").bind(projectId, device.user_id).first();
      if (!project) return json({ error: "Project not found" }, 404, origin, env, requestId);
      try {
        const body = await readJson(request);
        const latest = await env.DB.prepare("SELECT id,source_key FROM project_revisions WHERE project_id=? ORDER BY revision_number DESC LIMIT 1").bind(projectId).first();
        if (!latest?.source_key) return json({ error: "Upload project files before publishing" }, 409, origin, env, requestId);
        if (!(await env.PROJECT_ASSETS.get(latest.source_key))) return json({ error: "Project source revision is missing" }, 409, origin, env, requestId);
        const existing = await env.DB.prepare("SELECT id,public_slug FROM publications WHERE project_id=? ORDER BY updated_at DESC LIMIT 1").bind(projectId).first();
        const generated = project.title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,30) + "-" + crypto.randomUUID().slice(0,6);
        const candidate = body?.slug || existing?.public_slug || generated;
        if (!validSlug(candidate)) return json({ error: "slug must be 3-50 lowercase letters, numbers or hyphens" }, 400, origin, env, requestId);
        const collision = await env.DB.prepare("SELECT id,project_id FROM publications WHERE public_slug=?").bind(candidate).first();
        if (collision && collision.project_id !== projectId) return json({ error: "This public URL is already in use" }, 409, origin, env, requestId);
        const now = Date.now();
        const publicationId = existing?.id || crypto.randomUUID();
        const publicUrl = url.origin + "/p/" + candidate;
        if (existing) {
          await env.DB.prepare("UPDATE publications SET public_slug=?,public_url=?,active_revision_id=?,status='published',updated_at=?,published_at=?,unpublished_at=NULL WHERE id=?")
            .bind(candidate, publicUrl, latest.id, now, now, publicationId).run();
        } else {
          await env.DB.prepare("INSERT INTO publications (id,project_id,public_slug,public_url,active_revision_id,status,visibility,created_at,updated_at,published_at) VALUES (?,?,?,?,?,'published','public',?,?,?)")
            .bind(publicationId, projectId, candidate, publicUrl, latest.id, now, now, now).run();
        }
        return json({ publication: { id: publicationId, slug: candidate, url: publicUrl, revisionId: latest.id, status: "published" } }, 200, origin, env, requestId);
      } catch (error) {
        const status = error.message === "BODY_TOO_LARGE" || error.message === "INVALID_JSON" ? 400 : 500;
        return json({ error: status === 400 ? error.message : "Unable to publish project" }, status, origin, env, requestId);
      }
    }

    if (unpublishMatch && request.method === "DELETE") {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Invalid or revoked device token" }, 401, origin, env, requestId);
      const projectId = unpublishMatch[1];
      const publication = await env.DB.prepare("SELECT p.id FROM publications p JOIN projects pr ON pr.id=p.project_id WHERE p.project_id=? AND pr.owner_user_id=? AND pr.status='active' ORDER BY p.updated_at DESC LIMIT 1").bind(projectId, device.user_id).first();
      if (!publication) return json({ error: "Publication not found" }, 404, origin, env, requestId);
      const now = Date.now();
      await env.DB.prepare("UPDATE publications SET status='unpublished',updated_at=?,unpublished_at=? WHERE id=?").bind(now, now, publication.id).run();
      return json({ ok: true, status: "unpublished" }, 200, origin, env, requestId);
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


    // Public official marketplace catalogue. Anonymous browsing is supported.
    if (url.pathname === "/v1/store/products" && request.method === "GET") {
      const result = await env.DB.prepare(
        "SELECT p.*,v.version_number,v.changelog FROM store_products p LEFT JOIN store_product_versions v ON v.id=p.current_version_id WHERE p.status='published' ORDER BY p.featured DESC,p.published_at DESC LIMIT 100"
      ).all();
      return json({ products: (result.results || []).map(safeProduct), payments: { enabled: false, reason: "A verified payment provider is not configured yet." } }, 200, origin, env, requestId);
    }

    if (url.pathname === "/v1/store/entitlements" && request.method === "GET") {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Connect this device to view its purchases." }, 401, origin, env, requestId);
      const result = await env.DB.prepare(
        "SELECT e.id,e.product_id,e.product_version_id,e.source,e.status,e.starts_at,e.ends_at,p.slug,p.title FROM entitlements e JOIN store_products p ON p.id=e.product_id WHERE e.user_id=? AND e.status='active' AND (e.ends_at IS NULL OR e.ends_at>?) ORDER BY e.created_at DESC"
      ).bind(device.user_id, Date.now()).all();
      return json({ entitlements: result.results || [] }, 200, origin, env, requestId);
    }

    const storeProductMatch = /^\/v1\/store\/products\/([a-z0-9-]{3,50})$/.exec(url.pathname);
    const storeClaimMatch = /^\/v1\/store\/products\/([a-z0-9-]{3,50})\/claim$/.exec(url.pathname);
    const storeCopyMatch = /^\/v1\/store\/products\/([a-z0-9-]{3,50})\/copy$/.exec(url.pathname);
    if (storeProductMatch && request.method === "GET") {
      const row = await env.DB.prepare(
        "SELECT p.*,v.version_number,v.changelog FROM store_products p LEFT JOIN store_product_versions v ON v.id=p.current_version_id WHERE p.slug=? AND p.status='published'"
      ).bind(storeProductMatch[1]).first();
      if (!row) return json({ error: "Product not found" }, 404, origin, env, requestId);
      const device = await authenticate(request, env);
      let hasAccess = false;
      if (device) {
        const entitlement = await env.DB.prepare("SELECT id FROM entitlements WHERE user_id=? AND product_id=? AND status='active' AND (ends_at IS NULL OR ends_at>?) LIMIT 1").bind(device.user_id, row.id, Date.now()).first();
        hasAccess = Boolean(entitlement);
      }
      return json({ product: safeProduct(row), hasAccess }, 200, origin, env, requestId);
    }

    if (storeClaimMatch && request.method === "POST") {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Connect this device before claiming a free product." }, 401, origin, env, requestId);
      const product = await env.DB.prepare("SELECT id,current_version_id,access_model,status FROM store_products WHERE slug=?").bind(storeClaimMatch[1]).first();
      if (!product || product.status !== "published") return json({ error: "Product not found" }, 404, origin, env, requestId);
      if (product.access_model !== "free") return json({ error: "This product requires checkout. Paid checkout is not enabled yet." }, 409, origin, env, requestId);
      if (!product.current_version_id) return json({ error: "Product package is not available" }, 409, origin, env, requestId);
      const existing = await env.DB.prepare("SELECT id FROM entitlements WHERE user_id=? AND product_id=? AND status='active'").bind(device.user_id, product.id).first();
      if (existing) return json({ ok: true, alreadyClaimed: true, entitlementId: existing.id }, 200, origin, env, requestId);
      const id = crypto.randomUUID(), now = Date.now();
      await env.DB.prepare("INSERT INTO entitlements (id,user_id,product_id,product_version_id,source,status,starts_at,created_at) VALUES (?,?,?,?,'free_claim','active',?,?)").bind(id, device.user_id, product.id, product.current_version_id, now, now).run();
      return json({ ok: true, alreadyClaimed: false, entitlementId: id }, 201, origin, env, requestId);
    }

    if (storeCopyMatch && request.method === "POST") {
      const device = await authenticate(request, env);
      if (!device) return json({ error: "Connect this device before copying a product." }, 401, origin, env, requestId);
      const product = await env.DB.prepare(
        "SELECT p.id,p.title,p.description,p.current_version_id,v.source_key,v.manifest_sha256,v.total_bytes,v.file_count FROM store_products p JOIN store_product_versions v ON v.id=p.current_version_id JOIN entitlements e ON e.product_id=p.id AND e.product_version_id=v.id WHERE p.slug=? AND p.status='published' AND e.user_id=? AND e.status='active' AND (e.ends_at IS NULL OR e.ends_at>?) ORDER BY e.created_at DESC LIMIT 1"
      ).bind(storeCopyMatch[1], device.user_id, Date.now()).first();
      if (!product) return json({ error: "Claim this product or purchase access before copying it." }, 403, origin, env, requestId);
      const bundle = await env.PROJECT_ASSETS.get(product.source_key);
      if (!bundle) return json({ error: "Official product files are temporarily unavailable." }, 503, origin, env, requestId);
      const projectId = crypto.randomUUID(), revisionId = crypto.randomUUID(), now = Date.now();
      const sourceKey = "projects/" + projectId + "/revisions/" + revisionId + ".json";
      await env.PROJECT_ASSETS.put(sourceKey, bundle, { metadata: { projectId, revisionId, sourceProductId: product.id } });
      await env.DB.batch([
        env.DB.prepare("INSERT INTO projects (id,owner_user_id,title,description,project_kind,source_product_id,source_product_version_id,status,created_at,updated_at) VALUES (?,?,?,?, 'buyer_copy',?,?, 'active',?,?)").bind(projectId, device.user_id, product.title + " — My Copy", product.description, product.id, product.current_version_id, now, now),
        env.DB.prepare("INSERT INTO project_revisions (id,project_id,revision_number,repository_id,repository_path,commit_sha,manifest_sha256,total_bytes,file_count,created_at,source_key) VALUES (?,?,1,'cloudflare-kv',?,?,?,?,?,?,?)").bind(revisionId, projectId, sourceKey, product.manifest_sha256, product.manifest_sha256, product.total_bytes, product.file_count, now, sourceKey)
      ]);
      return json({ project: { id: projectId, title: product.title + " — My Copy", projectKind: "buyer_copy", revisionId } }, 201, origin, env, requestId);
    }

    // Owner-only catalogue management. The owner key is a Worker secret, never a client-side constant.
    if (url.pathname === "/v1/owner/products" && request.method === "POST") {
      if (!env.OWNER_API_KEY) return json({ error: "Owner publishing is not configured" }, 503, origin, env, requestId);
      if (!ownerAuthorized(request, env)) return json({ error: "Owner authorization required" }, 401, origin, env, requestId);
      try {
        const body = await readJson(request);
        if (!validTitle(body?.title) || !validSlug(body?.slug) ||
            !["free","one_time","subscription"].includes(body?.accessModel) ||
            (body?.summary != null && (typeof body.summary !== "string" || body.summary.length > 280)) ||
            (body?.description != null && (typeof body.description !== "string" || body.description.length > 10000)) ||
            (body?.category != null && (typeof body.category !== "string" || body.category.length > 60)) ||
            (body?.licenseText != null && (typeof body.licenseText !== "string" || body.licenseText.length > 5000))) {
          return json({ error: "Invalid product details." }, 400, origin, env, requestId);
        }
        const priceMinor = body.accessModel === "free" ? 0 : Number(body.priceMinor);
        if (!Number.isSafeInteger(priceMinor) || priceMinor < 0 || (body.accessModel !== "free" && priceMinor <= 0)) return json({ error: "Paid products require a positive price in minor currency units." }, 400, origin, env, requestId);
        if (body.accessModel === "subscription" && !["month","year"].includes(body.billingInterval)) return json({ error: "Subscription products require a monthly or yearly billing interval." }, 400, origin, env, requestId);
        const id = crypto.randomUUID(), now = Date.now();
        await env.DB.prepare("INSERT INTO store_products (id,owner_user_id,slug,title,summary,description,category,access_model,price_minor,currency,billing_interval,status,license_text,created_at,updated_at) VALUES (?,'artifex-owner-system',?,?,?,?,?,?,?,?,?,'draft',?,?,?)")
          .bind(id, body.slug, body.title.trim(), body.summary?.trim() || null, body.description?.trim() || null, body.category?.trim() || null, body.accessModel, priceMinor, (body.currency || "INR").toUpperCase(), body.accessModel === "subscription" ? body.billingInterval : null, body.licenseText?.trim() || null, now, now).run();
        return json({ product: { id, slug: body.slug, title: body.title.trim(), accessModel: body.accessModel, status: "draft" } }, 201, origin, env, requestId);
      } catch (error) {
        return json({ error: error.message === "INVALID_JSON" || error.message === "BODY_TOO_LARGE" ? error.message : "Unable to create product. The slug may already exist." }, 400, origin, env, requestId);
      }
    }

    const ownerProductSourceMatch = /^\/v1\/owner\/products\/([0-9a-f-]{36})\/source$/i.exec(url.pathname);
    const ownerProductPublishMatch = /^\/v1\/owner\/products\/([0-9a-f-]{36})\/publish$/i.exec(url.pathname);
    if ((ownerProductSourceMatch && request.method === "PUT") || (ownerProductPublishMatch && request.method === "POST")) {
      if (!env.OWNER_API_KEY) return json({ error: "Owner publishing is not configured" }, 503, origin, env, requestId);
      if (!ownerAuthorized(request, env)) return json({ error: "Owner authorization required" }, 401, origin, env, requestId);
      const productId = ownerProductSourceMatch?.[1] || ownerProductPublishMatch?.[1];
      const product = await env.DB.prepare("SELECT id,access_model,status FROM store_products WHERE id=? AND owner_user_id='artifex-owner-system'").bind(productId).first();
      if (!product) return json({ error: "Product not found" }, 404, origin, env, requestId);
      if (ownerProductSourceMatch) {
        if (!env.PROJECT_ASSETS) return json({ error: "Product storage is unavailable" }, 503, origin, env, requestId);
        try {
          const body = await readJson(request, MAX_SOURCE_BYTES + 64_000);
          const validated = validProjectFiles(body?.files);
          if (!validated) return json({ error: "Product files are invalid. Include index.html and use at most 40 files / 900 KB total." }, 400, origin, env, requestId);
          const numberRow = await env.DB.prepare("SELECT COALESCE(MAX(version_number),0) AS latest FROM store_product_versions WHERE product_id=?").bind(productId).first();
          const versionNumber = (numberRow?.latest || 0) + 1, versionId = crypto.randomUUID(), now = Date.now();
          const sourceKey = "products/" + productId + "/versions/" + versionId + ".json";
          const bundle = JSON.stringify({ version: 1, files: validated.files }), hash = await sha256(bundle);
          await env.PROJECT_ASSETS.put(sourceKey, bundle, { metadata: { productId, versionId, sha256: hash } });
          await env.DB.prepare("INSERT INTO store_product_versions (id,product_id,version_number,repository_id,repository_path,commit_sha,manifest_sha256,total_bytes,file_count,changelog,created_at,source_key) VALUES (?,?,?,'cloudflare-kv',?,?,?,?,?,?,?,?)")
            .bind(versionId, productId, versionNumber, sourceKey, hash, hash, validated.totalBytes, validated.fileCount, typeof body.changelog === "string" ? body.changelog.slice(0,2000) : null, now, sourceKey).run();
          return json({ version: { id: versionId, versionNumber, sha256: hash, fileCount: validated.fileCount, totalBytes: validated.totalBytes } }, 201, origin, env, requestId);
        } catch (error) {
          return json({ error: error.message === "INVALID_JSON" || error.message === "BODY_TOO_LARGE" ? error.message : "Unable to upload product files." }, 400, origin, env, requestId);
        }
      }
      if (product.access_model !== "free") return json({ error: "Paid product publishing is disabled until a verified checkout and webhook provider is configured." }, 409, origin, env, requestId);
      const latest = await env.DB.prepare("SELECT id FROM store_product_versions WHERE product_id=? ORDER BY version_number DESC LIMIT 1").bind(productId).first();
      if (!latest) return json({ error: "Upload a product version before publishing." }, 409, origin, env, requestId);
      const now = Date.now();
      await env.DB.prepare("UPDATE store_products SET current_version_id=?,status='published',published_at=?,updated_at=? WHERE id=?").bind(latest.id, now, now, productId).run();
      return json({ ok: true, status: "published", versionId: latest.id }, 200, origin, env, requestId);
    }

    return json({ error: request.method === "GET" || request.method === "POST" ? "Not found" : "Method not allowed" }, request.method === "GET" || request.method === "POST" ? 404 : 405, origin, env, requestId);
  },
};
export { allowedOrigins, databaseReady, sha256 };
