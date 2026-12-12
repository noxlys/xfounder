// Local CC0 marks from Gil Barbara's SVG Logos, via @iconify-json/logos 1.2.21.
// Use a category icon for providers without a bundled mark.
const logos = new Set([
  "adobe", "akamai", "algolia", "amplitude", "asana", "atlassian", "auth0", "aws",
  "cartesia", "cerebras", "chroma", "clickhouse", "clickup", "cloudflare", "cloudinary", "datadog",
  "deepgram", "deno", "descript", "docker", "elevenlabs", "eventbrite", "figma", "framer",
  "github", "gitkraken", "grafana", "grammarly", "groq", "ibm", "intercom", "jetbrains",
  "langchain", "linear", "microsoft", "miro", "mixpanel", "monday", "mongodb", "neon",
  "netlify", "new-relic", "ngrok", "nhost", "notion", "nvidia", "obsidian", "openrouter",
  "oracle", "pinecone", "posthog", "postman", "qdrant", "railway", "resend", "sentry",
  "slack", "supabase", "tailscale", "twilio", "unity", "vercel", "weaviate", "zendesk",
]);

export function vendorLogo(vendor: string) {
  const key = vendor === "Grafana Labs" ? "grafana" : vendor.toLowerCase().replaceAll(" ", "-").replace(/\.com$/, "");
  return logos.has(key) ? `/vendors/${key}.svg` : undefined;
}
