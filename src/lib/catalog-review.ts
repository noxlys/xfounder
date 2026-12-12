import { createHash } from "node:crypto";
import type { Transaction } from "./db";
import { catalogGap } from "./catalog-quality";
import { verifiedEvidence, type EvidenceSnapshot } from "./evidence-linking";
import type { Perk } from "./model";

// Evidence can be relinked without a new publication version.
export function reviewFingerprint(perk: Perk) {
  return createHash("sha256").update(JSON.stringify([
    perk.slug, perk.version, perk.status, perk.data, perk.human_reviewed_at,
  ])).digest("hex");
}

export async function confirmCatalogReview(tx: Transaction, slug: string, fingerprint: string) {
  const [perk] = await tx<Perk[]>`select * from perks where slug=${slug} and status<>'archived' for update`;
  if (!perk) return "review-stale";
  const ids = perk.data.evidence.flatMap((proof) => proof.snapshot ? [proof.snapshot] : []);
  const snapshots = await tx<EvidenceSnapshot[]>`select id,url,body from snapshots
    where id=any(${tx.array(ids)}::int[]) for share`;
  const checked = verifiedEvidence(perk, snapshots);
  if (reviewFingerprint(checked) !== fingerprint) return "review-stale";
  if (!catalogGap(checked)?.readyForReview) return "review-incomplete";
  const [pending] = await tx`select 1 from proposals where slug=${slug} and state='pending' and base_version=${perk.version} limit 1`;
  if (pending) return "review-pending";

  // No content change: leave the version, feeds, search index and notifications alone.
  await tx`update perks set verified_at=now(), verified_by='human', human_reviewed_at=now() where slug=${slug}`;
  await tx`insert into audit_log(actor,action,object_type,object_id,summary)
    values ('admin','evidence.confirm','perk',${slug},${tx.json({
      version: perk.version, fingerprint, snapshotIds: [...new Set(ids)], previousReview: perk.human_reviewed_at?.toISOString() ?? null,
    })})`;
  return "review-saved";
}
