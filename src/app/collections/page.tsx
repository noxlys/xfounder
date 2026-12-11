import { Localized } from "@/components/localized";
import Link from "next/link";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("福利合集", "由编辑整理的开发者福利专题合集。", "Collections of developer benefits curated by editors."); }

export default async function Collections() {
  const collections = await sql<{ slug: string; title: string; description: string; items: string[] }[]>`
    select slug,title,description,items from perk_collections where published order by updated_at desc`;
  return <Localized><div className="wrap content-page"><div className="page-heading"><div><h1>福利合集</h1>
    <p>按主题整理的开发者福利与免费资源。</p></div></div>
    {collections.length ? <div className="vendor-directory">{collections.map((collection) => <Link key={collection.slug}
      className="panel collection-summary" href={`/collections/${encodeURIComponent(collection.slug)}`}>
      <strong>{collection.title}</strong><span>{collection.description}</span><small>{collection.items.length} 项福利</small>
    </Link>)}</div> : <div className="panel"><p>编辑正在整理专题合集，稍后再来看看。</p></div>}
  </div></Localized>;
}
