import { Children, cloneElement, isValidElement, type ReactNode } from "react";

type Translate = (value: string) => string;
const translatedAttributes = ["aria-label", "placeholder", "title"] as const;

export function englishText(value: string) {
  const key = value.trim();
  const translated = Object.hasOwn(dictionary, key) ? dictionary[key] : undefined;
  if (translated !== undefined) return value.replace(key, translated);
  const matchers: Array<[RegExp, (match: RegExpExecArray) => string]> = [
    [/^(\d+) 项福利$/, (m) => `${m[1]} benefits`],
    [/^(\d+) 条福利$/, (m) => `${m[1]} benefits`],
    [/^“(.+)” 的搜索结果$/, (m) => `Search results for “${m[1]}”`],
    [/^(\d+) 天$/, (m) => `${m[1]} days`],
    [/^(\d+) 天前核验$/, (m) => `Verified ${m[1]} days ago`],
    [/^已登录 · (.+)$/, (m) => `Signed in · ${m[1]}`],
    [/^取消收藏 (.+)$/, (m) => `Remove saved benefit ${m[1]}`],
    [/^指标更新时间：(.+)$/, (m) => `Metrics updated: ${m[1]}`],
    [/^当前 (.+)$/, (m) => `Current: ${m[1]}`],
    [/^(\d{4})年(\d{1,2})月(\d{1,2})日$/, (m) => `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`],
    [/^(\d{1,2})月(\d{1,2})日$/, (m) => `${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`],
    [/^(.+) \| xFounder$/, (m) => `${englishText(m[1]!)} | xFounder`],
  ];
  for (const [pattern, replace] of matchers) {
    const match = pattern.exec(key);
    if (match) return value.replace(key, replace(match));
  }
  return value;
}

