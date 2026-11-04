# Apple App Store — 平台档案（iOS / iPadOS，Capacitor 封装）

> 调研日期：**2026-11-04** · 负责人：平台 BD / 合规 · 状态：**未提交**（开发者账号已开通）
>
> 取证方式：本次会话**可以直接打开 developer.apple.com**，第 1–7 节的苹果条款都是逐字核对过官方页面的（标 [A*]）。苹果的指南页标注「Last Updated: October 16, 2026」。少数项目来自搜索摘要或我的已有知识，逐条标 **「未核实」**，提交前请在浏览器里再打开一次。
>
> 前提：游戏文件**打包进 App**（Capacitor `webDir`，不设 `server.url` 指向远程网站），联机走 Supabase，玩家匿名、昵称自填，有表情没有自由聊天，外观只用游戏内金币买，真钱商品只是提案。

## 0. 一页结论

| # | 结论 | 谁来做 | 是否阻塞提交 |
| --- | --- | --- | --- |
| 1 | **4.2 最低功能**是最大风险。必须做到：资源全打包、断网也能单人打 AI、接入几项原生能力、删掉所有「网页味」的入口 | 工程 | **阻塞** |
| 2 | **匿名账号也要能在 App 内删除**。苹果 FAQ 原文：自动生成的「访客」账号也要提供删除入口 | 工程 | **阻塞** |
| 3 | **昵称 = 用户生成内容（1.2）**：需要过滤（已有 `nameFilter.ts`）+ 举报 + 屏蔽 + 联系方式。或者移动版不让玩家自由输入昵称（见第 3 节方案 B） | 工程 + 用户拍板 | **阻塞** |
| 4 | 三个反派的**真名**（杨永信 / 汉尼拔 / 诺曼·贝茨）是真实人物和第三方电影角色，移动版**必须**用中性名构建；中性名本身也建议再改温和一些 | 用户拍板 + 工程 | **阻塞** |
| 5 | 首发**不卖真钱商品**最省事：不用 IAP、不用签付费协议和税务银行表。要卖就只能走 Apple IAP（3.1.1），不能用 Stripe | 用户拍板 | 不阻塞（选「不卖」时） |
| 6 | 隐私：营养标签照第 4 节填；隐私政策已有，需补一段「移动 App」说明；不做追踪 → 不弹 ATT | 用户 + 工程 | 隐私政策 URL **阻塞** |
| 7 | 年龄分级：按新问卷，预计 **9+ 或 13+**（取决于「对局排名」算不算频繁竞赛，见第 5 节） | 用户填问卷 | 必填 |
| 8 | 必须用 **iOS 26 SDK**（Xcode 26）构建；2027 年 4 月起要 iOS 27 SDK | 工程 | **阻塞** |

## 1. 4.2 最低功能 / Web 封装被拒：Capacitor 游戏怎么过

### 1.1 官方条款（逐字，[A1]）

- **4.2**：“Your app should include features, content, and UI that elevate it beyond a repackaged website. If your app is not particularly useful, unique, or "app-like," it doesn't belong on the App Store. If your App doesn't provide some sort of lasting entertainment value or adequate utility, it may not be accepted.”
- **4.2.2**：“Other than catalogs, apps shouldn't primarily be marketing materials, advertisements, web clippings, content aggregators, or a collection of links.”
- **4.2.3**：“(i) Your app should work on its own without requiring installation of another app to function. (ii) If your app needs to download additional resources in order to function on initial launch, disclose the size of the download and prompt users before doing so.”
- **4.7**（HTML5 小游戏）只管「**不在二进制里**的」HTML5/JS 小游戏。我们把游戏打包进二进制，**不走 4.7**，按普通游戏审。

### 1.2 我们的判断

一款完整的 3D 竞技游戏本身有「持续娱乐价值」，不是网页剪辑，**内容层面不怕 4.2**。被拒通常是因为审核员**一眼看出是网站套壳**：白屏加载、浏览器式链接、断网就挂、要求去网站付款/下载。搜索到的 Capacitor 实务建议（第三方，未核实为苹果官方口径）也是同一结论：去掉网页专属路径，加原生能力和原生体验 [W1]。

