import { includesQuote, normalizeUrl, verificationEvidenceMissing, type Perk, type PerkData } from "./model";

export type EvidenceSnapshot = { id: number; url: string; body: string };

export function verifiedEvidence(perk: Perk, snapshots: EvidenceSnapshot[]): Perk {
  const byId = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
  const data = { ...perk.data, evidence: perk.data.evidence.map((item) => {
    const snapshot = item.snapshot ? byId.get(item.snapshot) : undefined;
    if (snapshot && normalizeUrl(snapshot.url) === normalizeUrl(item.url) && includesQuote(snapshot.body, item.quote)) return item;
    const { snapshot: _invalid, ...unverified } = item;
    return unverified;
  }) };
  const complete = verificationEvidenceMissing(data).length === 0;
  return { ...perk, data, verified_at: complete ? perk.verified_at : null, verified_by: complete ? perk.verified_by : null };
}

export function linkSnapshotEvidence(data: PerkData, snapshots: EvidenceSnapshot[]) {
  let linkedFields = 0;
  let changed = false;
  const evidence = data.evidence.map((item) => {
    const sourceHost = new URL(item.url).hostname.toLowerCase().replace(/^www\./, "");
    const canonical = (snapshot: EvidenceSnapshot) => new URL(snapshot.url).hostname.toLowerCase().replace(/^www\./, "") === sourceHost;
    const matches = snapshots.find((snapshot) => normalizeUrl(snapshot.url) === normalizeUrl(item.url)
      && includesQuote(snapshot.body, item.quote))
      ?? snapshots.find((snapshot) => canonical(snapshot) && includesQuote(snapshot.body, item.quote));
    if (!matches || (item.snapshot === matches.id && normalizeUrl(item.url) === normalizeUrl(matches.url))) return item;
    changed = true;
    linkedFields++;
    return { ...item, url: matches.url, snapshot: matches.id };
  });
  return { data: changed ? { ...data, evidence } : data, linkedFields };
}
