import { cookies } from "next/headers";

export type Locale = "zh" | "en";
export async function getLocale(): Promise<Locale> {
  return (await cookies()).get("xf_lang")?.value === "en" ? "en" : "zh";
}
