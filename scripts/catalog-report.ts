import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const [{ listPerks }, { sql }, { audiences, kinds }] = await Promise.all([
  import("../src/lib/catalog"), import("../src/lib/db"), import("../src/lib/model"),
]);

type Perk = Awaited<ReturnType<typeof listPerks>>[number];
const now = Date.now();
const day = 86_400_000;

try {
  const perks = await listPerks({ status: "all" });
  const group = (keys: readonly string[], label: (key: string) => string, values: (perk: Perk) => string[]) =>
    Object.fromEntries(keys.map((key) => [label(key), perks.filter((perk) => values(perk).includes(key)).length]));
  const missingVerification = perks.filter((perk) => !perk.verified_at);
  const dueSoon = perks.filter((perk) => {
    const deadline = perk.data.deadline ?? perk.data.endsAt;
    const remaining = deadline ? Date.parse(deadline) - now : Infinity;
    return remaining >= 0 && remaining <= 7 * day;
  });
  const stale = perks.filter((perk) => !perk.verified_at || now - perk.verified_at.getTime() > 30 * day);
  const evidenceGaps = perks.filter((perk) => ["value", "eligibility", "deadline", "opensAt", "startsAt", "endsAt"]
    .some((field) => perk.data[field as keyof typeof perk.data] != null
      && !perk.data.evidence.some((item) => item.field === field && item.snapshot)));
  const report = {
    generatedAt: new Date().toISOString(),
    total: perks.length,
    coverage: {
      byKind: group(kinds, (key) => key, (perk) => [perk.data.kind]),
      byAudience: group(audiences, (key) => key, (perk) => perk.data.audiences),
      byRegion: group(["global", "cn", "limited", "unknown"], (key) => key, (perk) => [perk.data.region]),
    },
    dataQuality: {
      unverified: missingVerification.map((perk) => ({ slug: perk.slug, title: perk.data.title })),
      dueWithinSevenDays: dueSoon.map((perk) => ({ slug: perk.slug, title: perk.data.title,
        deadline: perk.data.deadline ?? perk.data.endsAt })),
      staleVerificationOverThirtyDays: stale.map((perk) => ({ slug: perk.slug, title: perk.data.title,
        verifiedAt: perk.verified_at?.toISOString() ?? null })),
      keyFieldsMissingSnapshotEvidence: evidenceGaps.map((perk) => ({ slug: perk.slug, title: perk.data.title })),
    },
  };

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const table = (title: string, rows: Record<string, number>) => [
      `### ${title}`, "", "| 项目 | 条目数 |", "| --- | ---: |",
      ...Object.entries(rows).map(([key, count]) => `| ${key} | ${count} |`), "",
    ].join("\n");
    const lines = [
      "# 福利目录覆盖率与过期数据报告", "", `生成时间：${report.generatedAt}`, `目录条目：${report.total}`, "",
      table("按福利类型", report.coverage.byKind),
      table("按目标人群", report.coverage.byAudience),
      table("按地区", report.coverage.byRegion),
      "## 需要关注的条目", "",
      `- 未核验：${missingVerification.length} 条`,
      `- 7 天内截止：${dueSoon.length} 条`,
      `- 超过 30 天未核验：${stale.length} 条`, "",
      `- 关键字段缺少快照证据：${evidenceGaps.length} 条`, "",
    ];
    console.log(lines.join("\n"));
  }
} finally {
  await sql.end();
}
