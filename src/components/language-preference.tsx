"use client";

import { createContext, useContext } from "react";
import { Globe2 } from "lucide-react";
import { englishText, translateTree } from "@/lib/translate-tree";

const LocaleContext = createContext<"zh" | "en">("zh");

export function LocaleProvider({ locale, children }: { locale: "zh" | "en"; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function ClientLocalized({ children }: { children: React.ReactNode }) {
  const locale = useContext(LocaleContext);
  return translateTree(children, locale === "en" ? englishText : (text) => text);
}

export function LanguagePreference({ locale }: { locale: "zh" | "en" }) {
  return <button className="button quiet language-toggle" type="button" aria-label={locale === "en" ? "中文 · Switch to Chinese" : "EN · Switch to English"}
    onClick={() => {
      const secure = location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `xf_lang=${locale === "en" ? "zh" : "en"}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
      location.reload();
    }}><Globe2 size={17} aria-hidden/>{locale === "en" ? "中文" : "EN"}</button>;
}
