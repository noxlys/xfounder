import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollectionContents } from "../collection-contents";
import { sql } from "@/lib/db";
import { listPerks, routeSlug } from "@/lib/catalog";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
type Collection = { slug: string; title: string; description: string; items: string[] };

const getCollection = cache(async (slug: string) => {
  const [collection] = await sql<Collection[]>`select slug,title,description,items from perk_collections
    where slug=${slug} and published`;
  return collection ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const collection = await getCollection(routeSlug((await params).slug));
  return collection ? {
    title: collection.title,
    description: collection.description,
    alternates: { canonical: `/collections/${collection.slug}` },
  } : {};
}

export default async function CollectionPage({ params }: Props) {
  const collection = await getCollection(routeSlug((await params).slug));
  if (!collection) notFound();
  const perks = await listPerks({ status: "all" });
  const bySlug = new Map(perks.map((perk) => [perk.slug, perk]));
  const items = collection.items.flatMap((slug) => bySlug.has(slug) ? [bySlug.get(slug)!] : []);
  return <CollectionContents id={`collection-${collection.slug}`} title={collection.title} description={collection.description}
    items={items} from={`/collections/${collection.slug}`}/>;
}
