import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const channelProviders = ["discord", "feishu", "telegram"] as const;
export type ChannelProvider = typeof channelProviders[number];
const key = () => {
  if ((process.env.AUTH_SECRET?.length ?? 0) < 32) throw Error("AUTH_SECRET required");
  return createHash("sha256").update(process.env.AUTH_SECRET!).digest();
};

export function validateChannelSecret(provider: ChannelProvider, value: string) {
  if (provider === "telegram") {
    const [token, chat, extra] = value.trim().split(/\s+/);
    if (!token || !/^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(token) || !chat || extra
      || !/^(?:-?\d{1,20}|@[A-Za-z0-9_]{5,32})$/.test(chat)) throw Error("channel_secret_invalid");
    return `${token}\n${chat}`;
  }
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw Error("channel_secret_invalid"); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw Error("channel_secret_invalid");
  if (provider === "discord" && !["discord.com", "discordapp.com"].includes(url.hostname)) throw Error("channel_secret_invalid");
  if (provider === "discord" && !/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(url.pathname)) throw Error("channel_secret_invalid");
  if (provider === "feishu" && url.hostname !== "open.feishu.cn") throw Error("channel_secret_invalid");
  if (provider === "feishu" && !/^\/open-apis\/bot\/v2\/hook\/[A-Fa-f0-9-]{20,80}$/.test(url.pathname)) throw Error("channel_secret_invalid");
  return url.href;
}

export function encryptChannelSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${ciphertext.toString("hex")}`;
}

export function decryptChannelSecret(value: string) {
  const [version, iv, tag, payload] = value.split(":");
  if (version !== "v1" || !iv || !tag || !payload || !/^[a-f0-9]{24}$/.test(iv)
    || !/^[a-f0-9]{32}$/.test(tag) || !/^(?:[a-f0-9]{2})+$/.test(payload)) throw Error("channel_ciphertext_invalid");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "hex"));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(payload, "hex")), decipher.final()]).toString("utf8");
}

export type ChannelMessage = { title: string; deadline: string | null; verifiedAt: string | null; url: string };
export function channelPayload(provider: ChannelProvider, message: ChannelMessage) {
  const text = [message.title, message.deadline ? `截止：${message.deadline}` : null,
    message.verifiedAt ? `核验：${message.verifiedAt}` : null, message.url].filter(Boolean).join("\n");
  if (provider === "discord") return { content: text.slice(0, 1900), allowed_mentions: { parse: [] } };
  if (provider === "feishu") return { msg_type: "text", content: { text: text.slice(0, 4000) } };
  return { text: text.slice(0, 4000), disable_web_page_preview: false };
}

export async function sendChannelMessage(provider: ChannelProvider, secret: string, message: ChannelMessage, fetcher: typeof fetch = fetch) {
  let url: string;
  let body: unknown;
  if (provider === "telegram") {
    const [token, chat_id] = validateChannelSecret(provider, secret).split("\n");
    url = `https://api.telegram.org/bot${token}/sendMessage`;
    body = { chat_id, ...channelPayload(provider, message) };
  } else {
    url = validateChannelSecret(provider, secret);
    body = channelPayload(provider, message);
  }
  const response = await fetcher(url, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000), redirect: "error" });
  if (!response.ok) throw Error(`provider_http_${response.status}`);
}

export function deliveryError(error: unknown) {
  return error instanceof Error && /^provider_http_\d{3}$/.test(error.message) ? error.message : "provider_unavailable";
}
