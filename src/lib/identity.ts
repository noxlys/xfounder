import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { auth, githubEnabled } from "../auth";

const secure = () => (process.env.SITE_URL ?? "").startsWith("https:");
export const hash = (text: string) => createHash("sha256").update(text).digest("hex");
export const adminEnabled = () => (process.env.ADMIN_PASSWORD?.length ?? 0) >= 12 && (process.env.AUTH_SECRET?.length ?? 0) >= 32;

export function siteUrl() {
  return new URL(process.env.SITE_URL ?? "http://localhost:3000").origin;
}

export function signedToken(payload: string, purpose: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters");
  return createHmac("sha256", secret).update(`${purpose}:${payload}`).digest("hex");
}

export function safeEqual(left: string, right: string) {
  return timingSafeEqual(Buffer.from(hash(left), "hex"), Buffer.from(hash(right), "hex"));
}

export async function getIdentity(create = false) {
  const session = githubEnabled ? await auth() : null;
  if (session?.user?.id) return { key: `github:${session.user.id}`, signedIn: true, name: session.user.name,
    login: (session.user as typeof session.user & { login?: string | null }).login ?? null };
  const jar = await cookies();
  let key = jar.get("xf_visitor")?.value;
  if (!key || !/^[a-f0-9-]{36}$/.test(key)) {
    if (!create) return null;
    key = randomUUID();
    jar.set("xf_visitor", key, { httpOnly: true, secure: secure(), sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  }
  return { key: `anon:${hash(key)}`, signedIn: false, name: null, login: null };
}

export async function isAdmin() {
  if (!adminEnabled()) return false;
  const token = (await cookies()).get("xf_admin")?.value;
  if (!token) return false;
  const [expiry, signature] = token.split(".");
  return Number(expiry) > Date.now() && !!signature
    && safeEqual(signature, signedToken(`${expiry}:${hash(process.env.ADMIN_PASSWORD!)}`, "admin"));
}
export async function enableAdmin(password: string) {
  if (!adminEnabled() || !safeEqual(password, process.env.ADMIN_PASSWORD!)) return false;
  const expiry = Date.now() + 8 * 60 * 60 * 1000;
  const signature = signedToken(`${expiry}:${hash(process.env.ADMIN_PASSWORD!)}`, "admin");
  (await cookies()).set("xf_admin", `${expiry}.${signature}`, { httpOnly: true, secure: secure(), sameSite: "strict", path: "/", maxAge: 28800 });
  return true;
}

export async function clientRateKey(scope: string, fallback: string) {
  const ingress = process.env.TRUSTED_CLIENT_IP_HEADER;
  const address = ingress ? (await headers()).get(ingress)?.split(",")[0]?.trim() : null;
  return `${scope}:${hash(address || fallback)}`;
}
