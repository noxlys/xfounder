import { Localized } from "@/components/localized";
import Link from "next/link";
import { z } from "zod";
import { submitPerk } from "@/app/actions";
import { sql } from "@/lib/db";
import type { Candidate } from "@/lib/workflow";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("提交福利"); }
export const dynamic = "force-dynamic";

export default async function Submit({ searchParams }: { searchParams: Promise<{ id?: string; error?: string }> }) {
  const { id, error } = await searchParams;
  const [candidate] = z.uuid().safeParse(id).success ? await sql<Candidate[]>`select * from candidates where id=${id!}` : [];
  const status = { pending: "待审核", rejected: "未通过", approved: "已发布", merged: "已合并" };
  const errors = { invalid: "请填写有效的官方 HTTPS 链接。", limited: "提交过于频繁，请稍后再试。", duplicate: "该链接已提交审核。" };
  return <Localized><div className="wrap content-page narrow">
    <div className="page-heading"><div><h1>提交福利</h1><p>把你找到的开发者福利分享给社区。</p></div></div>
    {candidate && <section className="notice" role="status"><strong>{status[candidate.state as keyof typeof status]}</strong>
      <p>{candidate.title || candidate.url}</p>{candidate.decision && <p>{candidate.decision}</p>}
      {candidate.published_slug && <Link href={`/p/${candidate.published_slug}`}>查看已发布福利</Link>}
      <small>保存当前页面链接，随时查看审核进度。</small></section>}
    <form className="panel stacked-form" action={submitPerk}>
      <label>官方链接 <span className="required">*</span><input name="url" type="url" placeholder="https://…" required maxLength={1500}/></label>
      <label>福利名称<input name="title" placeholder="可选" maxLength={150}/></label>
      <label>补充说明<textarea name="notes" rows={5} placeholder="可填写资格、截止时间和官方原文" maxLength={2000}/></label>
      <label hidden>地址<input name="address" tabIndex={-1} autoComplete="off"/></label>
      {error && <p className="form-error" role="alert">{errors[error as keyof typeof errors]}</p>}
      <button className="button primary">提交审核</button>
    </form>
  </div></Localized>;
}
