const DEFAULT_ALLOWED_ORIGINS = [
  "https://pdfly-source.github.io",
  "https://artifex-studio.pages.dev",
];

function allowedOrigins(env) {
  const configured = typeof env.STUDIO_ORIGINS === "string"
    ? env.STUDIO_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean)
    : [];
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
}

function corsHeaders(origin, env) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
  });
  if (origin && allowedOrigins(env).has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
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

function newRequestId() {
  return crypto.randomUUID();
}

async function databaseReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  try {
    const result = await db.prepare("SELECT 1 AS ok").first();
    return result?.ok === 1;
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const requestId = newRequestId();

    if (request.method === "OPTIONS") {
      if (origin && !allowedOrigins(env).has(origin)) {
        return json({ error: "Origin not allowed" }, 403, origin, env, requestId);
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    }

    if (origin && !allowedOrigins(env).has(origin)) {
      return json({ error: "Origin not allowed" }, 403, origin, env, requestId);
    }

    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405, origin, env, requestId);
    }

    if (url.pathname === "/health/live") {
      return json({
        ok: true,
        service: "artifex-platform-api",
        status: "alive",
        r2: false,
      }, 200, origin, env, requestId);
    }

    if (url.pathname === "/health/ready") {
      const ready = await databaseReady(env.DB);
      return json({
        ok: ready,
        service: "artifex-platform-api",
        status: ready ? "ready" : "not_configured",
        database: ready ? "connected" : "unavailable",
        r2: false,
      }, ready ? 200 : 503, origin, env, requestId);
    }

    if (url.pathname === "/v1/meta") {
      return json({
        service: "ARTIFEX Platform API",
        apiVersion: 1,
        capabilities: {
          userPublishing: "not_enabled",
          officialStore: "not_enabled",
          payments: "disabled",
          ownerPortal: "deferred",
        },
        storage: {
          metadata: "cloudflare_d1",
          versionedProjectFiles: "github",
          r2: false,
        },
      }, 200, origin, env, requestId);
    }

    return json({ error: "Not found" }, 404, origin, env, requestId);
  },
};

export { allowedOrigins, databaseReady };
