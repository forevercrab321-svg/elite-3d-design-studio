# Google Play — 平台档案（Android，Capacitor 封装）

> 调研日期：**2026-11-04** · 负责人：平台 BD / 合规 · 状态：**未提交**（开发者账号已开通）
>
> 取证方式：本环境**无法访问** `support.google.com` 和 `play.google.com`（DNS 被会话网络设置拦截），Play 政策条款来自**这两个官方域名页面的搜索引擎摘要**，没有逐字核对原页，标 [G*]；`developer.android.com` 可以直接打开，已逐字核对（标 [D*]）。第三方来源标「二手」，凭已有知识写的标「**未核实**」。**提交前请在浏览器里打开对应 Play 帮助页核对一次**；如需本环境直接抓取，要在会话网络设置里放行 `support.google.com` 和 `play.google.com`。
>
> 前提同 `app-store.md`：游戏打包进 App，Supabase 联机，匿名玩家、自填昵称、只有表情，外观用金币买，真钱商品只是提案。

## 0. 一页结论

| # | 结论 | 谁来做 | 是否阻塞 |
| --- | --- | --- | --- |
| 1 | **个人开发者账号**：正式上架前必须跑**封闭测试：至少 12 名测试者、连续 opt-in 14 天**，再申请正式版访问权限。按经验从第一个 AAB 到上架约 **3–4 周**。组织账号不受此限 | 用户（招募测试者）+ 工程（尽早出包） | **阻塞（最长的一条）** |
| 2 | **目标 API 36（Android 16）**：2026-08-31 起新 App 和更新都必须 target API 36；延期申请最晚到 2026-11-01，**已过期** | 工程 | **阻塞** |
| 3 | 必须上传 **AAB**，并使用 **Play App Signing**；上传密钥要妥善备份 | 工程 | **阻塞** |
| 4 | **UGC 政策**：昵称算用户内容，需要条款同意 + 举报 + 屏蔽 + 审核；或移动版改随机名（同 `app-store.md` 方案 B） | 用户拍板 + 工程 | **阻塞**（选 A 时） |
| 5 | Data safety 表、隐私政策 URL、删除数据的**网页链接** | 用户填表 + 工程做删除 | **阻塞** |
| 6 | 首发不卖真钱商品就**不用接 Play Billing**；要卖就必须走 Play Billing（美国区另有临时例外） | 用户拍板 | 不阻塞（选「不卖」时） |
| 7 | IARC 分级：预计 **PEGI 7 / ESRB Everyone 10+ 左右**（未核实，以问卷生成结果为准）；目标受众选 **13 岁及以上**，避开「家庭政策」 | 用户填问卷 | 必填 |

## 1. 个人账号的封闭测试门槛（**最影响上线日期**）

| 项 | 内容 | 来源 |
| --- | --- | --- |
| 规则 | “You must run a closed test before you can apply to publish your app to production. **At least 12 testers** must be opted in to your closed test when you apply for production access. They must have been opted in for **the last 14 days continuously**.” | [G1]（官方页摘要） |
| 适用范围 | **2023-11-13 之后创建的个人开发者账号**。你们刚开的个人账号一定适用 | [G1]、二手 [W1] |
| 旧数字 | 2023 年刚推出时是 20 人，后改为 12 人（二手；官方页旧快照仍出现 20） | [W1] |
| 组织账号 | **不受此门槛限制**（二手）；但组织账号需要 **D-U-N-S 编号**（申请可能要约 30 天）和组织验证 | [W1] |
| 内部测试 | 内部测试轨道**不计入** 14 天，只有**封闭测试**轨道的 opt-in 测试者算 | 二手 [W2] |
| 每个 App 单独计 | 每个新 App 都要单独跑一次（二手）；已上架 App 的更新不需要 | 二手 [W2] |
| 申请正式版 | Play Console 信息中心 → **Apply for production**。表单约 10 个问题、三部分：关于封闭测试、关于 App、上线准备（二手）。拒绝后可能要**重新跑 14 天** | [G1]、二手 [W3] |
| 时间预期 | 封闭测试版本本身也要审核（通常几天内，**未核实**）→ 14 天 → 申请审核约 48 小时（二手）→ 正式版审核最长约 7 天（二手） | 二手 [W3] |

### 实操建议

