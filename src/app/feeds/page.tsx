import { Localized } from "@/components/localized";
import { subscribe } from "@/app/actions";
import { FeedLink } from "@/components/ui";
import { queryString, readFilters } from "@/lib/catalog";
export const dynamic = "force-dynamic";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("订阅"); }
export default async function Feeds({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const filterQuery = queryString(readFilters(query));
  const enabled = process.env.RESEND_API_KEY && process.env.EMAIL_FROM && (process.env.AUTH_SECRET?.length ?? 0) >= 32;
  const messages: Record<string, string> = { sent: "已处理。首次订阅请查收确认邮件。", invalid: "请输入有效邮箱。", failed: "邮件发送失败，请稍后再试。",
    limited: "订阅请求过于频繁，请稍后再试。", disabled: "邮件订阅暂未启用。", confirmed: "邮件订阅已确认。", removed: "邮件订阅已取消。" };
  const message = typeof query.result === "string" ? messages[query.result] : null;
  return <Localized><div className="wrap content-page narrow"><div className="page-heading"><div><h1>订阅福利</h1><p>通过 RSS 或邮件获取最新发布的福利。</p></div></div>
    <section className="panel"><h2>RSS</h2><p>福利库提供和筛选条件匹配的 RSS 地址。</p><FeedLink href={`/rss${filterQuery}`} label="打开 RSS feed"/></section>
    <section className="panel"><h2>邮件周报</h2>{filterQuery && <p>周报将按照当前标签、人群、城市及其他筛选条件发送；每期只包含上次发送后新增或更新的匹配福利。</p>}
      {enabled ? <form className="stacked-form" action={subscribe}><input type="hidden" name="filters" value={filterQuery}/>
        <label>邮箱<input name="email" type="email" required maxLength={250} placeholder="you@example.com"/></label><button className="button primary">订阅周报</button></form> :
        <p>邮件订阅暂未启用。</p>}
      {message && <p role="status">{message}</p>}</section></div></Localized>;
}
