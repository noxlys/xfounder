import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import type { Perk } from "../src/lib/model";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
const schema = `xfounder_translation_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;

try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const { seedData, seeds } = await import("../data/seed");
  const { publishPerk } = await import("../src/lib/catalog");
  const { localizedPerk, translationSourceHash, translateEnglish } = await import("../src/lib/translations");
  const { attachEnglishTranslations } = await import("../src/lib/catalog");
  const { storeEnglishTranslation } = await import("../src/lib/translation-store");
  const source = seedData(seeds[0]!);
  const slug = "translation-regression";
  await scoped.begin((tx) => publishPerk(tx, { slug, data: source, status: "active", actor: "admin", reason: "Translation regression" }));
  const hash = translationSourceHash(source);
  const staleHash = `${hash[0] === "0" ? "1" : "0"}${hash.slice(1)}`;
  const translated = { title: "Translated title", summary: "Translated summary", eligibility: "Translated eligibility", steps: ["Translated step"] };
  assert.deepEqual(localizedPerk(source, null, "en"), { title: source.title, summary: source.summary,
    eligibility: source.eligibility, steps: source.steps, translationState: null });
  assert.equal(localizedPerk(source, { slug, ...translated, source_hash: staleHash, state: "reviewed", updated_at: new Date(), reviewed_by: "admin" }, "en").title, source.title);
  await storeEnglishTranslation({ slug, content: translated, sourceHash: hash, expectedUpdatedAt: null, state: "machine" });
  let rows = await attachEnglishTranslations(await scoped<Perk[]>`select * from perks where slug=${slug}`);
  assert.equal(localizedPerk(rows[0]!.data, rows[0]!.translation, "en").title, translated.title);
  assert.equal(localizedPerk(rows[0]!.data, rows[0]!.translation, "zh").title, source.title);
  assert.equal(rows[0]!.translation?.state, "machine");
  const generatedAt = rows[0]!.translation!.updated_at.toISOString();
  await assert.rejects(storeEnglishTranslation({ slug, content: { ...translated, title: "Stale edit" }, sourceHash: hash,
    expectedUpdatedAt: null, state: "reviewed" }), /translation-stale/);
  await storeEnglishTranslation({ slug, content: translated, sourceHash: hash, expectedUpdatedAt: generatedAt, state: "reviewed" });
  rows = await attachEnglishTranslations(await scoped<Perk[]>`select * from perks where slug=${slug}`);
  assert.equal(rows[0]!.translation?.state, "reviewed");
  await assert.rejects(storeEnglishTranslation({ slug, content: translated, sourceHash: hash,
    expectedUpdatedAt: rows[0]!.translation!.updated_at.toISOString(), state: "machine" }), /translation-reviewed-protected/);
  await assert.rejects(storeEnglishTranslation({ slug, content: translated, sourceHash: staleHash,
    expectedUpdatedAt: rows[0]!.translation!.updated_at.toISOString(), state: "reviewed" }), /translation-stale/);

  process.env.ANTHROPIC_API_KEY = "regression-only";
  process.env.ANTHROPIC_MODEL = "regression-model";
  const fetcher: typeof fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body));
    assert.equal(request.model, "regression-model");
    assert.equal(JSON.parse(request.messages[0].content).title, source.title);
    return Response.json({ content: [{ type: "tool_use", name: "translate", input: translated }] });
  };
  assert.deepEqual(await translateEnglish(source, fetcher), translated);
  const badFetcher: typeof fetch = async () => Response.json({ content: [{ type: "text", text: "not structured" }] });
  await assert.rejects(translateEnglish(source, badFetcher), /translation_invalid_response/);

  await scoped`update perks set data=${scoped.json({ ...source, title: "Changed source title" })} where slug=${slug}`;
  rows = await attachEnglishTranslations(await scoped<Perk[]>`select * from perks where slug=${slug}`);
  assert.equal(localizedPerk(rows[0]!.data, rows[0]!.translation, "en").title, "Changed source title");
  await assert.rejects(storeEnglishTranslation({ slug, content: translated, sourceHash: hash,
    expectedUpdatedAt: rows[0]!.translation!.updated_at.toISOString(), state: "reviewed" }), /translation-stale/);

  console.log("bilingual translation workflow regressions passed");
} finally {
  await scoped.end();
  await admin`drop schema if exists ${admin(schema)} cascade`;
  await admin.end();
}
