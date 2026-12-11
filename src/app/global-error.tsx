"use client";

import { useEffect, useRef, useState } from "react";

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const requestId = useRef(crypto.randomUUID());
  const [english, setEnglish] = useState(false);
  useEffect(() => { setEnglish(document.cookie.split(";").some((cookie) => cookie.trim() === "xf_lang=en")); }, []);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ERROR_MONITORING !== "true") return;
    const category = ["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError"].includes(error.name)
      ? error.name : "UnknownError";
    void fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
      body: JSON.stringify({ requestId: requestId.current, appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? "local",
        category, digest: error.digest ?? "unavailable" }) }).catch(() => {});
  }, [error]);
  return <html lang={english ? "en" : "zh-CN"}><body><main><h1>{english ? "This page is temporarily unavailable" : "页面暂时无法显示"}</h1><p>{english ? "Error ID: " : "错误编号："}{requestId.current}</p>
    <button onClick={retry}>{english ? "Reload" : "重新加载"}</button></main></body></html>;
}
