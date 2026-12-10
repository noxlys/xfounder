import type { PerkData } from "./model";

function hostMatches(host: string, trustedHost: string) {
  return host === trustedHost || host.endsWith(`.${trustedHost}`);
}

export function untrustedPerkLinks(data: PerkData, anchors: string[] = []) {
  const trustedHosts = new Set([
    ...anchors,
    data.officialUrl,
  ].flatMap((value) => {
    try { return [new URL(value).hostname.toLowerCase().replace(/^www\./, "")]; }
    catch { return []; }
  }));
  for (const item of (process.env.ALLOWED_EXTERNAL_DOMAINS ?? "").split(",")) {
    const raw = item.trim().toLowerCase().replace(/^www\./, "");
    const host = raw.startsWith("*.") ? raw.slice(2) : raw;
    if (host && /^[a-z0-9.-]+$/.test(host) && !host.startsWith(".") && !host.endsWith(".")) trustedHosts.add(host);
  }

  const urls = [data.officialUrl, data.applyUrl, ...data.evidence.map((item) => item.url)];
  return [...new Set(urls.filter((value) => {
    try {
      const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
      return ![...trustedHosts].some((trusted) => hostMatches(host, trusted));
    } catch { return true; }
  }))];
}
