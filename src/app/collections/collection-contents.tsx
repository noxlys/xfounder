import Link from "next/link";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import { Localized } from "@/components/localized";
import { Empty, PerkCard } from "@/components/ui";
import type { Perk } from "@/lib/model";

export function CollectionContents({ id, title, description, items, from, filterHref }: {
  id: string; title: string; description: string; items: Perk[]; from: string; filterHref?: string;
}) {
  return <Localized><div className="wrap content-page">
    <div className="breadcrumb"><a className="return-link" href={`/collections#${id}`}>
      <ArrowLeft size={15} aria-hidden/>返回福利合集</a></div>
    <div className="page-heading collection-heading">
      <div><h1>{title}</h1><p>{description}</p></div>
      {filterHref && <Link href={filterHref} className="button quiet"><SlidersHorizontal size={16} aria-hidden/>在福利库筛选</Link>}
    </div>
    {items.length ? <>
      <div className="results-heading"><h2>{`${items.length} 项福利`}</h2></div>
      <div className="cards">{items.map((perk) => <PerkCard key={perk.slug} perk={perk} from={from}/>)}</div>
    </> : <Empty><p>此合集中的条目目前不可用。</p><Link href="/perks">浏览福利库</Link></Empty>}
  </div></Localized>;
}
