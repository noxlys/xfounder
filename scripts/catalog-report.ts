import nextEnv from "@next/env";
import { verificationEvidenceMissing } from "../src/lib/model";
import { catalogQuality } from "../src/lib/catalog-quality";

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
  const evidenceGaps = perks.map((perk) => ({ perk,
    fields: verificationEvidenceMissing(perk.data) })).filter(({ fields }) => fields.length);
  const acceptance = catalogQuality(perks, now);
  const report = {
    generatedAt: new Date().toISOString(),
    total: perks.length,
    acceptance,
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
      keyFieldsMissingSnapshotEvidence: evidenceGaps.map(({ perk, fields }) => ({ slug: perk.slug, title: perk.data.title, fields })),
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
      `300 条验收：${acceptance.ready ? "达到数据检查要求（仍需人工确认审核记录）" : "未达到"}`,
      `字段、证据及有效人工审核记录均完整：${acceptance.verified} / ${acceptance.target}；尚缺 ${acceptance.remaining} 条。`,
      `字段与证据齐全、等待人工复核：${acceptance.readyForReview} 条。`, "",
      "分组可重叠，不得将各组数量相加作为独立福利总数。人工审核记录来自数据库，自动检查不能证明人工实际完成审核。", "",
      "| PRD 分组 | 目标 | 已收录 | 完整且已审核 | 尚缺 |", "| --- | ---: | ---: | ---: | ---: |",
      ...acceptance.coverage.map((group) => `| ${group.label} | ${group.target} | ${group.total} | ${group.verified} | ${group.remaining} |`), "",
      table("按福利类型", report.coverage.byKind),
      table("按目标人群", report.coverage.byAudience),
      table("按地区", report.coverage.byRegion),
      "## 需要关注的条目", "",
      `- 未核验：${missingVerification.length} 条`,
      `- 7 天内截止：${dueSoon.length} 条`,
      `- 超过 30 天未核验：${stale.length} 条`, "",
      `- 官方来源或关键字段缺少快照证据：${evidenceGaps.length} 条`, "",
      ...evidenceGaps.map(({ perk, fields }) => `  - ${perk.data.title} (${perk.slug}): ${fields.join(", ")}`), "",
      "## 验收缺口", "",
      ...acceptance.gaps.map((gap) => `- ${gap.title} (${gap.slug}): ${[
        gap.missingFields.length ? `字段缺失 ${gap.missingFields.join(", ")}` : "",
        gap.missingEvidence.length ? `快照缺失 ${gap.missingEvidence.join(", ")}` : "",
        gap.missingHumanReview ? "无人工审核记录" : "", gap.stale ? "人工核验时间不在近 30 天内" : "",
      ].filter(Boolean).join("；")}`), "",
    ];
    console.log(lines.join("\n"));
  }
  if (process.argv.includes("--enforce") && !acceptance.ready) process.exitCode = 1;
} finally {
  await sql.end();
}
