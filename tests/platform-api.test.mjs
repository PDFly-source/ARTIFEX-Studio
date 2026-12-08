import test from "node:test";
import assert from "node:assert/strict";
import worker, { allowedOrigins, databaseReady } from "../workers/artifex-platform-api/worker.mjs";

const env = { STUDIO_ORIGINS: "https://studio.example.com,https://preview.example.com" };

test("allowed origins include the two existing ARTIFEX hosts and configured hosts", () => {
  const origins = allowedOrigins(env);
  assert.equal(origins.has("https://pdfly-source.github.io"), true);
  assert.equal(origins.has("https://artifex-studio.pages.dev"), true);
  assert.equal(origins.has("https://studio.example.com"), true);
  assert.equal(origins.has("https://attacker.example"), false);
});

test("liveness works without D1 and confirms R2 is disabled", async () => {
  const response = await worker.fetch(new Request("https://api.example.com/health/live"), {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.r2, false);
});

test("readiness fails closed when D1 is not configured", async () => {
  const response = await worker.fetch(new Request("https://api.example.com/health/ready"), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).database, "unavailable");
});

test("readiness succeeds only when D1 query succeeds", async () => {
  const DB = { prepare: (sql) => ({ first: async () => sql === "SELECT 1 AS ok" ? { ok: 1 } : null }) };
  const response = await worker.fetch(new Request("https://api.example.com/health/ready"), { DB });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).database, "connected");
  assert.equal(await databaseReady(DB), true);
});

test("unapproved browser origin is rejected", async () => {
  const request = new Request("https://api.example.com/v1/meta", { headers: { Origin: "https://attacker.example" } });
  assert.equal((await worker.fetch(request, env)).status, 403);
});

test("foundation API rejects writes until authenticated routes exist", async () => {
  const request = new Request("https://api.example.com/v1/meta", { method: "POST" });
  assert.equal((await worker.fetch(request, env)).status, 405);
});

test("metadata reports capabilities as not enabled and R2 false", async () => {
  const response = await worker.fetch(new Request("https://api.example.com/v1/meta"), env);
  const body = await response.json();
  assert.equal(body.capabilities.userPublishing, "not_enabled");
  assert.equal(body.capabilities.officialStore, "not_enabled");
  assert.equal(body.storage.r2, false);
});
