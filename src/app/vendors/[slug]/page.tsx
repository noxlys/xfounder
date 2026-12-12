import { Localized } from "@/components/localized";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArrowLeft } from "lucide-react";
import { PerkCard, VendorMark } from "@/components/ui";
import { listPerks, routeSlug } from "@/lib/catalog";
import { availableStatus, closedStatus } from "@/lib/model";
import { directoryQuery, vendorDirectory, type DirectoryQuery } from "@/lib/vendors";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<DirectoryQuery> };

const findVendor = cache(async (slug: string) => {
  return vendorDirectory(await listPerks({ status: "all" })).find((vendor) => vendor.slug === slug) ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const vendor = await findVendor(routeSlug((await params).slug));
  const english = await getLocale() === "en";
  return vendor ? {
    title: english ? `${vendor.name} benefits` : `${vendor.name} 福利`,
    description: english ? `Browse available, upcoming, and expired developer benefits from ${vendor.name}.` : `查看 ${vendor.name} 的有效、即将开始及已失效开发者福利。`,
    alternates: { canonical: `/vendors/${vendor.slug}` },
  } : {};
}

export default async function VendorPage({ params, searchParams }: Props) {
  const vendor = await findVendor(routeSlug((await params).slug));
  if (!vendor) notFound();
  const query = directoryQuery(await searchParams);
  const sections = [
    { label: "可领取", items: vendor.perks.filter((perk) => availableStatus(perk.status)) },
    { label: "即将开始", items: vendor.perks.filter((perk) => perk.status === "upcoming") },
    { label: "等待状态确认", items: vendor.perks.filter((perk) => ["suspect", "paused"].includes(perk.status)) },
    { label: "已失效", items: vendor.perks.filter((perk) => closedStatus(perk.status)) },
  ];
  return <Localized><div className="wrap content-page">
    <div className="breadcrumb"><a className="return-link" href={`/vendors${query}#vendor-${vendor.slug}`}>
      <ArrowLeft size={15} aria-hidden/>返回厂商目录</a></div>
    <div className="directory-heading">
      <VendorMark perk={vendor.perks[0]!} monogram/>
      <div><h1 translate="no">{vendor.name}</h1><p>{`${vendor.perks.length} 项福利`}</p></div>
    </div>
    {sections.map(({ label, items }) => items.length > 0 && <section className="catalog-section" key={label}>
      <h2>{label}<small>{items.length}</small></h2>
      <div className="cards">{items.map((perk) => <PerkCard key={perk.slug} perk={perk} from={`/vendors/${vendor.slug}${query}`}/>)}</div>
    </section>)}
  </div></Localized>;
}
