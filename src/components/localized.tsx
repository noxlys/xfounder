import { getLocale } from "@/lib/locale";
import { englishText, translateTree } from "@/lib/translate-tree";

/** Translate UI text at its rendering boundary, not in a client-side DOM observer. */
export async function Localized({ children }: { children: React.ReactNode }) {
  return await getLocale() === "en" ? translateTree(children, englishText) : children;
}