### 1.3 过审清单（工程先做）

| 项 | 要求 | 现状 / 动作 |
| --- | --- | --- |
| 资源打包 | `capacitor.config` 只用 `webDir`，**不设** `server.url`；HDRI、音乐、贴图全部在包里；首启不下载资源包（否则要按 4.2.3(ii) 提示大小） | 需新建移动构建（参考 `vite.portal.config.mjs` 的相对路径构建 + `VITE_PORTAL_BUILD=1`） |
| 断网可玩 | 飞行模式下打开 App → 能进入单人对局（对手全是 AI）；联机失败时给出友好提示而不是白屏 | 代码已有 `SoloNet`（`game/src/net/Net.ts`）；需在真机飞行模式下验证一次 |
| 原生能力（至少 3 项） | ① 吞噬/眩晕时 **Haptics 震动**；② 邀请好友走**系统分享面板**（`@capacitor/share`）；③ **启动图 + 状态栏隐藏 + 刘海安全区**；④ 切到后台自动暂停、静音（`@capacitor/app`）；⑤ 屏幕常亮（对局中） | 全部需新增；建议 ①②③④ 都做 |
| 删掉网页痕迹 | 不显示「添加到主屏幕 / 安装 PWA」、浏览器全屏按钮、「在 CrazyGames 玩」等链接；**不出现任何指向网站付款（Stripe）的链接或文字**；外链（隐私政策等）用应用内浏览器打开 | 需改：`game/src/arena/share.ts` 的 wa.me / twitter / 小红书直链保留在系统分享里即可 |
| 平台适配 | 新建 `CapacitorPlatform`（类似 `PokiPlatform.ts`），关闭所有门户 SDK 和广告 | 需新增 |
| 横屏 | Info.plist 只开横屏；iPad 也测 | 需配置 |
| 审核员能玩 | 审核员一个人也能马上开一局（AI 补位）——在 Review Notes 里写清楚「单人即可体验，多人需两台设备或用房间码」 | 已具备，写进提交备注 |
| 不热更新改玩法 | 2026-10-16 新增 **2.5.19**：禁止审核时一套、上架后换一套 [A3]。不接 Capgo 之类热更新，所有改动走正常提审 | 决策：首发不接热更新 |

## 2. 内购（IAP）、游戏币、开箱

### 2.1 官方条款（逐字，[A1]）

- **3.1.1**：“If you want to unlock features or functionality within your app, (by way of example: subscriptions, **in-game currencies**, game levels, access to premium content, or unlocking a full version), you must use in-app purchase.”
- “Any credits or in-game currencies purchased via in-app purchase **may not expire**, and you should make sure you have a **restore mechanism** for any restorable in-app purchases.”
- 开箱：“Apps offering "loot boxes" or other mechanisms that provide randomized virtual items for purchase must disclose the odds … prior to purchase.”

### 2.2 对我们的含义

| 情况 | 需要做什么 |
| --- | --- |
| **只用游戏内赚的金币买外观（现状）** | 不涉及 3.1.1，**什么都不用做**。金币不能用真钱买、也不能兑换真钱，就不是「赌博 / 模拟赌博」 |
| **好友礼物**（分享链接、和好友打完一局送帽子/涂装） | 苹果没有禁止「邀请奖励」本身（3.1.5(v) 那条「不能因邀请他人下载给奖励」只针对**加密货币 App**）。但审核员可能把「分享即送」看成操纵评分/推广的激励——**风险低，未核实**。稳妥做法：移动版把「分享链接即送派对帽」改为「和好友一起打完一局送」，与「必须真的一起玩」的现有规则一致 |
| **没有开箱** | 不需要披露概率。以后若出随机奖励（买的），购买前必须公示概率 |
| **想卖真钱外观 / 金币包 / 创始者礼包 / VIP** | 必须用 **Apple IAP**（StoreKit，Capacitor 用 IAP 插件或 RevenueCat）。金币包 = 消耗型；外观包、创始者礼包 = 非消耗型，**必须有「恢复购买」按钮**；VIP = 自动续期订阅（需要订阅条款展示）。要先签 **Paid Apps Agreement** 并填税务和银行信息 |
| **Stripe（网页收款）** | App 内**不能**出现。美国区自 2025 年法院禁令后允许在 App 内放外部购买链接（**未核实细节，只限美国区**），首发不建议碰 |
| **抽成** | 小型企业计划年收入 < 100 万美元抽 15%（**未核实**，按我已知信息，以 App Store Connect 为准） |

