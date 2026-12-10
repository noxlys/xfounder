import { listPerks, queryString, readFilters } from "@/lib/catalog";
import { siteUrl } from "@/lib/identity";
export const dynamic = "force-dynamic";

export const GET = async (request: Request) => {
  const filters = readFilters(new URL(request.url).searchParams);
  const items = await listPerks(filters);
  const base = siteUrl();
  const xml = (s: string) => s.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[ch]!));
  return new Response(`<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>xFounder 福利雷达</title>
<link>${xml(base + "/perks" + queryString(filters))}</link><description>开发者福利</description>
<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
<atom:link href="${xml(base + "/rss" + queryString(filters))}" rel="self" type="application/rss+xml"/>
${items.slice(0, 50).map((p) => `<item><title>${xml(p.data.title)}</title><link>${xml(base + "/p/" + encodeURIComponent(p.slug))}</link>
<guid>${xml(base + "/p/" + encodeURIComponent(p.slug))}</guid><description>${xml(`${p.data.summary} · 状态：${p.status}`)}</description>
<category>${xml(p.status)}</category><pubDate>${p.updated_at.toUTCString()}</pubDate></item>`).join("\n")}
</channel></rss>`, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=60" } });
};
