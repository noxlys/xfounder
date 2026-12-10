import { createHash } from "node:crypto";

const categories = new Set(["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError"]);
const digestPattern = /^[A-Za-z0-9_-]{1,128}$/;

export function safeErrorEvent(input: Record<string, unknown>) {
  if (typeof input.requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.requestId)) return null;
  if (typeof input.appVersion !== "string" || !/^[a-zA-Z0-9._+-]{1,80}$/.test(input.appVersion)) return null;
  const category = typeof input.category === "string" && categories.has(input.category) ? input.category : "UnknownError";
  const digest = typeof input.digest === "string" && digestPattern.test(input.digest) ? input.digest : "unavailable";
  return {
    requestId: input.requestId,
    appVersion: input.appVersion,
    category,
    fingerprint: createHash("sha256").update(digest).digest("hex"),
  };
}
