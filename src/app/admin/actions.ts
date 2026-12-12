"use server";

import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { publishPerk, slugKey } from "@/lib/catalog";
import { sql, rateLimit } from "@/lib/db";
import { clientRateKey, enableAdmin, isAdmin } from "@/lib/identity";
import { untrustedPerkLinks } from "@/lib/link-safety";
import { includesQuote, kinds, normalizeUrl, perkSchema, publicUrl, sourceTypes, verificationEvidenceMissing,
  type Perk, type PerkData, type Status } from "@/lib/model";
import type { Candidate, Proposal, Snapshot } from "@/lib/workflow";
import { englishTranslationSchema, translateEnglish, translationSourceHash } from "@/lib/translations";
import { storeEnglishTranslation } from "@/lib/translation-store";
import { confirmCatalogReview } from "@/lib/catalog-review";

function adminResult(code: string): never { redirect(`/admin?result=${encodeURIComponent(code)}`); }
async function requireAdmin() { if (!await isAdmin()) redirect("/admin"); }
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const reviewKey = (form: FormData) => createHash("sha256").update(JSON.stringify(
  [...form.entries()].filter(([key]) => !key.startsWith("$ACTION")).map(([key, value]) => [key, String(value)])
    .sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv)),
)).digest("hex");

function translationError(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  return ["translation-stale", "translation-reviewed-protected"].includes(code) ? code
    : ["translation_not_configured", "translation_invalid_response"].includes(code) ? code.replaceAll("_", "-")
      : "translation-failed";
}

export async function generateEnglishTranslation(slug: string, form: FormData) {
  await requireAdmin();
  if (!/^[\p{L}\p{N}-]{1,100}$/u.test(slug)) adminResult("invalid");
  if (!await rateLimit(await clientRateKey("translation", "admin"), 20, 600)) adminResult("limited");
  const [perk] = await sql<Perk[]>`select * from perks where slug=${slug}`;
  if (!perk || text(form, "sourceHash") !== translationSourceHash(perk.data)) adminResult("translation-stale");
  try {
    const translated = await translateEnglish(perk.data);
    await storeEnglishTranslation({ slug, content: translated, sourceHash: text(form, "sourceHash"),
      expectedUpdatedAt: text(form, "translationUpdatedAt") || null, state: "machine" });
  } catch (error) {
    adminResult(translationError(error));
  }
  revalidatePath("/admin");
  revalidatePath(`/p/${encodeURIComponent(slug)}`);
  adminResult("translation-generated");
}

export async function saveEnglishTranslation(slug: string, form: FormData) {
  await requireAdmin();
  if (!/^[\p{L}\p{N}-]{1,100}$/u.test(slug)) adminResult("invalid");
  let steps: unknown;
  try { steps = JSON.parse(text(form, "steps") || "[]"); } catch { adminResult("json"); }
  const result = englishTranslationSchema.safeParse({ title: text(form, "title"), summary: text(form, "summary"),
    eligibility: text(form, "eligibility") || null, steps });
  if (!result.success) adminResult("translation-invalid");
  try {
    await storeEnglishTranslation({ slug, content: result.data, sourceHash: text(form, "sourceHash"),
      expectedUpdatedAt: text(form, "translationUpdatedAt") || null, state: "reviewed" });
  } catch (error) { adminResult(translationError(error)); }
  revalidatePath("/admin");
  revalidatePath(`/p/${encodeURIComponent(slug)}`);
  adminResult("translation-reviewed");
}

export async function adminLogin(form: FormData) {
  if (!await rateLimit(await clientRateKey("admin", "local"), 10, 600)) adminResult("limited");
  if (!await enableAdmin(text(form, "password").slice(0, 500))) adminResult("login");
  redirect("/admin");
}
export async function adminLogout() {
  (await cookies()).delete("xf_admin");
  redirect("/admin");
}

const reviewedStates = ["active", "upcoming", "suspect", "paused", "expired"] as const;

