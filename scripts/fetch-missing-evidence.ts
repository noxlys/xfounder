import { createHash } from "node:crypto";
import nextEnv from "@next/env";
import { crawl, readPage } from "./crawl";
import { includesQuote, verificationEvidenceMissing, type Perk } from "../src/lib/model";

nextEnv.loadEnvConfig(process.cwd());
const { sql } = await import("../src/lib/db");
try {
  const perks = await sql<Perk[]>`select * from perks order by slug`;
  const missing = perks.filter((perk) => verificationEvidenceMissing(perk.data).length);
  const snapshots = await sql<{ url: string; body: string }[]>`select url,body from snapshots`;
  const urls = [...new Set(missing.flatMap((perk) => perk.data.evidence.filter((item) => !item.snapshot)
    .filter((item) => !snapshots.some((snapshot) =>
      new URL(snapshot.url).hostname.toLowerCase().replace(/^www\./, "")
        === new URL(item.url).hostname.toLowerCase().replace(/^www\./, "")
      && includesQuote(snapshot.body, item.quote)))
    .map((item) => item.url)))];
  let cursor = 0;
  const results: Array<{ url: string; snapshot?: number; outcome: string }> = [];
  const work = async () => {
    while (cursor < urls.length) {
      const url = urls[cursor++]!;
      try {
        const page = await crawl(url);
        const body = readPage(page.body).text;
        if (body.length < 30) throw Error("insufficient-body");
        const hash = createHash("sha256").update(body).digest("hex");
        const [snapshot] = await sql<{ id: number }[]>`insert into snapshots(url,hash,body) values (${page.url},${hash},${body})
          on conflict(url,hash) do update set url=excluded.url returning id`;
        results.push({ url, snapshot: snapshot.id, outcome: "captured" });
      } catch (error) {
        results.push({ url, outcome: error instanceof Error ? error.message : "fetch-failed" });
      }
    }
  };
  await Promise.all([work(), work(), work()]);
  console.log(JSON.stringify(results, null, 2));
} finally { await sql.end(); }
