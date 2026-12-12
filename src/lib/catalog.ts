import { sql, type Transaction } from "./db";
import {
  availableStatus, closedStatus, day, displayAudiences, displayKinds, effectiveStatus, eventKind, includesQuote,
  normalizeText, normalizeUrl, perkSchema, verificationEvidenceMissing, type Filters, type Perk, type PerkData, type Status,
} from "./model";
import { tagName } from "./tags";
import { meiliSearch } from "./search";
import type { EnglishTranslation } from "./model";
import { verifiedEvidence, type EvidenceSnapshot } from "./evidence-linking";

export const queryKeys = ["q", "kind", "aud", "region", "card", "tag", "status", "sort", "min", "max", "city", "mode", "view", "month", "page"];
const filterValues: Record<string, readonly string[]> = {
  kind: ["program", "free_tier", "promo", "hackathon", "meetup", "grant"],
  aud: ["everyone", "oss_maintainer", "student", "startup"],
  region: ["global", "cn", "limited", "unknown"],
  card: ["yes", "no"],
  status: ["all", "active", "upcoming", "ending_soon", "suspect", "paused", "expired"],
  sort: ["newest", "deadline", "value", "confirmed", "popular"],
  mode: ["online", "onsite", "hybrid"],
  view: ["list", "calendar", "city"],
};
export function readFilters(input: Record<string, string | string[] | undefined> | URLSearchParams): Filters {
  const filters: Filters = {};
  for (const key of queryKeys) {
    const raw = input instanceof URLSearchParams ? input.get(key) : input[key];
    if (typeof raw !== "string") continue;
    const value = raw.trim().slice(0, 100);
    if (!value) continue;
    if (filterValues[key] && !filterValues[key]!.includes(value)) continue;
    if ((key === "min" || key === "max") && (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value) || !Number.isFinite(Number(value)))) continue;
    if (key === "month" && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(value)) continue;
    if (key === "page" && (!/^\d{1,5}$/.test(value) || Number(value) < 1)) continue;
    filters[key] = value;
  }
  return filters;
}
export function queryString(filters: Filters) {
  const params = new URLSearchParams();
  for (const key of queryKeys) if (filters[key]) params.set(key, filters[key]);
  return params.size ? `?${params}` : "";
}

export function digestPerks(items: Perk[], lastSentAt: Date | null, now = Date.now()) {
  const since = lastSentAt?.getTime() ?? now - 7 * day;
  return items.filter((perk) => Math.max(perk.created_at.getTime(), perk.updated_at.getTime()) > since)
    .sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime() || a.slug.localeCompare(b.slug)).slice(0, 15);
}

function withStatus(perk: Perk): Perk {
  const status = effectiveStatus(perk.data, perk.status);
  return { ...perk, status, reason: status === "expired" && perk.status !== status ? "官方公布的截止时间已过" : perk.reason };
}

export async function getPerk(slug: string) {
  const [perk] = await sql<Perk[]>`select * from perks where slug = ${slug}`;
  if (!perk) return null;
  const [checked] = await attachEvidenceVerification([perk]);
  return withStatus(await attachEnglishTranslations([checked!]).then((rows) => rows[0]!));
}

export async function attachEvidenceVerification(perks: Perk[]) {
  const ids = [...new Set(perks.flatMap((perk) => perk.data.evidence.flatMap((item) => item.snapshot ? [item.snapshot] : [])))];
  const snapshots = ids.length ? await sql<EvidenceSnapshot[]>`select id,url,body from snapshots where id=any(${sql.array(ids)}::int[])` : [];
  return perks.map((perk) => verifiedEvidence(perk, snapshots));
}

export async function attachEnglishTranslations<T extends Perk>(perks: T[]) {
  if (!perks.length) return perks;
  const slugs = [...new Set(perks.map((perk) => perk.slug))];
  const rows = await sql<EnglishTranslation[]>`select slug,title,summary,eligibility,steps,source_hash,state,updated_at,reviewed_by
    from perk_translations where locale='en' and slug = any(${sql.array(slugs)}::text[])`;
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  return perks.map((perk) => ({ ...perk, ...(bySlug.has(perk.slug) ? { translation: bySlug.get(perk.slug)! } : {}) }));
}

export function matchesFilters(perk: Perk, filters: Filters) {
  const { data, status } = perk;
  const { kind, aud, region, card, tag, city, mode, min, max } = filters;
  return (!kind || data.kind === kind) && (!aud || data.audiences.some((key) => key === aud))
    && (!region || data.region === region) && (!card || data.card === (card === "yes"))
    && (!tag || data.tags.includes(tag)) && (!city || normalizeText(data.city ?? "") === normalizeText(city))
    && (!mode || data.mode === mode || (mode === "online" && data.mode === "hybrid"))
    && (!min || (data.valueUsd != null && data.valueUsd >= Number(min)))
    && (!max || (data.valueUsd != null && data.valueUsd <= Number(max)))
    && (filters.status === "all" ? status !== "archived" : filters.status ? status === filters.status : !closedStatus(status));
}

