<img src="assets/icon.svg" width="64" height="64" alt="">

# xFounder

Created in [T3 Code](https://t3.codes).

开发者福利雷达：开源计划、AI Token、云 Credits、黑客松、Meetup 一站聚合，并持续保鲜。支持按 `oss`、`student`、`startup`、`ai`、`china` 等标签直接搜索。

设计文档见 [docs/](docs/README.md)。

## 本地运行

需要 Node.js 22.13+ 和 Docker Compose。应用、审核台和任务进程使用同一个 PostgreSQL 数据库。

```bash
npm ci
cp .env.example .env.local
docker compose up -d --wait
npm run db:setup
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。另开终端运行 `npm run worker`，或运行 `npm run worker:once` 执行一轮发现任务、投稿预填、保鲜检查和周报。再次运行 `npm run db:setup` 会补齐表与种子记录，保留已审核的版本。

审核台在 `/admin`。在 `.env.local` 设置至少 32 字符的 `AUTH_SECRET` 和至少 12 字符的 `ADMIN_PASSWORD`，再重启应用。可用 `openssl rand -hex 32` 生成随机密钥。

| 配置 | 用途 |
| --- | --- |
| `AUTH_GITHUB_ID`、`AUTH_GITHUB_SECRET` | 启用 GitHub 登录。生产环境将 `AUTH_URL` 设为 `SITE_URL`，回调地址为 `SITE_URL/api/auth/callback/github` |
| `ANTHROPIC_API_KEY`、`ANTHROPIC_MODEL` | 启用有证据的字段抽取和内容对比。未配置时使用标题与规则预填、正文差异和人工审核 |
| `RESEND_API_KEY`、`EMAIL_FROM` | 启用带确认与退订链接的邮件周报。RSS 无需配置 |
| `TRUSTED_CLIENT_IP_HEADER` | 公网部署时填写由反向代理覆盖的客户端地址头，给匿名投稿、反馈及登录尝试限频 |
| `ALLOWED_EXTERNAL_DOMAINS` | 福利申请或证据确需跳转到其他域名时，填写经人工核验的逗号分隔域名；可用 `*.example.com` 包含其子域名 |
| `DATABASE_URL`、`SITE_URL` | 部署时分别指定数据库连接和 HTTPS 站点地址。Postgres 需要 `pg_trgm` 扩展 |

## 审核与保鲜

- 用户投稿、RSS、ICS、GitHub 清单和官方页面可进入候选队列。审核页面保留来源与快照，运营可以编辑后发布、合并或驳回。
- 审核通过后，福利详情、版本历史与收藏提醒在同一事务写入。自动巡检识别链接异常、证据变化和结束提示，并将可疑条目送入变更队列。关键条款变更需人工复核。
- 截止到达时，前台即时显示失效。任务进程同步保存状态与版本历史。失效页面保留官方来源与替代福利，满 90 天后从目录归档。
- 当前种子目录有 138 条福利，并自动注册对应的官方页面巡检源和 4 个社区/博客源。119 份官方快照可为 121 条种子恢复已有字段的证据，其中 113 条也填齐了资格和权益，可进入人工复核。种子导入不会自动计入 300 条人工核验目标。
- 升级旧库先运行 `npm run db:setup`。已有条目的资格、权益和原文补录会进入“变更与失效”。从[来源核验清单](http://localhost:3000/admin?tab=evidence)可直达提议，或对资料已齐全的条目逐一核对官方条款并确认。人工核验有效期为 30 天，自动巡检和社区反馈不会延长它。

## 当前实现范围

这版用单个 Next.js 应用、Postgres 和独立任务进程，支持 Meilisearch 检索及 `pg_trgm` 故障回退、中文/英文界面和福利英文翻译审核，快照保存在数据库，RSS 直接读取已发布条目。PRD 的 300 条经核验数据、R2 和托管任务编排尚未交付。GitHub、Resend 与频道机器人需要实际账户配置后做生产联调。活动数据只覆盖种子条目和已配置来源，主办方 ICS 可以在审核台添加。

运行 `npm run check` 和 `npm run build` 检查类型和生产构建。

## 双语界面与福利翻译

页面顶部导航中的语言按钮可切换中文和英文；选择保存在 `xf_lang` 一年期、`SameSite=Lax` cookie 中。缺少英文界面词条时显示中文原文。福利英文标题、摘要、资格和步骤独立存储，并绑定中文源字段 SHA-256 指纹；源字段修改后英语界面立即回退到中文，避免展示过期翻译。卡片和详情会标明机器翻译或人工审核。

管理员在 `/admin?tab=translations` 可生成英文草稿、修改并保存人工审核版。机器翻译使用 `ANTHROPIC_API_KEY` 和 `ANTHROPIC_MODEL` 调用 Anthropic Messages API；机器生成受管理员权限和速率限制保护，不覆盖仍有效的人工审核稿。保存使用源文指纹和译文更新时间防止并发编辑互相覆盖。运行 `npm run translations:check` 在本地随机隔离 PostgreSQL schema 验证机器生成解析、原文回退、审核状态、过期源文拒绝和并发更新保护；`npm run e2e:check` 覆盖语言偏好持久化与英文页面表单。

## 数据导出与目录报告

- `GET /api/export` 下载 JSON 格式的公开福利目录（格式版本 1）；添加 `?format=csv` 下载 CSV。导出包含状态、核验时间和官方来源证据，不包含数据库快照正文或用户数据。归档条目不出现在公开导出中。
- `npm run catalog:report` 从本地配置的数据库生成覆盖率与数据质量 Markdown 报告；添加 `-- --json` 输出机器可读 JSON，`npm run catalog:quality:check` 在 300 条或分组目标未满足时返回失败。报告按福利类型、目标人群和地区统计，并列出缺失资格/价值、证据、人工审核记录、7 天内截止及超过 30 天未核验的条目。
- `npm run catalog:evidence:link` 只将福利引文与相同官方主机、正文逐字包含该引文的既有持久快照关联，并将 URL 更新为快照中的规范 URL；不会创建快照或改变福利字段。运行后查看 `npm run catalog:report`，剩余项需人工从真实官方来源补证。
- `npm run catalog:evidence:fetch` 使用站点抓取策略为缺失官方域名获取持久正文快照；拒绝抓取的站点会保留在缺口报告中。`npm run catalog:evidence:check` 验证精确引文、规范重定向、跨域隔离和幂等关联。
- `data/official-snapshots.json` 保留实际抓取的官方正文、原抓取时间和 SHA-256 摘要；`db:setup` 会校验后恢复并按引文重建引用。`npm run catalog:snapshots:export` 导出当前已引用快照；`npm run catalog:snapshots:restore` 在既有数据库恢复（随后运行 `catalog:evidence:link`）。证据不完整的历史条目仍可浏览，但不会显示已核验；审核台“来源核验”列出具体缺失字段。
- `npm run catalog:duplicates` 生成官方 URL 完全重复及标题/厂商相似的人工审查建议；添加 `-- --json` 输出 JSON。报告不会自动合并福利。
- `npm run search:check` 使用 `data/search-regressions.json` 对本地数据库执行中英文、错拼、别名和无结果搜索回归。
- 应用可安装为 PWA。离线时只缓存离线提示页、图标、manifest 和带版本号的静态构建资源；目录、账户、审核及 API 响应不会进入离线缓存。
- 数据库备份、部署迁移和非生产恢复演练见 [运维流程](./docs/08-operations.md)。
- 审核台会高亮候选字段的原文摘录；发布或接受变更时，福利价值、资格、日期和官方来源都必须关联到可核验的快照证据。
- 审核台的“审计记录”页只展示管理员角色、时间、对象和必要的变更摘要；拒绝理由、凭证、快照正文及无关个人信息不会复制进审计表。审核操作和数据源创建、修改、停用与业务写入在同一数据库事务中追加记录；界面没有编辑或删除日志的入口。
- `/vendors` 支持按厂商名称、别名和福利标题搜索，也可按首字母或中文筛选。厂商页分组显示可领取、即将开始、待确认和已失效的福利，包含规范 URL、SEO 元数据和站点地图条目。
- 审核台候选项支持 A 通过、R 驳回、J/K 或方向键切换；通过和驳回会先要求确认，输入框、下拉框和按钮获得焦点时不会触发快捷键。移动端基线包括单列内容、可触摸按钮、16px 表单字号、可见焦点和跳过导航链接。
- `npm run a11y:check` 在 390px 移动视口下使用 axe-core 扫描福利列表和详情页的 WCAG 2.1 A/AA 规则；首次使用前运行 `npx playwright install chromium`。
- `/collections` 按标签和适用人群实时整理专题，隐藏没有匹配福利的专题。管理员可在审核台“福利合集”页维护编辑精选的标题、说明、顺序和发布状态。公开的编辑精选只显示已发布记录，数量和详情均以目录中仍可见的条目为准。
- 详情页“变更历史”保留每个版本的状态、原因、操作者、字段差异和当时的官方证据，超过 100 条可翻页；数据库触发器禁止修改或删除历史版本。运行 `npm run history:check` 在本机隔离 schema 中验证创建、失效、恢复及历史保护。
- 审核台“数据源”页汇总近 7 天抓取、解析、筛选和审核队列的运行次数、失败、吞吐、平均耗时与每日趋势；指标只保存阶段结果和数量，不记录网页正文、投稿内容或凭证。
- `npm run pipeline:check` 在本机 Postgres 的临时隔离 schema 中覆盖新增流水线成功、重复跳过、无更新、抓取/解析失败、指标隐私和趋势查询；可用 `TEST_DATABASE_URL` 指定另一台本地测试数据库。
- 搜索别名与福利内容一起保存在福利记录中；管理员在审核台更新 aliases 并发布后，检索字段在同一事务内更新，无需重启或离线重建词典。百炼条目的 Bailian、DashScope 对照见搜索回归集。
- `npm run e2e:check` 在每次运行随机创建的独立 schema 覆盖筛选、详情、投稿、人工审核发布和筛选 RSS；测试会启动全新生产构建，环境变量关闭外发邮件，结束后清理测试 schema。首次运行请安装 Chromium：`npx playwright install chromium`。
- 收藏福利支持逐条标记已领取和开启/关闭截止提醒；默认开启的提醒只对未领取、提醒已开启的收藏生成，截止前三天和前一天各生成一次。`npm run e2e:check` 覆盖领取状态与提醒偏好跨页面持久化。
- `npm run subscriptions:check` 在本机临时 schema 验证截止提醒窗口、去重、偏好与状态排除，以及筛选 RSS 的稳定 URL、XML 转义、链接、时间和失效状态。
- 邮件周报沿用福利库筛选 URL，按标签、人群、城市及其他筛选条件投递；每期仅含首次订阅最近 7 天或上次发送后新建/更新的匹配福利。签名退订会删除对应邮箱与筛选组合。
- Meilisearch 为可选搜索后端。配置 `MEILI_URL`、`MEILI_API_KEY` 后运行 `npm run search:rebuild`，再设置 `SEARCH_PROVIDER=meilisearch`。发布事务自动追加 `search_outbox`，worker 确认索引异步任务成功后完成待办，失败指数退避重试；归档删除索引文档。`npm run search:index:check` 比较条目与版本，`npm run search:sync:check` 使用独立本机 Meilisearch 索引和 PostgreSQL schema 验证完整同步及回退。
- 登录用户可在 `/me/notifications` 配置 Discord、飞书或 Telegram 福利通知，筛选标签、人群和城市；订阅需先成功发送测试消息。Webhook/Bot 凭据使用 `AUTH_SECRET` 派生的 AES-256-GCM 密钥加密，服务端不回显；福利版本在发布事务中写入去重队列，worker 最多重试 8 次。需启用 GitHub 登录、设置至少 32 字符 `AUTH_SECRET` 并持续运行 `npm run worker`。`npm run channels:check` 用隔离 schema 和 mock HTTP 验证凭据、消息格式、筛选、去重和退避，不向真实频道发送消息。
- 福利可附 `githubRequirements` JSON 资格规则（`minAccountAgeDays`、`minPublicRepos`、`minFollowers`、`minPublicGists`）。登录用户在“我的收藏”页手动刷新 GitHub 公开账号指标，逐条查看符合/接近/不符合/数据不足和条件差异；刷新失败保留最近一次结果并显示错误状态。只存 GitHub 返回的公开统计，不存 access token。运行 `npm run github-qualification:check` 验证规则与失败回退。
- `npm run crawl-policy:check` 覆盖 robots 允许/拒绝/不可用策略、含并发预约的域名最小间隔，以及按福利类型、稳定次数、反馈热度和截止日期计算的巡检周期。
- 巡检变更提议保留字段旧值/新值、对应快照和 0–100% 置信度；审核员可逐字段接受或驳回。审核台同时按时间显示用户反馈权重与自动巡检记录，人工决定写入审计日志。
- 前台错误监控默认关闭。明确启用后，审核台“前台错误”只保留请求编号、构建版本、错误类别和散列指纹，不收集消息、堆栈、URL、表单或凭证；事件保留 30 天。`npm run errors:check` 验证事件白名单和隐私约束。
