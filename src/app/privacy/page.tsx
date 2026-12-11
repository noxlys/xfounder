import { Localized } from "@/components/localized";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("隐私说明"); }
export default function Privacy() {
  return <Localized><div className="wrap content-page narrow"><div className="page-heading"><h1>隐私说明</h1></div>
    <div className="panel"><h2>收藏与反馈</h2><p>浏览器中的随机标识用于访客收藏和反馈。启用可信代理地址校验时，客户端地址以散列形式用于频率限制。</p>
      <h2>登录与订阅</h2><p>GitHub 登录使用基础账户资料识别收藏。邮件订阅需要确认，可随时通过周报链接退订。请勿在投稿或反馈中填写 API 密钥等敏感信息。</p>
      <h2>请求与抓取</h2><p>福利页面包含第三方官网链接。xFounder 巡检公开页面的连通性和条款变化，并遵守 robots.txt。</p></div></div></Localized>;
}
