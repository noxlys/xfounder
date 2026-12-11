import type { Metadata } from "next";
import { englishText } from "./translate-tree";
import { getLocale } from "./locale";

export async function localizedMetadata(title: string, description?: string, englishDescription?: string): Promise<Metadata> {
  const english = await getLocale() === "en";
  return {
    title: english ? englishText(title) : title,
    ...(description ? { description: english ? englishDescription ?? englishText(description) : description } : {}),
  };
}
