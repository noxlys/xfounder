import { siteUrl } from "@/lib/identity";
import { listPerks } from "@/lib/catalog";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const site = siteUrl();
  const items = await listPerks({ status: "all" });
  return ["/", "/perks", "/events", "/changelog", "/feeds"].map((page) => ({ url: site + page }))
    .concat(items.map((p) => ({ url: `${site}/p/${encodeURIComponent(p.slug)}`, lastModified: p.updated_at })));
}
