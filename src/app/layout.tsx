import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Bookmark, Plus, Radio, Search } from "lucide-react";
import { siteUrl } from "@/lib/identity";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "xFounder · 开发者福利雷达", template: "%s | xFounder" },
  description: "跟踪开源计划、AI Token、云 Credits、黑客松与 Meetup。每条福利都提供官网来源与核验记录。",
  icons: { icon: "/icon.svg" },
  manifest: "/manifest.webmanifest",
  alternates: { types: { "application/rss+xml": "/rss" } },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body>
    <RegisterServiceWorker />
    <a className="skip-link" href="#main">跳到内容</a>
    <header className="topbar"><div className="wrap top-inner">
      <Link className="brand" href="/"><span className="brand-icon" aria-hidden>✕</span>xFounder</Link>
      <nav aria-label="主导航">
        <Link href="/perks">福利库</Link><Link href="/events">活动</Link><Link href="/vendors">厂商</Link><Link href="/collections">合集</Link><Link href="/changelog">变更记录</Link>
      </nav>
      <form className="nav-search" action="/perks"><Search size={15} aria-hidden/><input aria-label="全站搜索" name="q" placeholder="搜索福利"/></form>
      <div className="nav-actions">
        <Link title="我的收藏" aria-label="我的收藏" className="button icon-button" href="/me"><Bookmark size={17} aria-hidden/></Link>
        <Link className="button primary" href="/submit"><Plus size={16} aria-hidden/>提交福利</Link>
      </div>
    </div></header>
    <main id="main">{children}</main>
    <footer className="page-footer"><div className="wrap footer-inner"><span><Radio size={17} aria-hidden/> xFounder · 开发者福利雷达</span>
      <nav aria-label="页脚"><Link href="/feeds">订阅</Link><Link href="/privacy">隐私</Link><Link href="/admin">审核台 <ArrowUpRight size={13} aria-hidden /></Link></nav>
    </div></footer>
  </body></html>;
}
