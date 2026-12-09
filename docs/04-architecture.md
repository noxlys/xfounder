# 04 · 技术架构

## 1. 设计原则

1. **前台和流水线彻底解耦**：前台只读「已发布」的数据，流水线出问题不影响网站。
2. **一切都可追溯**：原始快照 → 抽取结果 → 人工决定 → 发布版本，每一步都留存。
3. **LLM 只负责「读」和「比对」，不负责「决定」**：最终状态由规则、置信度阈值和人来定。
4. **先用托管服务和单体**：MVP 阶段一个人或两个人就能运维，后面再拆分。

## 2. 总体架构

```
                         ┌──────────────────────────────────────────┐
                         │               前台 Web (Next.js)          │
  用户 ──CDN/Edge──────▶ │ SSR/ISR 页面 · 搜索 · 反馈 · 订阅 · 登录   │
                         └───────┬───────────────────────┬──────────┘
                                 │读（发布表）            │写（反馈/提交）
                                 ▼                       ▼
┌────────────┐   ┌───────────────────────────────────────────────────┐
│ Meilisearch │◀──│              PostgreSQL (+pgvector)              │
│  (搜索索引)  │   │ perks · perk_versions · sources · snapshots_meta │
└────────────┘   │ candidates · signals · users · subscriptions      │
                 └───────▲───────────────────────▲──────────────────┘
                         │                       │
            ┌────────────┴───────────┐   ┌───────┴────────────────┐
            │  新增流水线 (Ingest)    │   │ 保鲜流水线 (Freshness)  │
            │ fetch→classify→extract │   │ schedule→check→diff    │
            │ →normalize→dedup→score │   │ →propose→decide        │
            └────────────┬───────────┘   └───────┬────────────────┘
                         │      任务编排：Trigger.dev / Inngest（cron、重试、并发）
                         ▼                       ▼
            ┌────────────────────────────────────────────────────┐
            │ Fetcher：HTTP / RSS / ICS / GitHub API / Playwright │──▶ R2/S3：原始快照（HTML、文本、截图）
            └────────────────────────────────────────────────────┘
                         │
                         ▼
            Claude API：Haiku 5.5（分类、过滤）· Sonnet 5.5（抽取、比对）
                         │
            ┌────────────┴───────────┐
            │ 后台 Admin（审核台）     │  ← 运营
            └────────────────────────┘
            分发：RSS/Atom · Resend 邮件 · Telegram/Discord/飞书 Bot · GitHub 数据集导出
```

## 3. 技术选型

| 层 | 选型 | 理由 / 备选 |
|---|---|---|
| 仓库 | **pnpm + Turborepo monorepo** | `apps/web`、`apps/worker`、`packages/db`、`packages/core`（zod schema 和规则引擎）、`packages/ui` |
| 语言 | TypeScript 全栈 | 前后端共用 schema（zod），LLM 输出用同一份 schema 校验 |
| 前台 | **Next.js（App Router）+ React Server Components + Tailwind + shadcn/ui** | SEO 必须 SSR；详情页用 ISR，发布后按需 revalidate |
| 后台 | 放在 `apps/web/(admin)` 路由组，按角色鉴权 | MVP 不单独开一个应用 |
| 数据库 | **PostgreSQL（Neon 或 Supabase）+ Drizzle ORM + pgvector** | 关系模型清楚；pgvector 用于去重的相似度检索 |
| 搜索 | **Meilisearch**（自建或 Cloud） | 中文分词开箱即用，容错和同义词都好用；Postgres FTS 对中文要装 zhparser，麻烦 |
| 任务编排 | **Trigger.dev v3** 或 **Inngest** | cron、重试、并发控制、单步幂等、可视化都有；以后再考虑自建 BullMQ + Redis |
| 抓取 | `undici` fetch + `@mozilla/readability` + `cheerio`；JS 页面用 **Playwright**（单独容器）；RSS 用 `rss-parser`；ICS 用 `node-ical`；国内社媒用自建 **RSSHub** | Playwright 放在 Fly.io 或 Railway 的独立 worker，按需启动 |
| 快照存储 | **Cloudflare R2**（没有出口流量费） | 按内容哈希存放，同内容不重复存 |
| LLM | **Claude Haiku 5.5**（`claude-haiku-5-5`）做分类和粗筛；**Claude Sonnet 5.5**（`claude-sonnet-5-5`）做抽取和变更比对 | 用 tool use 加 JSON Schema 强制输出结构；系统提示和 schema 走 prompt caching；不着急的批量巡检用 Message Batches API 降成本 |
| Embedding | 任意多语言 embedding 模型（如 bge-m3 自部署，或托管的 embedding API） | 只用于去重和「相似福利」 |
| 鉴权 | **Auth.js**（GitHub OAuth；邮箱 magic link） | |
| 邮件 | **Resend** + React Email | |
| 缓存 / 限流 | Upstash Redis | 反馈接口限流、热度计数 |
| 监控 | Sentry（错误）、PostHog（产品分析）、流水线指标写进 Postgres，在后台看板展示 | |
| 部署 | 前台 **Vercel**（或 Cloudflare Pages + OpenNext）；Worker 用 Trigger.dev Cloud 或 Fly.io | **国内访问**：先用 Cloudflare；国内用户多起来以后，再做 ICP 备案加国内 CDN 镜像（静态导出版） |

