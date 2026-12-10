import assert from "node:assert/strict";
import { safeErrorEvent } from "../src/lib/error-events";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
const schema = `xfounder_test_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;
process.env.ERROR_MONITORING_ENABLED = "true";

const requestId = "123e4567-e89b-12d3-a456-426614174000";
const clean = safeErrorEvent({ requestId, appVersion: "2026.12.11+abc123", category: "TypeError", digest: "next-digest-1" });
assert.ok(clean);
assert.deepEqual(Object.keys(clean).sort(), ["appVersion", "category", "fingerprint", "requestId"]);
assert.equal(clean.category, "TypeError");
assert.match(clean.fingerprint, /^[a-f0-9]{64}$/);
assert.notEqual(clean.fingerprint, "next-digest-1");
assert.equal(safeErrorEvent({ requestId, appVersion: "release\nAuthorization: secret", category: "Error", digest: "safe" }), null);
assert.equal(safeErrorEvent({ requestId: "not-a-request-id", appVersion: "v1", category: "Error", digest: "safe" }), null);
const hostile = safeErrorEvent({ requestId, appVersion: "v1", category: "Error\nsecret", digest: "Bearer secret" });
assert.equal(hostile?.category, "UnknownError");
assert.equal(hostile?.fingerprint, safeErrorEvent({ requestId, appVersion: "v1", category: "Error", digest: "unavailable" })?.fingerprint);
try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  await scoped`insert into frontend_errors (request_id,app_version,category,fingerprint,created_at) values
    (${requestId},'old-build','Error',repeat('a',64),now()-interval '31 days'),
    ('123e4567-e89b-12d3-a456-426614174002','new-build','UnknownError',repeat('b',64),now())`;
  const { cleanupFrontendErrors } = await import("./jobs");
  await cleanupFrontendErrors();
  const rows = await scoped`select request_id from frontend_errors`;
  assert.deepEqual(rows.map((row) => row.request_id), ["123e4567-e89b-12d3-a456-426614174002"]);
  console.log("PASS error events: allowlisted metadata, secret-like input rejection, local-only regression schema, 30-day retention cleanup");
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