**问题点**：匿名账号 + IAP。非消耗型商品必须能恢复——玩家换手机/删 App 后，匿名 ID 会丢，只能靠 Apple 收据恢复。所以「卖真钱外观」意味着服务端要校验收据并把权益挂到 Apple 交易 ID 上，**不是半天的活**。

**建议**：v1.0 只上金币外观（免费），先过审、跑数据；真钱商品放 v1.1。

## 3. 用户生成内容（1.2）：昵称、多人、表情

### 3.1 官方条款（逐字，[A1]）

1.2 适用于“Apps that enable users to create, generate, upload, share, or otherwise contribute content”，必须包含：
- “A method for filtering objectionable material from being posted to the app”
- “A mechanism to report offensive content and timely responses to concerns”
- “The ability to block abusive users from the service”
- “Published contact information so users can easily reach you”

2026-02-06 苹果开发者新闻：“apps with random or anonymous chat are subject to the 1.2 User-Generated Content guideline.” [A3]

### 3.2 我们的现状

| 要素 | 现状 | 缺口 |
| --- | --- | --- |
| 内容 | 自填昵称（同房间、排行榜可见）；6 个预设表情；**没有自由聊天** | — |
| 过滤 | ✅ `game/src/arena/nameFilter.ts` 的 `cleanName()` | 补中文敏感词表（若缺） |
| 举报 | ❌ 没有 | 需新增 |
| 屏蔽 | ❌ 没有 | 需新增 |
| 联系方式 | ✅ 隐私政策里有 cityhunters2025@gmail.com | 在 App 设置页也放一个 |

### 3.3 两个方案（**需用户拍板**）

- **方案 A（保留自填昵称）**：房间列表 / 对局结算页每个真人玩家旁加「举报」和「屏蔽」。举报写入 Supabase `reports` 表并发邮件通知；屏蔽 = 本地隐藏该玩家昵称（显示成「玩家 XXX」）并屏蔽其表情。需要承诺「及时处理」（建议 24 小时内看举报，重置违规昵称）。
- **方案 B（推荐首发用）**：移动版**不提供自由输入昵称**，改为「随机生成名字 + 换一个」按钮（形容词 + 动物，如「快乐熊猫 42」）。这样玩家能发的只有预设名字和预设表情，基本不构成 UGC，审核风险最小，工作量也最小。以后要开放自填昵称再做方案 A。

## 4. 隐私：营养标签、隐私政策、账号删除、ATT

### 4.1 关键定义（逐字，[A4]）

- 「收集」：“transmitting data off the device in a way that allows you and/or your third-party partners to access it for a period longer than what is necessary to service the transmitted request in real time.”——对局里实时转发的位置数据不算收集；存进 Supabase 的埋点算。
- 「追踪」：把本 App 的数据与**第三方数据**关联用于定向广告/广告衡量，或卖给数据经纪人。我们**不做**。
- 第三方 SDK（Supabase）收集的也要一起申报。

### 4.2 营养标签建议填法（App Store Connect → App 隐私）

| 数据类型（苹果分类） | 我们的数据 | 用途 | 与身份关联? | 用于追踪? |
| --- | --- | --- | --- | --- |
| Identifiers → **User ID** | Supabase 匿名玩家 ID | App 功能 | 是（保守填「关联」：数据都挂在这个 ID 上） | 否 |
| User Content → **Gameplay Content** | 对局结果、多人匹配 | App 功能、分析 | 是 | 否 |
| User Content → **Other User Content** | 自填昵称（方案 B 则不填） | App 功能 | 是 | 否 |
| Usage Data → **Product Interaction** | 教程步骤、道具使用、会话开始结束 | 分析 | 是 | 否 |
| Diagnostics → **Other Diagnostic Data**（及 Crash Data，若上报错误） | 画质、版本、设备类型、错误事件 | 分析、App 功能 | 是 | 否 |

