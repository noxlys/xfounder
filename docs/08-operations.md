# 数据库备份、迁移与恢复

应用数据位于 PostgreSQL。备份文件包含投稿、审核记录、订阅者邮箱和福利快照，必须按生产数据保护规则存放、传输和设置访问权限。不要把备份提交到 Git。

## 备份

部署前确认 `DATABASE_URL` 指向目标数据库，并保存 PostgreSQL 客户端版本：

```sh
pg_dump --version
pg_dump --format=custom --no-owner --file="xfounder-$(date -u +%Y%m%dT%H%M%SZ).dump" "$DATABASE_URL"
```

使用受控的秘密管理器提供 `DATABASE_URL`，不要把连接串写进命令历史或工单。将备份复制到加密、限制访问的异地存储，并记录文件大小、校验和、备份时间和数据库版本。

## 迁移

当前数据库结构由 `data/schema.sql` 中幂等的 `CREATE TABLE/ALTER TABLE` 语句维护；初次安装及向后兼容的结构补齐通过 `npm run db:setup` 执行。部署前先备份，再在预发布数据库执行迁移并检查应用读写。

```sh
npm ci
npm run check
npm run build
npm run db:setup
```

`db:setup` 会同步种子标签和补齐 schema。请在新版本开始写入前完成迁移。新增的 `perks.human_reviewed_at` 单独保存人工核验时间。自动巡检和社区反馈仍更新最近一次核验的时间和方式，不改人工时间。迁移保留既有人工标记的时间，旧版种子误写且没有明确审核时间的标记会移入 `audit_log`（`evidence.legacy-seed`），包括已从种子清单移除的旧条目。此前被巡检覆盖的人工时间无法从最近一次自动核验时间推断，需要重新复核。

已有库的补录仅针对当前版本由种子发布、官方链接一致、未归档、未人工复核且没有待审提议的条目。脚本按条目和版本生成一次补录提议，保留公开内容，已驳回的同版本提议不会重复生成。安装新库会直接载入种子字段，仍需人工核对。

### 逐条复核

1. 打开 `/admin?tab=evidence`。资料齐全的条目排在前面。有“查看待审提议”时，先核对差异和原文，再决定接受或驳回。此链接可直接定位到默认列表前 30 条以外的提议。
2. 对没有待审变更的完整条目，打开“查看官方资料”和“核对条款与原文”，逐项比较权益、资格、日期及快照引文。仅在条款仍准确时勾选并确认。确认会写入 `evidence.confirm` 审计记录，不生成新版本或变更通知。系统会重新检查条目、快照及待审状态，过期页面需重新核对。
3. 运行 `npm run catalog:report -- --json`。其中 `acceptance.readyForReview` 统计字段与证据齐全但缺少近期人工核验的条目，`acceptance.verified` 统计已通过全部检查的条目。报告中的一般核验时效还包含巡检和社区确认。

`npm run catalog:evidence:link` 可把福利字段引文关联到数据库中同一 URL 且正文确实包含原文的持久快照；命令只更新匹配字段的快照引用，不生成证据。关联后运行 `npm run catalog:report` 查看仍缺少关键字段快照的福利，并继续人工核对官方页面。

`npm run catalog:evidence:fetch` 只抓取仍缺失证据的官方主机，遵守 robots.txt、公开地址检查、域名限速和正文大小限制，并将正文和 SHA-256 摘要写入 `snapshots`。重定向到规范 URL 后，`catalog:evidence:link` 仅在同一官方主机且快照正文逐字含有原引文时更新证据链接。先运行 `npm run catalog:evidence:check` 做隔离回归；无法访问或引文不匹配时不得人工伪造快照引用。

`data/official-snapshots.json` 是被目录引用的真实正文归档，每份包含原抓取时间、URL 和 SHA-256。`db:setup` 会校验摘要、幂等恢复并按当前数据库 ID 重建证据关联；部署到既有库也可顺序运行 `catalog:snapshots:restore`、`catalog:evidence:link` 和 `catalog:report`。关联操作写入 `audit_log`，不会刷新人工核验时间。公开页面读取时会核对快照存在、URL 和原文引文，缺证据时取消已核验标记。审核台“来源核验”可逐条查看官方来源和具体缺失字段。

运行 `npm run catalog:report` 可检查 #1 的验收口径。唯一福利目标为 300 条；OSS 40、学生 30、创业 Credits 40、AI API 80、免费档 80、活动 30 是可重叠分组，不可求和代替独立总量。通过项还须同时有官方来源、资格、价值、对应快照和 30 天内人工审核记录。`npm run catalog:quality:check` 对未达标返回非零退出码，适合作为发布门禁；自动检查只能确认数据库有人工审核记录，不能替代实际人工判断。

