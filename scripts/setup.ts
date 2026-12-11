import type { PerkData } from "../src/lib/model";
import { readFile } from "node:fs/promises";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const { sql } = await import("../src/lib/db");
const { publishPerk, searchText } = await import("../src/lib/catalog");
const { seedData, seeds } = await import("../data/seed");
const { restoreSnapshotArchive } = await import("../src/lib/snapshot-archive");
const { linkSnapshotEvidence } = await import("../src/lib/evidence-linking");
const { verificationEvidenceMissing } = await import("../src/lib/model");

try {
  await sql.unsafe(await readFile("data/schema.sql", "utf8"));
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(892661)`;
    await restoreSnapshotArchive(tx, JSON.parse(await readFile("data/official-snapshots.json", "utf8")));
    const snapshots = await tx<{ id: number; url: string; body: string }[]>`select id,url,body from snapshots order by created_at desc,id desc`;
    for (const seed of seeds) {
      const data = linkSnapshotEvidence(seedData(seed), snapshots).data;
      const [exists] = await tx<{ data: PerkData }[]>`select data from perks where slug = ${seed.slug}`;
      if (!exists) {
        await publishPerk(tx, { slug: seed.slug, data, status: seed.status ?? "active",
          reason: seed.reason ?? "首次收录，已核对官方资料", actor: "seed",
          ...(verificationEvidenceMissing(data).length || !seed.reviewedAt ? {} : { verifiedAt: new Date(seed.reviewedAt) }) });
      } else {
        // 标签属于展示与检索元数据，随种子升级同步，不覆盖人工审核过的其他字段。
        const merged = linkSnapshotEvidence({ ...exists.data, tags: data.tags }, snapshots).data;
        await tx`update perks set data = ${tx.json(merged)}, search_text = ${searchText(merged)}
          where slug = ${seed.slug}`;
      }
      if (!seed.reviewedAt) {
        // Older setup versions stamped seed evidence as human reviewed. Clear that
        // metadata when the current published version was still authored by seed.
        await tx`update perks p set verified_at = null, verified_by = null
          where p.slug = ${seed.slug} and p.verified_by = 'human'
            and exists (select 1 from perk_versions v where v.slug = p.slug
              and v.version = p.version and v.actor = 'seed')`;
      }
    }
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