- **不收集**：联系方式、位置、Device ID（广告 ID）、购买记录（若以后上 IAP，加 Purchases）。
- **结论**：「Data Used to Track You」为空 → **不需要 ATT 弹窗**，也不要引入任何广告 SDK。若以后接广告，要重填并评估 ATT。

### 4.3 隐私政策 URL

- 已有：`public/legal/privacy.html`（中英双语，2026-09-26 更新），线上地址按现有部署为 `https://grow-everything.vercel.app/legal/privacy.html`（提交前在浏览器确认能打开）。App Store Connect 里 **Privacy Policy URL 必填** [A5]。
- 需要补一段「移动 App」（**用户/法务改，本档案不改**）：App 内数据与网页版相同；不使用广告 ID、不追踪；App 内可删除数据（见下）；未来 IAP 的付款由 Apple/Google 处理、我们不接触卡号；第 4 条「浏览器本地存储」改为「设备本地存储」。
- Support URL 必须指向真实联系方式 [A6]：可用 `https://grow-everything.vercel.app/legal/terms.html` 或单独做个支持页，写明邮箱。

### 4.4 账号删除（5.1.1(v)）——**匿名账号也要做**

- 指南：“If your app supports account creation, you must also offer account deletion within the app.” [A1]
- 苹果 FAQ（逐字，[A7]）：“My app automatically creates an account for the user. Do I need to include an option to initiate account deletion?” → “**Yes.** People should have the option to delete automatically generated accounts (sometimes called 'guest' accounts) and the data associated with those accounts.”
- 我们用 Supabase **匿名登录自动建号**，正好是这种情况。**工程必须做**：设置页加「删除我的数据」→ 二次确认 → 调用 Supabase Edge Function 删除 `auth.users` 中该匿名用户及 `players`、比赛、埋点等关联行 → 清本地存储 → 重新生成新匿名身份。只给邮箱让人申请**不够**（苹果要求能在 App 内发起）。

## 5. 年龄分级（2025 新问卷）

### 5.1 新分级档（逐字，[A8]）

苹果现在只有 **4+ / 9+ / 13+ / 16+ / 18+**。与我们相关的映射：

| 问卷项 | 偶尔（Infrequent） | 频繁（Frequent） |
| --- | --- | --- |
| Cartoon or Fantasy Violence（“exaggerated or fantastical nature that can easily be distinguished from real life”） | 9+ | 13+ |
| Horror/Fear Themes（“evoke feelings of anxiety, dread, or terror”） | 9+ | 13+ |
| Profanity or Crude Humor | 9+ | 13+ |
| **Contests**（“compete with one another for rankings, rewards…”） | 4+ | **13+** |
| Capabilities：User-Generated Content / Messaging and Chat / Advertising | 4+ | — |
| Loot Boxes | 9+ | — |

另外，2026-07-09 新闻：问卷新增社交媒体问题，**2026 年 9 月起提交新 App 必须回答**；2026-11-02 新闻：**11 月 16 日起**新增「Shared Location」「Dating and Relationships」两项，**2027-01-12 前**所有 App 必须填完 [A3]。我们两项都填「否」。

### 5.2 我们的预计答案

| 问卷项 | 建议答案 | 理由 |
| --- | --- | --- |
| Cartoon or Fantasy Violence | **Infrequent**（若审核员认为「机器互吃」是核心玩法，会被视为 Frequent → 13+） | 没有血、没有伤害数字，机器「吞掉」对手后对手重生，类似《Hole.io》式吞吃；属夸张卡通 |
| Horror/Fear Themes | **Infrequent** | 只有万圣节地图（夜晚、反派追猎、心跳音效、尖叫音效） |
| Profanity or Crude Humor | Infrequent（打嗝、放屁式音效若有）否则 None | — |
| Contests | **按实情：每局都有排名和金币奖励 → 偏向 Frequent → 13+** | 苹果定义很宽，诚实回答最安全 |
| Realistic Violence / Guns / Sexual / Drugs / Gambling / Simulated Gambling | None | — |
| User-Generated Content | 方案 A 选 Yes；方案 B 选 No | 不影响分级（4+ 档） |
| Messaging and Chat | No（只有预设表情，不能直接通信） | 保守也可选 Yes，不影响分级 |
| Advertising | No（App 内无广告） | — |
| Unrestricted Web Access | No（外链只开固定法律页） | 选 Yes 会直接 16+ |
| Parental Controls / Age Assurance | No | — |

