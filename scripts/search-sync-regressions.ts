import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import nextEnv from "@next/env";
import type { Perk } from "../src/lib/model";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
const service = process.env.TEST_MEILI_URL ?? "http://127.0.0.1:57700";
for (const address of [url, service]) if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(address).hostname)) throw Error("Regression services must be local");
const schema = `xfounder_test_${randomUUID().replaceAll("-", "")}`;
process.env.SEARCH_PROVIDER = "meilisearch";
process.env.MEILI_URL = service;
process.env.MEILI_API_KEY = "";
process.env.MEILI_INDEX = schema;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;

try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const { seedData, seeds } = await import("../data/seed");
  const { listPerks, publishPerk } = await import("../src/lib/catalog");
  const { syncSearchIndex } = await import("./jobs");
  const { meiliRequest, meiliTask, rebuildSearchIndex } = await import("../src/lib/search");
  const data = { ...seedData(seeds[0]!), title: "UniqueSearchFixture", aliases: ["FixtureAlias"] };
  const publish = async (status: Perk["status"], title = data.title) => scoped.begin(async (tx) => {
    const [existing] = await tx<Perk[]>`select * from perks where slug='fixture-search' for update`;
    return publishPerk(tx, { slug: "fixture-search", data: { ...data, title }, status, actor: "system", reason: `Fixture ${status}`, existing });
  });
  await publish("active");
  assert.equal((await scoped`select * from search_outbox`).length, 1);
  await assert.rejects(scoped.begin(async (tx) => {
    await publishPerk(tx, { slug: "rolled-back-fixture", data, status: "active", actor: "system", reason: "Rollback fixture" });
    throw Error("fixture rollback");
  }), /fixture rollback/);
  assert.equal((await scoped`select id from search_outbox where slug='rolled-back-fixture'`).length, 0);
  await syncSearchIndex();
  assert.ok((await scoped`select processed_at from search_outbox`)[0].processed_at);
  assert.equal((await listPerks({ q: "UniqueSearchFixture" })).length, 1);
  assert.equal((await listPerks({ q: "FixtureAlias" })).length, 1);
  await publish("expired", "ChangedFixtureTitle");
  await syncSearchIndex();
  assert.equal((await listPerks({ q: "ChangedFixtureTitle" })).length, 0);
  assert.equal((await listPerks({ q: "ChangedFixtureTitle", status: "expired" })).length, 1);
  await publish("archived");
  await syncSearchIndex();
  assert.equal((await listPerks({ q: "UniqueSearchFixture", status: "all" })).length, 0);
  await publish("active");
  process.env.MEILI_URL = "http://127.0.0.1:1";
  await syncSearchIndex();
  const [retry] = await scoped`select * from search_outbox where processed_at is null`;
  assert.equal(retry.attempts, 1);
  assert.equal(retry.last_error, "search_sync_failed");
  assert.equal((await listPerks({ q: "UniqueSearchFixture" })).length, 1, "database fallback on service outage");
  process.env.MEILI_URL = service;
  await scoped`update search_outbox set next_attempt_at=now() where processed_at is null`;
  await syncSearchIndex();
  const rows = await scoped<Perk[]>`select * from perks`;
  await rebuildSearchIndex(rows);
  const doc = await meiliRequest(`/indexes/${schema}/documents/fixture-search`);
  assert.equal(doc.version, 4);
  assert.equal((await listPerks({ q: "UniqueSearchFixture" })).length, 1);
  await meiliTask(`/indexes/${schema}`, "DELETE");
  console.log("PASS search sync: real Meilisearch publish/update/expire/archive, transactional outbox retry, database fallback and atomic rebuild");
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
