"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, Gift, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { vendorLogo } from "@/lib/vendor-logo";
import { ClientLocalized } from "./language-preference";

type Entry = { slug: string; title: string; vendor: string; keywords: string };

function suggestions(entries: Entry[], query: string) {
  const term = query.normalize("NFKC").trim().toLowerCase();
  if (!term) return [];
  const words = term.split(/\s+/);
  return entries.flatMap((entry) => {
    const title = entry.title.toLowerCase();
    const vendor = entry.vendor.toLowerCase();
    const text = [title, vendor, entry.keywords.toLowerCase()].join(" ");
    if (!words.every((word) => text.includes(word))) return [];
    const rank = title === term ? 0 : vendor === term || title.startsWith(term) ? 1 : title.includes(term) ? 2 : 3;
    return [{ ...entry, rank }];
  }).sort((a, b) => a.rank - b.rank).slice(0, 4);
}

export function BenefitSearch({ entries }: { entries: Entry[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [shortcut, setShortcut] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = suggestions(entries, query);
  const expanded = open && matches.length > 0;
  const close = () => { setOpen(false); setActive(-1); };

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !event.isComposing) {
        event.preventDefault();
        setOpen(true);
        input.current?.focus();
        input.current?.select();
      }
    }
    document.addEventListener("keydown", focusSearch);
    setShortcut(navigator.userAgent.includes("Macintosh") ? "⌘ K" : "Ctrl K");
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  return <ClientLocalized><form className="hero-search" action="/perks" role="search" aria-label="搜索福利"
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onKeyDown={(event) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Escape") { input.current?.focus(); close(); }
      if (event.target !== input.current || !matches.length) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setOpen(true);
        const next = event.key === "ArrowDown" ? active + 1 : active <= 0 ? matches.length - 1 : active - 1;
        setActive(next % matches.length);
      } else if (event.key === "Enter" && matches[active]) {
        event.preventDefault();
        router.push(`/p/${matches[active].slug}`);
        close();
      }
    }}>
    <Search size={20} strokeWidth={1.8} aria-hidden/>
    <input ref={input} role="combobox" aria-label="搜索福利" aria-autocomplete="list" aria-expanded={expanded} aria-keyshortcuts={shortcut ? "Control+k Meta+k" : undefined}
      aria-controls={expanded ? "benefit-matches" : undefined} aria-activedescendant={expanded && active >= 0 ? `match-${active}` : undefined}
      name="q" maxLength={100} autoComplete="off" placeholder="搜索福利、厂商或关键词…" value={query}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
      onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(-1); }}/>
    {shortcut && !query && <kbd aria-hidden>{shortcut}</kbd>}
    <button type="submit" className="button primary" aria-label="搜索"><ArrowRight size={20} aria-hidden/></button>
    {expanded && <div className="suggestions" onMouseDown={(event) => event.preventDefault()}>
      <div id="benefit-matches" role="listbox" aria-label="搜索建议">
        {matches.map(({ slug, title, vendor }, i) => {
          const logo = vendorLogo(vendor);
          return <Link key={slug} id={`match-${i}`} role="option" tabIndex={-1} aria-selected={active === i}
            href={`/p/${slug}`} prefetch={false} onClick={close}>
            {logo ? <Image src={logo} width={28} height={28} alt="" unoptimized/> : <Gift size={22} aria-hidden/>}
            <span translate="no"><strong>{title}</strong><small>{vendor}</small></span><ArrowUpRight size={16} aria-hidden/>
          </Link>;
        })}
      </div>
      <button type="submit">查看所有搜索结果<ArrowRight size={15} aria-hidden/></button>
    </div>}
  </form></ClientLocalized>;
}