`perk_versions` 采用只追加记录。新增、修改、失效与恢复都通过 `publishPerk()` 和当前福利写入同一事务；数据库触发器拒绝 UPDATE/DELETE。恢复演练应使用新建的一次性库，不要试图清空现有历史表。`npm run history:check` 使用本机 Postgres 的随机临时 schema，验证完整状态链、快照关联及防修改保护。

端到端回归运行 `npm run e2e:check`（首次运行需 `npx playwright install chromium`）。Playwright 只接受 `localhost`、`127.0.0.1` 或 `::1` 上的 PostgreSQL；每次运行创建随机 schema，载入合成福利与候选数据，通过连接级 `search_path` 隔离应用，并在结束时删除该 schema。测试先构建生产版本，再启动不可复用的独立服务；使用专用管理员密码和空邮件 API key，不向外发送通知。可以用 `TEST_DATABASE_URL` 指定本机测试实例。

英文界面偏好由 `xf_lang` cookie 保留，字典缺项回退中文。福利译文保存在单独的 `perk_translations` 表，并用源文字段指纹判定是否仍有效；管理员生成/审核译文需使用审核台权限。配置 `ANTHROPIC_API_KEY` 和 `ANTHROPIC_MODEL` 后才可调用机器翻译。运行 `npm run translations:check` 验证译文回退、审核保护、过期源文和并发冲突，使用本机随机 schema 与模拟 Anthropic 响应，不发起外部请求。

书签的 `remind` 偏好默认开启；用户可在收藏页或福利详情逐条关闭。巡检仅为仍有效且未领取的收藏生成截止提醒，数据库唯一键保证同一福利和身份在每个截止窗口只记录一次。`claimed` 与 `remind` 都保存在身份和福利的联合键下。

邮件周报把 `/feeds` 当前福利库筛选写入订阅记录，支持福利类型、标签、人群、城市、地区、金额和状态条件。首次发送窗口为最近 7 天；后续只选择上次发送后新建或更新、且仍匹配条件的条目。退订链接带用途签名，POST 确认后删除该邮箱筛选组合，之后不会再进入发送队列。运行 `npm run subscriptions:check` 覆盖标签/人群/城市组合及更新条目筛选。

Discord、飞书和 Telegram 通知要求启用 GitHub 登录、`AUTH_SECRET` 至少 32 字符，以及常驻 worker。用户在 `/me/notifications` 提供 Discord webhook、飞书自定义机器人 webhook，或 Telegram Bot Token 与 chat ID；服务端严格限制 webhook 主机/路径，先向目标发送测试消息，成功后才加密保存。凭据以 `AUTH_SECRET` 的 SHA-256 派生密钥使用 AES-256-GCM 加密，轮换 `AUTH_SECRET` 前需先删除旧订阅并重新添加，否则旧凭据无法解密。每次发布或更新在同一数据库事务中创建 `(subscription,福利,版本)` 唯一投递项，投递时重新检查筛选与当前状态；失败以 1 分钟起指数退避，最多 8 次，错误记录只含 HTTP 状态码或固定错误类别。取消订阅会删除加密凭据并级联清理未投递项。运行 `npm run channels:check` 验证隔离数据库中的加密、授权边界数据、队列去重、成功投递和失败重试；测试网络请求使用 mock fetch，不访问外部服务。

上线前运行 `npm run db:setup` 为已有书签添加 `remind` 字段；迁移保留原有的默认提醒行为。运行 `npm run subscriptions:check` 验证到期窗口、状态排除和筛选 RSS，运行 `npm run e2e:check` 验证访客及两个签名登录 fixture 的状态隔离。登录 fixture 使用测试专用密钥本地签发，不访问 GitHub OAuth 或发送邮件。

后台巡检遵循来源站 robots.txt；明确禁止或暂时无法读取规则时停止抓取，并在检查记录中标为 blocked。域名请求（含 robots 请求及并发任务）按域名串行预约，默认至少间隔 5 秒，并遵守更长的 Crawl-delay；超过 60 秒的来源等待人工复核。检查周期根据福利类别、连续稳定次数、社区反馈量及截止日期调整；AI API 最长 7 天，其他长期 active 福利最长 30 天，活动和促销采用更短周期。运行 `npm run crawl-policy:check` 验证策略和边界。

巡检变更进入“变更与失效”队列，不会自动覆盖公开福利。逐字段审核会将接受的字段和证据写入不可变版本，并记录接受/驳回字段、审核人、时间及置信度；部分接受后会把提议基准版本推进到新版本。用户信号和自动巡检记录按时间展示，审核整体提议或逐字段决定都会留在审计日志中。

