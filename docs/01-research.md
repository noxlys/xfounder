# 01 · 市场与竞品调研

> 调研时间：2026-12-09。数字和政策都来自二手汇总文章和搜索摘要，**上线前必须逐条回到官方页面核实**。这本身也说明了本产品要解决的问题：福利信息变得很快，各家来源经常互相矛盾。

## 1. 福利的范围：用户口中的「白嫖」包括什么

| 大类 | 典型例子（2026） | 特点 | 时效性 |
|---|---|---|---|
| **开源维护者计划 (OSS)** | Claude for Open Source（2026-02 发布，最多 10,000 名维护者，6 个月 Max 20x；门槛约 5k star 或每月 1M npm 下载，后续条款有变动）；GitHub Copilot Pro for maintainers（自动判定资格、每月复核）；CodeRabbit / Codacy 对公共仓库免费；JetBrains OSS License、YouTrack 免费 | 门槛清楚（star、下载量、活跃度），名额有限，需要申请 | 中：几个月一变，**常常没有公告就悄悄改** |
| **学生计划** | GitHub Student Developer Pack（Copilot Student 自 2026-04-20 暂停新注册；DigitalOcean $200 已于 2026-07-31 结束）；JetBrains 学生包 | 需要教育邮箱或学生证认证，包内条目经常增减 | 中 |
| **创业公司 Credits** | AWS Activate（Founders 1K～5K，Portfolio 最多 200K）；Google for Startups Cloud（最多 350K）；Anthropic 合作 VC 渠道（最多 100K；有消息说 2026-10-30 停止接受新申请）；OpenAI（各来源说法冲突）；NVIDIA Inception | 金额大，门槛是融资阶段或合作机构推荐 | 中高：**各来源互相矛盾很常见** |
| **AI 模型 / API 免费额度** | 智谱 GLM-4-Flash 免费；硅基流动新人 2000 万 Token（30 天）；火山方舟每日赠送；混元每月额度；Google AI Studio 免费档（Flash：5 RPM / 20 RPD） | 数量最多、变化最快，国内厂商竞争激烈 | **高**：按周变化 |
| **SaaS / 云的永久免费档** | free-for.dev 收录的几百项（Buildkite、CircleCI、Datadog 5 节点、Neocities……） | 长期稳定，适合当「底库」 | 低 |
| **黑客松 Token / 奖金** | lablab.ai（每年 100+ 场，赞助方给每位参赛者 API Credits）；Devpost（如 Kiroween 2026 送 Kiro credits，11-10 截止）；魔搭环球黑客松；天池 Qoder 高校赛（¥88,500，至 12-15）；支付宝「智能体涌现奖」（¥1000 万，12-15 截止）；BayHack（12-18～20，佛山） | 有开始和截止时间，福利附在「事件」上 | **非常高**：有截止时间 |
| **Meetup / 大会 / 线下活动** | 魔搭开发者大会（12-12，上海西岸）；Luma 上的 AI / Tech 活动；Meetup.com；活动行 | 按城市和日期查找，常有免费票、周边、现场送额度 | 非常高 |

**结论**：要处理的不是一种对象，而是两种：
- **长期福利 (Program / Offer)**：没有截止时间或截止时间很远。核心问题是**悄悄失效、条款变更**。
- **有时间的福利 (Event)**：黑客松、meetup、限时活动。核心问题是**发现得要早、到期要自动下架**。

数据模型和流水线都要按这两种分开设计（见 [05-pipeline.md](./05-pipeline.md)）。

## 2. 现有平台

### 2.1 海外

