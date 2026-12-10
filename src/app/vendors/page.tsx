import Link from "next/link";
import { listPerks } from "@/lib/catalog";
import { vendorDirectory } from "@/lib/vendors";

export const dynamic = "force-dynamic";
export const metadata = { title: "福利厂商", description: "按厂商浏览开发者福利、免费额度和创业计划。" };

export default async function Vendors() {
  const vendors = vendorDirectory(await listPerks({ status: "all" }));
  return <div className="wrap content-page"><div className="page-heading"><div><h1>福利厂商</h1>
    <p>按厂商查看可领取、即将开始和已失效的福利。</p></div></div>
    <div className="vendor-directory">{vendors.map((vendor) => <Link className="panel vendor-directory-item" key={vendor.slug} href={`/vendors/${vendor.slug}`}>
      <strong>{vendor.name}</strong><span>{vendor.perks.length} 项福利</span>
    </Link>)}</div>
  </div>;
}
