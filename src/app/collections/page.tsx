import Link from "next/link";
import { ArrowUpRight, Cloud, CodeXml, Database, GraduationCap, Rocket, Sparkles, type LucideIcon } from "lucide-react";
import { Localized } from "@/components/localized";
import { Empty, VendorMark } from "@/components/ui";
import { listPerks, matchesFilters, queryString } from "@/lib/catalog";
import { sql } from "@/lib/db";
import type { Filters, Perk } from "@/lib/model";
import { localizedMetadata } from "@/lib/page-metadata";
import { vendorLogo } from "@/lib/vendor-logo";
import { CollectionContents } from "./collection-contents";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ topic?: string }> };
type Topic = { key: string; title: string; description: string; filters: Filters; icon: LucideIcon };
const topics: Topic[] = [
  { key: "ai", title: "AI 工具与模型", description: "探索模型 API、语音识别和创作工具的免费额度。", filters: { tag: "ai" }, icon: Sparkles },
  { key: "cloud", title: "云服务与部署", description: "从静态网站到云函数，找到适合项目的托管方案。", filters: { tag: "cloud" }, icon: Cloud },
  { key: "students", title: "学生开发者", description: "凭学生身份申请开发工具、设计软件和云资源。", filters: { aud: "student" }, icon: GraduationCap },
  { key: "oss", title: "开源维护者", description: "为开源项目寻找资金、基础设施和协作工具支持。", filters: { aud: "oss_maintainer" }, icon: CodeXml },
  { key: "startups", title: "创业团队", description: "查看面向早期团队的云抵扣金和软件优惠。", filters: { aud: "startup" }, icon: Rocket },
  { key: "database", title: "数据库与存储", description: "比较托管数据库和向量检索服务的免费方案。", filters: { tag: "database" }, icon: Database },
];

export async function generateMetadata({ searchParams }: Props) {
  const { topic } = await searchParams;
  const selected = topics.find(({ key }) => key === topic);
  return selected ? localizedMetadata(selected.title, selected.description)
    : localizedMetadata("福利合集", "按主题整理的开发者福利与免费资源。");
}

function CollectionTile({ id, title, description, href, items, icon: Icon }: {
  id: string; title: string; description: string; href: string; items: Perk[]; icon: LucideIcon;
}) {
  const marks = new Map<string, Perk>();
  for (const perk of items) {
    if (vendorLogo(perk.data.vendor)) marks.set(perk.data.vendor, perk);
    if (marks.size === 4) break;
  }
  return <Localized><Link id={id} className="collection-tile" href={href}>
    <div className="topic-cover" aria-hidden>
      <svg viewBox="0 0 240 112" fill="none">
        <ellipse cx="120" cy="56" rx="101" ry="21" transform="rotate(-14 120 56)" stroke="currentColor" strokeDasharray="4 4"/>
        <path d="M36 24q10 0 10-11 0 11 10 11-10 0-10 11 0-11-10-11M185 82q12 0 12-14 0 14 12 14-12 0-12 14 0-14-12-14" fill="currentColor"/>
        <circle cx="62" cy="91" r="4" fill="var(--topic-accent)" stroke="currentColor" strokeWidth="1.6"/>
        <circle cx="180" cy="23" r="3" fill="currentColor"/>
        <path d="m74 40 9 2m-11 8 10-1m78 17 9 1m-10 4 7 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>
      <span><Icon size={38} strokeWidth={2.2}/></span>
    </div>
    <div className="topic-info">
      <h2>{title}<ArrowUpRight size={20} aria-hidden/></h2>
      <p>{description}</p>
      <div className="topic-foot">
        <span aria-hidden>{Array.from(marks, ([vendor, perk]) => <VendorMark key={vendor} perk={perk}/>)}</span>
        <strong>{`${items.length} 项福利`}</strong>
      </div>
    </div>
  </Link></Localized>;
}

export default async function Collections({ searchParams }: Props) {
  const { topic } = await searchParams;
  const selected = topics.find(({ key }) => key === topic);
  if (selected) return <CollectionContents id={`topic-${selected.key}`} title={selected.title} description={selected.description}
    items={await listPerks(selected.filters)} from={`/collections?topic=${selected.key}`} filterHref={`/perks${queryString(selected.filters)}`}/>;

  const [collections, catalog] = await Promise.all([
    sql<{ slug: string; title: string; description: string; items: string[] }[]>`
      select slug,title,description,items from perk_collections where published order by updated_at desc`,
    listPerks({ status: "all" }),
  ]);
  const bySlug = new Map(catalog.map((perk) => [perk.slug, perk]));
  const groups = topics.map((entry) => ({ ...entry, items: catalog.filter((perk) => matchesFilters(perk, entry.filters)) }))
    .filter(({ items }) => items.length > 0);
  return <Localized><div className="wrap content-page">
    <div className="page-heading"><div><h1>福利合集</h1><p>按主题整理的开发者福利与免费资源。</p></div></div>
    {collections.length > 0 && <section className="catalog-section">
      <h2>编辑精选</h2>
      <div className="topic-grid">{collections.map(({ slug, title, description, items }) =>
        <CollectionTile key={slug} id={`collection-${slug}`} title={title} description={description} icon={Sparkles}
          items={items.flatMap((item) => bySlug.get(item) ?? [])} href={`/collections/${encodeURIComponent(slug)}`}/>)}</div>
    </section>}
    {groups.length > 0 && <section className="catalog-section">
      {collections.length > 0 && <h2>按主题浏览</h2>}
      <div className="topic-grid">{groups.map(({ key, title, description, icon, items }) =>
        <CollectionTile key={key} id={`topic-${key}`} title={title} description={description} items={items}
          icon={icon} href={`/collections?topic=${key}`}/>)}</div>
    </section>}
    {!groups.length && !collections.length && <Empty><p>编辑正在整理专题合集，稍后再来看看。</p><Link href="/perks">浏览福利库</Link></Empty>}
  </div></Localized>;
}
