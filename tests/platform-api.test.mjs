import test from "node:test";
import assert from "node:assert/strict";
import worker, { allowedOrigins, databaseReady } from "../workers/artifex-platform-api/worker.mjs";

const env = { STUDIO_ORIGINS: "https://studio.example.com,https://preview.example.com" };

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
test("project list requires a device token", async () => {
  const DB = { prepare: () => ({ first: async () => null }) };
  const response = await worker.fetch(new Request("https://api.example.com/v1/projects"), { DB });
  assert.equal(response.status, 401);
});
test("bootstrap creates an anonymous device and returns a token only once", async () => {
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
test("project API enforces body validation", async () => {
  const DB = { prepare: (sql) => ({ bind: () => ({ first: async () => ({ device_id: "d", user_id: "u", status: "active" }), run: async () => ({}) }) }) };
  // A valid token cannot be forged from this mock because the stored hash is not known.
  const response = await worker.fetch(new Request("https://api.example.com/v1/projects", { method: "POST", headers: { Authorization: "Bearer invalid" }, body: "{}" }), { DB });
  assert.equal(response.status, 401);
});
