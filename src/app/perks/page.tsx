import { Localized } from "@/components/localized";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, List, Search, SlidersHorizontal, X } from "lucide-react";
import { Empty, FeedLink, PerkCard } from "@/components/ui";
import { catalogTags, listPerks, queryString, readFilters } from "@/lib/catalog";
import { displayAudiences, displayKinds, displayStatuses } from "@/lib/model";
import { featuredTags, tagName, tagOptions } from "@/lib/tags";

import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("福利库"); }
export const dynamic = "force-dynamic";
const pageSize = 24;
const labels: Record<string, Record<string, string>> = {
  kind: displayKinds, aud: displayAudiences, status: { ...displayStatuses, all: "包含失效" },
  region: { cn: "中国大陆可用", global: "全球", limited: "地区受限", unknown: "未核实" },
  card: { yes: "需要信用卡", no: "无需信用卡" },
  mode: { online: "线上", onsite: "线下", hybrid: "混合" },
  sort: { deadline: "即将截止", value: "价值最高", confirmed: "确认最多", popular: "热度" },
};

function options(key: string) {
  return Object.entries(labels[key]!).filter(([value]) => value !== "archived")
    .map(([value, title]) => <option key={value} value={value}>{title}</option>);
}

export default async function Perks({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = readFilters(await searchParams);
  const [candidates, allTags] = await Promise.all([listPerks({ ...filters, tag: undefined }), catalogTags()]);
  const { tag } = filters;
  const compact = filters.view === "list";
  const items = tag ? candidates.filter((perk) => perk.data.tags.includes(tag)) : candidates;
  const tags = tagOptions(allTags);
  const quickTags = featuredTags.map((key) => ({
    key, count: candidates.filter((perk) => perk.data.tags.includes(key)).length,
  })).filter(({ count }) => count > 0);
  const selected = Object.entries(filters).flatMap(([key, value]) => {
    if (!value || ["view", "month", "page"].includes(key) || (key === "sort" && value === "newest")) return [];
    const label = key === "tag" ? tagName(value) : key === "min" ? `≥ $${value}` : key === "max" ? `≤ $${value}`
      : labels[key]?.[value] ?? value;
    return [{ key, label }];
  });
  const resetHref = compact ? "/perks?view=list" : "/perks";
  const filterCount = selected.filter(({ key }) => key !== "q").length;
  const updateFilter = (key: string, value?: string) => `/perks${queryString({ ...filters, [key]: value, page: undefined })}`;
  const total = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(total, Math.max(1, Number.parseInt(filters.page ?? "1", 10) || 1));
  const pageHref = (number: number) => `/perks${queryString({ ...filters, page: number === 1 ? undefined : String(number) })}`;
  const firstPage = Math.max(1, Math.min(page - 2, total - 4));
  const visiblePages = Array.from({ length: Math.min(total, 5) }, (_, i) => firstPage + i);
  const feedQuery = queryString({ ...filters, page: undefined, view: undefined });
  const rss = `/rss${feedQuery}`;
  return <Localized><div className="wrap content-page catalog-page">
    <div className="page-heading"><div><h1>福利库</h1><p>按人群、资格和可用状态查找开发者福利。</p></div><div className="button-group"><FeedLink href={rss}/><Link className="button quiet" href={`/feeds${feedQuery}`}>订阅筛选结果</Link></div></div>
    <form action="/perks" className="filter-panel" key={queryString(filters)}>
      <label className="filter-keyword"><span className="sr-only">关键词</span><span className="search-field"><Search size={17} aria-hidden/><input type="search" name="q" aria-label="关键词" defaultValue={filters.q} placeholder="厂商、标题或标签"/></span></label>
      {compact && <input type="hidden" name="view" value="list"/>}
      {filters.city && <input type="hidden" name="city" value={filters.city}/>}
      {filters.mode && <input type="hidden" name="mode" value={filters.mode}/>}
      <details className="filter-toggle">
        <summary className="button" aria-controls="more-filters">
          <SlidersHorizontal size={16} aria-hidden/>筛选{filterCount > 0 && <strong>{filterCount}</strong>}<ChevronDown size={15} aria-hidden/>
        </summary>
      </details>
      <div className="filter-options" id="more-filters">
        <label className="filter-main"><span>类型</span><select aria-label="类型" name="kind" defaultValue={filters.kind ?? ""}><option value="">所有类型</option>{options("kind")}</select></label>
        <label className="filter-main"><span>人群</span><select aria-label="人群" name="aud" defaultValue={filters.aud ?? ""}><option value="">所有人群</option>{options("aud")}</select></label>
        <label className="filter-main"><span>排序</span><select aria-label="排序" name="sort" defaultValue={filters.sort ?? "newest"}><option value="newest">最新收录</option>{options("sort")}</select></label>
        <div className="filter-extra">
          <label>状态<select name="status" defaultValue={filters.status ?? ""}><option value="">未失效</option>{options("status")}</select></label>
          <label>地区<select name="region" defaultValue={filters.region ?? ""}><option value="">所有地区</option>{options("region")}</select></label>
          <label>信用卡<select name="card" defaultValue={filters.card ?? ""}><option value="">不限</option>{options("card")}</select></label>
          <label>标签<select name="tag" defaultValue={filters.tag ?? ""}><option value="">所有标签</option>
          {tags.map((tag) => <option key={tag} value={tag}>{tagName(tag)} · {tag}</option>)}</select></label>
          <label>参考价值（USD）<span className="field-pair"><input type="number" aria-label="最低价值" name="min" min="0" step="0.01" defaultValue={filters.min} placeholder="最低"/>
            <input type="number" aria-label="最高价值" name="max" min="0" step="0.01" defaultValue={filters.max} placeholder="最高"/></span></label>
        </div>
      </div>
      <Link href={resetHref} className="filter-clear">清除筛选</Link>
      <button className="button primary filter-apply" type="submit" aria-label="应用筛选"><Search size={17} aria-hidden/><span>应用筛选</span></button>
    </form>
    <section>
      {quickTags.length > 0 && <div className="tag-row tag-quick">{quickTags.map(({ key, count }) =>
        <Link key={key} aria-current={tag === key ? "page" : undefined}
          href={updateFilter("tag", tag === key ? undefined : key)}>{tagName(key)}<small>{count}</small></Link>
      )}</div>}
      <div className="results-heading"><h2>浏览福利</h2><span>{items.length} 条福利</span>
        <nav className="view-switch" aria-label="浏览方式">
          <Link href={`/perks${queryString({ ...filters, view: undefined })}`} scroll={false} aria-label="卡片视图"
            title="卡片视图" aria-current={!compact ? "page" : undefined}><LayoutGrid size={17} aria-hidden/></Link>
          <Link href={`/perks${queryString({ ...filters, view: "list" })}`} scroll={false} aria-label="紧凑列表"
            title="紧凑列表" aria-current={compact ? "page" : undefined}><List size={18} aria-hidden/></Link>
        </nav>
      </div>
      {selected.length > 0 && <nav className="active-filters" aria-label="已选筛选条件">
        {selected.map(({ key, label }) => <Link key={key} href={updateFilter(key)}>
          <span className="sr-only">移除筛选 </span>{key === "tag" && "#"}{key === "q" ? <span translate="no">“{label}”</span> : label}<X size={14} aria-hidden/>
        </Link>)}
        {selected.length > 1 && <Link className="reset-filters" href={resetHref}>清除筛选</Link>}
      </nav>}
      {items.length ? <div className={compact ? "compact-catalog" : "cards"}>{items.slice((page - 1) * pageSize, page * pageSize).map((perk) =>
        <PerkCard key={perk.slug} perk={perk} from={pageHref(page)} filters={filters}/>)}</div> : <Empty><p>没有符合条件的福利。</p><Link href={resetHref}>清除筛选</Link></Empty>}
      {total > 1 && <nav className="pagination" aria-label="分页">
        {page > 1 && <Link href={pageHref(page - 1)} aria-label="上一页"><ChevronLeft size={16} aria-hidden/></Link>}
        {visiblePages.map((number) => <Link key={number} href={pageHref(number)}
          aria-current={number === page ? "page" : undefined}>{number}</Link>)}
        {page < total && <Link href={pageHref(page + 1)} aria-label="下一页"><ChevronRight size={16} aria-hidden/></Link>}
      </nav>}
    </section>
  </div></Localized>;
}