> 也可以考虑用 Supabase 一次搞定 Postgres、Auth、Storage，适合一个人开发。代价是和 Supabase 绑定。

## 4. 数据模型（核心表）

```sql
-- 厂商 / 主办方
vendors(id, slug, name, aliases text[], homepage, logo_url, region, verified bool)

-- 福利（当前发布版本的读模型，前台只读这张表）
perks(
  id, slug, kind,                 -- program/free_tier/promo/hackathon/meetup/grant
  vendor_id, title, title_en, summary, summary_en,
  value jsonb,                    -- {type, amount, unit, currency, duration_days, display}
  value_usd_est numeric,          -- 用于排序的估算价值
  audiences text[],               -- oss_maintainer/student/startup/everyone/...
  eligibility jsonb,              -- 规则 DSL，见产品文档
  regions text[], cn_available bool,
  requires_card bool, requires_kyc bool,
  opens_at, deadline_at, starts_at, ends_at timestamptz,
  location jsonb,                 -- {mode: online/offline/hybrid, city, venue, geo}
  official_url, apply_url, affiliate bool,
  steps_md text, tags text[],
  status text,                    -- active/upcoming/ending_soon/suspect/paused/expired/archived
  status_reason text,
  last_verified_at timestamptz, verified_by text,   -- auto/human/community
  confirm_count int, report_count int,
  volatility smallint,            -- 易变性 1~5（AI API=5，free_tier=2）
  popularity real,                -- 浏览、收藏、点击的衰减计数
  next_check_at timestamptz,      -- 保鲜调度
  embedding vector(1024),
  version int, created_at, updated_at
)

-- 每次变更都有一个不可变的版本（变更历史和回滚都靠它）
perk_versions(id, perk_id, version, data jsonb, diff jsonb, change_type,  -- created/updated/status_changed
              reason, actor, evidence_ids bigint[], created_at)

-- 证据：字段 → 原文片段
evidences(id, perk_id, candidate_id, field, quote, snapshot_id, source_url, created_at)

-- 数据源注册表
sources(id, name, type,           -- rss/ics/api/html_list/html_watch/github_repo/social/user
        url, config jsonb,        -- 选择器、分页、API 参数
        trust smallint,           -- 1~5：官方=5，社区=3，社媒=2
        schedule_cron, last_run_at, last_ok_at, fail_streak, enabled)

-- 抓取快照（正文存 R2，这里存元数据）
snapshots(id, source_id, perk_id null, url, fetched_at, http_status, final_url,
          content_hash, main_text_hash, r2_key, bytes)

-- 候选（新增流水线的中间产物）
candidates(id, source_id, snapshot_id, raw_item jsonb, is_perk_prob real,
           extracted jsonb, confidence real, missing_fields text[],
           match_perk_id null, match_score real,
           state,                 -- new/classified/extracted/duplicate/pending_review/approved/rejected/merged
           reviewer_id, decided_at, created_at)

-- 保鲜检查记录
checks(id, perk_id, type,         -- time_rule/link/content_diff/user_signal/external
       result, detail jsonb, snapshot_id, created_at)

-- 变更提议（保鲜流水线 → 审核台）
proposals(id, perk_id, kind,      -- field_update/status_change/merge
          patch jsonb, confidence, signals jsonb, state, auto_applied bool, decided_by, created_at)

-- 用户信号
signals(id, perk_id, user_id null, anon_fingerprint, type, -- works/broken/changed
        reason, note, weight real, created_at)

users(id, github_id, github_login, email, metrics jsonb, metrics_updated_at, role)
bookmarks(user_id, perk_id, claimed bool, remind bool, created_at)
subscriptions(id, user_id null, channel, target, filter jsonb, created_at) -- email/rss/telegram/discord/feishu
```

