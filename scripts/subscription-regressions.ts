import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import nextEnv from "@next/env";
import { XMLParser } from "fast-xml-parser";
import { day, type Perk } from "../src/lib/model";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
const schema = `xfounder_test_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;
const realNow = Date.now;

try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const { publishPerk, queryString, readFilters } = await import("../src/lib/catalog");
  const { seedData, seeds } = await import("../data/seed");
  const { applyTimeRules } = await import("./jobs");
  const { GET: rss } = await import("../src/app/rss/route");
  const now = realNow();
  Date.now = () => now;
  const cutoff = new Date(now + 2 * day).toISOString();
  const source = seeds[0]!;
  const base = seedData(source);
  base.title = "Fixture <student> & benefit";
  base.tags = ["student"];
  const body = `${Object.values(source.quotes).join("\n")}\n${cutoff}`;
  const [snapshot] = await scoped<{ id: number }[]>`insert into snapshots (url,hash,body)
    values (${source.url},${randomUUID()},${body}) returning id`;
  base.evidence = base.evidence.map((e) => ({ ...e, snapshot: snapshot.id }));
  const timed = { ...base, deadline: cutoff,
    evidence: [...base.evidence, { field: "deadline" as const, quote: cutoff, url: source.url, snapshot: snapshot.id }] };
  await scoped.begin(async (tx) => {
    for (const [slug, data, status] of [
      ["remind-active", timed, "active"], ["remind-expired", timed, "expired"],
      ["rss-hidden", { ...base, tags: ["other"], audiences: ["startup"] }, "active"],
      ["rss-archived", timed, "archived"],
    ] as const) await publishPerk(tx, { slug, data: { ...data, audiences: [...data.audiences], tags: [...data.tags] }, status, actor: "reviewer", reason: "Fixture" });
    await tx`insert into bookmarks (identity,slug,claimed,remind) values
      ('enabled','remind-active',false,true), ('disabled','remind-active',false,false),
      ('claimed','remind-active',true,true), ('expired','remind-expired',false,true)`;
  });
  await applyTimeRules();
  await applyTimeRules();
  let reminders = await scoped`select identity,event_key from notices where event_key like 'deadline:%' order by event_key`;
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].identity, "enabled");
  assert.equal(reminders[0].event_key, `deadline:${cutoff}:3`);
  Date.now = () => now + day + 1000;
  await applyTimeRules();
  await applyTimeRules();
  reminders = await scoped`select identity,event_key from notices where event_key like 'deadline:%' order by event_key`;
  assert.deepEqual(reminders.map((r) => r.event_key), [`deadline:${cutoff}:1`, `deadline:${cutoff}:3`]);
  assert.ok(reminders.every((r) => r.identity === "enabled"));

  const canonical = queryString(readFilters(new URLSearchParams("tag=student&aud=student&status=all&ignored=secret")));
  assert.equal(canonical, queryString(readFilters(new URLSearchParams("status=all&aud=student&tag=student"))));
  const response = await rss(new Request(`http://localhost/rss${canonical}`));
  assert.match(response.headers.get("content-type")!, /application\/rss\+xml/);
  const parsed = new XMLParser().parse(await response.text());
  const channel = parsed.rss.channel;
  assert.ok(channel.link.endsWith(`/perks${canonical}`));
  assert.equal(channel.item.length, 2);
  assert.deepEqual(channel.item.map((item: { category: string }) => item.category).sort(), ["ending_soon", "expired"]);
  assert.ok(channel.item.every((item: { title: string; link: string; pubDate: string }) =>
    item.title === base.title && /\/p\/remind-(?:active|expired)$/.test(item.link) && Number.isFinite(Date.parse(item.pubDate))));
  const [current] = await scoped<Perk[]>`select * from perks where slug='remind-active'`;
  assert.equal(Date.parse(channel.item.find((i: { link: string }) => i.link.endsWith("/remind-active")).pubDate),
    Math.floor(current.updated_at.getTime() / 1000) * 1000);

  Date.now = () => now + 3 * day;
  await applyTimeRules();
  assert.equal((await scoped`select id from notices where event_key like 'deadline:%'`).length, 2);
  console.log("PASS subscriptions: reminder preferences, claimed/expired exclusions, 3-day and 1-day deduplication; stable filtered RSS, XML, dates, links, status, archive exclusion");
} finally {
  Date.now = realNow;
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
