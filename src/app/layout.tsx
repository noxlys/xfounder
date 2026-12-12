import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Bookmark, Plus, Radio } from "lucide-react";
import { MainNav } from "@/components/main-nav";
import { siteUrl } from "@/lib/identity";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { LanguagePreference, LocaleProvider } from "@/components/language-preference";
import { Localized } from "@/components/localized";
import { getLocale } from "@/lib/locale";
import "./globals.css";
import "./directory.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const english = locale === "en";
  return {
  metadataBase: new URL(siteUrl()),
  title: { default: english ? "xFounder · Developer Benefits Radar" : "xFounder · 开发者福利雷达", template: english ? "%s | xFounder" : "%s | xFounder" },
  description: english ? "Track open source programs, AI credits, cloud credits, hackathons, and developer events. Every benefit has an official source and verification history."
    : "跟踪开源计划、AI Token、云 Credits、黑客松与 Meetup。每条福利都提供官网来源与核验记录。",
  icons: { icon: "/icon.svg" },
  manifest: "/manifest.webmanifest",
  alternates: { types: { "application/rss+xml": "/rss" } },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return <html lang={locale === "en" ? "en" : "zh-CN"}><body><LocaleProvider locale={locale}><Localized>
    <RegisterServiceWorker />
    <a className="skip-link" href="#main">跳到内容</a>
    <header className="topbar"><div className="wrap top-inner">
      <Link className="brand" href="/"><span className="brand-icon" aria-hidden/>xFounder</Link>
      <MainNav />
      <div className="nav-actions">
        <LanguagePreference locale={locale}/>
        <Link title="我的收藏" aria-label="我的收藏" className="button icon-button" href="/me"><Bookmark size={19} aria-hidden/></Link>
        <Link className="button primary" href="/submit" aria-label="提交福利">
          <Plus size={16} aria-hidden/>{locale === "en" ? <span>Submit<span className="submit-suffix"> a benefit</span></span> : "提交福利"}
        </Link>
      </div>
    </div></header>
    <main id="main">{children}</main>
    <footer className="page-footer"><div className="wrap footer-inner"><span><Radio size={17} aria-hidden/> xFounder · 开发者福利雷达</span>
      <nav aria-label="页脚"><Link href="/feeds">订阅</Link><Link href="/privacy">隐私</Link><Link href="/admin">审核台 <ArrowUpRight size={13} aria-hidden /></Link></nav>
    </div></footer>
  </Localized></LocaleProvider></body></html>;
}
