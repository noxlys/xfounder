import { slugKey } from "./catalog";
import type { Perk } from "./model";

export type Vendor = { slug: string; name: string; perks: Perk[] };

export function vendorDirectory(perks: Perk[]) {
  const groups = new Map<string, Vendor>();
  for (const perk of perks) {
    const name = perk.data.vendor.trim();
    const slug = slugKey(name);
    if (!slug) continue;
    const group = groups.get(slug) ?? { slug, name, perks: [] };
    group.perks.push(perk);
    groups.set(slug, group);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}
