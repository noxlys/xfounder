"use client";

import { useEffect, useRef } from "react";
import { ClientLocalized } from "@/components/language-preference";

export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const requestId = useRef(crypto.randomUUID());
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ERROR_MONITORING !== "true") return;
    const category = ["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError"].includes(error.name)
      ? error.name : "UnknownError";
    void fetch("/api/errors", {
      method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
      body: JSON.stringify({ requestId: requestId.current, appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? "local",
        category, digest: error.digest ?? "unavailable" }),
    }).catch(() => {});
  }, [error]);

  return <ClientLocalized><main id="main" className="wrap page"><section className="panel stack">
    <h1>页面暂时无法显示</h1><p>错误编号：{requestId.current}</p>
    <button className="button primary" onClick={retry}>重新加载</button>
  </section></main></ClientLocalized>;
}
