import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { linkSnapshotEvidence, verifiedEvidence } from "../src/lib/evidence-linking";
import type { Perk, PerkData } from "../src/lib/model";
import { createHash } from "node:crypto";
import { snapshotArchiveSchema } from "../src/lib/snapshot-archive";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import postgres from "postgres";
import { restoreSnapshotArchive } from "../src/lib/snapshot-archive";
import { day, verificationEvidenceMissing } from "../src/lib/model";
import { catalogQuality } from "../src/lib/catalog-quality";
import { confirmCatalogReview, reviewFingerprint } from "../src/lib/catalog-review";

const data = {
  title: "Fixture", vendor: "Example", kind: "free_tier", summary: "Fixture benefit", value: "10 credits",
  audiences: ["everyone"], region: "global", officialUrl: "https://example.com/pricing", applyUrl: "https://example.com/apply",
  steps: [], tags: [], aliases: [], evidence: [
    { field: "official", quote: "Example pricing", url: "https://www.example.com/pricing" },
    { field: "value", quote: "10 credits", url: "https://www.example.com/pricing" },
  ],
} as PerkData;
const snapshots = [
  { id: 1, url: "https://example.com/pricing/", body: "Example pricing. 10 credits available." },
  { id: 2, url: "https://unrelated.test/pricing", body: "Example pricing. 10 credits available." },
];
const result = linkSnapshotEvidence(data, snapshots);
assert.equal(result.linkedFields, 2);
assert.deepEqual(result.data.evidence.map((item) => item.snapshot), [1, 1]);
assert.deepEqual(result.data.evidence.map((item) => item.url), ["https://example.com/pricing/", "https://example.com/pricing/"]);
const repeated = linkSnapshotEvidence(result.data, snapshots);
assert.equal(repeated.linkedFields, 0);
assert.strictEqual(repeated.data, result.data);
assert.equal(linkSnapshotEvidence(data, [snapshots[1]!]).linkedFields, 0);
const perk = { data: result.data, verified_at: new Date(), verified_by: "human" } as Perk;
assert.equal(verifiedEvidence(perk, snapshots).verified_at, perk.verified_at);
assert.equal(verifiedEvidence(perk, []).verified_at, null);
assert.equal(verifiedEvidence(perk, [{ ...snapshots[0]!, body: "Unrelated content" }]).verified_at, null);
assert.equal(verifiedEvidence({ ...perk, data }, snapshots).verified_at, null);
assert.equal(verifiedEvidence(perk, [{ ...snapshots[0]!, url: "https://unrelated.test/pricing" }]).verified_at, null);
const archived = { url: snapshots[0]!.url, body: snapshots[0]!.body,
  hash: createHash("sha256").update(snapshots[0]!.body).digest("hex"), capturedAt: "2026-12-09T00:00:00.000Z" };