export async function confirmEvidence(slug: string, fingerprint: string, form: FormData) {
  await requireAdmin();
  if (!z.string().min(1).max(100).safeParse(slug).success || !z.string().regex(/^[a-f0-9]{64}$/).safeParse(fingerprint).success
    || text(form, "confirmed") !== "yes") redirect("/admin?tab=evidence&result=invalid");
  const result = await sql.begin((tx) => confirmCatalogReview(tx, slug, fingerprint));
  if (result === "review-saved") {
    revalidatePath("/admin");
    revalidatePath(`/p/${encodeURIComponent(slug)}`);
  }
  redirect(`/admin?tab=evidence&result=${result}`);
}

export async function reviewCandidate(id: string, form: FormData) {
  await requireAdmin();
  if (!z.uuid().safeParse(id).success) adminResult("invalid");
  const decision = text(form, "decision");
  const note = text(form, "note").slice(0, 300);
  let slug = slugKey(text(form, "slug"));
  let parsed: unknown;
  if (decision !== "reject") {
    try { parsed = JSON.parse(text(form, "payload")); } catch { adminResult("json"); }
  }
  const state = z.enum(reviewedStates).safeParse(text(form, "status"));
  const requestKey = reviewKey(form);
  try {
    await sql.begin(async (tx) => {
      const [candidate] = await tx<Candidate[]>`select * from candidates where id=${id} for update`;
      if (!candidate) throw Error("stale");
      if (candidate.state !== "pending") {
        if (candidate.review_key === requestKey) return;
        throw Error("stale");
      }
      if (decision === "reject") {
        if (!note) throw Error("reason");
        await tx`update candidates set state='rejected', decision=${note}, review_key=${requestKey}, decided_at=now() where id=${id}`;
        await tx`insert into audit_log (actor,action,object_type,object_id,summary)
          values ('admin','candidate.reject','candidate',${id},${tx.json({ decision: "rejected" })})`;
        return;
      }
      const result = perkSchema.safeParse(parsed);
      if (!result.success || !state.success || !["publish", "merge"].includes(decision)) {
        throw Error(result.success ? "invalid" : `字段有误：${result.error.issues.map((e) => e.path.join(".") + " " + e.message).slice(0, 3).join(" · ")}`);
      }
      const data = result.data;
      if (candidate.snapshot_id) {
        const [snapshot] = await tx<Snapshot[]>`select * from snapshots where id=${candidate.snapshot_id}`;
        for (const evidence of data.evidence) {
          if (snapshot && normalizeUrl(snapshot.url) === normalizeUrl(evidence.url) && includesQuote(snapshot.body, evidence.quote)) {
            evidence.snapshot = snapshot.id;
          }
        }
      }
      const missingEvidence = verificationEvidenceMissing(data);
      if (missingEvidence.length) throw Error(`evidence:${missingEvidence.join(",")}`);
      const [source] = candidate.source_id ? await tx<{ url: string }[]>`select url from sources where id=${candidate.source_id}` : [];
      const untrusted = untrustedPerkLinks(data, [candidate.url, ...(source ? [source.url] : [])]);
      if (untrusted.length) throw Error("unsafe-link");
      if (!slug) slug = slugKey(data.title) || randomUUID();
      await tx`select pg_advisory_xact_lock(892661)`;
      const [existing] = await tx<Perk[]>`select * from perks where slug=${slug} for update`;
      const [duplicate] = await tx<Perk[]>`select * from perks where official_key=${normalizeUrl(data.officialUrl)} and slug<>${slug} limit 1`;
      if (duplicate && decision === "publish") throw Error("duplicate");
      if (decision === "merge" && !existing || decision === "publish" && existing) throw Error("duplicate");
      await publishPerk(tx, { slug, data, status: state.data, reason: note || (existing ? "人工复核并合并更新" : "首次收录，已人工核对"),
        actor: "reviewer", verifiedAt: new Date(), existing, idempotencyKey: `candidate:${id}` });
      await tx`update candidates set state=${existing ? "merged" : "approved"}, published_slug=${slug},
        decision=${note || null}, review_key=${requestKey}, decided_at=now() where id=${id}`;
      await tx`insert into audit_log (actor,action,object_type,object_id,summary)
        values ('admin',${existing ? "candidate.merge" : "candidate.publish"},'perk',${slug},
          ${tx.json({ candidateId: id, version: (existing?.version ?? 0) + 1, status: state.data })})`;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid";
    adminResult(message.startsWith("字段有误") || message === "证据与快照不一致" || message.startsWith("evidence:")
      || message === "unsafe-link"
      || ["duplicate", "stale", "reason"].includes(message) ? message : "invalid");
  }
  adminResult("saved");
}

export async function reviewProposal(id: string, form: FormData) {
  await requireAdmin();
  if (!z.uuid().safeParse(id).success) adminResult("invalid");
  const decision = text(form, "decision");
  const note = text(form, "note").slice(0, 300);
  const status = z.enum(reviewedStates).safeParse(text(form, "status"));
  const requestKey = reviewKey(form);
  let fields: unknown;
  if (decision === "accept" && text(form, "patch")) {
    try { fields = JSON.parse(text(form, "patch")); } catch { adminResult("json"); }
  }
  try {
    await sql.begin(async (tx) => {
      const [proposal] = await tx<Proposal[]>`select * from proposals where id=${id} for update`;
      if (!proposal) throw Error("stale");
      if (proposal.state !== "pending") {
        if (proposal.review_key === requestKey) return;
        throw Error("stale");
      }
      if (decision === "accept" && (await tx`select field from proposal_field_reviews where proposal_id=${id} limit 1`).length) throw Error("stale");
      const [perk] = await tx<Perk[]>`select * from perks where slug=${proposal.slug} for update`;
      if (decision === "accept" && status.success) {
        if (perk.version !== proposal.base_version) throw Error("stale");
        if (fields != null && (typeof fields !== "object" || Array.isArray(fields))) throw Error("invalid");
        const result = perkSchema.safeParse({ ...perk.data, ...(fields ?? proposal.patch) });
        if (!result.success) throw Error(`字段有误：${result.error.issues.map((e) => e.path.join(".") + " " + e.message).slice(0, 3).join(" · ")}`);
        const missingEvidence = verificationEvidenceMissing(result.data);
        if (missingEvidence.length) throw Error(`evidence:${missingEvidence.join(",")}`);
        if (untrustedPerkLinks(result.data, [perk.data.officialUrl]).length) throw Error("unsafe-link");
        await publishPerk(tx, { slug: perk.slug, data: result.data, status: status.data as Status,
          reason: note || proposal.reason, existing: perk, actor: "reviewer", verifiedAt: new Date(), idempotencyKey: `proposal:${id}` });
      } else if (decision !== "dismiss") throw Error("invalid");
      await tx`update proposals set state=${decision === "accept" ? "applied" : "dismissed"},
        decision=${note || null}, review_key=${requestKey}, decided_at=now() where id=${id}`;
      await tx`insert into audit_log (actor,action,object_type,object_id,summary)
        values ('admin',${decision === "accept" ? "proposal.accept" : "proposal.dismiss"},'perk',${proposal.slug},
          ${tx.json({ proposalId: id, baseVersion: proposal.base_version, status: decision === "accept" ? status.data : null })})`;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid";
    adminResult(message.startsWith("字段有误") || message === "证据与快照不一致" || message.startsWith("evidence:")
      || message === "unsafe-link"
      || message === "stale" ? message : "invalid");
  }
  adminResult("saved");
}

export async function reviewProposalField(id: string, field: string, decision: "accept" | "dismiss") {
  await requireAdmin();
  if (!z.uuid().safeParse(id).success || !/^[a-zA-Z][a-zA-Z0-9]{0,39}$|^__status__$/.test(field)
    || !["accept", "dismiss"].includes(decision)) adminResult("invalid");
  try {
    await sql.begin(async (tx) => {
      const [proposal] = await tx<Proposal[]>`select * from proposals where id=${id} for update`;
      if (!proposal) throw Error("stale");
      const [prior] = await tx`select decision from proposal_field_reviews where proposal_id=${id} and field=${field}`;
      if (prior) {
        if (prior.decision === decision) return;
        throw Error("stale");
      }
      if (proposal.state !== "pending") throw Error("stale");
      const fields = Object.keys(proposal.patch).filter((key) => key !== "evidence");
      if (field === "__status__" ? !proposal.suggested_status : !fields.includes(field)) throw Error("invalid");
      const [perk] = await tx<Perk[]>`select * from perks where slug=${proposal.slug} for update`;
      if (!perk || perk.version !== proposal.base_version) throw Error("stale");
      const note = field === "__status__" ? proposal.reason : `${proposal.reason}（${field}）`;
      if (decision === "accept") {
        let data = perk.data;
        let status: Status = perk.status;
        if (field === "__status__") status = proposal.suggested_status!;
        else {
          const patch = { [field]: proposal.patch[field as keyof PerkData] };
          if (field !== "evidence") {
            const proofFields = new Set([field]);
            if (proposal.key.startsWith("seed-fields:") && verificationEvidenceMissing(perk.data).includes("official")) {
              proofFields.add("official");
            }
            const incoming = (proposal.patch.evidence ?? []).filter((proof) => proofFields.has(proof.field));
            patch.evidence = [...perk.data.evidence.filter((proof) => !proofFields.has(proof.field)), ...incoming];
          }
          const parsed = perkSchema.safeParse({ ...perk.data, ...patch });
          if (!parsed.success) throw Error(`字段有误：${parsed.error.issues.map((e) => e.path.join(".") + " " + e.message).slice(0, 3).join(" · ")}`);
          if (verificationEvidenceMissing(parsed.data).length) throw Error("evidence:missing");
          if (untrustedPerkLinks(parsed.data, [perk.data.officialUrl]).length) throw Error("unsafe-link");
          data = parsed.data;
        }
        await publishPerk(tx, { slug: perk.slug, data, status, reason: note, existing: perk, actor: "reviewer", verifiedAt: new Date(),
          idempotencyKey: `proposal-field:${id}:${field}` });
      }
      await tx`insert into proposal_field_reviews (proposal_id,field,decision,actor) values (${id},${field},${decision},'admin')`;
      await tx`insert into audit_log (actor,action,object_type,object_id,summary) values ('admin',
        ${decision === "accept" ? "proposal.field.accept" : "proposal.field.dismiss"},'perk',${proposal.slug},
        ${tx.json({ proposalId: id, field, confidence: proposal.confidence })})`;
      const [remaining] = await tx<{ accepted: number }[]>`select
        count(*) filter (where decision='accept')::int as accepted
        from proposal_field_reviews where proposal_id=${id}`;
      const reviewed = (await tx`select count(*)::int as count from proposal_field_reviews where proposal_id=${id}`)[0].count;
      const total = fields.length + (proposal.suggested_status ? 1 : 0);
      if (reviewed >= total) {
        await tx`update proposals set state=${Number(remaining.accepted) > 0 ? "applied" : "dismissed"},
          decision='field-level review completed',decided_at=now(),base_version=${perk.version + (decision === "accept" ? 1 : 0)} where id=${id}`;
      } else {
        await tx`update proposals set base_version=${perk.version + (decision === "accept" ? 1 : 0)} where id=${id}`;
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid";
    adminResult(message.startsWith("字段有误") || message.startsWith("evidence:") || message === "unsafe-link" || message === "stale" ? message : "invalid");
  }
  adminResult("saved");
}

export async function saveSource(form: FormData) {
  await requireAdmin();
  const id = slugKey(text(form, "id"));
  const url = publicUrl.safeParse(text(form, "url"));
  const name = text(form, "name").slice(0, 100);
  const type = z.enum(sourceTypes).safeParse(text(form, "type"));
  const kind = z.enum(kinds).safeParse(text(form, "kind"));
  const interval = z.number().int().min(15).max(43200).safeParse(Number(form.get("interval")));
  const trust = z.number().int().min(1).max(5).safeParse(Number(form.get("trust")));
  if (!id || !name || !url.success || !type.success || !interval.success || !trust.success) adminResult("invalid");
  const enabled = form.get("enabled") === "on";
  await sql.begin(async (tx) => {
    const [existing] = await tx<{ id: string }[]>`select id from sources where id=${id} for update`;
    await tx`insert into sources (id,name,type,url,vendor,kind,trust,interval_minutes,enabled)
      values (${id},${name},${type.data},${url.data},${text(form,"vendor").slice(0,100) || null},
        ${kind.success ? kind.data : null},${trust.data},${interval.data},${enabled})
      on conflict (id) do update set name=excluded.name,type=excluded.type,url=excluded.url,vendor=excluded.vendor,
        kind=excluded.kind,trust=excluded.trust,interval_minutes=excluded.interval_minutes,enabled=excluded.enabled,
        next_run_at=now(), lease_token=null, lease_until=null,
        inventory=case when sources.url<>excluded.url or sources.type<>excluded.type then '[]'::jsonb else sources.inventory end`;
    await tx`insert into audit_log (actor,action,object_type,object_id,summary)
      values ('admin',${existing ? "source.update" : "source.create"},'source',${id},
        ${tx.json({ name, type: type.data, enabled, intervalMinutes: interval.data })})`;
  });
  adminResult("saved");
}

export async function disableSource(id: string) {
  await requireAdmin();
  await sql.begin(async (tx) => {
    const [source] = await tx<{ id: string }[]>`update sources set enabled=false, lease_token=null, lease_until=null
      where id=${id} and enabled=true returning id`;
    if (source) await tx`insert into audit_log (actor,action,object_type,object_id,summary)
      values ('admin','source.disable','source',${id},'{}'::jsonb)`;
  });
  adminResult("saved");
}

export async function saveCollection(form: FormData) {
  await requireAdmin();
  const slug = slugKey(text(form, "slug"));
  const title = text(form, "title").slice(0, 120);
  const description = text(form, "description").slice(0, 1000);
  const items = [...new Set(text(form, "items").split(/\r?\n/).map((item) => item.trim()).filter(Boolean))].slice(0, 50);
  const published = form.get("published") === "on";
  if (!slug || !title || !description || !items.length) adminResult("invalid");
  await sql.begin(async (tx) => {
    const found = await tx<{ slug: string }[]>`select slug from perks where slug in ${tx(items)}`;
    if (found.length !== items.length) throw Error("collection-items");
    const [previous] = await tx<{ slug: string }[]>`select slug from perk_collections where slug=${slug} for update`;
    await tx`insert into perk_collections (slug,title,description,items,published)
      values (${slug},${title},${description},${tx.array(items)},${published})
      on conflict (slug) do update set title=excluded.title,description=excluded.description,
        items=excluded.items,published=excluded.published,updated_at=now()`;
    await tx`insert into audit_log (actor,action,object_type,object_id,summary)
      values ('admin',${previous ? "collection.update" : "collection.create"},'collection',${slug},
        ${tx.json({ itemCount: items.length, published })})`;
  }).catch((error) => {
    if (error instanceof Error && error.message === "collection-items") adminResult("collection-items");
    throw error;
  });
  revalidatePath("/collections");
  revalidatePath(`/collections/${slug}`);
  adminResult("saved");
}

export async function deleteCollection(slug: string) {
  await requireAdmin();
  const id = slugKey(slug);
  if (!id) adminResult("invalid");
  await sql.begin(async (tx) => {
    const [collection] = await tx<{ slug: string }[]>`delete from perk_collections where slug=${id} returning slug`;
    if (collection) await tx`insert into audit_log (actor,action,object_type,object_id,summary)
      values ('admin','collection.delete','collection',${id},'{}'::jsonb)`;
  });
  revalidatePath("/collections");
  adminResult("saved");
}
