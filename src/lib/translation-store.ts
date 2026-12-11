import { sql } from "./db";
import type { EnglishTranslation, Perk } from "./model";
import { englishTranslationSchema, translationSourceHash, type EnglishTranslationText } from "./translations";

export async function storeEnglishTranslation({ slug, content, sourceHash, expectedUpdatedAt, state }: {
  slug: string; content: EnglishTranslationText; sourceHash: string; expectedUpdatedAt: string | null;
  state: "machine" | "reviewed";
}) {
  const data = englishTranslationSchema.parse(content);
  await sql.begin(async (tx) => {
    const [perk] = await tx<Perk[]>`select * from perks where slug=${slug} for update`;
    if (!perk || translationSourceHash(perk.data) !== sourceHash) throw Error("translation-stale");
    const [existing] = await tx<EnglishTranslation[]>`select * from perk_translations where slug=${slug} and locale='en' for update`;
    if ((existing?.updated_at.toISOString() ?? null) !== expectedUpdatedAt) throw Error("translation-stale");
    if (state === "machine" && existing?.state === "reviewed" && existing.source_hash === sourceHash) {
      throw Error("translation-reviewed-protected");
    }
    await tx`insert into perk_translations(slug,locale,title,summary,eligibility,steps,source_hash,state,reviewed_by)
      values (${slug},'en',${data.title},${data.summary},${data.eligibility},${tx.json(data.steps)},${sourceHash},${state},${state === "reviewed" ? "admin" : null})
      on conflict(slug,locale) do update set title=excluded.title,summary=excluded.summary,eligibility=excluded.eligibility,
        steps=excluded.steps,source_hash=excluded.source_hash,state=excluded.state,reviewed_by=excluded.reviewed_by,
        updated_at=greatest(clock_timestamp(),perk_translations.updated_at + interval '1 millisecond')`;
    await tx`insert into audit_log(actor,action,object_type,object_id,summary)
      values ('admin',${state === "machine" ? "translation.generate" : "translation.review"},'perk',${slug},${tx.json({ locale: "en", state, sourceHash })})`;
  });
}
