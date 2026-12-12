import Link from "next/link";
import { ArrowUpRight, CircleCheck, Search, X } from "lucide-react";
import { Empty, VendorMark } from "@/components/ui";
import { Localized } from "@/components/localized";
import { listPerks } from "@/lib/catalog";
import { getLocale } from "@/lib/locale";
import { availableStatus, normalizeText } from "@/lib/model";
import { localizedMetadata } from "@/lib/page-metadata";
import { localizedPerk } from "@/lib/translations";
import { directoryQuery, vendorDirectory, vendorInitial, vendorInitials, type DirectoryQuery } from "@/lib/vendors";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return localizedMetadata("福利厂商", "按厂商浏览开发者福利、免费额度和创业计划。", "Browse developer benefits, free credits, and startup programs by vendor."); }

export default async function Vendors({ searchParams }: { searchParams: Promise<DirectoryQuery> }) {
  const [params, perks, locale] = await Promise.all([searchParams, listPerks({ status: "all" }), getLocale()]);
  const query = directoryQuery(params);
  const { q, initial } = Object.fromEntries(new URLSearchParams(query));
  const words = q ? normalizeText(q).split(" ") : [];
  const results = vendorDirectory(perks).filter((vendor) => {
    if (!words.length) return true;
    const text = normalizeText([vendor.name, ...vendor.perks.flatMap(({ data, translation }) =>
      [data.title, localizedPerk(data, translation, locale).title, ...data.aliases])].join(" "));
    return words.every((word) => text.includes(word));
  }).map((vendor) => ({
    ...vendor, initial: vendorInitial(vendor.name), available: vendor.perks.filter((perk) => availableStatus(perk.status)).length,
  }));
  const initials = new Set(results.map((vendor) => vendor.initial));
  const vendors = initial ? results.filter((vendor) => vendor.initial === initial)
    : results.sort((a, b) => b.available - a.available || b.perks.length - a.perks.length);

  return <Localized><div className="wrap content-page directory-page">
    <div className="page-heading">
      <div><h1>福利厂商</h1><p>按厂商查看可领取、即将开始和已失效的福利。</p></div>
      <form role="search" aria-label="搜索厂商" action="/vendors" className="directory-search" key={query}>
        <Search aria-hidden size={18}/>
        <input type="search" name="q" aria-label="搜索厂商" placeholder="搜索厂商、别名或福利名称" maxLength={100} defaultValue={q}/>
        <button className="button primary">搜索</button>
      </form>
    </div>
    <nav className="directory-index" aria-label="按首字母筛选">
      <Link href={`/vendors${directoryQuery({ q })}`} aria-current={!initial ? "page" : undefined} scroll={false}>全部</Link>
      {vendorInitials.map((key) => {
        if (key === "other" && !initials.has(key)) return null;
        const label = key === "cn" ? (locale === "en" ? "Chinese" : "中文") : key === "other" ? "其他" : key;
        return initials.has(key) ? <Link key={key} href={`/vendors${directoryQuery({ q, initial: key })}`}
          aria-current={initial === key ? "page" : undefined} scroll={false} prefetch={false}>{label}</Link>
          : <span key={key} aria-hidden>{label}</span>;
      })}
    </nav>
    <div className="directory-results">
      <h2>{q ? `“${q}” 的搜索结果` : initial ? "筛选结果" : "全部厂商"}</h2>
      <span>{`${vendors.length} 家厂商`}</span>
      {query && <Link href="/vendors"><X size={14} aria-hidden/>清除筛选</Link>}
    </div>
    {vendors.length ? <div className="vendor-directory">{vendors.map((vendor) =>
      <Link className="vendor-directory-item" id={`vendor-${vendor.slug}`} key={vendor.slug}
        href={`/vendors/${encodeURIComponent(vendor.slug)}${query}`} prefetch={false}>
        <VendorMark perk={vendor.perks[0]!} monogram/>
        <div>
          <strong translate="no">{vendor.name}</strong>
          <small>
            {vendor.available < vendor.perks.length && `${vendor.perks.length} 项福利`}
            {vendor.available > 0 && <span><CircleCheck size={13} aria-hidden/>{`${vendor.available} 项可领取`}</span>}
          </small>
        </div>
        <ArrowUpRight size={16} aria-hidden/>
      </Link>)}</div>
      : <Empty><p>没有找到匹配的厂商。</p><Link href="/perks">浏览福利库</Link></Empty>}
  </div></Localized>;
}
