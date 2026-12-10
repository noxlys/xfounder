import Link from "next/link";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "福利合集", description: "由编辑整理的开发者福利专题合集。" };

export default async function Collections() {
  const collections = await sql<{ slug: string; title: string; description: string; items: string[] }[]>`
    select slug,title,description,items from perk_collections where published order by updated_at desc`;
  return <div className="wrap content-page"><div className="page-heading"><div><h1>福利合集</h1>
    <p>按主题整理的开发者福利与免费资源。</p></div></div>
    {collections.length ? <div className="vendor-directory">{collections.map((collection) => <Link key={collection.slug}
      className="panel collection-summary" href={`/collections/${encodeURIComponent(collection.slug)}`}>
      <strong>{collection.title}</strong><span>{collection.description}</span><small>{collection.items.length} 项福利</small>
    </Link>)}</div> : <div className="panel"><p>编辑正在整理专题合集，稍后再来看看。</p></div>}
  </div>;
}
