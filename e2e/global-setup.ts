import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import postgres from "postgres";
import { seedData, seeds } from "../data/seed";

export default async function globalSetup() {
  nextEnv.loadEnvConfig(process.cwd());
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("E2E database must be local");
  const schema = process.env.XFOUNDER_E2E_SCHEMA ?? `xfounder_e2e_${randomUUID().replaceAll("-", "")}`;
  if (!/^xfounder_e2e_[a-f0-9]{32}$/.test(schema)) throw Error("Invalid isolated E2E schema name");
  const admin = postgres(url, { onnotice: () => {} });
  await admin.unsafe(`create schema ${schema}`);
  await admin.end();

  const sql = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
  (globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = sql;
  await sql.unsafe(await readFile("data/schema.sql", "utf8"));
  const seed = seeds[0]!;
  const data = seedData(seed);
  const fixtureUrl = "https://fixtures.invalid/benefits/e2e-fixture";
  data.title = "Isolated E2E fixture benefit";
  data.vendor = "Fixture vendor";
  data.githubRequirements = { minAccountAgeDays: 30, minPublicRepos: 10, minFollowers: 3 };
  data.officialUrl = fixtureUrl;
  data.applyUrl = fixtureUrl;
  const body = Object.values(seed.quotes).join("\n");
  const [snapshot] = await sql<{ id: number }[]>`insert into snapshots (url,hash,body)
    values (${fixtureUrl},'e2e-fixture',${body}) returning id`;
  data.evidence = data.evidence.map((evidence) => ({ ...evidence, url: fixtureUrl, snapshot: snapshot.id }));
  const translationHash = createHash("sha256").update(JSON.stringify({ title: data.title, summary: data.summary,
    eligibility: data.eligibility ?? null, steps: data.steps })).digest("hex");
  const candidateUrl = "https://fixtures.invalid/benefits/e2e-review-candidate";
  const candidateData = { ...data, officialUrl: candidateUrl, applyUrl: candidateUrl,
    evidence: data.evidence.map((evidence) => ({ ...evidence, url: candidateUrl })) };
  const [candidateSnapshot] = await sql<{ id: number }[]>`insert into snapshots (url,hash,body)
    values (${candidateUrl},'e2e-candidate',${body}) returning id`;
  candidateData.evidence = candidateData.evidence.map((evidence) => ({ ...evidence, snapshot: candidateSnapshot.id }));
  await sql.begin(async (tx) => {
    const { publishPerk } = await import("../src/lib/catalog");
    await publishPerk(tx, { slug: "e2e-fixture-benefit", data, status: "active", reason: "E2E fixture", actor: "reviewer", verifiedAt: new Date() });
    await tx`insert into perk_translations(slug,locale,title,summary,eligibility,steps,source_hash,state,reviewed_by)
      values ('e2e-fixture-benefit','en','Translated E2E fixture benefit','A benefit used to verify the English content workflow.',
        'Translated fixture eligibility',${tx.json(["Open the translated fixture guide."])},${translationHash},'machine',null)`;
    const fallbackUrl = "https://fixtures.invalid/benefits/e2e-translation-fallback";
    const [fallbackSnapshot] = await tx<{ id: number }[]>`insert into snapshots (url,hash,body)
      values (${fallbackUrl},'e2e-translation-fallback',${body}) returning id`;
    const fallbackData = { ...data, title: "中文原文回退测试", officialUrl: fallbackUrl, applyUrl: fallbackUrl,
      evidence: data.evidence.map((evidence) => ({ ...evidence, url: fallbackUrl, snapshot: fallbackSnapshot.id })) };
    await publishPerk(tx, { slug: "e2e-translation-fallback", data: fallbackData, status: "active", reason: "E2E translation fallback", actor: "reviewer", verifiedAt: new Date() });
    const unverifiedUrl = "https://fixtures.invalid/benefits/e2e-unverified";
    const unverified = { ...data, title: "Unverified evidence fixture", officialUrl: unverifiedUrl, applyUrl: unverifiedUrl,
      evidence: data.evidence.map(({ snapshot: _snapshot, ...evidence }) => ({ ...evidence, url: unverifiedUrl })) };
    await publishPerk(tx, { slug: "e2e-unverified", data: unverified, status: "active", reason: "E2E missing evidence", actor: "seed" });
    await tx`update perks set verified_at=now(),verified_by='human' where slug='e2e-unverified'`;
    const reviewUrl = "https://fixtures.invalid/benefits/e2e-review-ready";
    const [reviewSnapshot] = await tx`insert into snapshots (url,hash,body)
      values (${reviewUrl},'e2e-review-ready',${body}) returning id`;
    await publishPerk(tx, { slug: "e2e-review-ready", status: "active", reason: "Pending human review", actor: "seed",
      data: { ...data, title: "Review ready fixture", officialUrl: reviewUrl, applyUrl: reviewUrl,
        evidence: data.evidence.map((item) => ({ ...item, url: reviewUrl, snapshot: reviewSnapshot.id })) } });
    const upgradeUrl = "https://fixtures.invalid/benefits/e2e-seed-upgrade";
    const [upgrade] = await tx`insert into snapshots (url,hash,body)
      values (${upgradeUrl},'e2e-seed-upgrade',${body}) returning id`;
    const evidence = data.evidence.map((item) => ({ ...item, url: upgradeUrl, snapshot: upgrade.id }));
    await publishPerk(tx, { slug: "e2e-seed-upgrade", status: "active", reason: "Legacy seed", actor: "seed",
      data: { ...data, title: "Seed upgrade fixture", officialUrl: upgradeUrl, applyUrl: upgradeUrl, eligibility: null,
        evidence: evidence.filter((item) => item.field !== "eligibility")
          .map((item) => item.field === "official" ? { ...item, snapshot: undefined } : item) } });
    await tx`insert into proposals (slug,key,reason,patch,base_version,snapshot_id)
      values ('e2e-seed-upgrade','seed-fields:1','依据官方快照补充资格或权益',
        ${tx.json({ eligibility: data.eligibility, evidence })},1,${upgrade.id})`;
    await tx`insert into perk_translations(slug,locale,title,summary,eligibility,steps,source_hash,state,reviewed_by)
      values ('e2e-translation-fallback','en','Stale translation','Stale translated summary',null,'[]',${"0".repeat(64)},'machine',null)`;
    await tx`insert into proposals (slug,key,reason,patch,confidence,base_version,snapshot_id)
      values ('e2e-fixture-benefit','e2e-field-proposal','Official page changed',
        ${tx.json({ value: "Isolated proposal value", vendor: "Updated fixture vendor",
          evidence: [{ field: "value", quote: seed.quotes.value, url: fixtureUrl, snapshot: snapshot.id }] })},0.8,1,${snapshot.id})`;
    const localUrl = "https://fixtures.invalid/benefits/localized";
    await publishPerk(tx, { slug: "中文福利", status: "active", actor: "seed", reason: "Unicode route",
      data: { ...data, title: "中文福利", vendor: "示例云", officialUrl: localUrl, applyUrl: localUrl,
        evidence: data.evidence.map(({ snapshot: _snapshot, ...item }) => ({ ...item, url: localUrl })) } });
    await tx`insert into perk_collections (slug,title,description,items,published) values
      ('fixture-picks','Fixture picks','Two published benefits',array['e2e-review-ready','missing-item','e2e-translation-fallback'],true),
      ('中文合集','中文合集','中文专题',array['中文福利'],true),
      ('unpublished-picks','Draft picks','Not for display',array['e2e-review-ready'],false)`;
    await tx`insert into signals (slug,identity,kind,reason,weight) values
      ('e2e-fixture-benefit','fixture-reporter-a','broken','terms',1),
      ('e2e-fixture-benefit','fixture-reporter-b','changed','link',0.3)`;
    await tx`insert into candidates (item_key,url,title,state,snapshot_id,extracted,confidence)
      values ('e2e-review-candidate',${candidateUrl},'E2E publish candidate','pending',${candidateSnapshot.id},${tx.json(candidateData)},1)`;
  });
  await sql`insert into frontend_errors (request_id,app_version,category,fingerprint)
    values ('123e4567-e89b-12d3-a456-426614174000','fixture-build','TypeError',repeat('a',64))`;
  await sql`insert into github_profiles (identity,login,account_created_at,public_repos,followers,public_gists,fetched_at,checked_at)
    values ('github:bookmark-user-a','fixture-github-a',now()-interval '100 days',20,5,0,now(),now())`;
  await sql.end();
  return async () => {
    const cleanup = postgres(url, { onnotice: () => {} });
    await cleanup.unsafe(`drop schema if exists ${schema} cascade`);
    await cleanup.end();
  };
}