assert.ok(snapshotArchiveSchema.safeParse({ format: 1, snapshots: [archived] }).success);
assert.equal(snapshotArchiveSchema.safeParse({ format: 1, snapshots: [{ ...archived, body: "Tampered body" }] }).success, false);
console.log("PASS evidence linking: exact source quotes, canonical redirects, host isolation, and idempotency");

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
const schema = `xfounder_evidence_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;
try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const archive = snapshotArchiveSchema.parse(JSON.parse(await readFile("data/official-snapshots.json", "utf8")));
  await scoped`insert into snapshots(url,hash,body) values ('https://fixtures.invalid/offset','isolated-fixture','Offset snapshot IDs')`;
  await scoped.begin((tx) => restoreSnapshotArchive(tx, archive));
  const before = (await scoped`select count(*)::int as count from snapshots`)[0]!.count;
  await scoped.begin((tx) => restoreSnapshotArchive(tx, archive));
  assert.equal((await scoped`select count(*)::int as count from snapshots`)[0]!.count, before);
  const { seeds, seedData } = await import("../data/seed");
  const { publishPerk, getPerk } = await import("../src/lib/catalog");
  const restored = await scoped<{ id: number; url: string; body: string }[]>`select id,url,body from snapshots order by created_at desc,id desc`;
  let completed = 0;
  let humanReviewed = 0;
  for (const seed of seeds) {
    const linked = linkSnapshotEvidence(seedData(seed), restored);
    const verified = !verificationEvidenceMissing(linked.data).length;
    const reviewed = verified && Boolean(seed.reviewedAt);
    await scoped.begin((tx) => publishPerk(tx, { slug: seed.slug, data: linked.data,
      status: seed.status ?? "active", actor: "seed", reason: "Isolated archive restoration",
      ...(reviewed ? { verifiedAt: new Date(seed.reviewedAt!) } : {}) }));
    const saved = await getPerk(seed.slug);
    assert.equal(Boolean(saved?.verified_at), reviewed);
    if (verified) completed++;
    if (reviewed) humanReviewed++;
  }
  await assert.rejects(scoped.begin((tx) => publishPerk(tx, { slug: "reject-unproved", data,
    status: "active", actor: "reviewer", reason: "Missing evidence", verifiedAt: new Date() })), /evidence:missing/);
  const { attachEvidenceVerification } = await import("../src/lib/catalog");
  const quality = catalogQuality(await attachEvidenceVerification(await scoped<Perk[]>`select * from perks`));
  assert.equal(quality.total, seeds.length);
  assert.equal(quality.verified, humanReviewed);
  assert.equal(quality.ready, false);
  assert.equal(catalogQuality([...await scoped<Perk[]>`select * from perks`, ...await scoped<Perk[]>`select * from perks`]).total, seeds.length,
    "duplicate records must not inflate the unique 300-benefit target");
  assert.deepEqual(quality.coverage.find((group) => group.key === "free_tier"), {
    key: "free_tier", label: "免费档", target: 80,
    total: quality.coverage.find((group) => group.key === "free_tier")!.total,
    verified: quality.coverage.find((group) => group.key === "free_tier")!.verified,
    remaining: Math.max(0, 80 - quality.coverage.find((group) => group.key === "free_tier")!.verified),
  });
  assert.deepEqual(quality.coverage.find((group) => group.key === "student"), {
    key: "student", label: "学生", target: 30,
    total: quality.coverage.find((group) => group.key === "student")!.total,
    verified: quality.coverage.find((group) => group.key === "student")!.verified,
    remaining: Math.max(0, 30 - quality.coverage.find((group) => group.key === "student")!.verified),
  });
  assert.deepEqual(quality.coverage.find((group) => group.key === "oss"), {
    key: "oss", label: "开源维护者", target: 40,
    total: quality.coverage.find((group) => group.key === "oss")!.total,
    verified: quality.coverage.find((group) => group.key === "oss")!.verified,
    remaining: Math.max(0, 40 - quality.coverage.find((group) => group.key === "oss")!.verified),
  });
  assert.deepEqual(quality.coverage.find((group) => group.key === "events"), {
    key: "events", label: "活动", target: 30,
    total: quality.coverage.find((group) => group.key === "events")!.total,
    verified: quality.coverage.find((group) => group.key === "events")!.verified,
    remaining: Math.max(0, 30 - quality.coverage.find((group) => group.key === "events")!.verified),
  });
  assert.ok(quality.gaps.every((gap) => gap.missingFields.length || gap.missingEvidence.length || gap.missingHumanReview || gap.stale));
  assert.ok(completed >= 121 && quality.readyForReview + humanReviewed >= 113);
  console.log(`PASS archive restoration: checksums, duplicate import, remapped IDs, ${completed}/${seeds.length} evidence-complete seeds, ${humanReviewed} explicitly human-reviewed seeds, publication guard, PRD coverage targets, and quality gaps`);

  const read = async (slug: string) => (await attachEvidenceVerification(
    await scoped<Perk[]>`select * from perks where slug=${slug}`))[0]!;
  const confirm = (item: Perk) => scoped.begin((tx) => confirmCatalogReview(tx, item.slug, reviewFingerprint(item)));
  const ready = await read("supabase-free");
  assert.equal(await confirm({ ...ready, version: ready.version - 1 }), "review-stale");
  assert.equal(await confirm(await read("groqcloud-free")), "review-incomplete");
  assert.deepEqual((await Promise.all([confirm(ready), confirm(ready)])).sort(), ["review-saved", "review-stale"]);
  assert.equal((await scoped`select * from audit_log where action='evidence.confirm'`).length, 1);
  assert.equal((await scoped`select * from perk_versions where slug=${ready.slug}`).length, 1);
  assert.equal((await scoped`select * from search_outbox where slug=${ready.slug}`).length, 1);
  const checked = await read(ready.slug);
  const time = checked.human_reviewed_at!.getTime();
  for (const source of ["auto", "community"]) {
    await scoped`update perks set verified_by=${source},verified_at=now() where slug=${ready.slug}`;
    const refreshed = await read(ready.slug);
    assert.equal(catalogQuality([refreshed], time + 30 * day).verified, 1);
    assert.equal(catalogQuality([refreshed], time + 30 * day + 1).verified, 0);
    assert.equal(catalogQuality([refreshed], time - 1).verified, 0);
  }
  const changed = await read("cloudflare-workers-free");
  await scoped`update snapshots set body='unrelated text' where id=${changed.data.evidence[0]!.snapshot!}`;
  assert.equal(await confirm(changed), "review-stale");
  assert.equal(await confirm(await read(changed.slug)), "review-incomplete");
  console.log("PASS manual review: concurrent confirmation, stale version, changed snapshot, 30-day window, automatic and community checks");

  // Simulate an upgrade with missing seed fields and an existing review in progress.
  const pending = await read("vercel-hobby");
  await scoped`insert into proposals(slug,key,reason,base_version) values (${pending.slug},'pending','fixture',${pending.version})`;
  assert.equal(await confirm(pending), "review-pending");
  for (const actor of ["seed", "reviewer"]) {
    await scoped.begin((tx) => publishPerk(tx, { slug: `legacy-${actor}`, data: ready.data,
      status: "active", actor, reason: "Legacy attribution fixture" }));
    await scoped`update perks set verified_by='human',verified_at=now() where slug=${`legacy-${actor}`}`;
  }
  for (const slug of [pending.slug, "netlify-free"]) {
    const { data } = await read(slug);
    await scoped`update perks set data=${scoped.json({ ...data, eligibility: null,
      evidence: data.evidence.filter((item) => item.field !== "eligibility") })} where slug=${slug}`;
  }
  const isolated = new URL(url);
  isolated.searchParams.set("options", `-c search_path=${schema},public`);
  const setup = () => execFileSync(process.execPath, ["--import", "tsx", "scripts/setup.ts"], {
    env: { ...process.env, DATABASE_URL: isolated.toString() },
  });
  setup();
  setup();
  assert.equal((await read("legacy-seed")).verified_at, null);
  assert.equal((await read("legacy-seed")).human_reviewed_at, null);
  assert.ok((await read("legacy-reviewer")).human_reviewed_at);
  assert.equal((await scoped`select * from audit_log where action='evidence.legacy-seed'
    and object_id='legacy-seed' and summary->>'previousVerifiedAt' is not null`).length, 1);
  const upgrades = await scoped`select slug,patch from proposals where key like 'seed-fields:%'`;
  assert.equal(upgrades.length, 1);
  assert.equal(upgrades[0].slug, "netlify-free");
  const unchanged = await read(upgrades[0].slug);
  assert.equal(unchanged.data.eligibility, null);
  assert.ok(upgrades[0].patch.eligibility);
  assert.deepEqual(verificationEvidenceMissing({ ...unchanged.data, ...upgrades[0].patch }), []);
  assert.equal((await read(ready.slug)).human_reviewed_at?.getTime(), time);
  console.log(`PASS repeat setup: isolated seed proposals, pending decisions preserved, ${quality.readyForReview} seeds ready for review`);
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
