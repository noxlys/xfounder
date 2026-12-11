import { Localized } from "@/components/localized";
import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";
import { Empty, FeedLink, PerkCard } from "@/components/ui";
import { listPerks, queryString, readFilters } from "@/lib/catalog";
import { displayAudiences, displayKinds, displayStatuses } from "@/lib/model";
import { featuredTags, tagName, tagOptions } from "@/lib/tags";

import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("福利库"); }
export const dynamic = "force-dynamic";
const pageSize = 24;

export default async function Perks({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = readFilters(await searchParams);
  const [items, catalog] = await Promise.all([listPerks(filters), listPerks({ status: "all" })]);
  const tags = tagOptions(catalog.flatMap((perk) => perk.data.tags));
  const total = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(total, Math.max(1, Number.parseInt(filters.page ?? "1", 10) || 1));
  const rss = `/rss${queryString({ ...filters, page: undefined })}`;
  return <Localized><div className="wrap content-page">
    <div className="page-heading"><div><h1>福利库</h1><p>按人群、资格和可用状态查找开发者福利。</p></div><div className="button-group"><FeedLink href={rss}/><Link className="button quiet" href={`/feeds${queryString(filters)}`}>订阅筛选结果</Link></div></div>
    <div className="catalog-grid">
      <aside><form action="/perks" className="filter-panel">
        <div className="filter-heading"><strong><SlidersHorizontal size={16} aria-hidden/>筛选</strong><Link href="/perks">清除</Link></div>
        <label>关键词<span className="search-field"><Search size={15} aria-hidden/><input name="q" defaultValue={filters.q} placeholder="搜索厂商、标题或标签"/></span></label>
        <label>类型<select name="kind" defaultValue={filters.kind ?? ""}><option value="">所有类型</option>
          {Object.entries(displayKinds).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
        <label>人群<select name="aud" defaultValue={filters.aud ?? ""}><option value="">所有人群</option>
          {Object.entries(displayAudiences).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
        <label>状态<select name="status" defaultValue={filters.status ?? ""}><option value="">未失效</option><option value="all">包含失效</option>
          {Object.entries(displayStatuses).filter(([key]) => key !== "archived").map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
        <label>地区<select name="region" defaultValue={filters.region ?? ""}><option value="">所有地区</option>
          <option value="cn">中国大陆可用</option><option value="global">全球</option><option value="limited">地区受限</option></select></label>
        <label>信用卡<select name="card" defaultValue={filters.card ?? ""}><option value="">不限</option><option value="no">无需信用卡</option><option value="yes">需要信用卡</option></select></label>
        <label>标签<select name="tag" defaultValue={filters.tag ?? ""}><option value="">所有标签</option>
          {tags.map((tag) => <option key={tag} value={tag}>{tagName(tag)} · {tag}</option>)}</select></label>
        <label>参考价值（USD）<span className="field-pair"><input type="number" aria-label="最低价值" name="min" min="0" defaultValue={filters.min} placeholder="最低"/>
          <input type="number" aria-label="最高价值" name="max" min="0" defaultValue={filters.max} placeholder="最高"/></span></label>
        <label>排序<select name="sort" defaultValue={filters.sort ?? "newest"}><option value="newest">最新收录</option><option value="deadline">即将截止</option>
          <option value="value">价值最高</option><option value="confirmed">确认最多</option><option value="popular">热度</option></select></label>
        <button className="button primary" type="submit">应用筛选</button>
      </form></aside>
      <section>
        <div className="tag-row tag-quick">{featuredTags.map((tag) => {
          const count = catalog.filter((perk) => perk.data.tags.includes(tag)).length;
          return count > 0 && <Link key={tag} aria-current={filters.tag === tag ? "page" : undefined}
            href={`/perks?tag=${encodeURIComponent(tag)}`}>{tagName(tag)}<small>{count}</small></Link>;
        })}</div>
        <div className="results-heading"><h2>{filters.q ? `“${filters.q}” 的搜索结果` : "浏览福利"}</h2><span>{items.length} 条福利</span></div>
        {items.length ? <div className="cards catalog-cards">{items.slice((page - 1) * pageSize, page * pageSize).map((perk) =>
          <PerkCard key={perk.slug} perk={perk}/>)}</div> : <Empty><p>没有符合条件的福利。</p><Link href="/perks">清除筛选</Link></Empty>}
        {total > 1 && <nav className="pagination" aria-label="分页">
          {page > 1 && <Link href={`/perks${queryString({ ...filters, page: String(page - 1) })}`}>上一页</Link>}
          <span>{page} / {total}</span>
          {page < total && <Link href={`/perks${queryString({ ...filters, page: String(page + 1) })}`}>下一页</Link>}
        </nav>}
      </section>
    </div>
  </div></Localized>;
}