**预计结果：13+（若 Contests 选 Frequent）；否则 9+。** 两个结果都可接受；13+ 和隐私政策「不面向 13 岁以下」一致，反而更省心。

### 5.3 万圣节反派名字（**需用户拍板**）

| kind | 网站版真名（`SITE_REAL_NAMES = true`） | 门户版中性名（现有） | 建议移动版名字（新提案） |
| --- | --- | --- | --- |
| shock | 杨永信 Yang Yongxin（**在世真人**） | 戒网瘾电击院长 The Net-Addiction Shock Doctor | 电击博士 Dr. Zap |
| cannibal | 汉尼拔 Hannibal（**第三方电影角色**） | 食人魔医生 Dr. Cannibal | 饿肚子大厨 The Midnight Chef |
| motel | 诺曼·贝茨 Norman Bates（**第三方电影角色**） | 惊魂旅馆老板 The Psycho Motel Keeper | 午夜旅馆老板 The Motel Keeper |

- **真名不能上架**：涉及在世真人（诽谤风险，1.1.1）和第三方知识产权（5.2.1）。这不是分级问题，是**直接拒审 / 下架**问题。移动构建必须带 `VITE_PORTAL_BUILD=1`（`game/src/config/halloween.ts` 里 `PORTAL_REAL_NAMES = false`，真名会被常量折叠掉），提交前用 `grep -r "Yongxin\|Hannibal\|Norman\|杨永信\|汉尼拔\|贝茨"` 检查产物。
- **中性名会不会拉高分级**：分级由问卷答案决定，名字本身不直接改变档位。但「Cannibal（食人）」「Psycho（精神病）」「戒网瘾电击」会让审核员更倾向把恐怖主题判为**频繁**、或认为含成人主题；「电击戒网瘾」还影射真实的虐待事件，「Psycho」有精神疾病污名化问题。用上表最右列的更温和名字，可以把恐怖主题稳在 **Infrequent**。改名只需在 `halloween.ts` 加一组移动版名字（工程改，本档案不改代码）。

## 6. 构建与提交技术要求

