import type { PerkData } from "./model";

// 标签使用稳定的英文 slug，展示时再翻译成中文。
// 这样用户可以直接搜 oss、student、ai、china，也不会被中文别名限制。
export const tagLabels: Record<string, string> = {
  oss: "开源维护者",
  "open-source": "开源",
  student: "学生",
  startup: "创业",
  "free-tier": "免费档",
  credits: "额度/抵扣金",
  grant: "资助",
  hackathon: "黑客松",
  meetup: "Meetup",
  events: "活动",
  china: "国内",
  global: "全球",
  cloud: "云服务",
  compute: "服务器",
  hosting: "托管部署",
  edge: "边缘计算",
  storage: "存储",
  cdn: "CDN",
  database: "数据库",
  "vector-db": "向量数据库",
  "time-series": "时序数据库",
  backend: "后端",
  cms: "CMS",
  auth: "认证",
  security: "安全",
  monitoring: "监控",
  observability: "可观测性",
  analytics: "分析",
  email: "邮件",
  search: "搜索",
  ai: "AI",
  "ai-api": "AI API",
  llm: "大模型",
  ml: "机器学习",
  "computer-vision": "计算机视觉",
  speech: "语音",
  image: "图像",
  video: "视频",
  media: "音视频",
  document: "文档处理",
  translation: "翻译",
  writing: "写作",
  design: "设计工具",
  productivity: "效率工具",
  notes: "笔记",
  whiteboard: "白板",
  "project-management": "项目管理",
  collaboration: "协作",
  support: "客服",
  api: "API",
  devtool: "开发工具",
  "dev-env": "开发环境",
  terminal: "终端",
  "ci-cd": "CI/CD",
  containers: "容器",
  network: "网络",
  tunnel: "内网穿透",
  communications: "通信 API",
  website: "建站",
  content: "内容创作",
  "game-dev": "游戏开发",
  education: "教育",
  aggregator: "聚合平台",
  git: "代码托管",
  python: "Python",
  gpu: "GPU",
  vpn: "VPN",
  logging: "日志",
  uptime: "可用性",
  cron: "定时任务",
  visualization: "可视化",
  community: "社区",
  saas: "SaaS",
  internship: "实习",
};

const legacyTags: Record<string, string[]> = {
  "云服务": ["cloud"],
  "服务器": ["compute", "cloud"],
  "前端托管": ["hosting"],
  "部署": ["hosting"],
  "建站": ["website", "hosting"],
  "边缘计算": ["edge", "cloud"],
  "存储": ["storage"],
  "CDN": ["cdn"],
  "数据库": ["database"],
  "向量数据库": ["database", "vector-db"],
  "时序数据": ["database", "time-series"],
  "后端": ["backend"],
  "CMS": ["cms"],
  "认证": ["auth"],
  "安全": ["security"],
  "监控": ["monitoring"],
  "可观测性": ["monitoring", "observability"],
  "分析": ["analytics"],
  "增长": ["analytics"],
  "邮件": ["email"],
  "搜索": ["search"],
  "AI": ["ai"],
  "AI API": ["ai", "ai-api"],
  "LLM": ["ai", "llm"],
  "大模型": ["ai", "llm"],
  "机器学习": ["ml", "ai"],
  "实验跟踪": ["ml", "ai"],
  "计算机视觉": ["computer-vision", "ai"],
  "语音": ["speech", "ai"],
  "图像生成": ["image", "ai"],
  "视频生成": ["video", "ai"],
  "视频": ["video"],
  "音视频": ["media"],
  "媒体处理": ["media"],
  "文档处理": ["document", "ai"],
  "翻译": ["translation"],
  "写作": ["writing"],
  "设计工具": ["design"],
  "效率工具": ["productivity"],
  "笔记": ["notes"],
  "白板": ["whiteboard"],
  "项目管理": ["project-management"],
  "协作": ["collaboration"],
  "客服": ["support"],
  "API": ["api"],
  "开发工具": ["devtool"],
  "开发环境": ["dev-env"],
  "终端": ["terminal"],
  "CI/CD": ["ci-cd"],
  "容器": ["containers"],
  "网络": ["network"],
  "隧道": ["tunnel"],
  "通信 API": ["communications", "api"],
  "内容创作": ["content"],
  "游戏开发": ["game-dev"],
  "学生": ["student"],
  "创业": ["startup"],
  "创业 Credits": ["startup", "credits"],
  "开源": ["oss", "open-source"],
  "资助": ["grant"],
  "黑客松": ["hackathon"],
  "活动": ["events"],
  "Meetup": ["meetup"],
  "免费额度": ["credits"],
  "国内": ["china"],
  "全球": ["global"],
  "AI 编程": ["ai", "devtool"],
  "创客": ["hackathon"],
  "教育": ["education"],
  "学生工具": ["student", "devtool"],
  "开发活动": ["events", "hackathon"],
  "聚合": ["aggregator", "ai"],
  "沟通": ["communications"],
  "创作工具": ["content"],
  "VPN": ["vpn", "network"],
  "代码托管": ["git", "devtool"],
  "Python": ["python"],
  "托管": ["hosting"],
  "实习": ["internship", "grant"],
  "日志": ["logging", "observability"],
  "可用性": ["uptime", "monitoring"],
  "定时任务": ["cron", "devtool"],
  "GPU": ["gpu", "compute", "ai"],
  "向量检索": ["vector-db", "ai"],
  "可视化": ["visualization"],
  "社区": ["community"],
  "SaaS": ["saas"],
};

const audienceTags: Record<PerkData["audiences"][number], string[]> = {
  oss_maintainer: ["oss", "open-source"],
  student: ["student"],
  startup: ["startup"],
  everyone: [],
};

const kindTags: Record<PerkData["kind"], string[]> = {
  free_tier: ["free-tier"],
  promo: ["credits"],
  grant: ["grant"],
  hackathon: ["hackathon", "events"],
  meetup: ["meetup", "events"],
  program: [],
};

export function deriveTags(input: {
  kind: PerkData["kind"];
  audiences: PerkData["audiences"];
  region: PerkData["region"];
  tags: string[];
  valueUsd?: number | null;
}): string[] {
  const out = new Set<string>();
  for (const audience of input.audiences) for (const tag of audienceTags[audience]) out.add(tag);
  for (const tag of kindTags[input.kind]) out.add(tag);
  for (const raw of input.tags) {
    const mapped = legacyTags[raw];
    if (mapped) for (const tag of mapped) out.add(tag);
    else if (/^[a-z0-9-]+$/.test(raw)) out.add(raw);
  }
  if (input.region === "cn") out.add("china");
  if (input.region === "global") out.add("global");
  if (input.kind === "program" && priceIsCredit(input.valueUsd)) out.add("credits");
  return [...out].slice(0, 16);
}

// 单独放在函数外，避免在 deriveTags 参数里写复杂条件。
export function priceIsCredit(value?: number | null) {
  return value != null && value > 0;
}

export const featuredTags = [
  "oss", "student", "startup", "free-tier", "credits", "ai", "cloud", "database", "devtool", "china",
] as const;

export const tagName = (tag: string) => Object.hasOwn(tagLabels, tag) ? tagLabels[tag]! : tag;
export const tagOptions = (tags: string[]) => [...new Set(tags)].sort((a, b) => tagName(a).localeCompare(tagName(b), "zh-CN"));