1. **先确认账号类型**（Play Console → 设置 → 开发者帐号）。如果是个人账号，下面的时间线就是硬约束。
2. 招 **15–20 人**（留余量，有人中途退出会断「连续 14 天」）：用一个 Google 群组邮箱当测试者列表，把 opt-in 链接发给朋友/种子用户群。每个测试者要用**登录 Play 商店的那个 Google 账号** opt-in 并安装。
3. 14 天里**至少发 1 次更新**、真实收集反馈并修 Bug——申请表会问你测了什么、改了什么（二手建议，但和 Google 官方「响应测试反馈」的指引一致）。**不要买「刷测试者」服务**（二手：Google 会识别）。
4. 申请表答案提前写好（中英都可，建议英文）：测试人数、测试者来源（朋友 + 社群）、收到的反馈（例如横屏触控、低端机帧率、联机重连）、做了哪些修复、为什么已经可以上线。

## 2. 技术硬性要求

| 项 | 要求 | 来源 |
| --- | --- | --- |
| 目标 API | “Starting August 31 2026: New apps and app updates must **target Android 16 (API level 36)** or higher to be submitted to Google Play.” 延期可申请到 2026-11-01（今天已过） | [D1] 逐字 |
| Capacitor 版本 | 用能 target API 36 的 Capacitor 版本，在 `android/variables.gradle` 设 `targetSdkVersion = 36`、`compileSdkVersion = 36`（Capacitor 具体哪一版默认 36 **未核实**，工程以官方升级指南为准） | — |
| AAB | 新 App 必须用 Android App Bundle（`.aab`）上传；APK 不能用于新 App（**未核实**为本次原文，自 2021-08 起的已知规则） | 已知 |
| Play App Signing | 用 AAB 就必须启用 Play App Signing：Google 保管**应用签名密钥**，我们只保管**上传密钥**。上传密钥丢了可以在 Console 申请重置，但很麻烦——keystore 和密码备份到两处 | 已知 |
| 16 KB 页大小 | 2025-11-01 起 target Android 15+ 的新 App 须支持 16 KB 内存页（**未核实**，按已知规则）。纯 WebView 的 Capacitor App 一般没有自带 `.so`，风险低；接 IAP/原生插件后用 Android Studio 的 APK 分析器确认 | 已知 |
| 广告 ID | 我们不用广告 → 在 App content 里声明不使用广告 ID，并确认合并后的 Manifest 里**没有** `com.google.android.gms.permission.AD_ID` | 已知 |
| 4.2 类似问题 | Google 没有苹果式的「最低功能」严格审查，但有「最低功能 / 垃圾内容」政策（**未核实**原文）。同一套原生能力（震动、系统分享、沉浸式全屏、后台暂停、断网单人）两边共用 | — |

## 3. 付费：Play Billing、游戏币、开箱

| 项 | 内容 | 来源 |
| --- | --- | --- |
| 必须用 Play Billing 的东西 | 摘要原文：purchases that require use of Google Play's billing system include digital items such as **virtual currencies, extra lives, additional playtime, add-on items, characters or avatars** | [G2]（官方页摘要） |
| 游戏币限制 | 应用内虚拟货币只能在购买它的那款 App/游戏里使用 | [G2] |
| 不能引导到别的付款方式 | App 内不能把用户引向 Play Billing 以外的付款方式（政策允许的情况除外） | [G2] |
| 美国区例外 | Epic 诉 Google 判决后，**美国区**自 2025-10-29 起允许在 App 内接第三方支付 / 外链付款，属于临时安排（二手：到 2027-11-01）；2025-12 Google 又发布了澄清版 Payments 政策 | 二手 [W4][W5] |
| 开箱 | Google 自 2019 年要求：卖随机虚拟物品（开箱）要在**购买前**披露获得各类物品的概率 | 二手 [W6]（2019 报道；现行原文未取得） |
| 抽成 | 每个开发者每年首 100 万美元收入 15%（**未核实**，按已知规则） | 已知 |

**对我们**：

- 现状（金币买外观、好友礼物、无开箱）**不需要 Play Billing**，什么都不用做。
- 卖真钱外观/金币包/VIP → 只能走 **Play Billing**（Capacitor 用 IAP 插件或 RevenueCat，与 iOS 共用一套代码），需要在 Play Console 开**付款资料（payments profile）**、填税务；**Stripe 不能出现在 App 里**（美国区例外首发不碰）。
- 匿名账号 + 非消耗型商品：需要靠 Play 的购买记录恢复权益（同 `app-store.md` 第 2 节），服务端要校验购买令牌。
- **建议 v1.0 不卖，v1.1 再接**；这样封闭测试和首发审核都更简单。

## 4. 用户生成内容（UGC）政策

官方页摘要要点 [G3]：

