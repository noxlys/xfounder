import { Localized } from "@/components/localized";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PerkCard } from "@/components/ui";
import { sql } from "@/lib/db";
import { listPerks } from "@/lib/catalog";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
type Collection = { slug: string; title: string; description: string; items: string[] };

async function getCollection(slug: string) {
  const [collection] = await sql<Collection[]>`select slug,title,description,items from perk_collections
    where slug=${slug} and published`;
  return collection ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const collection = await getCollection((await params).slug);
  return collection ? {
    title: collection.title,
    description: collection.description,
    alternates: { canonical: `/collections/${collection.slug}` },
  } : {};
}

export default async function CollectionPage({ params }: Props) {
  const collection = await getCollection((await params).slug);
  if (!collection) notFound();
  const perks = await listPerks({ status: "all" });
  const bySlug = new Map(perks.map((perk) => [perk.slug, perk]));
  const items = collection.items.flatMap((slug) => bySlug.has(slug) ? [bySlug.get(slug)!] : []);
  return <Localized><div className="wrap content-page"><div className="breadcrumb"><Link href="/collections">福利合集</Link><span>/</span>{collection.title}</div>
    <div className="page-heading"><div><h1>{collection.title}</h1><p>{collection.description}</p></div></div>
    {items.length ? <div className="cards">{items.map((perk) => <PerkCard key={perk.slug} perk={perk}/>)}</div>
      : <div className="panel"><p>此合集中的条目目前不可用。</p></div>}
  </div></Localized>;
}
