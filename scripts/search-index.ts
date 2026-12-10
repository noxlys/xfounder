import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const { sql } = await import("../src/lib/db");
const { meiliRequest, rebuildSearchIndex } = await import("../src/lib/search");
try {
  if (process.argv.includes("--rebuild")) {
    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(978316)`;
      const rows = await tx<import("../src/lib/model").Perk[]>`select * from perks order by slug`;
      await rebuildSearchIndex(rows);
      console.log(`Search index rebuilt with ${rows.filter((perk) => perk.status !== "archived").length} documents`);
    });
  } else {
    const rows = await sql<import("../src/lib/model").Perk[]>`select * from perks order by slug`;
    const actual = new Map<string, number>();
    const index = encodeURIComponent(process.env.MEILI_INDEX ?? "perks");
    let offset = 0;
    while (true) {
      const page = await meiliRequest(`/indexes/${index}/documents?limit=1000&offset=${offset}&fields=slug,version`);
      for (const item of page.results) actual.set(item.slug, item.version);
      offset += page.results.length;
      if (!page.results.length || offset >= page.total) break;
    }
    const expected = new Map(rows.filter((perk) => perk.status !== "archived").map((perk) => [perk.slug, perk.version]));
    const missing = [...expected].filter(([slug, version]) => actual.get(slug) !== version).map(([slug]) => slug);
    const extra = [...actual.keys()].filter((slug) => !expected.has(slug));
    console.log(JSON.stringify({ expected: expected.size, indexed: actual.size, missingOrOutdated: missing, extra }));
    if (missing.length || extra.length) process.exitCode = 1;
  }
} finally { await sql.end(); }
