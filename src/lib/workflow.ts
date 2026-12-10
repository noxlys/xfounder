import { sql, type Transaction } from "./db";
import { publishPerk } from "./catalog";
import { availableStatus, closedStatus, day, effectiveStatus, type Perk, type PerkData, type Status } from "./model";

export type Candidate = {
  id: string; source_id: string | null; url: string; title: string | null; notes: string | null;
  state: string; snapshot_id: number | null; extracted: Partial<PerkData>; confidence: number;
  prefill_error: string | null; match_slug: string | null; published_slug: string | null; decision: string | null; created_at: Date; review_key: string | null;
};
export type Proposal = {
  id: string; slug: string; key: string; reason: string; suggested_status: Status | null;
  patch: Partial<PerkData>; confidence: number; base_version: number; snapshot_id: number | null;
  state: string; decision: string | null; created_at: Date; review_key: string | null;
};
export type Source = {
  id: string; name: string; type: string; url: string; vendor: string | null; kind: PerkData["kind"] | null;
  trust: number; interval_minutes: number; enabled: boolean; last_run_at: Date | null; last_ok_at: Date | null;
  fail_streak: number; last_error: string | null; inventory: string[]; lease_token: string;
};
export type Snapshot = { id: number; url: string; hash: string; body: string };

export function proposalConfidence(extractionSucceeded: boolean, supportedFields: number, isClosed: boolean) {
  if (!extractionSucceeded) return isClosed ? 0.6 : 0.35;
  return Math.min(0.99, 0.55 + Math.max(0, supportedFields) * 0.12 + (isClosed ? 0.12 : 0));
}

export async function propose(tx: Transaction, perk: Perk, key: string, reason: string, {
  status = null, patch = {}, snapshot = null, confidence = 0,
}: { status?: Status | null; patch?: Partial<PerkData>; snapshot?: number | null; confidence?: number } = {}) {
  await tx`
    insert into proposals (slug, key, reason, suggested_status, patch, confidence, base_version, snapshot_id)
    values (${perk.slug}, ${key}, ${reason}, ${status}, ${tx.json(patch)}, ${Math.max(0, Math.min(1, confidence))}, ${perk.version}, ${snapshot})
    on conflict (slug, key) do nothing
  `;
}

export async function recordSignal(slug: string, identity: string, type: string, reason: string | null, signedIn: boolean) {
  return sql.begin(async (tx) => {
    let [perk] = await tx<Perk[]>`select * from perks where slug = ${slug} for update`;
    if (!perk) return "missing";
    const [bookmark] = await tx`select claimed from bookmarks where slug = ${slug} and identity = ${identity}`;
    const weight = signedIn ? (bookmark?.claimed ? 1.5 : 1) : 0.3;
    const inserted = await tx`
      insert into signals (slug, identity, kind, reason, weight) values (${slug}, ${identity}, ${type}, ${reason}, ${weight})
      on conflict (slug, identity) do update
        set kind=excluded.kind, reason=excluded.reason, weight=excluded.weight, created_at=now()
        where signals.created_at <= now() - interval '24 hours'
      returning identity
    `;
    if (!inserted.length) return "limited";
    const [stats] = await tx<{ confirms: number; reports: number; broken: number; works: number }[]>`
      select count(*) filter (where kind='works')::int as confirms,
        count(*) filter (where kind<>'works')::int as reports,
        coalesce(sum(case kind when 'works' then -0.8 when 'changed' then 0.7 else 1 end
          * weight * exp(-extract(epoch from (now() - created_at)) / 604800)), 0)::float as broken,
        coalesce(sum(weight) filter (where kind='works' and created_at > now()-interval '7 days'), 0)::float as works
      from signals where slug = ${slug}
    `;
    const status = effectiveStatus(perk.data, perk.status);
    const community = stats.works >= 3 && availableStatus(status) && stats.broken < 2;
    await tx`update perks set confirms=${stats.confirms}, reports=${stats.reports},
      verified_at=case when ${community} then now() else verified_at end,
      verified_by=case when ${community} then 'community' else verified_by end
      where slug=${slug}`;
    if (!closedStatus(status) && status !== "paused" && stats.broken >= 2 && status !== "suspect") {
      await publishPerk(tx, { slug, data: perk.data, status: "suspect", reason: "多位用户报告条款或领取情况有变", actor: "system", existing: perk });
      [perk] = await tx<Perk[]>`select * from perks where slug=${slug}`;
      await tx`update perks set next_check_at=now() where slug=${slug}`;
    }
    if (type !== "works") {
      const bucket = Math.floor(Date.now() / (7 * day));
      await propose(tx, perk, `community:${bucket}:${perk.version}`, "收到领取反馈，请核对原条款", {
        status: status === "suspect" ? "active" : null,
      });
    }
    return "saved";
  });
}