export async function catalogTags() {
  const rows = await sql<{ tag: string }[]>`select distinct jsonb_array_elements_text(data->'tags') as tag
    from perks where status <> 'archived'`;
  return rows.map(({ tag }) => tag);
}

export async function listPerks(filters: Filters = {}, events = false) {
  const q = normalizeText(filters.q ?? "");
  const tokens = q.split(" ").filter(Boolean).slice(0, 8);
  const indexSlugs = q && process.env.SEARCH_PROVIDER === "meilisearch" ? await meiliSearch(q) : null;
  let sourceRows: Perk[];
  if (indexSlugs) {
    if (!indexSlugs.length) sourceRows = [];
    else {
      const indexed = await sql<Perk[]>`select * from perks where slug = any(${sql.array(indexSlugs)}::text[])`;
      const bySlug = new Map(indexed.map((perk) => [perk.slug, perk]));
      sourceRows = indexSlugs.flatMap((slug) => bySlug.has(slug) ? [bySlug.get(slug)!] : []);
    }
  } else {
    const matching = tokens.map((token) => {
      const term = token.replace(/[\\%_]/g, "\\$&");
      const fuzzy = /^[a-z\d.-]{4,}$/i.test(token);
      return sql`(search_text like ${`%${term}%`} or (${fuzzy} and ${token} <% search_text))`;
    });
    const where = matching.reduce((clause, condition) => sql`${clause} and ${condition}`, sql`true`);
    sourceRows = await sql<Perk[]>`select * from perks where ${where} order by created_at desc, slug`;
  }
  const translated = await attachEnglishTranslations(await attachEvidenceVerification(sourceRows));
  const rows = translated.map(withStatus).filter((p) => (!events || eventKind(p.data.kind)) && matchesFilters(p, filters));
  const time = (p: Perk) => Date.parse(p.data.deadline ?? (events ? p.data.startsAt : p.data.endsAt) ?? "") || Infinity;
  const sorting = filters.sort ?? (events ? "deadline" : "");
  if (sorting === "newest") rows.sort((a, b) => b.created_at.getTime() - a.created_at.getTime() || a.slug.localeCompare(b.slug));
  if (sorting === "deadline") rows.sort((a, b) => time(a) - time(b));
  if (sorting === "value") rows.sort((a, b) => (b.data.valueUsd ?? -1) - (a.data.valueUsd ?? -1));
  if (sorting === "confirmed") rows.sort((a, b) => b.confirms - a.confirms);
  if (sorting === "popular") rows.sort((a, b) => b.confirms + b.reports - a.confirms - a.reports);
  return rows;
}

export function searchText(data: PerkData) {
  return normalizeText([data.title, data.vendor, data.summary, data.value, displayKinds[data.kind],
    data.city, ...data.audiences.flatMap((a) => [a, displayAudiences[a]]),
    ...data.tags.flatMap((tag) => [tag, tagName(tag)]), ...data.aliases].join(" "));
}

export async function versions(slug?: string, page = 1) {
  const offset = (Number.isSafeInteger(page) && page > 0 ? Math.min(page, 1000000) - 1 : 0) * 100;
  return sql<{slug: string; version: number; data: PerkData; status: Status; reason: string; actor: string;
    diff: Record<string, { from: unknown; to: unknown }>; created_at: Date }[]>`
    select * from perk_versions where ${slug ? sql`slug = ${slug}` : sql`true`}
    order by created_at desc, version desc limit 100 offset ${offset}
  `;
}

export function alternatives(perk: Perk, catalog: Perk[]) {
  const score = (p: Perk) => Number(p.data.kind === perk.data.kind) * 4
    + p.data.audiences.filter((a) => perk.data.audiences.includes(a)).length * 2
    + p.data.tags.filter((tag) => perk.data.tags.includes(tag)).length;
  return catalog.filter((p) => p.slug !== perk.slug && availableStatus(p.status) && score(p) > 0)
    .sort((a, b) => score(b) - score(a) || a.slug.localeCompare(b.slug)).slice(0, 3);
}

export function changes(before: Record<string, unknown>, after: Record<string, unknown>) {
  return Object.fromEntries(Object.keys({ ...before, ...after })
    .filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map((key) => [key, { from: before[key] ?? null, to: after[key] ?? null }]));
}

export function checkInterval(data: PerkData, stable = 0, signals = 0) {
  const aiApi = data.tags.includes("ai-api") || data.tags.includes("ai");
  const [base, max] = aiApi ? [2, 7] : data.kind === "promo" ? [1, 3] : eventKind(data.kind) ? [1, 1]
    : data.kind === "free_tier" ? [7, 30] : [3, 30];
  const popularityFactor = signals >= 20 ? 0.5 : signals >= 5 ? 0.75 : 1;
  const adaptive = Math.min(max, base * 1.5 ** Math.min(Math.max(0, stable), 32)) * popularityFactor;
  const deadline = data.deadline ?? data.endsAt ?? (data.kind === "meetup" || data.kind === "hackathon" ? data.startsAt : null);
  const untilDeadline = deadline ? Math.max(day, Date.parse(deadline) - Date.now()) : Infinity;
  return Math.min(max, adaptive, untilDeadline / day) * day;
}
// Dynamic route segments can arrive percent-encoded, while stored slugs use Unicode.
export function routeSlug(segment: string) {
  try {
    const decoded = decodeURIComponent(segment);
    return /^[\p{L}\p{N}-]+$/u.test(decoded) ? decoded : segment;
  } catch {
    return segment;
  }
}

