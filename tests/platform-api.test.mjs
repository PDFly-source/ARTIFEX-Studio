import test from "node:test";
import assert from "node:assert/strict";
import worker, { allowedOrigins, databaseReady, sha256 } from "../workers/artifex-platform-api/worker.mjs";

const env = { STUDIO_ORIGINS: "https://studio.example.com,https://preview.example.com" };
const TOKEN = "artx_dev_" + "A".repeat(43);

function mockDb() {
  const state = {
    users: new Map([["user-1", { id: "user-1", status: "active" }]]),
    devices: new Map([["device-1", { id: "device-1", user_id: "user-1", token_hash: null, revoked_at: null }]]),
    projects: new Map(),
  };
  const db = {
    state,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("SELECT d.id AS device_id")) {
                const [hash] = args;
                const device = [...state.devices.values()].find((d) => d.token_hash === hash && !d.revoked_at);
                const user = device && state.users.get(device.user_id);
                return device && user ? { device_id: device.id, user_id: device.user_id, status: user.status } : null;
              }
              if (sql.includes("SELECT id,title,description,project_kind,status,created_at,updated_at FROM projects WHERE id=?")) {
                const [id, owner] = args;
                const p = state.projects.get(id);
                return p && p.owner_user_id === owner && p.status !== "deleted" ? { ...p } : null;
              }
              if (sql === "SELECT 1 AS ok") return { ok: 1 };
              return null;
            },
            async all() {
              if (sql.includes("FROM projects p LEFT JOIN publications pub") || sql.includes("FROM projects WHERE owner_user_id")) {
                const [owner] = args;
                return { results: [...state.projects.values()].filter((p) => p.owner_user_id === owner && p.status !== "deleted").map((p) => ({ ...p })) };
              }
              return { results: [] };
            },
            async run() {
              if (sql.startsWith("UPDATE anonymous_devices SET last_seen_at")) {
                const [lastSeen, id] = args;
                const d = state.devices.get(id); if (d) d.last_seen_at = lastSeen;
              } else if (sql.startsWith("UPDATE anonymous_devices SET revoked_at")) {
                const [revoked, id] = args;
                const d = state.devices.get(id); if (d) d.revoked_at = revoked;
              } else if (sql.startsWith("INSERT INTO projects")) {
                const [id, owner_user_id, title, description, created_at, updated_at] = args;
                state.projects.set(id, { id, owner_user_id, title, description, project_kind: "user", status: "active", created_at, updated_at });
              } else if (sql.startsWith("UPDATE projects SET status='deleted'")) {
                const [updated_at, id, owner] = args;
                const p = state.projects.get(id); if (p && p.owner_user_id === owner) { p.status = "deleted"; p.updated_at = updated_at; }
              } else if (sql.startsWith("UPDATE projects SET title=")) {
                const [title, description, updated_at, id, owner] = args;
                const p = state.projects.get(id); if (p && p.owner_user_id === owner) Object.assign(p, { title, description, updated_at });
              }
              return { success: true };
            },
          };
        },
      };
    },
    async batch(items) { for (const item of items) await item.run(); return []; },
  };
  return db;
}

