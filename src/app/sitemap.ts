import { siteUrl } from "@/lib/identity";
import { listPerks } from "@/lib/catalog";
import { vendorDirectory } from "@/lib/vendors";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const site = siteUrl();
  const items = await listPerks({ status: "all" });
  const vendors = vendorDirectory(items);
  return ["/", "/perks", "/events", "/vendors", "/changelog", "/feeds"].map((page) => ({ url: site + page }))
    .concat(items.map((p) => ({ url: `${site}/p/${encodeURIComponent(p.slug)}`, lastModified: p.updated_at })))
    .concat(vendors.map((vendor) => ({ url: `${site}/vendors/${encodeURIComponent(vendor.slug)}` })));
}
