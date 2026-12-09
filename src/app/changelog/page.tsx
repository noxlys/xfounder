import Link from "next/link";
import { versions } from "@/lib/catalog";
import { Empty, moment, StatusBadge } from "@/components/ui";
export const dynamic = "force-dynamic";
export const metadata = { title: "变更记录" };
export default async function Changelog() {
  const history = await versions();
  return <div className="wrap content-page narrow"><div className="page-heading"><div><h1>变更记录</h1><p>追踪首次收录、条款更新和失效记录。</p></div></div>
    <section className="panel">{history.length ? <ul className="timeline">{history.map((item) => <li key={`${item.slug}:${item.version}`}>
      <time dateTime={item.created_at.toISOString()}>{moment(item.created_at)}</time><span>
        <Link href={`/p/${item.slug}`}><strong>{item.data.title}</strong></Link>
        <small>{item.reason}</small></span><StatusBadge status={item.status}/></li>)}</ul> : <Empty>暂无变更。</Empty>}</section></div>;
}