- 用户创建/上传 UGC **之前必须同意** App 的使用条款或用户政策（“Requires users accept the app's terms of use and/or user policy before users can create or upload UGC”）；**隐私政策不能代替使用条款**。
- 必须有 App 内**举报**和**屏蔽**功能，Google 建议两者**分开、标注清楚**。
- 开发者有责任审核所有 UGC，违法内容要及时删除。

**对我们**（与 `app-store.md` 第 3 节同一套方案）：

- **方案 A（自填昵称）**：首次设置昵称时显示「设置昵称即表示同意《使用条款》」+ 链接 `legal/terms.html`（条款里已有「不得使用冒犯、仇恨、色情、误导或含个人信息的昵称」）；房间和结算页加「举报」「屏蔽」两个独立按钮；后台处理举报。
- **方案 B（推荐首发）**：随机名 + 预设表情，没有可自由发布的内容，UGC 义务基本不触发。
- 无论哪种：表情是预设的，**没有自由聊天**，Play 分级问卷里「用户可互动」照实勾选（见第 6 节）。

## 5. 隐私：Data safety、隐私政策、账号删除

### 5.1 Data safety 表建议填法（Play Console → 应用内容 → 数据安全）

| 问题 | 建议答案 |
| --- | --- |
| 是否收集或分享所需的用户数据类型？ | **是** |
| 传输中是否加密？ | **是**（全程 HTTPS / WSS） |
| 用户能否申请删除数据？ | **是**（App 内删除 + 网页说明，见 5.3） |
| 收集的数据类型 | **个人信息 → 用户 ID**（匿名玩家 ID）；**应用活动 → 应用互动**（教程、道具、会话）、**其他用户生成的内容**（自填昵称；方案 B 不选）；**应用信息和性能 → 诊断信息**（版本、画质、错误事件）、崩溃日志（若上报） |
| 用途 | 应用功能、分析、防欺诈/安全（防作弊）；**不选**广告或营销、个性化 |
| 是否「分享」给第三方 | **否**。Supabase 是代我们处理数据的服务提供方，按 Google 定义不算「分享」（**未核实**原文，按已知定义） |
| 是否必需 | 用户 ID、应用互动、诊断：必需；昵称：可选（方案 A） |
| 设备或其他 ID | **不收集**（我们不读 Android ID / 广告 ID） |

### 5.2 隐私政策

- 已有 `public/legal/privacy.html`（中英双语）。商店后台填 `https://grow-everything.vercel.app/legal/privacy.html`，**App 内设置页也要能打开**（已有法律页链接）。
- 需补一段移动 App 说明（用户/法务改）：同 `app-store.md` 4.3。

### 5.3 账号删除

- 政策要点 [G4]：只要 App **允许创建账号**，就必须提供 App 内删除，并在 Play Console 填一个**网页链接**，用户在那里能申请删除账号和关联数据；网页要写明 App 名称或开发者名称（与商店页一致）。所有开发者都要回答 Data safety 里的数据删除问题。
- 我们是**自动创建的匿名账号**。Google 摘要里没明说匿名账号是否算「允许创建账号」（**未核实**）；苹果则明确算。**两边用同一套做法最省心**：
  1. App 内「删除我的数据」（与 iOS 共用，工程做）；
  2. 新建网页 `legal/delete-data.html`（中英）：写明 App 名 GROW EVERYTHING、开发者名、App 内删除路径（设置 → 删除我的数据）、以及发邮件到 cityhunters2025@gmail.com 申请删除的方式（附上昵称、设备、大致游玩时间），说明删除哪些数据、多久完成。
- Data safety 的账号问题：若 Console 问「App 是否允许用户创建账号」，建议选**是（通过其他方式：匿名/自动）**并填上述链接——保守做法，不会因此被拒。

## 6. 内容分级（IARC）与目标受众

- 在 Play Console 填 **IARC 问卷**，按答案自动生成各地区分级（ESRB、PEGI、USK 等）；分级机构可以复查并改判；**虚报会被下架**（官方页摘要 [G5]）。
- 问卷涉及：暴力、语言、性内容、受管制物质、赌博、用户互动/UGC、位置分享等（二手 [W7]）。

**我们的预计答案（未核实具体题目措辞，以问卷为准）**：

| 题目 | 答案 |
| --- | --- |
| 类别 | 游戏 |
| 暴力 | 有：**卡通/幻想式**，对象是**非人类的机器**，无血、无肢解；万圣节地图里反派「抓住」玩家（无伤害画面） |
| 恐怖/惊吓元素 | 有：万圣节地图夜间追猎、尖叫和心跳音效（偶尔） |
| 粗俗语言、性、毒品、赌博/模拟赌博 | 无 |
| 用户可互动 | **是**（多人联机、预设表情；方案 A 还有昵称） |
| 分享位置 | 否 |
| 数字内容购买 | v1.0 否（只有游戏内金币）；接 IAP 后要**重填** |
| 不受限制的网络访问 | 否 |