| 项 | 要求 | 来源 |
| --- | --- | --- |
| SDK | **2026-04-28 起必须用 iOS 26 / iPadOS 26 SDK 构建**；2027 年 4 月起要 iOS 27 SDK | [A3] |
| 加密出口合规 | 只用 HTTPS（系统自带加密）→ Info.plist 加 `ITSAppUsesNonExemptEncryption = NO`，以后每次提交不用再答加密问题，不需要上传文件。注意：法国对加密 App 另有管制，但主要针对安全存储/通信类，我们不在其列 | [A9] |
| App 图标 | 1024×1024 PNG，**不能有透明通道**（Xcode 资源目录单一尺寸即可）——**未核实**，按我已知的苹果规格；现有 `public/icons/icon-512.png` 需从 `icon.svg` 重新导出 1024 版 | 已知 |
| 截图 | 每个尺寸 1–10 张，`.jpeg/.jpg/.png`，**不能有透明通道**。iPhone 6.9"：1320×2868 / 2868×1320（也接受 1290×2796、1260×2736）；iPhone 6.5"：1284×2778 / 2778×1284 或 1242×2688 / 2688×1242（没传 6.9" 时必需）；**iPad 13"：2064×2752 / 2752×2064 或 2048×2732 / 2732×2048（App 支持 iPad 时必需）**。我们是横屏游戏，用横版尺寸 | [A10] |
| 设备 | Capacitor 默认 iPhone + iPad 通用。建议保留 iPad（大屏好玩），就必须准备 iPad 截图并在 iPad 上测 | — |
| TestFlight | 内部测试（最多 100 名团队成员）无需审核；外部测试需过 Beta 审核（**未核实具体人数上限**，按已知为 10,000） | 已知 |
| 审核时长 | 官方：“typically reviewing at least **50%** of submissions in less than **24 hours** and **90%** in less than **48 hours**.” 可申请加急（严重 Bug、活动相关） | [A11] |
| 第三方内容权利 | 问卷「是否包含第三方内容」：音乐是我们在 Suno 付费期间生成（见 `public/music/README.md`）；地标（埃菲尔铁塔、帝国大厦、东方明珠）是程序化建模的城市景观。建议答 **No**，前提是真名已移除 | [A6] |
| AI 生成内容 | 苹果没有「AI 生成素材」披露字段（**未核实**，在指南和 App Store Connect 帮助里都没找到）。指南里 AI 相关条款是：1.2 把「AI content creation apps」列为 UGC，5.1.2(i) 要求把个人数据发给第三方 AI 前须披露并取得同意——**两条都不适用于我们**（运行时不调用 AI，不把数据发给 AI）。描述里不必写，被问时按 `ai-policy.md` 统一口径回答 | [A1] |
| 欧盟 DSA 商户身份 | 在欧盟上架需在 App Store Connect 声明是否为「商户（trader）」，若是则公开地址电话（**未核实**，按 2024 年起的已知规则）。免费、不赚钱的个人开发者通常可声明非商户；以后开 IAP 要重新评估 | 已知 |
| 中国大陆 | 游戏在中国大陆 App Store 上架需要版号（**未核实**，按已知规则；与 `china.md` 一致）。**首发在「价格与销售范围」里取消勾选中国大陆**，简体中文文案用于新加坡、马来西亚等地区 | 已知 |

## 7. 商店文案（可直接粘贴）

> 名字在 App Store 全球唯一。若「GROW EVERYTHING」已被占用，用备选名。字数已用脚本统计（关键字段按 UTF-8 字节，中文 1 字 = 3 字节）。

### English (U.S.)

- **Name**（≤30）：`GROW EVERYTHING`（15）· 备选 `Grow Everything: Eat the City`（29）
- **Subtitle**（≤30）：`Eat the city with friends`（25）
- **Promotional Text**（≤170，可随时改不用提审）：`Swallow trash cans, cars, buses - then the Eiffel Tower. Invite friends with one link; AI rivals fill empty seats so every round starts right away.`（147）
- **Keywords**（≤100 字节，逗号分隔不加空格，不重复名字里已有的词）：`io,eat,grow,city,swallow,hole,multiplayer,friends,arena,party,online,destroy,casual,3d,bigger`（93 字节）
- **Description**（≤4000）：

```
GROW EVERYTHING is a 3D "eat the city" arena game. Drive a small googly-eyed machine through Shanghai, New York or Paris and swallow everything smaller than you — trash cans, cars, buses, buildings — until you are big enough to bring down the Oriental Pearl Tower, the Empire State Building or the Eiffel Tower.

PLAY WITH FRIENDS
Up to 4 players share the same city. Bigger machines eat smaller ones, so every chase can flip in a second. Invite friends with one link. Empty seats are filled by AI rivals, so a round always starts right away — and you can play solo against AI anytime.

QUICK ROUNDS
Rounds last up to 5 minutes and every machine has 3 lives. The round ends on the timer, when one machine is left, or when the landmark falls.

FOUR MACHINES
Pick the balanced Collector, the wide-bladed Dozer, the fast Racer or the long-range Magnet.

LOOKS, NOT POWER
Earn coins in every match and unlock paint jobs, hats and horns. Cosmetics never make you stronger.

• Free to play, no account or sign-up needed
• No ads
• Touch controls made for phones and tablets: drag to move, tap to dash
• Emotes and a horn to tease your rivals
```

（若 v1.0 不能断网单人，删掉「and you can play solo against AI anytime」。以后上 IAP 时，在要点里加一行「Optional in-app purchases for cosmetics only」；以后接广告时删掉「No ads」。）

### 简体中文

