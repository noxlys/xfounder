import { z } from "zod";

export const kinds = ["program", "free_tier", "promo", "hackathon", "meetup", "grant"] as const;
export const audiences = ["everyone", "oss_maintainer", "student", "startup"] as const;
export const statuses = ["active", "upcoming", "ending_soon", "suspect", "paused", "expired", "archived"] as const;
export const sourceTypes = ["html_watch", "rss", "ics", "github_repo"] as const;
export const day = 86_400_000;
export const dateValue = z.iso.datetime({ offset: true });
export const publicUrl = z.string().max(1500).url().refine((value) => {
  const url = URL.parse(value);
  return url !== null && url.protocol === "https:" && !url.username && !url.password && !url.port && url.hostname.includes(".");
}, "请输入公开的 HTTPS 链接");
const line = (max: number) => z.string().trim().min(1).max(max);

export const evidenceFields = ["official", "value", "eligibility", "deadline", "opensAt", "startsAt", "endsAt", "status"] as const;
export const evidenceSchema = z.object({
  field: z.enum(evidenceFields),
  quote: line(500),
  url: publicUrl,
  snapshot: z.number().int().positive().optional(),
});

export const perkSchema = z.object({
  title: line(150), vendor: line(100), kind: z.enum(kinds), summary: line(500),
  value: line(150).nullish(), valueUsd: z.number().nonnegative().max(10_000_000).nullish(),
  audiences: z.array(z.enum(audiences)).min(1).max(4),
  eligibility: line(500).nullish(), region: z.enum(["global", "cn", "limited", "unknown"]),
  card: z.boolean().nullish(), deadline: dateValue.nullish(), opensAt: dateValue.nullish(),
  startsAt: dateValue.nullish(), endsAt: dateValue.nullish(),
  city: line(80).nullish(), mode: z.enum(["online", "onsite", "hybrid"]).nullish(),
  officialUrl: publicUrl, applyUrl: publicUrl, steps: z.array(line(300)).max(10),
  tags: z.array(line(40)).max(16), aliases: z.array(line(50)).max(15).default([]),
  githubRequirements: z.object({
    minAccountAgeDays: z.number().int().min(0).max(36500).optional(),
    minPublicRepos: z.number().int().min(0).max(100000).optional(),
    minFollowers: z.number().int().min(0).max(10000000).optional(),
    minPublicGists: z.number().int().min(0).max(100000).optional(),
  }).strict().refine((rules) => Object.keys(rules).length > 0, "至少设置一个 GitHub 资格条件").optional(),
  evidence: z.array(evidenceSchema).min(1).max(20)
}).superRefine((data, ctx) => {
  const evidenceFor = { value: data.value ?? data.valueUsd, eligibility: data.eligibility, deadline: data.deadline,
    opensAt: data.opensAt, startsAt: data.startsAt, endsAt: data.endsAt };
  for (const [field, value] of Object.entries(evidenceFor)) {
    if (value != null && !data.evidence.some((e) => e.field === field)) {
      ctx.addIssue({ code: "custom", path: [field], message: "需要对应的原文证据" });
    }
  }
  if (!data.evidence.some((item) => item.field === "official")) {
    ctx.addIssue({ code: "custom", path: ["evidence"], message: "需要官方页面原文证据" });
  }
  if (eventKind(data.kind) && (!data.startsAt || !data.mode || (data.mode !== "online" && !data.city))) {
    ctx.addIssue({ code: "custom", path: ["startsAt"], message: "活动需要开始时间和形式，线下活动还需城市" });
  }
  const before = (a?: string | null, b?: string | null) => a && b && Date.parse(a) >= Date.parse(b);
  if (before(data.startsAt, data.endsAt) || before(data.opensAt, data.deadline) || before(data.deadline, data.endsAt)) {
    ctx.addIssue({ code: "custom", path: ["endsAt"], message: "活动与报名时间的先后顺序有误" });
  }
});

export type PerkData = z.infer<typeof perkSchema>;
export type Status = typeof statuses[number];
export type EnglishTranslation = {
  slug: string; title: string; summary: string; eligibility: string | null; steps: string[];
  source_hash: string; state: "machine" | "reviewed"; updated_at: Date; reviewed_by: string | null;
};
export type Perk = {
  slug: string; official_key: string; data: PerkData; status: Status; reason: string; version: number;
  created_at: Date; updated_at: Date; verified_at: Date | null; verified_by: string | null;
  human_reviewed_at: Date | null;
  confirms: number; reports: number; next_check_at: Date | null;
  fail_streak: number; last_failure_at: Date | null; stable_count: number;
  snapshot_id: number | null;
  translation?: EnglishTranslation;
};
export type Filters = Record<string, string | undefined>;
export const displayKinds = { program: "长期计划", free_tier: "免费档", promo: "限时福利", hackathon: "黑客松", meetup: "Meetup", grant: "开源资助" };
export const displayAudiences = { everyone: "所有开发者", oss_maintainer: "开源维护者", student: "学生", startup: "创业团队" };
export const displayStatuses = { active: "可领取", upcoming: "即将开始", ending_soon: "即将截止", suspect: "待确认", paused: "已暂停", expired: "已失效", archived: "已归档" };
export const eventKind = (kind: string) => kind === "hackathon" || kind === "meetup";
export const closedStatus = (status: Status) => status === "expired" || status === "archived";
export const availableStatus = (status: Status) => status === "active" || status === "ending_soon";

export function verificationEvidenceMissing(data: PerkData) {
  const required = [
    ["official", true],
    ["value", data.value != null || data.valueUsd != null],
    ["eligibility", data.eligibility != null],
    ["deadline", data.deadline != null],
    ["opensAt", data.opensAt != null],
    ["startsAt", data.startsAt != null],
    ["endsAt", data.endsAt != null],
  ] as const;
  return required.flatMap(([field, applies]) => applies && !data.evidence.some((item) => item.field === field && item.snapshot)
    ? [field] : []);
}

export function effectiveStatus(data: PerkData, stored: Status, now = Date.now()): Status {
  if (closedStatus(stored)) return stored;
  const cutoff = data.deadline ?? data.endsAt ?? (data.kind === "meetup" ? data.startsAt : null);
  if (cutoff && Date.parse(cutoff) <= now) return "expired";
  if (stored === "suspect" || stored === "paused") return stored;
  if (data.opensAt && Date.parse(data.opensAt) > now) return "upcoming";
  if (cutoff && Date.parse(cutoff) - now <= day * 7) return "ending_soon";
  return "active";
}

export function normalizeUrl(value: string) {
  const url = new URL(value.trim());
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^(fbclid|gclid|ref_src)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.href;
}

export function normalizeText(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

export function includesQuote(body: string, quote: string) {
  return normalizeText(body).includes(normalizeText(quote));
}
