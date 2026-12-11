"use client";

import { useState } from "react";
import { ClientLocalized } from "./language-preference";

type Result = { slug: string; title: string; status: "match" | "close" | "no_match" | "unknown";
  checks: Array<{ label: string; required: number; actual: number | null; passed: boolean | null }> };

export function GitHubQualification({ signedIn, hasLogin, profile, fetchedAt, lastError, results }: {
  signedIn: boolean; hasLogin: boolean; profile: boolean; fetchedAt: string | null; lastError: string | null; results: Result[];
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const statusName = { match: "符合", close: "接近", no_match: "不符合", unknown: "数据不足" };
  async function refresh() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/github-profile", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error("refresh_failed");
      window.location.reload();
    } catch {
      setMessage("GitHub 暂时不可用，保留上次的指标和匹配结果。");
    } finally { setPending(false); }
  }
  return <ClientLocalized><section className="panel stack" aria-labelledby="github-match-heading">
    <div><h2 id="github-match-heading">GitHub 资格匹配</h2>
      {!signedIn ? <p>登录 GitHub 后可刷新公开账号指标并匹配福利条件。</p>
        : !hasLogin ? <p>当前 GitHub 会话缺少公开登录名，请退出后重新登录以启用匹配。</p>
          : <><p>{profile ? `指标更新时间：${fetchedAt ?? "未知"}` : "尚未读取 GitHub 公开指标。"}
            {lastError ? " · 最近刷新失败，显示仍可用的上次结果。" : ""}</p>
            <button className="button quiet" type="button" disabled={pending} onClick={refresh}>
              {pending ? "正在刷新…" : "刷新 GitHub 指标"}</button></>}
      {message && <p role="status">{message}</p>}
    </div>
    {signedIn && results.length > 0 && <ul>{results.map((result) => <li key={result.slug}>
      <strong>{statusName[result.status]}</strong> · <a href={`/p/${encodeURIComponent(result.slug)}`}>{result.title}</a>
      <ul>{result.checks.map((check) => <li key={check.label}>{check.label}：要求 {check.required}，
        {check.actual === null ? "缺少数据" : `当前 ${check.actual} ${check.passed ? "✓" : check.actual >= check.required * 0.8 ? "· 接近" : "✕"}`}</li>)}</ul>
    </li>)}</ul>}
    {signedIn && !results.length && <p>目录暂无配置 GitHub 资格规则的福利。</p>}
   </section></ClientLocalized>;
}
