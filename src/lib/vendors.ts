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

export const vendorInitials = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "cn", "other"];
export function vendorInitial(name: string) {
  const initial = name.normalize("NFKC").charAt(0).toUpperCase();
  if (/^[A-Z]$/.test(initial)) return initial;
  return /\p{Script=Han}/u.test(initial) ? "cn" : "other";
}

export type DirectoryQuery = { q?: string; initial?: string };

export function directoryQuery({ q, initial }: DirectoryQuery) {
  const params = new URLSearchParams();
  if (typeof q === "string" && q.trim()) params.set("q", q.trim().slice(0, 100));
  if (initial && vendorInitials.includes(initial)) params.set("initial", initial);
  return params.size ? "?" + params : "";
}
