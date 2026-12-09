import { siteUrl } from "@/lib/identity";
export default function robots() {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/me", "/api/"] }, sitemap: `${siteUrl()}/sitemap.xml` };
}
