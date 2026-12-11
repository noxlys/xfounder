import { Localized } from "@/components/localized";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PerkCard } from "@/components/ui";
import { listPerks } from "@/lib/catalog";
import { availableStatus, closedStatus } from "@/lib/model";
import { vendorDirectory } from "@/lib/vendors";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

async function findVendor(slug: string) {
  return vendorDirectory(await listPerks({ status: "all" })).find((vendor) => vendor.slug === slug) ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const vendor = await findVendor((await params).slug);
  const english = await getLocale() === "en";
  return vendor ? {
    title: english ? `${vendor.name} benefits` : `${vendor.name} 福利`,
    description: english ? `Browse available, upcoming, and expired developer benefits from ${vendor.name}.` : `查看 ${vendor.name} 的有效、即将开始及已失效开发者福利。`,
    alternates: { canonical: `/vendors/${vendor.slug}` },
  } : {};
}

export default async function VendorPage({ params }: Props) {
  const vendor = await findVendor((await params).slug);
  if (!vendor) notFound();
  const current = vendor.perks.filter((perk) => availableStatus(perk.status) || perk.status === "upcoming");
  const review = vendor.perks.filter((perk) => ["suspect", "paused"].includes(perk.status));
  const expired = vendor.perks.filter((perk) => closedStatus(perk.status));
  return <Localized><div className="wrap content-page"><div className="breadcrumb"><Link href="/vendors">福利厂商</Link><span>/</span>{vendor.name}</div>
    <div className="page-heading"><div><h1>{vendor.name} 福利</h1>
      <p>{current.length} 项可领取或即将开始 · {expired.length} 项已失效</p></div></div>
    {current.length > 0 && <section className="catalog-section"><h2>可领取与即将开始</h2><div className="cards">{current.map((perk) => <PerkCard key={perk.slug} perk={perk}/>)}</div></section>}
    {review.length > 0 && <section className="catalog-section"><h2>等待状态确认</h2><div className="cards">{review.map((perk) => <PerkCard key={perk.slug} perk={perk}/>)}</div></section>}
    {expired.length > 0 && <section className="catalog-section"><h2>已失效</h2><div className="cards">{expired.map((perk) => <PerkCard key={perk.slug} perk={perk}/>)}</div></section>}
  </div></Localized>;
}
