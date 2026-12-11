import assert from "node:assert/strict";
import { linkSnapshotEvidence, verifiedEvidence } from "../src/lib/evidence-linking";
import type { Perk, PerkData } from "../src/lib/model";
import { createHash } from "node:crypto";
import { snapshotArchiveSchema } from "../src/lib/snapshot-archive";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import postgres from "postgres";
import { restoreSnapshotArchive } from "../src/lib/snapshot-archive";
import { verificationEvidenceMissing } from "../src/lib/model";
import { catalogQuality } from "../src/lib/catalog-quality";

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
  assert.ok(quality.gaps.every((gap) => gap.missingFields || gap.missingEvidence || gap.missingHumanReview || gap.stale));
  console.log(`PASS archive restoration: checksums, duplicate import, remapped IDs, ${completed}/${seeds.length} evidence-complete seeds, ${humanReviewed} explicitly human-reviewed seeds, publication guard, PRD coverage targets, and quality gaps`);
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
