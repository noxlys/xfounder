import { Localized } from "@/components/localized";
import Link from "next/link";
import { deleteChannelSubscription, saveChannelSubscription } from "@/app/actions";
import { getIdentity } from "@/lib/identity";
import { sql } from "@/lib/db";
import { channelProviders } from "@/lib/channels";

export const dynamic = "force-dynamic";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("通知订阅"); }

const providerName = { discord: "Discord", feishu: "飞书", telegram: "Telegram" };
const results: Record<string, string> = {
  saved: "已验证并保存订阅。", removed: "订阅已取消。", invalid: "提交的信息无效，请重试。",
  "invalid-secret": "凭据格式不正确。", limited: "操作过于频繁，请稍后再试。",
  "delivery-failed": "测试消息发送失败，请确认凭据、机器人权限和网络后重试。",
  "login-required": "请先登录 GitHub。",
};

export default async function Notifications({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const identity = await getIdentity();
  const [{ result }, subscriptions] = await Promise.all([
    searchParams,
    identity?.signedIn ? sql<{ id: string; provider: typeof channelProviders[number]; filters: Record<string, string>;
      enabled: boolean; created_at: Date; updated_at: Date }[]>`
      select id,provider,filters,enabled,created_at,updated_at from channel_subscriptions
      where identity=${identity.key} order by created_at` : Promise.resolve([]),
  ]);
  return <Localized><div className="wrap content-page narrow">
    <div className="page-heading"><div><h1>通知订阅</h1><p>福利发布或更新时，按标签、人群与城市筛选并发送到你的频道。</p></div>
      <Link className="button quiet" href="/me">返回我的收藏</Link></div>
    {result && <p className="panel" role="status">{results[result] ?? "操作未完成。"}</p>}
    {!identity?.signedIn ? <section className="panel stack"><p>需要登录 GitHub，订阅会绑定到当前账户。</p>
      <Link className="button primary" href="/me">登录 GitHub</Link></section> : <>
      <section className="panel stack"><h2>新增通知订阅</h2>
        {channelProviders.map((provider) => <form className="stack" action={saveChannelSubscription} key={provider}>
          <input type="hidden" name="provider" value={provider}/>
          <h3>{providerName[provider]}</h3>
          {provider === "telegram" ? <label>Bot token 与 chat ID（以空格分隔）<input name="secret" type="password" autoComplete="off" required
            placeholder="123456:token… -1001234567890"/></label> :
            <label>{provider === "discord" ? "Discord webhook URL" : "飞书自定义机器人 webhook URL"}
              <input name="secret" type="password" autoComplete="off" required placeholder="https://…"/></label>}
          <label>标签 slug（可选）<input name="tag" maxLength={100} placeholder="ai"/></label>
          <label>适用人群（可选）<select name="aud" defaultValue=""><option value="">全部人群</option>
            <option value="everyone">所有开发者</option><option value="oss_maintainer">开源维护者</option>
            <option value="student">学生</option><option value="startup">创业团队</option></select></label>
          <label>城市（可选）<input name="city" maxLength={100} placeholder="上海"/></label>
          <button className="button primary" type="submit">发送测试消息并订阅</button>
        </form>)}
      </section>
      <section className="panel stack"><h2>已订阅频道</h2>{subscriptions.length ? subscriptions.map((subscription) => <article className="stack" key={subscription.id}>
        <h3>{providerName[subscription.provider]}</h3>
        <p>筛选：{Object.entries(subscription.filters).map(([key, value]) => `${key}=${value}`).join(" · ") || "全部福利"}</p>
        <p>已启用；凭据已加密保存，不会在页面显示。</p>
        <form action={deleteChannelSubscription.bind(null, subscription.id)}>
          <button className="button quiet" type="submit">取消订阅</button>
        </form>
      </article>) : <p>还没有通知订阅。</p>}</section>
      <aside className="panel"><strong>投递与隐私</strong><p>添加和更换凭据时会先发送测试消息；失败时不会保存。福利通知按福利版本去重，服务故障会退避重试最多 8 次。取消订阅会删除凭据并清理尚未发送的通知。</p></aside>
    </>}
  </div></Localized>;
}
