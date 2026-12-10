import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
// Never point this check at a hosted database. Each run owns only a new random schema.
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
const schema = `xfounder_test_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;
process.env.ANTHROPIC_API_KEY = "";
process.env.RESEND_API_KEY = "";

try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const { discover } = await import("./jobs");
  const [source] = await scoped<(import("../src/lib/workflow").Source)[]>`insert into sources
    (id,name,type,url,trust,interval_minutes,lease_token) values
    ('fixture','Fixture source','rss','https://example.com/feed',3,60,gen_random_uuid()) returning *`;
  const feed = (entries: string) => `<rss version="2.0"><channel>${entries}</channel></rss>`;
  const item = `<item><title>Free fixture benefit</title><link>https://example.com/benefit</link><description>Fixture only</description></item>`;
  const fetchPage = async () => ({ status: 200, location: null, type: "application/xml", url: source.url, body: feed(item) });
  const resetLease = async () => (await scoped<typeof source[]>`update sources set lease_token=gen_random_uuid() where id=${source.id} returning *`)[0];

  await discover(source, fetchPage);
  const [candidate] = await scoped`select * from candidates where source_id=${source.id}`;
  assert.ok(candidate);
  assert.equal((await scoped`select * from pipeline_metrics where stage='review_queue' and outcome='success'`)[0].item_count, 1);
  await discover(await resetLease(), fetchPage);
  assert.equal((await scoped`select count(*)::int as count from candidates`)[0].count, 1);
  assert.equal((await scoped`select count(*)::int as count from pipeline_metrics where stage='deduplicate' and outcome='skipped'`)[0].count, 1);
  await discover(await resetLease(), async () => ({ ...await fetchPage(), body: feed("") }));
  assert.equal((await scoped`select count(*)::int as count from pipeline_metrics where outcome='no_change'`)[0].count, 1);
  await assert.rejects(discover(await resetLease(), async () => { throw Error("credential=private-content"); }));
  await assert.rejects(discover(await resetLease(), async () => ({ ...await fetchPage(), body: "not an RSS document" })));
  for (const stage of ["fetch", "parse"]) {
    assert.equal((await scoped`select count(*)::int as count from pipeline_metrics where stage=${stage} and outcome='failure'`)[0].count, 1);
  }
  const metrics = await scoped`select * from pipeline_metrics`;
  assert.ok(metrics.every((row) => row.elapsed_ms >= 0));
  assert.ok(!JSON.stringify(metrics).includes("private-content"));
  // Same query shape used by the dashboard, including PostgreSQL date decoding.
  const trend = await scoped`select date_trunc('day',created_at)::date as day,stage,outcome,
    count(*)::int as attempts,sum(item_count)::int as throughput from pipeline_metrics group by 1,2,3`;
  assert.ok(trend.length > 0);
  assert.ok(trend[0].day instanceof Date);
  console.log("PASS pipeline: success, duplicate skip, no change, fetch failure, parse failure, privacy, trend aggregation");
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
