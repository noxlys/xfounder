import Link from "next/link";
import { Empty } from "@/components/ui";

export default function NotFound() {
  return <div className="wrap content-page narrow"><div className="page-heading"><h1>找不到这个页面</h1></div>
    <Empty><Link href="/perks">返回福利库</Link></Empty>
  </div>;
}
