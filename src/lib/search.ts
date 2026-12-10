import type { Perk } from "./model";

const indexName = () => process.env.MEILI_INDEX ?? "perks";
const enabled = () => process.env.SEARCH_PROVIDER === "meilisearch" && Boolean(process.env.MEILI_URL);

export async function meiliRequest(path: string, init?: RequestInit) {
  const base = process.env.MEILI_URL;
  if (!base) throw Error("Search is not configured");
  const url = new URL(base);
  if (url.username || url.password || (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw Error("Search requires HTTPS or a local service");
  }
  const response = await fetch(new URL(path, url), { ...init, signal: AbortSignal.timeout(5000),
    headers: { "content-type": "application/json", ...(process.env.MEILI_API_KEY ? { authorization: `Bearer ${process.env.MEILI_API_KEY}` } : {}), ...init?.headers } });
  if (!response.ok) throw Error(`Search HTTP ${response.status}`);
  return response.status === 204 ? null : response.json();
}

export async function meiliTask(path: string, method: string, body?: unknown) {
  const task = await meiliRequest(path, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const state = await meiliRequest(`/tasks/${task.taskUid}`);
    if (state.status === "succeeded") return;
    if (state.status === "failed" || state.status === "canceled") throw Error("Search task failed");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw Error("Search task timed out");
}

export function searchDocument(perk: Perk) {
  return { id: perk.slug, slug: perk.slug, version: perk.version, title: perk.data.title,
    vendor: perk.data.vendor, summary: perk.data.summary, value: perk.data.value,
    eligibility: perk.data.eligibility, tags: perk.data.tags, audiences: perk.data.audiences,
    aliases: perk.data.aliases, city: perk.data.city, status: perk.status };
}

export async function meiliSearch(query: string): Promise<string[] | null> {
  if (!enabled()) return null;
  try {
    const result = await meiliRequest(`/indexes/${encodeURIComponent(indexName())}/search`, {
      method: "POST", body: JSON.stringify({ q: query, limit: 1000, attributesToRetrieve: ["slug"] }),
    });
    if (!Array.isArray(result.hits) || !result.hits.every((hit: { slug?: unknown }) => typeof hit.slug === "string")) return null;
    return result.hits.map((hit: { slug: string }) => hit.slug);
  } catch { return null; }
}

export async function syncSearchDocument(perk: Perk) {
  const index = encodeURIComponent(indexName());
  if (perk.status === "archived") await meiliTask(`/indexes/${index}/documents/delete-batch`, "POST", [perk.slug]);
  else await meiliTask(`/indexes/${index}/documents?primaryKey=id`, "POST", [searchDocument(perk)]);
}

export async function rebuildSearchIndex(perks: Perk[]) {
  // Build into a temporary index; readers retain the old index until the atomic swap succeeds.
  const name = indexName();
  const temporary = `${name}_rebuild_${Date.now()}`;
  await meiliTask(`/indexes/${temporary}/documents?primaryKey=id`, "POST", perks.filter((perk) => perk.status !== "archived").map(searchDocument));
  await meiliTask(`/indexes/${temporary}/settings`, "PATCH", {
    searchableAttributes: ["title", "vendor", "aliases", "tags", "summary", "eligibility", "city", "audiences"],
    pagination: { maxTotalHits: 1000 },
  });
  try { await meiliRequest(`/indexes/${encodeURIComponent(name)}`); }
  catch { await meiliTask("/indexes", "POST", { uid: name, primaryKey: "id" }); }
  await meiliTask("/swap-indexes", "POST", [{ indexes: [name, temporary] }]);
  await meiliTask(`/indexes/${temporary}`, "DELETE");
}
