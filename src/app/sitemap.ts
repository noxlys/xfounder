import { siteUrl } from "@/lib/identity";
import { listPerks } from "@/lib/catalog";
import { vendorDirectory } from "@/lib/vendors";
import { sql } from "@/lib/db";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const site = siteUrl();
  const items = await listPerks({ status: "all" });
  const vendors = vendorDirectory(items);
  const collections = await sql<{ slug: string; updated_at: Date }[]>`select slug,updated_at from perk_collections where published`;
  return ["/", "/perks", "/events", "/vendors", "/collections", "/changelog", "/feeds"].map((page) => ({ url: site + page }))
    .concat(items.map((p) => ({ url: `${site}/p/${encodeURIComponent(p.slug)}`, lastModified: p.updated_at })))
    .concat(vendors.map((vendor) => ({ url: `${site}/vendors/${encodeURIComponent(vendor.slug)}` })))
    .concat(collections.map((collection) => ({ url: `${site}/collections/${encodeURIComponent(collection.slug)}`, lastModified: collection.updated_at })));
}