前台错误事件默认关闭。生产环境如需启用，设置 `ERROR_MONITORING_ENABLED=true` 和 `NEXT_PUBLIC_ERROR_MONITORING=true`，并通过 `NEXT_PUBLIC_APP_VERSION` 提供不含部署秘密的版本标识；开发环境还需显式设置 `ERROR_MONITORING_DEV=true`。事件端点按受信代理 IP 限流，仅接受请求 UUID、版本号、固定错误类别及 Next.js digest 的 SHA-256 指纹；不会发送或存储错误消息、堆栈、页面 URL、表单内容、请求头或凭证。管理员可在审核台查看最近 100 条，请求编号可由用户在错误页提供用于人工关联。worker 每轮最多清理 1000 条超过 30 天的事件。运行 `npm run errors:check` 验证存储数据白名单和敏感输入过滤。
`pipeline_metrics` 记录后台数据源流程各阶段的运行结果、耗时和条目数。审核台“数据源”页汇总最近 7 天的阶段趋势和来源健康状态。该表不保存页面正文、投稿内容、错误原文或访问凭证；保留期与运行数据一致，定期备份时一并包含。

发布流水线监控变更前运行 `npm run pipeline:check`。检查脚本要求数据库主机为本地地址，只在随机命名的独立 schema 内建表和写入，结束时删除该 schema；生产数据库连接会被拒绝。阶段运行失败会保留来源原有退避调度，指标写入失败只记到 worker 的通用错误通道，不阻止抓取或审核队列。

## 非生产恢复演练

以下命令只针对一次性本地数据库。仓库 Compose 将 Postgres 暴露在本机 `55432` 端口：

```sh
docker compose up -d --wait db
createdb -h 127.0.0.1 -p 55432 -U xfounder xfounder_restore_drill
export RESTORE_DATABASE_URL='postgres://xfounder:xfounder@127.0.0.1:55432/xfounder_restore_drill'
pg_restore --clean --if-exists --no-owner --dbname="$RESTORE_DATABASE_URL" ./xfounder-backup.dump
```

不要将演练连接串或数据库名称替换成生产目标。恢复后核对关键表行数、发布版本最大值、订阅配置和数据源，再启动应用与任务进程做只读检查：

```sh
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -c "select count(*) as perks, max(version) as latest_version from perks"
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -c "select count(*) as subscriptions from subscriptions"
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -c "select count(*) as sources, count(*) filter (where enabled) as enabled_sources from sources"
```

确认福利条目和 `perk_versions` 的版本关联完整、订阅过滤条件仍为 JSON、数据源启用状态合理，并可正常打开目录、详情和审核台。记录恢复耗时、校验结果及所用备份；演练完成后移除一次性库：

```sh
dropdb -h 127.0.0.1 -p 55432 -U xfounder xfounder_restore_drill
```

## 失败处理与恢复点

Meilisearch 可使用 `MEILI_MASTER_KEY=<本机开发密钥> docker compose --profile search up -d search` 启动；默认绑定回环地址，Compose 默认密钥仅用于本地开发。生产使用私有网络或 HTTPS 服务与独立 API 密钥。应用配置 `MEILI_URL`、`MEILI_API_KEY`（本地 Compose 对应 master key）和可选 `MEILI_INDEX`。先运行 `npm run search:rebuild`，再启用 `SEARCH_PROVIDER=meilisearch` 并保持 worker 运行。`npm run search:index:check` 检查缺失、过期及额外文档，失败时重建。重建持有与 worker 相同的同步锁，通过临时索引原子交换；重建期间发布会积压待办，结束后自动续传。搜索服务超时或故障时使用 Postgres 降级；搜索命中最终都从数据库读取并执行状态过滤，过期和归档语义不会依赖陈旧索引。

`npm run search:sync:check` 要求本机 `TEST_MEILI_URL`（默认 `http://127.0.0.1:57700`）上运行无密钥的一次性测试 Meilisearch；测试仅新建随机索引和 PostgreSQL schema，不发送通知，覆盖发布、更新、失效、归档、失败退避、数据库降级和原子重建。生产凭据不用于该检查。

GitHub 资格规则随福利 JSON 保存，支持 `minAccountAgeDays`、`minPublicRepos`、`minFollowers` 和 `minPublicGists`，每条福利至少配置一项。账号满 7 天内的数据视为新鲜；数据过期时匹配显示“数据不足”，用户可手动刷新。应用使用 GitHub 公开用户资料 API 并校验返回的账号 ID/登录名，不读取私有仓库，不持久化 OAuth access token；API 失败只更新检查时间和 HTTP 错误码，保留最近成功指标及更新时间。`npm run github-qualification:check` 使用模拟 API 和随机本机数据库 schema 验证规则边界、账号归属校验和失败保留行为。

- 迁移或部署失败时，先停止 worker，保留应用日志和失败时间，避免并行写入继续扩大差异。
- 优先修复并重新执行向前兼容的迁移。只有确认应用版本与 schema 无法兼容时，才在维护窗口恢复最近一次一致性备份，并记录恢复点之后需要重放的操作。
- 恢复前核对目标主机、数据库名和备份校验和；恢复后再启用 worker、订阅投递和外部写入。
- 定期演练完整恢复。备份保留时长、加密密钥轮换和异地副本由部署环境的运营策略确定。
