import { queryString, readFilters, slugKey } from "./catalog";
import { directoryQuery } from "./vendors";

// Only reconstruct known internal destinations. Discard unrelated parameters.
export function benefitOrigin(from: unknown) {
  if (typeof from !== "string") return;
  const [path = "", query] = from.split("?", 2);
  const params = new URLSearchParams(query);
  if (path === "/perks") {
    const filters = readFilters(params);
    return { href: "/perks" + queryString(filters), label: "返回福利库" };
  }
  if (path === "/") {
    const category = params.get("category");
    const href = category && /^[a-z]{1,24}$/.test(category) ? `/?category=${category}` : "/";
    return { href, label: "返回首页" };
  }
  if (path === "/collections") {
    const topic = params.get("topic");
    if (topic && /^[a-z]{1,24}$/.test(topic)) return { href: `/collections?topic=${topic}`, label: "返回专题" };
  }
  const match = path.match(/^\/(vendors|collections)\/([^/]+)$/);
  if (match?.[2] && slugKey(match[2]) === match[2]) {
    if (match[1] === "collections") return { href: path, label: "返回合集" };
    const query = directoryQuery(Object.fromEntries(params));
    return { href: path + query, label: "返回厂商福利" };
  }
  if (path === "/me") {
    const tab = params.get("tab");
    const href = tab === "claimed" || tab === "unclaimed" ? `/me?tab=${tab}` : "/me";
    return { href, label: "返回我的收藏" };
  }
}

export function benefitHref(slug: string, from?: string, extra?: Record<string, string>) {
  const params = new URLSearchParams(extra);
  if (from) params.set("from", from);
  return `/p/${encodeURIComponent(slug)}${params.size ? "?" + params : ""}`;
}