export const slugKey = (input: string) => input.normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 100);

export async function publishPerk(tx: Transaction, {
  slug, data, status, reason, actor, existing, verifiedAt, idempotencyKey,
}: {
  slug: string; data: PerkData; status: Status; reason: string; actor: string;
  existing?: Perk; verifiedAt?: Date; idempotencyKey?: string;
}) {
  if (idempotencyKey) {
    await tx`select pg_advisory_xact_lock(hashtextextended(${idempotencyKey}, 0))`;
    const [receipt] = await tx<{ slug: string; version: number }[]>`select slug,version from publication_receipts where key=${idempotencyKey}`;
    if (receipt) {
      if (receipt.slug !== slug) throw Error("幂等键已用于其他福利");
      return receipt.version;
    }
  }
  // Machine transitions reuse the validated published payload.
  if (verifiedAt && verificationEvidenceMissing(data).length) throw Error("evidence:missing");
  if (actor !== "system" || verifiedAt) {
    data = perkSchema.parse(data);
    for (const evidence of data.evidence) {
      if (!evidence.snapshot) continue;
      const [snapshot] = await tx<{ url: string; body: string }[]>`select url, body from snapshots where id = ${evidence.snapshot}`;
      if (!snapshot || normalizeUrl(snapshot.url) !== normalizeUrl(evidence.url) || !includesQuote(snapshot.body, evidence.quote)) {
        throw new Error("证据与快照不一致");
      }
    }
  }
  const next = effectiveStatus(data, status);
  const version = (existing?.version ?? 0) + 1;
  const diff = existing ? changes({ ...existing.data, status: existing.status }, { ...data, status: next }) : {};
  if (existing && !Object.keys(diff).length && existing.reason === reason && !verifiedAt) {
    if (idempotencyKey) await tx`insert into publication_receipts (key,slug,version) values (${idempotencyKey},${slug},${existing.version})`;
    return existing.version;
  }
  const completeEvidence = verificationEvidenceMissing(data).length === 0;
  const verified = completeEvidence ? verifiedAt ?? existing?.verified_at ?? null : null;
  const verifiedBy = completeEvidence ? verifiedAt ? "human" : existing?.verified_by ?? null : null;
  const humanReviewedAt = completeEvidence ? verifiedAt ?? existing?.human_reviewed_at ?? null : null;
  const due = !closedStatus(next) ? (existing && !verifiedAt ? existing.next_check_at
    : new Date(Date.now() + checkInterval(data, 0, existing ? existing.confirms + existing.reports : 0))) : null;
  const officialKey = normalizeUrl(data.officialUrl);
  const baseline = existing && existing.official_key === officialKey ? existing.snapshot_id : null;
  await tx`
    insert into perks (slug, data, official_key, search_text, status, reason, version, verified_at,
      verified_by, human_reviewed_at, next_check_at, snapshot_id)
    values (${slug}, ${tx.json(data)}, ${officialKey}, ${searchText(data)}, ${next},
      ${reason}, ${version}, ${verified}, ${verifiedBy}, ${humanReviewedAt}, ${due}, ${baseline})
    on conflict (slug) do update set data=excluded.data, official_key=excluded.official_key,
      search_text=excluded.search_text, status=excluded.status, reason=excluded.reason,
      version=excluded.version, updated_at=now(), verified_at=excluded.verified_at,
      verified_by=excluded.verified_by, human_reviewed_at=excluded.human_reviewed_at, next_check_at=excluded.next_check_at,
      snapshot_id=excluded.snapshot_id
  `;
  await tx`
    insert into perk_versions (slug, version, data, status, reason, actor, diff)
    values (${slug}, ${version}, ${tx.json(data)}, ${next}, ${reason}, ${actor}, ${tx.json(diff as never)})
  `;
  await tx`insert into search_outbox (slug,version) values (${slug},${version}) on conflict (slug,version) do nothing`;
  await tx`insert into channel_deliveries (subscription_id,slug,version)
    select id,${slug},${version} from channel_subscriptions where enabled
    on conflict (subscription_id,slug,version) do nothing`;
  if (existing && (Object.keys(diff).length || existing.reason !== reason)) {
    await tx`insert into notices (identity, slug, event_key, message)
      select identity, slug, ${`v${version}`}, ${`${data.title} · ${reason}`} from bookmarks where slug = ${slug}
      on conflict do nothing`;
  }
  if (idempotencyKey) await tx`insert into publication_receipts (key,slug,version) values (${idempotencyKey},${slug},${version})`;
  return version;
}
