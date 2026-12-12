"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { ClientLocalized } from "./language-preference";

const pages = [
  ["/", "首页"], ["/perks", "福利库"], ["/events", "活动"],
  ["/vendors", "厂商"], ["/collections", "合集"], ["/changelog", "变更记录"],
];

export function MainNav() {
  const path = usePathname();
  return <ClientLocalized>
    <nav aria-label="主导航">{pages.map(([href, label]) => {
      const active = path === href || path.startsWith(href + "/") || (href === "/perks" && path.startsWith("/p/"));
      return <Link key={href} href={href} aria-current={active ? "page" : undefined}>{label}</Link>;
    })}</nav>
    {!["/", "/perks", "/vendors"].includes(path) && <form className="nav-search" action="/perks"><Search size={16} aria-hidden/>
      <input aria-label="全站搜索" name="q" placeholder="搜索福利"/></form>}
  </ClientLocalized>;
}
