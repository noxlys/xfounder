import type { PerkData, Status } from "../src/lib/model";
import { extraSeeds } from "./seed-extra";
import { extraSeeds2 } from "./seed-extra2";
import { deriveTags } from "../src/lib/tags";

export type Seed = {
  slug: string; title: string; vendor: string; kind: PerkData["kind"]; url: string; summary: string;
  value?: string; valueUsd?: number; eligibility?: string;
  audience: PerkData["audiences"][number]; tags: string[]; aliases?: string[];
  status?: Status; reason?: string; quotes: Partial<Record<PerkData["evidence"][number]["field"], string>>;
  startsAt?: string; endsAt?: string; mode?: PerkData["mode"]; city?: string; region?: PerkData["region"];
  reviewedAt?: string;
};

const baseSeeds: Seed[] = [
  {
    slug: "github-student-developer-pack", title: "GitHub Student Developer Pack", vendor: "GitHub",
    kind: "program", url: "https://education.github.com/pack", audience: "student",
    summary: "通过学生身份认证后，从一个入口访问 GitHub 与合作伙伴的开发者工具福利。",
    value: "学生开发者工具包", eligibility: "通过 GitHub Education 学生身份认证", tags: ["学生工具", "开发工具"],
    quotes: { official: "GitHub Student Developer Pack", value: "GitHub Student Developer Pack", eligibility: "Copilot Student is available to verified students" },
  },
  {
    slug: "cloudflare-workers-free", title: "Cloudflare Workers Free", vendor: "Cloudflare",
    kind: "free_tier", url: "https://developers.cloudflare.com/workers/platform/limits/", audience: "everyone",
    summary: "为轻量 API、边缘逻辑和独立项目提供 Workers 免费套餐，适合从小规模流量起步。",
    eligibility: "使用 Workers Free 计划，按日计算请求限额。",
    value: "每日 100,000 次请求", tags: ["云服务", "边缘计算"], aliases: ["CF Workers"],
    quotes: { eligibility: "Workers Free Workers Paid Requests 100,000/day",
      official: "Workers Free", value: "a daily request limit of 100,000 requests" },
  },
  {
    slug: "aws-activate", title: "AWS Activate Founders", vendor: "AWS",
    kind: "program", url: "https://aws.amazon.com/startups/credits/", audience: "startup",
    summary: "给自筹资金的早期创业团队提供 AWS 抵扣金，申请时需按官方要求提交团队资料。",
    value: "从 $1,000 USD 抵扣金起", valueUsd: 1000, eligibility: "自筹资金或自主筹资的创业团队，须符合官方资格",
    tags: ["云服务", "创业 Credits"], aliases: ["亚马逊云", "Amazon Web Services"],
    quotes: { official: "Activate Founders", value: "Start with $1,000 USD in Activate Credits", eligibility: "if you’re bootstrapped or self-funded" },
  },
  {
    slug: "docker-sponsored-oss", title: "Docker Sponsored Open Source", vendor: "Docker",
    kind: "program", url: "https://www.docker.com/community/open-source/application/", audience: "oss_maintainer",
    summary: "为符合条件的非商业开源项目提供 Docker 计划福利，项目负责人和核心贡献者可以申请。",
    value: "一年计划权益，可续期", eligibility: "非商业开源项目负责人或核心提交者",
    tags: ["开发工具", "容器"], quotes: { official: "Docker-Sponsored Open Source program",
      value: "Program status and benefits are valid for one year", eligibility: "only to project leads and core project committers" },
  },
  {
    slug: "supabase-free", title: "Supabase Free", vendor: "Supabase",
    kind: "free_tier", url: "https://supabase.com/pricing", audience: "everyone",
    summary: "免费项目包含独立 PostgreSQL 数据库，适合原型与实验。闲置项目可能暂停。",
    eligibility: "使用免费计划，最多同时保留两个活跃项目，闲置一周会暂停。",
    value: "每个项目 500 MB 数据库", tags: ["数据库", "云服务"],
    quotes: { eligibility: "Free projects are paused after 1 week of inactivity. Limit of 2 active projects.",
      official: "Dedicated Postgres Database", value: "500 MB database size per project included" },
  },
  {
    slug: "groqcloud-free", title: "GroqCloud Free Plan", vendor: "Groq",
    kind: "free_tier", url: "https://console.groq.com/docs/rate-limits", audience: "everyone",
    summary: "在免费档体验 Groq 推理 API。各模型的请求与 Token 限额可在官方文档对照。",
    value: "按模型提供免费推理额度", tags: ["AI API", "LLM"], aliases: ["Groq Cloud"],
    quotes: { official: "Free Plan Limits", value: "Free Plan Limits" },
  },
  {
    slug: "vercel-open-source", title: "Vercel Open Source Program", vendor: "Vercel",
    kind: "program", url: "https://vercel.com/open-source-program", audience: "oss_maintainer",
    summary: "为开源项目提供平台额度与社区支持。官方页面当前显示申请已关闭。",
    eligibility: "面向入选的开源项目，当前暂停申请。",
    value: "平台 Credits 与社区支持", status: "paused", reason: "官方页面显示申请已暂停",
    tags: ["云服务", "开源"], quotes: { eligibility: "If selected, your open source project will receive:",
      official: "Power your open source project", value: "Vercel platform credits",
      status: "Applications are currently closed." },
  },
  {
    slug: "microsoft-for-startups", title: "Microsoft for Startups", vendor: "Microsoft",
    kind: "program", url: "https://www.microsoft.com/en-us/startups", audience: "startup",
    summary: "为创业团队提供分阶段的 Azure 云额度，可用于构建与扩展产品。",
    eligibility: "面向开发软件产品的早期创业团队，包括 AI 和云应用。",
    value: "最高 $150,000 USD 创业额度", valueUsd: 150000, tags: ["创业 Credits", "云服务"],
    aliases: ["微软", "Azure"], quotes: { eligibility: "Microsoft for Startups is designed for early‑stage startups building software products",
      official: "Microsoft for Startups", value: "up to $150K USD in Startup credits" },
  },
  {
    slug: "sovereign-tech-fund", title: "Sovereign Tech Fund", vendor: "Sovereign Tech Agency",
    kind: "grant", url: "https://www.sovereign.tech/programs/fund", audience: "oss_maintainer",
    summary: "为已投入使用的开源基础技术提供维护与开发资金，涵盖基础库、工具链和网络基础设施。",
    value: "为开源数字基础技术提供项目资金",
    eligibility: "为已建立的开源基础技术开展维护或开发，且拟议工作成本超过 €50,000。",
    tags: ["开源", "资助"], quotes: { official: "Sovereign Tech Fund",
      value: "The Sovereign Tech Fund invests in open digital base technologies", eligibility: "The estimated cost of the proposed work must exceed €50,000" },
  },
  {
    slug: "hack-canada-2027", title: "Hack Canada 2027", vendor: "Hack Canada",
    kind: "hackathon", url: "https://hackcanada.org/", audience: "student", city: "多伦多", mode: "onsite",
    summary: "多伦多大学线下黑客松，接受个人或团队申请，设赞助方挑战和奖项。",
    eligibility: "高中生或大学生均可申请，无需黑客松经验。",
    value: "免费参赛，含餐饮和工作坊", tags: ["创客", "开发活动"],
    startsAt: "2027-01-08T05:00:00Z", endsAt: "2027-01-11T05:00:00Z",
    quotes: { eligibility: "Any student in high school or university. First-time hackers are very welcome",
      official: "About Hack Canada", value: "Hack Canada is free, including meals, swag and workshops",
      startsAt: "January 8-10, 2027", endsAt: "January 8-10, 2027" },
  },
  {
    slug: "mlh-open-source-week-2026", title: "MLH Open Source Week", vendor: "Major League Hacking",
    kind: "meetup", url: "https://ghw.mlh.com/", audience: "everyone", mode: "online",
    summary: "线上开源主题周，包含直播挑战和开发者交流，可按自己的节奏参加。",
    eligibility: "不限地区，所有人均可线上参与。",
    value: "免费线上参与", tags: ["开源", "开发活动"], aliases: ["Global Hack Week"],
    startsAt: "2026-12-04T05:00:00Z", endsAt: "2026-12-11T05:00:00Z",
    quotes: { eligibility: "It’s free for anyone, anywhere",
      official: "Open Source Week", value: "It’s free for anyone, anywhere",
      startsAt: "December 4th - 10th, 2026", endsAt: "December 4th - 10th, 2026" },
  },
];

export const seeds: Seed[] = [...baseSeeds, ...extraSeeds, ...extraSeeds2];

export function seedData(seed: Seed): PerkData {
  const audiences: PerkData["audiences"] = [seed.audience];
  const region = seed.region ?? "unknown";
  return {
    title: seed.title, vendor: seed.vendor, kind: seed.kind, summary: seed.summary, value: seed.value, valueUsd: seed.valueUsd,
    audiences, eligibility: seed.eligibility, region, officialUrl: seed.url, applyUrl: seed.url,
    startsAt: seed.startsAt, endsAt: seed.endsAt, mode: seed.mode, city: seed.city,
    tags: deriveTags({ kind: seed.kind, audiences, region, tags: seed.tags, valueUsd: seed.valueUsd }),
    aliases: seed.aliases ?? [],
    steps: ["打开官方页面，查看目前开放的申请入口和限制。", "按照提供方的流程申请；以提交时显示的条款为准。"],
    evidence: Object.entries(seed.quotes).map(([field, quote]) => ({
      field: field as PerkData["evidence"][number]["field"], quote, url: seed.url,
    })),
  };
}
