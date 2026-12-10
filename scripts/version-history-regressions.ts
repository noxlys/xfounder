import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import nextEnv from "@next/env";
import type { Perk } from "../src/lib/model";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
const schema = `xfounder_test_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;

try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const { publishPerk } = await import("../src/lib/catalog");
  const { proposalConfidence } = await import("../src/lib/workflow");
  assert.equal(proposalConfidence(false, 0, false), 0.35);
  assert.equal(proposalConfidence(false, 0, true), 0.6);
  assert.equal(proposalConfidence(true, 0, false), 0.55);
  assert.equal(proposalConfidence(true, 2, true), 0.91);
  assert.equal(proposalConfidence(true, 10, true), 0.99);
  const { seedData, seeds } = await import("../data/seed");
  const source = seeds[0]!;
  const slug = `history-${randomUUID()}`;
  const data = seedData(source);
  const [snapshot] = await scoped<{ id: number }[]>`insert into snapshots (url,hash,body)
    values (${source.url},${randomUUID()},${Object.values(source.quotes).join("\n")}) returning id`;
  data.evidence = data.evidence.map((evidence) => ({ ...evidence, snapshot: snapshot.id }));
  await scoped.begin(async (tx) => {
    await publishPerk(tx, { slug, data, status: "active", reason: "首次收录", actor: "reviewer" });
    let [current] = await tx<Perk[]>`select * from perks where slug=${slug}`;
    await publishPerk(tx, { slug, data, status: "expired", reason: "截止日期已过", actor: "system", existing: current });
    [current] = await tx<Perk[]>`select * from perks where slug=${slug}`;
    await publishPerk(tx, { slug, data, status: "active", reason: "官方重新开放", actor: "reviewer", existing: current });
  });
  const versions = await scoped`select version,status,reason,actor,data,diff from perk_versions where slug=${slug} order by version`;
  assert.deepEqual(versions.map(({ version, status, reason, actor }) => [version, status, reason, actor]), [
    [1, "active", "首次收录", "reviewer"], [2, "expired", "截止日期已过", "system"], [3, "active", "官方重新开放", "reviewer"],
  ]);
  assert.ok(versions.every((version) => version.data.evidence[0].snapshot === snapshot.id));
  assert.ok(versions[1].diff.status);
  await assert.rejects(scoped`update perk_versions set reason='overwritten' where slug=${slug} and version=1`);
  await assert.rejects(scoped`delete from perk_versions where slug=${slug} and version=1`);
  assert.equal((await scoped`select reason from perk_versions where slug=${slug} and version=1`)[0].reason, "首次收录");
  const [current] = await scoped<Perk[]>`select * from perks where slug=${slug}`;
  await scoped`insert into bookmarks (identity,slug) values ('fixture-subscriber',${slug})`;
  const key = `concurrent:${randomUUID()}`;
  const results = await Promise.all(Array.from({ length: 5 }, () => scoped.begin((tx) => publishPerk(tx, {
    slug, data: { ...data, summary: "Updated once under concurrent replay" }, status: "active", reason: "Idempotent update",
    actor: "reviewer", existing: current, verifiedAt: new Date(), idempotencyKey: key,
  }))));
  assert.deepEqual(results, [4, 4, 4, 4, 4]);
  assert.equal((await scoped`select version from perk_versions where slug=${slug}`).length, 4);
  assert.equal((await scoped`select id from notices where slug=${slug}`).length, 1);
  assert.equal((await scoped`select key from publication_receipts where key=${key}`).length, 1);
  await assert.rejects(scoped.begin((tx) => publishPerk(tx, {
    slug: "another-benefit", data, status: "active", reason: "Conflict", actor: "reviewer", idempotencyKey: key,
  })), /幂等键/);
  const rolledBack = `rollback:${randomUUID()}`;
  await assert.rejects(scoped.begin(async (tx) => {
    const [latest] = await tx<Perk[]>`select * from perks where slug=${slug} for update`;
    await publishPerk(tx, { slug, data, status: "active", reason: "Must roll back", actor: "reviewer", existing: latest, idempotencyKey: rolledBack });
    throw Error("fixture rollback");
  }), /fixture rollback/);
  assert.equal((await scoped`select key from publication_receipts where key=${rolledBack}`).length, 0);
  assert.equal((await scoped`select version from perk_versions where slug=${slug}`).length, 4);
  console.log("PASS version history: create, expire, recovery, actor, reason, evidence, append-only guard");
  console.log("PASS publication idempotency: concurrent replay reuses version and notice, key conflict rejected, receipts roll back atomically");
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