const dictionary: Record<string, string> = {
  "已关联官方快照": "Official snapshot linked", "快照证据待补充": "Snapshot evidence pending",
  "来源核验": "Source verification", "官方来源核验清单": "Official source verification checklist",
  "官方来源、价值、资格及适用日期必须关联可核验的正文快照；缺少证据的条目不会显示已核验。": "Official sources, value, eligibility, and applicable dates require verifiable source snapshots. Benefits with missing evidence are not marked verified.",
  "所有条目的关键字段均已有快照证据。": "All benefits have snapshot evidence for their key fields.", "缺少字段：": "Missing fields: ",
  "xFounder · 开发者福利雷达": "xFounder · Developer Benefits Radar",
  "跳到内容": "Skip to content", "主导航": "Main navigation", "福利库": "Benefits", "活动": "Events",
  "福利厂商": "Vendors", "合集": "Collections", "变更记录": "Changelog", "全站搜索": "Search",
  "搜索福利": "Search benefits", "我的收藏": "My saved benefits", "提交福利": "Submit a benefit",
  "开发者福利雷达": "Developer Benefits Radar", "订阅": "Subscribe", "隐私": "Privacy", "审核台导航": "Admin navigation",
  "审核台": "Admin", "快捷筛选": "Quick filters", "开发者机会一站追踪": "Developer opportunities, all in one place",
  "雷达": "Radar", "发现开源计划、AI 额度、云 Credits 和开发者活动。": "Discover open source programs, AI credits, cloud credits, and developer events.",
  "每条福利都有官方来源和核验记录。": "Every benefit includes an official source and verification history.", "搜索": "Search",
  "可领取福利": "available benefits", "近 30 天已核验": "verified in the last 30 days", "24 小时内新增": "added in the last 24 hours",
  "即将截止": "Ending soon", "最近新增": "Recently added", "福利库精选": "Featured benefits", "浏览福利库": "Browse benefits",
  "暂无已发布福利。": "No published benefits yet.", "本周活动": "This week's events", "近期活动": "Upcoming events", "日历": "Calendar",
  "最近失效": "Recently expired", "近期暂无已失效的条目。": "No recently expired benefits.", "查看活动日历": "View event calendar",
  "按人群、资格和可用状态查找开发者福利。": "Find developer benefits by audience, eligibility, and availability.",
  "订阅筛选结果": "Subscribe to these filters", "筛选": "Filters", "清除": "Clear", "关键词": "Keywords", "搜索厂商、标题或标签": "Search vendors, titles, or tags",
  "类型": "Type", "所有类型": "All types", "人群": "Audience", "所有人群": "All audiences", "状态": "Status", "未失效": "Available", "包含失效": "Include expired",
  "地区": "Region", "所有地区": "All regions", "中国大陆可用": "Available in mainland China", "全球": "Global", "地区受限": "Region limited",
  "信用卡": "Credit card", "不限": "Any", "无需信用卡": "No credit card required", "需要信用卡": "Credit card required", "标签": "Tags", "所有标签": "All tags",
  "参考价值（USD）": "Estimated value (USD)", "最低": "Minimum", "最高": "Maximum", "排序": "Sort by", "最新收录": "Recently added", "价值最高": "Highest value", "确认最多": "Most confirmed", "热度": "Popular",
  "应用筛选": "Apply filters", "没有符合条件的福利。": "No benefits match these filters.", "清除筛选": "Clear filters", "上一页": "Previous", "下一页": "Next",
  "活动日历": "Event calendar", "查找黑客松、线上活动和城市 Meetup。日历使用北京时间。": "Find hackathons, online events, and local meetups. Calendar times use China Standard Time.",
  "导出日历": "Export calendar", "全部活动": "All events", "所有城市": "All cities", "形式": "Format", "线上": "Online", "线下": "In person", "混合": "Hybrid", "主题": "Topic", "所有主题": "All topics",
  "列表": "List", "城市": "City", "上个月": "Previous month", "下个月": "Next month", "周一": "Mon", "周二": "Tue", "周三": "Wed", "周四": "Thu", "周五": "Fri", "周六": "Sat", "周日": "Sun",
  "当前没有符合条件的活动。": "No events match these filters.", "待定": "TBD", "按厂商浏览开发者福利、免费额度和创业计划。": "Browse developer benefits, free credits, and startup programs by vendor.",
  "按厂商查看可领取、即将开始和已失效的福利。": "Browse available, upcoming, and expired benefits by vendor.", "追踪首次收录、条款更新和失效记录。": "Track new listings, terms updates, and expired benefits.", "暂无变更。": "No changes yet.",
  "访客收藏保存在当前浏览器的身份下。": "Guest saves are stored in this browser.", "还没有收藏的福利。": "You have no saved benefits yet.", "关闭截止提醒": "Turn off deadline reminders", "开启截止提醒": "Turn on deadline reminders",
  "取消收藏": "Remove saved benefit", "标记已领取": "Mark as claimed", "取消已领取": "Unmark as claimed", "管理通知订阅": "Manage channel notifications", "变更提醒": "Change alerts", "暂无新提醒。": "No new alerts.",
  "GitHub 资格匹配": "GitHub eligibility matches", "符合": "Match", "接近": "Close match", "不符合": "Does not match", "数据不足": "Insufficient data", "刷新 GitHub 指标": "Refresh GitHub metrics",
  "通知渠道": "Notification channels", "将符合筛选条件的福利更新发送到 Discord、飞书或 Telegram。": "Send matching benefit updates to Discord, Feishu, or Telegram.",
  "订阅福利": "Subscribe to benefits", "通过 RSS 或邮件获取最新发布的福利。": "Get new benefits by RSS or email.", "福利库提供和筛选条件匹配的 RSS 地址。": "The benefits catalog provides an RSS feed for the current filters.",
  "邮件周报": "Weekly email digest", "周报将按照当前标签、人群、城市及其他筛选条件发送；每期只包含上次发送后新增或更新的匹配福利。": "The digest uses the current tag, audience, city, and other filters. Each issue includes matching benefits added or updated since the previous send.",
  "邮箱": "Email", "订阅周报": "Subscribe to weekly digest", "邮件订阅暂未启用。": "Email subscriptions are not enabled.", "已处理。首次订阅请查收确认邮件。": "Request received. Check your email to confirm your subscription.",
  "请输入有效邮箱。": "Enter a valid email address.", "邮件发送失败，请稍后再试。": "Email delivery failed. Please try again later.", "订阅请求过于频繁，请稍后再试。": "Too many subscription requests. Please try again later.", "邮件订阅已确认。": "Email subscription confirmed.", "邮件订阅已取消。": "Email subscription canceled.",
  "福利价值": "Benefit value", "以官方页面为准": "See the official page", "申请截止": "Application deadline", "活动日期": "Event date", "活动地点": "Event location", "前往官方申请 · ": "Apply on the official site · ", "收藏福利": "Save benefit", "导出活动": "Export event", "还能用吗？": "Is this still available?",
  "人工": "Human", "自动巡检": "Automated check", "社区确认": "Community confirmed", "刚领到": "I claimed it", "失效或变更原因": "Reason for issue or change", "选择原因": "Choose a reason", "活动结束或暂停": "Ended or paused", "资格或额度变更": "Eligibility or amount changed", "链接失效": "Broken link", "其他": "Other", "已失效": "Expired", "信息有变": "Information changed",
  "申请资格": "Eligibility", "具体资格与限制请见官方资料。": "See the official source for full eligibility and restrictions.", "查看官方资料": "View official details", "原文证据": "Source evidence", "领取步骤": "How to claim", "提交内容更正": "Suggest a correction",
  "指出需要修正的字段并提供官方来源。建议会进入审核队列，不会直接修改已发布内容。": "Name the field to correct and provide an official source. Suggestions go to review and do not directly change published content.",
  "建议内容": "Suggested correction", "官方来源链接": "Official source URL", "提交更正建议": "Submit correction", "变更历史": "Version history", "字段变化": "Changed fields", "提交过于频繁，请稍后再试。": "Too many requests. Please try again later.",
  "页面暂时无法显示": "This page is temporarily unavailable", "重新加载": "Reload", "进入审核台": "Open admin", "运营审核台": "Admin review", "候选福利": "Candidates", "变更与失效": "Changes and expirations", "数据源": "Sources", "福利合集": "Collections", "英文翻译": "English translations", "审计记录": "Audit log", "前台错误": "Frontend errors",
  "添加来源": "Add source", "新建福利合集": "Create collection", "保存来源": "Save source", "保存合集": "Save collection", "公开发布": "Publish publicly", "删除合集": "Delete collection", "官方页面": "Official page", "资格": "Eligibility", "截止": "Deadline", "通过并发布": "Approve and publish", "合并更新": "Merge update", "驳回": "Reject", "审核密码": "Admin password", "退出审核台": "Log out", "查看全部": "View all",
  "已暂停": "Paused", "已归档": "Archived", "可领取": "Available", "即将开始": "Upcoming", "待确认": "Needs review", "长期计划": "Program", "免费档": "Free tier", "限时福利": "Promotion", "黑客松": "Hackathon", "开源资助": "Open source grant", "所有开发者": "All developers", "开源维护者": "Open source maintainers", "学生": "Students", "创业团队": "Startups", "未知": "Unknown", "无需": "Not required", "需要": "Required", "未公布": "Not announced",
  "通知订阅": "Channel notifications", "新增通知订阅": "Add a channel subscription", "已订阅频道": "Subscribed channels", "返回我的收藏": "Back to my saved benefits", "还没有通知订阅。": "You have no channel subscriptions yet.", "适用人群（可选）": "Audience (optional)", "标签 slug（可选）": "Tag slug (optional)", "城市（可选）": "City (optional)", "全部福利": "All benefits", "发送测试消息并订阅": "Send test message and subscribe", "取消订阅": "Unsubscribe", "筛选：": "Filters: ",
  "Bot token 与 chat ID（以空格分隔）": "Bot token and chat ID (separated by a space)", "Discord webhook URL": "Discord webhook URL", "飞书自定义机器人 webhook URL": "Feishu custom bot webhook URL", "凭据格式不正确。": "Credential format is invalid.", "操作过于频繁，请稍后再试。": "Too many requests. Please try again later.", "订阅已取消。": "Subscription canceled.", "已验证并保存订阅。": "Verified and saved subscription.",
  "官方链接": "Official link", "福利名称": "Benefit name", "补充说明": "Additional information", "地址": "Address", "可选": "Optional",
  "可填写资格、截止时间和官方原文": "Include eligibility, deadlines, or quotes from the official source", "提交审核": "Submit for review",
  "把你找到的开发者福利分享给社区。": "Share developer benefits you find with the community.", "请填写有效的官方 HTTPS 链接。": "Enter a valid official HTTPS link.",
  "该链接已提交审核。": "This link has already been submitted for review.", "待审核": "Pending review", "未通过": "Rejected", "已发布": "Published", "已合并": "Merged",
  "查看已发布福利": "View published benefit", "保存当前页面链接，随时查看审核进度。": "Save this page link to check review progress.", "厂商": "Vendors", "页脚": "Footer",
  "AI 额度": "AI credits", "找黑客松": "Find hackathons", "试试 “AI API” 或 “开源”": "Try “AI API” or “open source”",
  "点击标签查看同类福利，也可以直接搜索 oss、student、startup、ai 等关键词。": "Select a tag to browse related benefits, or search for oss, student, startup, or ai.",
  "未来 7 天暂无截止福利。": "No benefits expire in the next seven days.", "条福利": "benefits", "项福利": "benefits", "项": "items", "天": "days", "次": "times",
  "开发者福利": "Developer benefits", "开发者活动": "Developer events", "浏览福利": "Browse benefits", "待核验": "Not yet verified", "今天核验": "Verified today",
  "最低价值": "Minimum value", "最高价值": "Maximum value", "分页": "Pagination", "历史分页": "History pagination", "活动视图": "Event views",
  "一": "Mon", "二": "Tue", "三": "Wed", "四": "Thu", "五": "Fri", "六": "Sat", "日": "Sun", "周": "Week",
  "原始资料": "Original source", "官方资料": "Official source", "开放日期": "Opens", "活动开始": "Event starts", "活动结束": "Event ends",
  "前往官方申请 ·": "Apply on the official site ·", "（新窗口）": "(new window)", "未核实": "Unverified", "人确认可用 ·": "confirmed available ·", "条问题反馈": "issue reports",
  "同一条福利每 24 小时可反馈一次。": "You can submit feedback once per benefit every 24 hours.", "已收到反馈。": "Feedback received.", "请为失效或变更选择原因。": "Select a reason for the reported expiration or change.",
  "字段": "Field", "例如 eligibility 或 deadline": "For example, eligibility or deadline", "更正建议已进入人工审核队列。": "Your correction has been submitted for review.",
  "请检查字段内容和官方来源链接。": "Check the field content and official source link.", "相似福利": "Related benefits", "可领取的替代福利": "Available alternatives",
  "此版本的官方证据（": "Official evidence for this version (", "较新的记录": "Newer records", "更早的记录": "Older records", "返回福利库": "Back to benefits", "找不到这个页面": "Page not found",
  "GitHub 登录": "Sign in with GitHub", "登录 GitHub": "Sign in with GitHub", "退出": "Sign out", "正在刷新…": "Refreshing…",
  "登录 GitHub 后可刷新公开账号指标并匹配福利条件。": "Sign in with GitHub to refresh public account metrics and match benefit requirements.",
  "当前 GitHub 会话缺少公开登录名，请退出后重新登录以启用匹配。": "Your GitHub session is missing a public login. Sign out and sign in again to enable matching.",
  "尚未读取 GitHub 公开指标。": "Public GitHub metrics have not been fetched yet.", "GitHub 暂时不可用，保留上次的指标和匹配结果。": "GitHub is temporarily unavailable. Previous metrics and match results are retained.",
  "目录暂无配置 GitHub 资格规则的福利。": "No benefits currently have GitHub eligibility rules.", "· 最近刷新失败，显示仍可用的上次结果。": "· Refresh failed; showing previous results while still valid.",
  "：要求": ": required", "· 接近": "· close match", "缺少数据": "Missing data", "福利": "Benefits",
  "按主题整理的开发者福利与免费资源。": "Developer benefits and free resources organized by topic.", "由编辑整理的开发者福利专题合集。": "Collections of developer benefits curated by editors.",
  "编辑正在整理专题合集，稍后再来看看。": "Editors are preparing collections. Check back later.", "此合集中的条目目前不可用。": "The benefits in this collection are currently unavailable.",
  "项可领取或即将开始 ·": "available or upcoming ·", "项已失效": "expired", "可领取与即将开始": "Available and upcoming", "等待状态确认": "Awaiting status confirmation",
  "福利发布或更新时，按标签、人群与城市筛选并发送到你的频道。": "Send new or updated benefits to your channel, filtered by tag, audience, and city.",
  "提交的信息无效，请重试。": "The submitted information is invalid. Please try again.", "测试消息发送失败，请确认凭据、机器人权限和网络后重试。": "The test message failed. Check the credentials, bot permissions, and network, then retry.",
  "请先登录 GitHub。": "Sign in with GitHub first.", "操作未完成。": "The operation did not complete.", "需要登录 GitHub，订阅会绑定到当前账户。": "Sign in with GitHub to bind subscriptions to your account.",
  "全部人群": "All audiences", "已启用；凭据已加密保存，不会在页面显示。": "Enabled. Credentials are encrypted and are never displayed on this page.", "投递与隐私": "Delivery and privacy", "飞书": "Feishu",
  "添加和更换凭据时会先发送测试消息；失败时不会保存。福利通知按福利版本去重，服务故障会退避重试最多 8 次。取消订阅会删除凭据并清理尚未发送的通知。": "Adding or replacing credentials sends a test message first. Credentials are saved only if the test succeeds. Benefit notifications are deduplicated by version. Failed deliveries retry with increasing delays up to eight times. Unsubscribing deletes credentials and pending notifications.",
  "隐私说明": "Privacy", "收藏与反馈": "Saved benefits and feedback", "登录与订阅": "Sign-in and subscriptions", "请求与抓取": "Requests and crawling",
  "浏览器中的随机标识用于访客收藏和反馈。启用可信代理地址校验时，客户端地址以散列形式用于频率限制。": "A random browser identifier links guest saves and feedback. When trusted proxy address validation is enabled, a hash of the client address is used for rate limits.",
  "GitHub 登录使用基础账户资料识别收藏。邮件订阅需要确认，可随时通过周报链接退订。请勿在投稿或反馈中填写 API 密钥等敏感信息。": "GitHub sign-in uses basic account details to identify saved benefits. Email subscriptions require confirmation and can be canceled using the link in any digest. Do not include API keys or other sensitive information in submissions or feedback.",
  "福利页面包含第三方官网链接。xFounder 巡检公开页面的连通性和条款变化，并遵守 robots.txt。": "Benefit pages link to third-party official sites. xFounder checks public pages for availability and changes to terms, following robots.txt.",
  "来源 ID": "Source ID", "显示名称": "Display name", "来源链接": "Source URL", "抓取方式": "Fetch method", "预设福利类型": "Default benefit type", "未指定": "Unspecified", "预设厂商": "Default vendor",
  "间隔（分钟）": "Interval (minutes)", "信任度": "Trust level", "启用": "Enabled", "ICS 日历": "ICS calendar", "GitHub Markdown 清单": "GitHub Markdown list",
  "抓取": "Fetch", "解析": "Parse", "去重": "Deduplicate", "快照": "Snapshot", "字段抽取": "Extract fields", "归一化": "Normalize", "审核队列": "Review queue",
  "成功": "Success", "失败": "Failure", "跳过": "Skipped", "无更新": "No changes", "保存成功。": "Saved successfully.", "请求无效，请检查字段。": "Invalid request. Check the fields.",
  "密码有误。": "Incorrect password.", "尝试过于频繁，请稍后再试。": "Too many attempts. Please try again later.", "请填写驳回原因。": "Provide a reason for rejection.", "JSON 格式有误。": "Invalid JSON format.",
  "这条记录已更新。请刷新并核对当前版本，旧提议可以忽略。": "This record has changed. Refresh and review the current version; the older proposal can be ignored.",
  "发布地址或官方链接已存在。填入已有条目的 URL 短名后选择合并。": "The publishing URL or official link already exists. Enter the existing entry's URL slug and choose merge.",
  "发现未信任的外部链接。请使用同域链接，或将经过核验的域名加入 ALLOWED_EXTERNAL_DOMAINS。": "An external link is not trusted. Use a link on the same domain or add a verified domain to ALLOWED_EXTERNAL_DOMAINS.",
  "合集中的福利短名必须全部存在。": "All benefit slugs in a collection must exist.", "在本地配置中设置 ADMIN_PASSWORD 和 AUTH_SECRET，重启应用后启用审核台。": "Set ADMIN_PASSWORD and AUTH_SECRET in the local configuration, then restart to enable admin review.",
  "核对候选条目和巡检结果后发布。": "Review candidate entries and check results before publishing.", "暂时没有待审核的候选。": "No candidates awaiting review.", "暂时没有待复核的变更。": "No changes awaiting review.", "用户投稿": "User submission",
  "URL 短名": "URL slug", "留空从标题生成": "Leave empty to generate from title", "人工复核状态": "Reviewed status", "审核说明": "Review note", "福利字段与原文证据": "Benefit fields and source evidence",
  "留空": "Leave empty", "驳回时必填": "Required when rejecting", "预填失败：": "Prefill failed: ", "疑似重复：": "Possible duplicate: ", "· 基于版本": "· based on version", "查看条目": "View entry", "查看来源": "View source", "无附加说明": "No additional notes",
  "当前版本与巡检结果": "Current version and check results", "当前版本": "Current version", "近期用户反馈": "Recent user feedback", "暂无用户反馈。": "No user feedback yet.", "· 权重": "· weight", "自动巡检记录": "Automated check history",
  "接受此字段": "Accept field", "驳回此字段": "Reject field", "已接受": "Accepted", "已驳回": "Rejected", "整条提议复核说明": "Proposal review note", "接受整条提议": "Accept proposal", "忽略整条提议": "Ignore proposal",
  "来源健康（近 7 天）": "Source health (last 7 days)", "来源": "Source", "最近运行": "Last run", "阶段": "Stage", "运行次数": "Runs", "吞吐": "Throughput", "平均耗时": "Average duration", "等待首次运行": "Awaiting first run", "已停用": "Disabled", "尚未配置数据源。": "No sources configured.",
  "流水线阶段指标（近 7 天）": "Pipeline stage metrics (last 7 days)", "条目数": "Items", "暂无流水线运行指标。": "No pipeline metrics yet.", "停用来源": "Disable source", "等待抓取": "Awaiting fetch", "· 连续失败": "· consecutive failures",
  "只记录阶段、结果、耗时和条目数量，不保存抓取正文、用户内容或请求凭证。": "Only stages, outcomes, duration, and item counts are recorded. Fetched content, user content, and request credentials are excluded.",
  "草稿": "Draft", "短名": "Slug", "名称": "Name", "合集说明": "Collection description", "福利短名（每行一项，顺序即展示顺序，最多 50 项）": "Benefit slugs (one per line, displayed in order, up to 50)",
  "最近 100 条审核操作": "Last 100 review actions", "时间": "Time", "操作者": "Actor", "操作": "Action", "对象": "Object", "摘要": "Summary", "尚无审核操作记录。": "No review actions yet.",
  "最近 100 条前台错误": "Last 100 frontend errors", "请求编号": "Request ID", "构建版本": "Build version", "错误类别": "Error category", "指纹": "Fingerprint", "尚无前台错误；请确认监控开关已启用。": "No frontend errors recorded. Check whether monitoring is enabled.",
  "仅包含请求编号、构建版本、错误类别和不可逆指纹；事件 30 天后自动清理。": "Contains only request IDs, build versions, error categories, and irreversible fingerprints. Events are automatically removed after 30 days.",
  "键盘快捷键": "Keyboard shortcuts", "快捷键：A 通过 · R 驳回 · J/K 或方向键切换审核项（输入框内不会触发）": "Shortcuts: A approve · R reject · J/K or arrow keys move between items (disabled while typing)",
  "英文机器翻译与复核": "English translation and review", "机器翻译": "Machine translated", "人工审核": "Human reviewed", "缺少英文翻译": "English translation missing", "· 当前译文": "· current translation", "· 原文已变更，需要更新": "· source changed; update required",
  "中文标题：": "Source title: ", "中文摘要：": "Source summary: ", "中文资格：": "Source eligibility: ", "英文标题": "English title", "英文摘要": "English summary", "英文资格说明": "English eligibility", "英文步骤（JSON 字符串数组）": "English steps (JSON string array)", "保存并标记人工审核": "Save as human reviewed", "生成/更新机器翻译": "Generate or update machine translation",
  "生成机器翻译需要配置 ANTHROPIC_API_KEY 与 ANTHROPIC_MODEL。": "Configure ANTHROPIC_API_KEY and ANTHROPIC_MODEL to generate translations.",
  "生成结果会标记为机器翻译；请编辑并核对专有名词、资格条件和步骤，再保存为人工审核。原文更新后旧译文会自动回退原文。": "Generated text is labeled as machine translated. Check names, eligibility, and steps before saving as human reviewed. When source text changes, the original text is displayed until the translation is updated.",
  "请配置 ANTHROPIC_API_KEY 和 ANTHROPIC_MODEL 后生成机器翻译。": "Configure ANTHROPIC_API_KEY and ANTHROPIC_MODEL before generating translations.", "机器翻译已生成，请核对并编辑后标记为人工审核。": "Machine translation generated. Check and edit it before marking it as human reviewed.", "英文翻译已保存并标记为人工审核。": "English translation saved as human reviewed.",
  "英文翻译字段无效，请检查标题、摘要、资格和步骤。": "Invalid translation fields. Check the title, summary, eligibility, and steps.", "翻译服务返回内容无法验证。": "The translation response could not be validated.", "翻译服务暂时不可用。": "The translation service is temporarily unavailable.", "原文或译文已更新，请刷新后重新核对。": "The source or translation has changed. Refresh and review it again.", "当前人工审核译文不会被机器生成覆盖，请直接编辑。": "The current human-reviewed translation is protected from machine generation. Edit it directly.",
  "错误编号：": "Error ID: ", "日期": "Date", "结果": "Result", "版本": "Version", "通过": "Approved", "系统": "System",
};

export function translateTree(node: ReactNode, translate: Translate): ReactNode {
  if (typeof node === "string") return translate(node);
  if (typeof node === "number" || node == null || typeof node === "boolean") return node;
  if (Array.isArray(node)) return node.map((child) => translateTree(child, translate));
  if (!isValidElement<Record<string, unknown>>(node)) return node;
  if (node.props.translate === "no" || (typeof node.type === "string" && ["script", "style", "pre", "code", "textarea"].includes(node.type))) return node;
  const props = { ...node.props };
  for (const attribute of translatedAttributes) {
    const value = props[attribute];
    if (typeof value === "string") props[attribute] = translate(value);
  }
  if ("children" in props) props.children = Children.map(props.children as ReactNode, (child) => translateTree(child, translate));
  return cloneElement(node, props);
}