- **名称**（≤30）：`GROW EVERYTHING` · 备选 `GROW EVERYTHING 吞噬城市`
- **副标题**（≤30）：`和好友一起吞掉整座城市`（11 字）
- **推广文本**（≤170）：`先吞垃圾桶、汽车、公交车，再吞下埃菲尔铁塔！一个链接邀请好友，空位由 AI 补上，随时开局。`（46 字）
- **关键词**（≤100 字节）：`吞噬,大作战,吃城市,长大,多人,联机,好友,休闲,破坏,派对,竞技,io,3D`（88 字节）
- **描述**：

```
《GROW EVERYTHING》是一款 3D「吞掉整座城市」竞技游戏。驾驶一台大眼珠小机器穿行在上海、纽约或巴黎，吃掉一切比你小的东西——垃圾桶、汽车、公交车、楼房——直到你大到能吞下东方明珠、帝国大厦或埃菲尔铁塔。

和好友一起玩
最多 4 名玩家同在一座城市：大的吃小的，追逐随时可能反转。一个链接就能邀请好友，空位由 AI 对手补上，随时开局；也可以随时一个人和 AI 对战。

快节奏对局
每局最长 5 分钟，每人 3 条命；时间到、只剩一台机器、或地标被吞掉时结束。

四种机器
均衡的「回收者」、铲子宽的「推土机」、速度快的「疾风」、远距离吸取的「磁吸车」，任你挑选。

只比好看，不比氪金
每局都能赚金币，解锁涂装、帽子和喇叭。外观不会让你变强。

• 免费游玩，无需注册账号
• 无广告
• 专为手机和平板设计的触屏操作：拖动移动，点击冲刺
• 表情和喇叭，随时逗一逗对手
```

### 分类

- **主类别：Games（游戏）**，子类别 **Action（动作）** + **Casual（休闲）**。
- 副类别：建议留空或选 **Entertainment（娱乐）**。**不要选 Kids（儿童）或 Games → Family**：会按儿童类 App 的更严规则审（不能有第三方分析、外链要家长门槛），和我们「不面向 13 岁以下」的定位冲突。

## 8. 需要用户拍板

1. **真钱外观走不走 IAP**：建议 v1.0 不卖（零 IAP、免签付费协议），v1.1 再上 IAP（需服务端收据校验 + 恢复购买）。
2. **昵称方案**：A（自填 + 举报/屏蔽）还是 B（随机名，推荐首发）。
3. **反派名字**：移动版用现有中性名，还是第 5.3 节更温和的新名字（推荐后者）。
4. **是否上架 iPad**（推荐上，需 iPad 截图）。
5. **销售范围**：首发排除中国大陆。

## 来源

- [A1] App Review Guidelines（Last Updated: October 16, 2026；2026-11-04 直接打开核对）https://developer.apple.com/app-store/review/guidelines/
- [A3] Apple Developer News（2025–2026 条目，2026-11-04 打开）https://developer.apple.com/news/
- [A4] App Privacy Details https://developer.apple.com/app-store/app-privacy-details/
- [A5] App information（Name/Subtitle ≤30、隐私政策 URL 必填、第三方内容）https://developer.apple.com/help/app-store-connect/reference/app-information/app-information
- [A6] Platform version information（推广文本 ≤170、描述 ≤4000、关键词 ≤100 字节、Support URL）https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information
- [A7] Offering account deletion in your app（含访客账号 FAQ）https://developer.apple.com/support/offering-account-deletion-in-your-app/
- [A8] Age ratings values and definitions https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions
- [A9] Overview of export compliance https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance
- [A10] Screenshot specifications https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
- [A11] App Review（审核时长）https://developer.apple.com/distribute/app-review/
- [W1] 第三方 Capacitor 审核预检建议（非官方）https://tanstack.com/intent/registry/%2540capgo%252Fcapgo-skills/capacitor-apple-review-preflight ；https://www.superappp.com/blog/no-code-app-builder-app-store-approval
- 分级新闻（二手，2025-07）：https://9to5mac.com/2025/07/24/apple-notifies-developers-of-new-app-store-age-rating-system/