**预计结果**：PEGI 7（「非写实、对幻想角色的轻度暴力」或「可能吓到小孩的场景」）或 PEGI 3；ESRB Everyone / Everyone 10+（Fantasy Violence），外加「Users Interact」互动元素标签（**未核实**，以生成结果为准）。

**反派名字**：IARC 按内容打分，名字本身通常不单独加分；但「食人（Cannibal）」「Psycho」「电击戒网瘾」会提高复查时被判为更恐怖/成人主题的概率，且「Psycho」有污名化问题。**真名（杨永信、汉尼拔、诺曼·贝茨）不能出现在 Play 版**——涉及在世真人与第三方 IP，按 Google 的知识产权和冒充/诽谤类政策有下架风险（**未核实**具体条款编号）。处理方式与 `app-store.md` 5.3 相同：移动构建带 `VITE_PORTAL_BUILD=1`，推荐改用更温和的新名字。

**目标受众与内容**：选 **13–15、16–17、18+**（不勾 13 岁以下）。勾了 13 岁以下就要遵守「家庭政策」（更严的数据和广告规则），与隐私政策「不面向 13 岁以下」也矛盾。商店图和描述里**不要**出现明显面向儿童的说法。

## 7. 商店资料要求

| 素材 | 要求 | 来源 |
| --- | --- | --- |
| 应用名称 | ≤30 字符（**未核实**本次原文，按已知规则） | 已知 |
| 简短说明 | ≤80 字符 | [G6] |
| 完整说明 | ≤4000 字符（**未核实**本次原文，按已知规则） | 已知 |
| 应用图标 | 512×512，32 位 PNG（带 alpha），≤1024 KB；现有 `public/icons/icon-512.png` 可直接用（确认 <1 MB） | [G6] |
| 置顶大图（Feature graphic） | **1024×500**，JPEG 或 24 位 PNG（无 alpha），**必需** | [G6] |
| 截图 | 手机至少 2 张、每类设备最多 8 张（二手）；横屏截图可用。建议手机 4–6 张 + 7 寸/10 寸平板各 2–4 张（有平板截图才更容易被推荐到平板） | 二手 [W8] |
| 宣传视频 | 可选，YouTube 链接 | 已知 |
| 联系邮箱 | 必填；建议 cityhunters2025@gmail.com | 已知 |
| 开发者地址公开 | 个人账号若以后通过 Play 赚钱，开发者地址等信息会在商店页公开（**未核实**，按已知规则）——上 IAP 前要考虑 | 已知 |

## 8. 商店文案（可直接粘贴）

### English (en-US)

- **App name**（≤30）：`GROW EVERYTHING`（15）· 备选 `Grow Everything: Eat the City`（29）
- **Short description**（≤80）：`Eat everything smaller than you, grow huge and swallow the city with friends!`（77）
- **Full description**（≤4000）：

```
GROW EVERYTHING is a 3D "eat the city" arena game. Drive a small googly-eyed machine through Shanghai, New York or Paris and swallow everything smaller than you — trash cans, cars, buses, buildings — until you are big enough to bring down the Oriental Pearl Tower, the Empire State Building or the Eiffel Tower.

★ PLAY WITH FRIENDS
Up to 4 players share the same city. Bigger machines eat smaller ones, so every chase can flip in a second. Invite friends with one link. Empty seats are filled by AI rivals, so a round always starts right away — and you can play solo against AI anytime.

★ QUICK ROUNDS
Rounds last up to 5 minutes and every machine has 3 lives. The round ends on the timer, when one machine is left, or when the landmark falls.

★ FOUR MACHINES
Pick the balanced Collector, the wide-bladed Dozer, the fast Racer or the long-range Magnet.

★ LOOKS, NOT POWER
Earn coins in every match and unlock paint jobs, hats and horns. Cosmetics never make you stronger.

• Free to play, no account or sign-up needed
• No ads
• Touch controls made for phones and tablets: drag to move, tap to dash
• Emotes and a horn to tease your rivals
```

### 简体中文 (zh-CN)

- **应用名称**：`GROW EVERYTHING` · 备选 `GROW EVERYTHING 吞噬城市`
- **简短说明**（≤80）：`吃掉比你小的一切，越吃越大，和好友一起吞掉整座城市！`（26 字）
- **完整说明**：

