import { readFile } from "node:fs/promises";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const [{ listPerks }, { sql }] = await Promise.all([
  import("../src/lib/catalog"), import("../src/lib/db"),
]);

type Fixture = { name: string; query: string; expectedSlugs: string[]; expectEmpty?: boolean };
try {
  const fixtures = JSON.parse(await readFile("data/search-regressions.json", "utf8")) as Fixture[];
  let failures = 0;
  for (const fixture of fixtures) {
    const results = await listPerks({ q: fixture.query });
    const slugs = results.map((perk) => perk.slug);
    const missing = fixture.expectedSlugs.filter((slug) => !slugs.includes(slug));
    const unexpected = fixture.expectEmpty ? slugs.length > 0 : false;
    const passed = missing.length === 0 && !unexpected;
    if (!passed) failures++;
    console.log(`${passed ? "PASS" : "FAIL"} ${fixture.name}: ${fixture.query}`
      + (missing.length ? ` · 缺少 ${missing.join(", ")}` : "")
      + (unexpected ? ` · 意外返回 ${slugs.join(", ")}` : ""));
  }
  if (failures) process.exitCode = 1;
  console.log(`${fixtures.length - failures}/${fixtures.length} 条搜索回归通过`);
} finally {
  await sql.end();
}