test("allowed origins include existing and configured hosts", () => {
  const origins = allowedOrigins(env);
  assert.equal(origins.has("https://pdfly-source.github.io"), true);
  assert.equal(origins.has("https://artifex-studio.pages.dev"), true);
  assert.equal(origins.has("https://studio.example.com"), true);
  assert.equal(origins.has("https://attacker.example"), false);
});
test("liveness works without D1 and confirms R2 disabled", async () => {
  const response = await worker.fetch(new Request("https://api.example.com/health/live"), {});
  assert.equal(response.status, 200);
  assert.equal((await response.json()).r2, false);
});
test("readiness fails closed without D1", async () => {
  const response = await worker.fetch(new Request("https://api.example.com/health/ready"), {});
  assert.equal(response.status, 503);
});
test("readiness succeeds only when D1 query succeeds", async () => {
  const DB = { prepare: (sql) => ({ first: async () => sql === "SELECT 1 AS ok" ? { ok: 1 } : null }) };
  const response = await worker.fetch(new Request("https://api.example.com/health/ready"), { DB });
  assert.equal(response.status, 200);
  assert.equal(await databaseReady(DB), true);
});
test("unapproved browser origin is rejected", async () => {
  const request = new Request("https://api.example.com/v1/meta", { headers: { Origin: "https://attacker.example" } });
  assert.equal((await worker.fetch(request, env)).status, 403);
});
test("metadata explicitly reports no-login anonymous device mode", async () => {
  const response = await worker.fetch(new Request("https://api.example.com/v1/meta"), env);
  const body = await response.json();
  assert.equal(body.identity.loginRequired, false);
  assert.equal(body.capabilities.anonymousDeviceAccess, "enabled");
  assert.equal(body.storage.r2, false);
});
test("bootstrap creates an anonymous device and returns token only once", async () => {
  const statements = [];
  const DB = {
    prepare: (sql) => ({ bind: (...args) => ({ sql, args, run: async () => ({ success: true }) }) }),
    batch: async (items) => { statements.push(...items); return []; },
  };
  const response = await worker.fetch(new Request("https://api.example.com/v1/device/bootstrap", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), { DB });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.match(body.accessToken, /^artx_dev_[A-Za-z0-9_-]{40,}$/);
  assert.equal(statements.length, 2);
  assert.equal(statements.some((s) => s.sql.includes("token_hash") && s.args.includes(body.accessToken)), false);
});
test("bootstrap rejects non-empty request bodies", async () => {
  const DB = { prepare: () => ({ bind: () => ({ run: async () => ({}) }) }), batch: async () => [] };
  const response = await worker.fetch(new Request("https://api.example.com/v1/device/bootstrap", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ admin: true }) }), { DB });
  assert.equal(response.status, 400);
});
test("anonymous device can create, list, read, update and delete only its own project", async () => {
  const DB = mockDb();
  DB.state.devices.get("device-1").token_hash = await sha256(TOKEN);
  const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
  const created = await worker.fetch(new Request("https://api.example.com/v1/projects", { method: "POST", headers, body: JSON.stringify({ title: "Portfolio", description: "Personal site" }) }), { DB });
  assert.equal(created.status, 201);
  const project = (await created.json()).project;
  assert.equal(project.title, "Portfolio");

  const listed = await worker.fetch(new Request("https://api.example.com/v1/projects", { headers }), { DB });
  assert.equal((await listed.json()).projects.length, 1);

  const read = await worker.fetch(new Request(`https://api.example.com/v1/projects/${project.id}`, { headers }), { DB });
  assert.equal((await read.json()).project.title, "Portfolio");

  const updated = await worker.fetch(new Request(`https://api.example.com/v1/projects/${project.id}`, { method: "PATCH", headers, body: JSON.stringify({ title: "Updated portfolio" }) }), { DB });
  assert.equal((await updated.json()).project.title, "Updated portfolio");

  const deleted = await worker.fetch(new Request(`https://api.example.com/v1/projects/${project.id}`, { method: "DELETE", headers }), { DB });
  assert.equal(deleted.status, 200);
  const afterDelete = await worker.fetch(new Request("https://api.example.com/v1/projects", { headers }), { DB });
  assert.equal((await afterDelete.json()).projects.length, 0);
});
test("anonymous device revocation invalidates its bearer token", async () => {
  const DB = mockDb();
  DB.state.devices.get("device-1").token_hash = await sha256(TOKEN);
  const headers = { Authorization: `Bearer ${TOKEN}` };
  const revoked = await worker.fetch(new Request("https://api.example.com/v1/device", { method: "DELETE", headers }), { DB });
  assert.equal(revoked.status, 200);
  const verified = await worker.fetch(new Request("https://api.example.com/v1/device", { headers }), { DB });
  assert.equal(verified.status, 401);
});
test("project create rejects invalid titles and oversized descriptions", async () => {
  const DB = mockDb();
  DB.state.devices.get("device-1").token_hash = await sha256(TOKEN);
  const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
  const empty = await worker.fetch(new Request("https://api.example.com/v1/projects", { method: "POST", headers, body: JSON.stringify({ title: " " }) }), { DB });
  assert.equal(empty.status, 400);
  const oversized = await worker.fetch(new Request("https://api.example.com/v1/projects", { method: "POST", headers, body: JSON.stringify({ title: "Valid", description: "x".repeat(2001) }) }), { DB });
  assert.equal(oversized.status, 400);
});
test("device cannot access a project owned by another device", async () => {
  const DB = mockDb();
  DB.state.devices.get("device-1").token_hash = await sha256(TOKEN);
  DB.state.projects.set("00000000-0000-4000-8000-000000000099", { id: "00000000-0000-4000-8000-000000000099", owner_user_id: "different-user", title: "Private", description: null, project_kind: "user", status: "active", created_at: 1, updated_at: 1 });
  const response = await worker.fetch(new Request("https://api.example.com/v1/projects/00000000-0000-4000-8000-000000000099", { headers: { Authorization: `Bearer ${TOKEN}` } }), { DB });
  assert.equal(response.status, 404);
});

test("public Store catalogue exposes only published official products", async () => {
  const DB = { prepare: (sql) => ({ all: async () => ({ results: [] }), bind: (...args) => ({ all: async () => ({ results: [] }), first: async () => null, run: async () => ({ success: true }) }) }) };
  const response = await worker.fetch(new Request("https://api.example.com/v1/store/products"), { DB });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.products, []);
  assert.equal(body.payments.enabled, false);
});
test("owner product creation requires server-side owner secret", async () => {
  const DB = { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({ success: true }) }) }) };
  const response = await worker.fetch(new Request("https://api.example.com/v1/owner/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Test", slug: "test-product", accessModel: "free" }) }), { DB });
  assert.equal(response.status, 503);
});
test("owner product creation rejects missing or incorrect key", async () => {
  const DB = { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({ success: true }) }) }) };
  const response = await worker.fetch(new Request("https://api.example.com/v1/owner/products", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer wrong" }, body: JSON.stringify({ title: "Test", slug: "test-product", accessModel: "free" }) }), { DB, OWNER_API_KEY: "secret-owner-key" });
  assert.equal(response.status, 401);
});