```
《GROW EVERYTHING》是一款 3D「吞掉整座城市」竞技游戏。驾驶一台大眼珠小机器穿行在上海、纽约或巴黎，吃掉一切比你小的东西——垃圾桶、汽车、公交车、楼房——直到你大到能吞下东方明珠、帝国大厦或埃菲尔铁塔。

★ 和好友一起玩
最多 4 名玩家同在一座城市：大的吃小的，追逐随时可能反转。一个链接就能邀请好友，空位由 AI 对手补上，随时开局；也可以随时一个人和 AI 对战。

★ 快节奏对局
每局最长 5 分钟，每人 3 条命；时间到、只剩一台机器、或地标被吞掉时结束。

★ 四种机器
均衡的「回收者」、铲子宽的「推土机」、速度快的「疾风」、远距离吸取的「磁吸车」，任你挑选。

★ 只比好看，不比氪金
每局都能赚金币，解锁涂装、帽子和喇叭。外观不会让你变强。

• 免费游玩，无需注册账号
• 无广告
• 专为手机和平板设计的触屏操作：拖动移动，点击冲刺
• 表情和喇叭，随时逗一逗对手
```

（断网单人未验证前，删掉「and you can play solo against AI anytime / 也可以随时一个人和 AI 对战」。）

### 分类与标签

- **应用类型：游戏 → 类别：休闲（Casual）**；备选「动作（Action）」。.io 类吞噬游戏在 Play 上多数归「休闲」或「街机」。
- 标签（Play Console → 商店设置 → 标签，最多 5 个，从列表选）：多人、在线竞技/.io 类、休闲、动作、3D（以列表实际可选项为准）。
- Play 不对中国大陆提供服务，简体中文页面面向新加坡、马来西亚等地区用户。

## 9. 需要用户拍板

1. **账号类型**：个人账号接受「12 人 × 14 天」封闭测试（约 3–4 周上架）；还是改开组织账号（需 D-U-N-S，可能 1 个月+，但免封闭测试门槛）。**建议：直接用个人账号，今天就开始招 15–20 名测试者。**
2. **真钱外观**：v1.0 不卖（推荐）/ 首发就接 Play Billing。
3. **昵称方案**：A 自填 + 举报/屏蔽，或 B 随机名（推荐首发）。
4. **反派名字**：现有中性名 / 更温和的新名字（推荐）。

## 来源

- [D1] Target API level requirements（2026-11-04 直接打开）https://developer.android.com/google/play/requirements/target-sdk
- [G1] Play Console Help：新个人开发者账号的测试要求（摘要）https://support.google.com/googleplay/android-developer/answer/14151465
- [G2] Play Console Help：Payments 政策 / 了解 Play 结算（摘要）https://support.google.com/googleplay/android-developer/answer/9858738 ；https://support.google.com/googleplay/android-developer/answer/1153481 ；https://play.google.com/about/monetization-ads/payments/
- [G3] Play Console Help：User Generated Content（摘要）https://support.google.com/googleplay/android-developer/answer/9876937 ；https://support.google.com/googleplay/android-developer/answer/12923286
- [G4] Play Console Help：账号删除要求（摘要）https://support.google.com/googleplay/android-developer/answer/13327111
- [G5] Google Play 内容分级（摘要）https://support.google.com/googleplay/answer/6209544 ；https://support.google.com/googleplay/android-developer/answer/188189
- [G6] Play Console Help：图片素材规格（摘要）https://support.google.com/googleplay/android-developer/answer/9866151
- [W1] Android Authority（二手）https://androidauthority.com/google-play-app-testing-requirement-3510580
- [W2] 二手指南 https://extendsclass.com/blog/google-plays-closed-testing-requirement-what-developers-need-to-know-in-2026 ；https://www.choicely.com/blog/google-play-12-tester-rule
- [W3] 二手指南 https://www.testerscommunity.com/blog/google-play-closed-testing-requirements-2026 ；https://dev.to/theionproject/the-12-tester-rule-that-quietly-adds-two-weeks-to-your-first-google-play-launch-4bp3
- [W4] 二手 https://www.neonpay.com/blog/google-plays-new-u.s.-billing-linking-policies-what-game-developers-need-to-know
- [W5] 二手 https://9to5google.com/2025/08/01/google-play-store-changes-android-epic-games-loss/
- [W6] 二手（2019）https://www.fenwick.com/insights/publications/google-play-now-requires-disclosure-of-loot-box-odds
- [W7] 二手 https://dev.to/theionproject/the-play-console-questionnaire-that-quietly-decides-your-apps-distribution-30jk
- [W8] 二手 https://appradar.com/academy/android-app-screenshots
