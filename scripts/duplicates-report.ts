import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const [{ listPerks }, { sql }, { normalizeText, normalizeUrl }] = await Promise.all([
  import("../src/lib/catalog"), import("../src/lib/db"), import("../src/lib/model"),
]);

const grams = (value: string) => {
  const text = `  ${normalizeText(value)}  `;
  const chars = Array.from(text);
  return new Set(Array.from({ length: Math.max(0, chars.length - 2) }, (_, index) => chars.slice(index, index + 3).join("")));
};
const similarity = (left: string, right: string) => {
  const a = grams(left);
  const b = grams(right);
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const gram of a) if (b.has(gram)) common++;
  return (2 * common) / (a.size + b.size);
};

try {
  const perks = await listPerks({ status: "all" });
  const matches = new Map<string, { left: string; right: string; basis: string; score: number }>();
  const byUrl = new Map<string, typeof perks>();
  for (const perk of perks) {
    const url = normalizeUrl(perk.data.officialUrl);
    byUrl.set(url, [...(byUrl.get(url) ?? []), perk]);
  }
  for (const group of byUrl.values()) {
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const [left, right] = [group[i]!, group[j]!].sort((a, b) => a.slug.localeCompare(b.slug));
      matches.set(`${left.slug}:${right.slug}`, { left: left.slug, right: right.slug, basis: "规范化官方 URL 完全相同", score: 1 });
    }
  }
  for (let i = 0; i < perks.length; i++) for (let j = i + 1; j < perks.length; j++) {
    const left = perks[i]!;
    const right = perks[j]!;
    const titleScore = similarity(left.data.title, right.data.title);
    const vendorScore = similarity(left.data.vendor, right.data.vendor);
    if (titleScore < 0.58 || vendorScore < 0.45) continue;
    const [first, second] = [left, right].sort((a, b) => a.slug.localeCompare(b.slug));
    const key = `${first.slug}:${second.slug}`;
    if (matches.has(key)) continue;
    matches.set(key, { left: first.slug, right: second.slug,
      basis: `标题相似 ${(titleScore * 100).toFixed(0)}%；厂商相似 ${(vendorScore * 100).toFixed(0)}%`,
      score: Number((titleScore * 0.75 + vendorScore * 0.25).toFixed(3)) });
  }

  const items = [...matches.values()].sort((a, b) => b.score - a.score || a.left.localeCompare(b.left));
  const details = items.map((match) => ({ ...match,
    leftTitle: perks.find((perk) => perk.slug === match.left)?.data.title,
    rightTitle: perks.find((perk) => perk.slug === match.right)?.data.title,
  }));
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ generatedAt: new Date().toISOString(), candidatePairs: details.length, items: details }, null, 2));
  } else {
    console.log([
      "# 福利目录重复项审查建议", "", `生成时间：${new Date().toISOString()}`,
      `候选配对：${details.length}（仅建议人工核查，不会自动合并）`, "",
      "| 条目 A | 条目 B | 比较依据 |", "| --- | --- | --- |",
      ...details.map((item) => `| ${item.leftTitle} (${item.left}) | ${item.rightTitle} (${item.right}) | ${item.basis.replaceAll("|", "\\|")} |`),
      "",
    ].join("\n"));
  }
} finally {
  await sql.end();
}
