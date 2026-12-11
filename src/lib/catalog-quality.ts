import { day, eventKind, verificationEvidenceMissing, type Perk } from "./model";

// PRD cold-start targets overlap (for example, a free AI API belongs to two groups).
// The unique catalog target is checked separately; group counts must never be added.
export const catalogTarget = 300;
export const coverageTargets = [
  { key: "oss", label: "开源维护者", target: 40, matches: (perk: Perk) => perk.data.audiences.includes("oss_maintainer") },
  { key: "student", label: "学生", target: 30, matches: (perk: Perk) => perk.data.audiences.includes("student") },
  { key: "startup", label: "创业 Credits", target: 40, matches: (perk: Perk) => perk.data.audiences.includes("startup") && perk.data.tags.includes("credits") },
  { key: "ai_api", label: "AI API", target: 80, matches: (perk: Perk) => perk.data.tags.includes("ai-api") },
  { key: "free_tier", label: "免费档", target: 80, matches: (perk: Perk) => perk.data.kind === "free_tier" },
  { key: "events", label: "活动", target: 30, matches: (perk: Perk) => eventKind(perk.data.kind) },
] as const;

export function catalogQuality(perks: Perk[], now = Date.now()) {
  const unique = [...new Map(perks.filter((perk) => perk.status !== "archived").map((perk) => [perk.slug, perk])).values()];
  const fieldsMissing = (perk: Perk) => [
    ...(!perk.data.officialUrl ? ["officialUrl"] : []),
    ...(!perk.data.eligibility?.trim() ? ["eligibility"] : []),
    ...(!perk.data.value?.trim() && perk.data.valueUsd == null ? ["value"] : []),
  ];
  const gaps = unique.map((perk) => ({ slug: perk.slug, title: perk.data.title,
    missingFields: fieldsMissing(perk), missingEvidence: verificationEvidenceMissing(perk.data),
    missingHumanReview: !perk.verified_at || perk.verified_by !== "human",
    stale: !perk.verified_at || now - perk.verified_at.getTime() > 30 * day,
  }));
  const eligibleSlugs = new Set(gaps.filter((gap) => !gap.missingFields.length && !gap.missingEvidence.length
    && !gap.missingHumanReview && !gap.stale).map((gap) => gap.slug));
  const coverage = coverageTargets.map(({ key, label, target, matches }) => {
    const matched = unique.filter(matches);
    const verified = matched.filter((perk) => eligibleSlugs.has(perk.slug)).length;
    return { key, label, target, total: matched.length, verified, remaining: Math.max(0, target - verified) };
  });
  const verified = eligibleSlugs.size;
  return {
    target: catalogTarget, total: unique.length, verified, remaining: Math.max(0, catalogTarget - verified),
    coverage, ready: verified >= catalogTarget && coverage.every((group) => group.remaining === 0),
    // Stored human-review metadata is necessary but cannot prove a review actually happened.
    gaps: gaps.filter((gap) => gap.missingFields.length || gap.missingEvidence.length || gap.missingHumanReview || gap.stale),
  };
}
