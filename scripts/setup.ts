import type { Transaction } from "../src/lib/db";
import type { Perk, PerkData } from "../src/lib/model";
import { readFile } from "node:fs/promises";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const { sql } = await import("../src/lib/db");
const { publishPerk, searchText } = await import("../src/lib/catalog");
const { seedData, seeds } = await import("../data/seed");
const { restoreSnapshotArchive } = await import("../src/lib/snapshot-archive");
const { linkSnapshotEvidence } = await import("../src/lib/evidence-linking");
const { verificationEvidenceMissing } = await import("../src/lib/model");
const { propose } = await import("../src/lib/workflow");

// Never overwrite existing terms or supersede a pending decision during setup.
async function proposeSeedFields(tx: Transaction, perk: Perk, seed: PerkData) {
  const { slug, version, data } = perk;
  if (perk.status === "archived" || perk.human_reviewed_at || data.officialUrl !== seed.officialUrl) return;
  const fields = (["eligibility", "value"] as const).filter((field) =>
    !data[field] && seed[field] && (field !== "value" || data.valueUsd == null));
  const missing = verificationEvidenceMissing(data);
  const replace = new Set<string>(fields);
  for (const field of missing) {
    if (field === "official" || (data[field] === seed[field] && (field !== "value" || data.valueUsd === seed.valueUsd))) {
      replace.add(field);
    }
  }
  if (!replace.size || verificationEvidenceMissing(seed).length) return;
  const [editable] = await tx`select 1 from perk_versions where slug=${slug} and version=${version}
    and actor='seed' and not exists (select 1 from proposals where slug=${slug} and state='pending')`;
  if (!editable) return;

  const proofs = seed.evidence.filter((item) => replace.has(item.field));
  const patch = { ...Object.fromEntries(fields.map((field) => [field, seed[field]])),
    evidence: [...data.evidence.filter((item) => !replace.has(item.field)), ...proofs] };
  if (verificationEvidenceMissing({ ...data, ...patch }).length) return;
  await propose(tx, perk, `seed-fields:${version}`, fields.length ? "依据官方快照补充资格或权益" : "补充官方原文证据", {
    patch, snapshot: proofs[0]?.snapshot,
  });
}

try {
  await sql.unsafe(await readFile("data/schema.sql", "utf8"));
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(892661)`;
    await restoreSnapshotArchive(tx, JSON.parse(await readFile("data/official-snapshots.json", "utf8")));
    const snapshots = await tx<{ id: number; url: string; body: string }[]>`select id,url,body from snapshots order by created_at desc,id desc`;
    for (const seed of seeds) {
      const data = linkSnapshotEvidence(seedData(seed), snapshots).data;
      const [exists] = await tx<Perk[]>`select * from perks where slug = ${seed.slug} for update`;
      if (!exists) {
        await publishPerk(tx, { slug: seed.slug, data, status: seed.status ?? "active",
          reason: seed.reason ?? "首次收录官方资料", actor: "seed",
          ...(verificationEvidenceMissing(data).length || !seed.reviewedAt ? {} : { verifiedAt: new Date(seed.reviewedAt) }) });
      } else {
        // 标签属于展示与检索元数据，随种子升级同步，不覆盖人工审核过的其他字段。
        const merged = linkSnapshotEvidence({ ...exists.data, tags: data.tags }, snapshots).data;
        await tx`update perks set data = ${tx.json(merged)}, search_text = ${searchText(merged)}
          where slug = ${seed.slug}`;
        await proposeSeedFields(tx, { ...exists, data: merged }, data);
      }
    }
    // Older setup versions also stamped rows that no longer exist in the seed list.
    // Preserve the previous attribution in the audit log before correcting it.
    const explicitlyReviewed = seeds.filter((seed) => seed.reviewedAt).map((seed) => seed.slug);
    await tx`with legacy as (
      select p.slug, p.version, p.verified_at from perks p join perk_versions v using(slug,version)
      where p.verified_by='human' and p.human_reviewed_at is null and v.actor='seed'
        and not (p.slug=any(${tx.array(explicitlyReviewed)}::text[])) for update of p
    ), cleared as (
      update perks p set verified_at=null, verified_by=null from legacy l where p.slug=l.slug
      returning p.slug, l.version, l.verified_at
    )
    insert into audit_log(actor,action,object_type,object_id,summary)
      select 'system','evidence.legacy-seed','perk',slug,
        jsonb_build_object('version',version,'previousVerifiedAt',verified_at,'previousVerifiedBy','human') from cleared`;
    await tx`update perks set human_reviewed_at=verified_at
      where verified_by='human' and verified_at is not null and human_reviewed_at is null`;
    const officialSources = seeds.map((seed) => ({
      id: `official-${seed.slug}`, name: `${seed.title} 官方页面`, type: "html_watch",
      url: seed.url, vendor: seed.vendor, kind: seed.kind, trust: 5, minutes: 1440,
    }));
    const feeds: { id: string; name: string; type: string; url: string; vendor: string | null;
      kind: PerkData["kind"] | null; trust: number; minutes: number }[] = [
      { id: "free-for-dev", name: "free-for.dev 社区清单", type: "github_repo", url: "https://api.github.com/repos/ripienaar/free-for-dev/readme", vendor: null, kind: "free_tier", trust: 3, minutes: 360 },
      { id: "cloudflare-blog", name: "Cloudflare Blog", type: "rss", url: "https://blog.cloudflare.com/rss/", vendor: "Cloudflare", kind: null, trust: 4, minutes: 360 },
      { id: "nodejs-blog", name: "Node.js Blog", type: "rss", url: "https://nodejs.org/en/feed/blog.xml", vendor: "Node.js", kind: null, trust: 4, minutes: 360 },
      { id: "github-blog", name: "GitHub Blog", type: "rss", url: "https://github.blog/feed/", vendor: "GitHub", kind: null, trust: 4, minutes: 360 },
    ];
    for (const source of [...officialSources, ...feeds]) {
      await tx`insert into sources (id,name,type,url,vendor,kind,trust,interval_minutes)
        values (${source.id},${source.name},${source.type},${source.url},${source.vendor},${source.kind},${source.trust},${source.minutes})
        on conflict do nothing`;
    }
  });
  console.log(`Database ready. Seed catalog: ${seeds.length} entries.`);
} finally {
  await sql.end();
}