**读写分离**：前台只读 `perks`（已发布的读模型）。流水线和审核台写 `candidates`、`proposals`、`checks`；变更被批准后，由**唯一的 `publishPerk()` 服务**写入 `perks` 和 `perk_versions`，然后触发搜索索引更新、ISR revalidate 和订阅通知。

## 5. 关键服务与模块（`packages/core`）

| 模块 | 职责 |
|---|---|
| `schema/perk.ts` | zod 定义的 Perk、Value、Eligibility，前台、后台和 LLM 共用 |
| `eligibility/engine.ts` | 规则 DSL 求值：`evaluate(rules, userMetrics) → {status: eligible/near/ineligible, gaps[]}` |
| `fetch/*` | 各类 Fetcher：rss、ics、api、html、github、playwright；统一输出 `RawItem` |
| `extract/llm.ts` | 分类和抽取的 prompt，以及 schema 和证据校验 |
| `normalize/*` | 货币和时区换算、厂商别名映射、城市归一化、标签映射 |
| `dedup/*` | URL 归一化、指纹、向量召回、LLM 判定是否同一条 |
| `freshness/*` | 调度优先级、各类检查器、状态机、决策器 |
| `publish/*` | `publishPerk()`：版本号、写入、索引、revalidate、通知（同一个事务加 outbox） |

## 6. 前台渲染与缓存

| 页面 | 渲染 | 缓存失效 |
|---|---|---|
| 首页 | ISR，5 分钟 | 定时 |
| 列表 / 筛选 | SSR 加边缘缓存（按 query 缓存 60 秒）；客户端交互走 `/api/search` → Meilisearch | |
| 详情页 `/p/[slug]` | ISR | 发布时 `revalidateTag('perk:'+id)` |
| 活动日历 | SSR | 每小时一次 |
| 「还能用吗」按钮 | 客户端调用 `POST /api/signals`（Redis 限流） | — |

**状态徽章的计算放在读的时候**：`ending_soon` 这类和时间相关的状态在渲染时根据 `deadline_at` 实时算出，不完全依赖数据库里的状态，避免任务延迟导致显示过期。

## 7. 安全与合规

- 抓取：解析 robots.txt；按域名设令牌桶（默认每个域名 1 次 / 5 秒）；User-Agent 用通用的爬虫名称并附上说明页；对方明确拒绝时立即停止。
- 用户：GitHub 只申请最小权限；不存访问令牌之外的敏感信息，令牌加密存储；反馈接口做限流、指纹识别和 Turnstile 人机验证。
- 内容：对 LLM 抽取结果中的 URL 做白名单校验（必须和来源同域或在官方域名列表里），防止 prompt injection 塞进钓鱼链接。**所有外链都要经过域名信誉检查。**
- 推广：`affiliate=true` 的条目强制显示标记。

## 8. 成本估算（MVP，月度）

| 项 | 估算 |
|---|---|
| Vercel Pro / Cloudflare | $0～20 |
| Neon / Supabase | $0～25 |
| Meilisearch Cloud（或 $6 的 VPS 自建） | $6～30 |
| Trigger.dev / Inngest | $0～20 |
| R2 | < $5 |
| Claude API：每天约 2,000 次分类（Haiku）+ 200 次抽取（Sonnet）+ 300 次巡检比对（大部分先用哈希挡掉，真正调用的只有约 10%，并走 Batch） | 约 $30～60 |
| Resend | $0～20 |
| **合计** | **约 $50～150** |

**降本要点**：先用便宜的信号（HTTP 状态、正文哈希）过滤，只有内容真的变了才调用 LLM；共享的系统提示走 prompt caching；不紧急的巡检走 Batch API。

## 9. 目录结构建议

```
xfounder/
├─ apps/
│  ├─ web/                 # Next.js：前台 + (admin) 后台 + API routes
│  └─ worker/              # Trigger.dev/Inngest 任务定义：ingest/*, freshness/*, notify/*
├─ packages/
│  ├─ core/                # schema、规则引擎、fetch、extract、dedup、freshness、publish
│  ├─ db/                  # drizzle schema、迁移、seed
│  └─ ui/                  # 设计系统组件（Badge、PerkCard、FilterBar…）
├─ data/
│  └─ seed/*.yaml          # 人工整理的种子数据（也用作开放数据导出的格式）
└─ docs/
```
