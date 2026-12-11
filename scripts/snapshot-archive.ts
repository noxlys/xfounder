import { readFile, writeFile } from "node:fs/promises";
import nextEnv from "@next/env";
import { restoreSnapshotArchive, snapshotArchiveSchema } from "../src/lib/snapshot-archive";

nextEnv.loadEnvConfig(process.cwd());
const { sql } = await import("../src/lib/db");
const path = "data/official-snapshots.json";
try {
  if (process.argv.includes("--export")) {
    const snapshots = await sql<{ url: string; hash: string; body: string; capturedAt: string }[]>`
      select s.url,s.hash,s.body,s.created_at as "capturedAt" from snapshots s
      where exists(select 1 from perks p cross join lateral jsonb_array_elements(p.data->'evidence') e
        where e->>'snapshot'=s.id::text) order by s.url,s.created_at,s.hash`;
    const archive = snapshotArchiveSchema.parse({ format: 1, snapshots: snapshots.map((snapshot) => ({ ...snapshot,
      capturedAt: new Date(snapshot.capturedAt).toISOString() })) });
    await writeFile(path, `${JSON.stringify(archive, null, 2)}\n`);
    console.log(`Archived ${archive.snapshots.length} official snapshots to ${path}.`);
  } else {
    const archive = JSON.parse(await readFile(path, "utf8"));
    const count = await sql.begin((tx) => restoreSnapshotArchive(tx, archive));
    console.log(`Restored ${count} checksum-validated snapshots; run catalog:evidence:link to associate existing quotes.`);
  }
} finally { await sql.end(); }