| 平台 | 形态 | 优点 | 缺点 / 我们的机会 |
|---|---|---|---|
| [free-for.dev](https://github.com/ripienaar/free-for-dev) | GitHub Awesome List + 静态站 | 社区 PR 驱动，长期维护（2026-11-30 仍有更新），SEO 很强 | 纯文本，没有筛选、状态和截止时间；**失效靠人发现**；大量 fork 已经过期（有 fork 仍然收录已关闭的 ElephantSQL） |
| [AICreditsHub](https://aicreditshub.com/) | AI Credits 聚合 | 声称收录 152 项有效 Credits，标注「是否需要信用卡」 | 只做 AI Credits，不覆盖活动 |
| [FreeAI Radar](https://freeai.alexai.top/) | 免费 AI API 跟踪 | 每周更新 | 规模小，靠个人维护 |
| [creditforstartups.com](https://creditforstartups.com/ai-startup-credits) / [startupcredits.dev](https://www.startupcredits.dev/) / [guptadeepak](https://guptadeepak.com/startup-offers/) | 创业 Credits 清单 | 金额汇总清楚，有资格筛选 | startupcredits.dev 已有约 8 个月没更新，**数据明显过期**，正好说明保鲜难 |
| [oss.fund](https://www.oss.fund/github-copilot-for-open-source-maintainers/) | OSS 资助 / 福利 | **每条都标了「最后确认日期」**（如 2026-10-27），值得学习 | 覆盖面窄 |
| [iFreeTokens](https://ifreetokens.com/en/hackathon-devrel-rewards-ai-token-2026/) | 内容站 | 讲「黑客松发 Token」的玩法 | 只有文章，不是数据库 |
| Devpost / MLH / lablab.ai / Devfolio / HackerEarth | 黑客松平台本身 | 一手数据 | 各自一摊，没有「福利」这个维度 |
| Apify 上的 Hackathon / Luma Aggregator | 爬虫服务 | 现成，便宜（约 $0.6 / 千条） | 只是工具，可以拿来当数据源 |

### 2.2 国内

| 平台 | 形态 | 缺点 / 机会 |
|---|---|---|
| [FreeLLM-API-KeyHub](https://github.com/guihuashaoxiang/FreeLLM-API-KeyHub) | GitHub 清单 | 只有国内 LLM API |
| [yangmao.ai](https://yangmao.ai/en/deals/category/developer-ai-deals/) | 羊毛站的开发者 / AI 分类 | 偏 C 端购物羊毛，开发者内容浅 |
| 知乎 / CSDN / 腾讯云社区 / 头条上的「XX 个 AI 福利」文章 | 一次性文章 | **写完就不再更新**，几个月后大半失效（例如讯飞「不限量到 6 月底」的文章还在流传） |
| [黑客松.com](https://xn--ubtw9y6z8b.com/) / [hackertrip.space](https://hackertrip.space/hackathon/theme/ai) | 国内黑客松库 | 只有赛事，可以作为数据源或合作方 |
| 魔搭 / 天池 / Datawhale / 活动行 | 一手活动方 | 分散 |

### 2.3 机会

1. **没有一家同时覆盖「长期福利 + 黑客松 + meetup」**，而且中英文、国内外分裂。
2. **所有竞品都缺「保鲜」**：最好的也只标了最后确认日期，没有自动失效检测、变更历史和用户验证。**「每条福利都有可信的状态」就是主要壁垒。**
3. **没有人做「资格匹配」**：OSS 和学生福利的门槛是可以计算的（GitHub star 数、npm 下载量、.edu 邮箱）。用户登录 GitHub 后，就能直接告诉他「你能领这 12 个」。
4. 很多清单是「GitHub 仓库 + 静态站」，说明**开放数据 + 社区 PR** 这条增长路线行得通，可以借用。

## 3. 数据源可行性

| 源 | 获取方式 | 难度 / 风险 |
|---|---|---|
| Devpost | 公开 JSON 列表接口（`devpost.com/api/hackathons`）；Apify 上有现成 Actor | 低 |
| lablab.ai | 页面抓取 | 低～中 |
| MLH | 季度赛事页抓取 | 低 |
| Luma | **没有公开搜索 API**；有人用未公开接口（`api.lu.ma/discover/get-paginated-events`、`calendar/get-items`），接口随时可能变；或订阅主办方日历的 ICS | 中：最好走 ICS 加白名单日历；未公开接口只能当补充 |
| Meetup | 新版 API 需要 key，不能直接按城市列出全部活动 | 中 |
| Eventbrite | 官方 API（需要 key） | 低 |
| 魔搭 / 天池 / 活动行 / hackertrip | 页面抓取，或谈合作拿数据 | 中 |
| 厂商官网的福利页 | 页面变更监控（见流水线） | 低 |
| 厂商博客 / Changelog | RSS | 低 |
| free-for.dev 等 Awesome List | GitHub API 监听 commit diff | **低，性价比最高**，新增和删除都能感知 |
| X / Reddit / HN / V2EX / 即刻 | API 或 RSSHub | 中：噪音大，需要 LLM 过滤 |
| 微信公众号 | RSSHub / 第三方（WeRSS 等） | 高：不稳定，后期再做 |
| 用户投稿 / 邮件转发 | 自建 | 低 |

## 参考来源

- [OSS.Fund – GitHub Copilot for OSS Maintainers](https://www.oss.fund/github-copilot-for-open-source-maintainers/)
- [Claude for Open Source program](https://www.open-source-ai.tech/grants/claude-for-open-source-program) · [byteiota](https://byteiota.com/anthropic-claude-for-open-source-10k-free-claude-max/) · [abhs.in](https://abhs.in/blog/anthropic-claude-for-open-source-free-max-20x-how-to-apply-2026)
- [GitHub Copilot Pricing 2026](https://spotfreeai.com/blog/github-copilot-billing-change-june-2026) · [Free AI code review tools for maintainers](https://prlens.dev/guides/free-open-source-ai-code-review-tools)
- [ripienaar/free-for-dev](https://github.com/ripienaar/free-for-dev) · [free-for-developers topic](https://github.com/topics/free-for-developers)
- [Apify Hackathon Aggregator](https://apify.com/gabrielaxy/hackathon-aggregator) · [lablab.ai AI Hackathons guide](https://lablab.ai/guide/ai-hackathons) · [iFreeTokens](https://ifreetokens.com/en/hackathon-devrel-rewards-ai-token-2026/)
- [AICreditsHub](https://aicreditshub.com/) · [FreeAI Radar](https://freeai.alexai.top/)
- [creditforstartups.com](https://creditforstartups.com/ai-startup-credits) · [guptadeepak startup offers](https://guptadeepak.com/startup-offers/) · [startupcredits.dev](https://www.startupcredits.dev/) · [aibusiness.vc](https://aibusiness.vc/startups/ai-startup-credits-aws-google-microsoft-openai-anthropic-2026) · [thegrantindex](https://thegrantindex.com/guides/free-ai-credits-for-startups/)
- [Luma scrapers on Apify](https://apify.com/logiover/luma-scraper) · [Events aggregator (Eventbrite/Meetup/Luma)](https://apify.com/steadyutil/events-aggregator) · [How to find events in a city (DEV)](https://dev.to/steadyutil/how-to-find-events-in-a-city-1po3)
- [GitHub Student Developer Pack 2026 (Masai)](https://www.masaischool.com/resources/github-student-developer-pack-guide) · [bookmarksfor.dev](https://bookmarksfor.dev/learning/github-student-developer-pack)
- [腾讯云：2026 大模型 API 免费额度汇总](https://cloud.tencent.com/developer/article/2626756) · [知乎：46 个 AI 福利](https://zhuanlan.zhihu.com/p/2092589794752718026) · [知乎：国内免费 Token 平台盘点](https://zhuanlan.zhihu.com/p/2042970699237684169) · [FreeLLM-API-KeyHub](https://github.com/guihuashaoxiang/FreeLLM-API-KeyHub) · [yangmao.ai](https://yangmao.ai/en/deals/category/developer-ai-deals/)
- [魔搭环球黑客松](https://www.geekpark.net/news/359489) · [魔搭开发者大会 × Datawhale](https://www.sohu.com/a/1112012922_122105141) · [黑客松.com](https://xn--ubtw9y6z8b.com/) · [hackertrip AI 黑客松](https://hackertrip.space/hackathon/theme/ai)
