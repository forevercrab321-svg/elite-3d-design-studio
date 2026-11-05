# 上架清单：App Store + Google Play（GROW EVERYTHING）

> 2026-11-04 · 依据：`docs/business/sales/platforms/app-store.md`、`docs/business/sales/platforms/google-play.md`（条款原文和来源都在那两份档案里）
>
> 标记：**【工程】** = 工程先做完，用户才能继续 · **【用户】** = 你在后台操作 · **【拍板】** = 先做决定 · ⏱ = 有等待时间

## 第 0 步：先拍板（今天）

- [ ] 【拍板】**真钱外观**：v1.0 不卖（推荐：不用 IAP、不用签付费协议）/ 首发就接 Apple IAP + Play Billing
- [ ] 【拍板】**昵称**：A 自填昵称 + 举报/屏蔽 / B 随机名字（推荐首发）
- [ ] 【拍板】**反派名字**：移动版用现有中性名 / 用更温和的新名字（推荐：Dr. Zap、The Midnight Chef、The Motel Keeper）。**真名（杨永信、汉尼拔、诺曼·贝茨）无论如何不能进移动版**
- [ ] 【拍板】是否上架 iPad（推荐上）
- [ ] 【用户】确认 Google 账号类型：Play Console → 设置 → 开发者帐号。个人账号 = 要跑 12 人 × 14 天封闭测试

## 第 1 步：Google 封闭测试的测试者（今天就开始，最长的等待）⏱

- [ ] 【用户】招 **15–20 人**（留余量），每人提供登录 Play 商店用的 Gmail
- [ ] 【用户】建一个 Google 群组（如 grow-testers@googlegroups.com），把大家加进去
- [ ] 【用户】告诉大家：收到链接后要 **opt-in + 安装 + 14 天内别退出**，有空玩几局、回反馈

## 第 2 步：工程必须先做的（两个商店共用）

| # | 【工程】任务 | 为什么 | 两边都需要? |
| --- | --- | --- | --- |
| E1 | 建 Capacitor 工程（`ios/`、`android/`），`webDir` 指向移动构建产物；**不设** `server.url`；构建带 `VITE_PORTAL_BUILD=1` + Supabase 变量 | 4.2 资源打包；去掉真名 | 是 |
| E2 | 新建 `CapacitorPlatform`：关闭所有门户 SDK 和广告；去掉 PWA 安装提示、浏览器全屏按钮、门户链接；**App 里不出现任何 Stripe/网站付款链接** | 4.2、3.1.1、Play 付款政策 | 是 |
| E3 | 原生能力：Haptics 震动、系统分享面板邀请好友、启动图、隐藏状态栏 + 安全区、后台自动暂停静音、对局中屏幕常亮；只允许横屏 | 4.2 | 是 |
| E4 | 断网测试：飞行模式能进单人局（AI 对手），联机失败有友好提示 | 4.2、商店描述里的「solo vs AI」 | 是 |
| E5 | 设置页「**删除我的数据**」：确认 → Edge Function 删匿名 `auth.users` + `players` + 对局/埋点行 → 清本地 → 新匿名身份 | Apple 5.1.1(v) 访客账号也要删；Play 账号删除 | 是 |
| E6 | 网页 `public/legal/delete-data.html`（中英）：App 名、开发者名、App 内删除路径、邮件申请方式、删什么、多久完成 | Play 删除链接 | 是 |
| E7 | 昵称：方案 B = 随机名生成器替换输入框；方案 A = 首次设昵称时同意条款 + 房间/结算页「举报」「屏蔽」两个独立按钮 + `reports` 表 | Apple 1.2、Play UGC | 是 |
| E8 | 反派名字：按拍板结果在 `game/src/config/halloween.ts` 加移动版名字；构建后 grep 产物确认没有 `Yongxin / Hannibal / Norman / 杨永信 / 汉尼拔 / 贝茨` | IP / 诽谤风险 | 是 |
| E9 | 设置页放联系邮箱、隐私政策、使用条款（应用内浏览器打开） | Apple 1.2 联系方式；Play 隐私政策 | 是 |
| E10 | iOS：用 **Xcode 26 / iOS 26 SDK** 构建；Info.plist 加 `ITSAppUsesNonExemptEncryption = NO`；1024×1024 无透明图标 | 苹果 SDK 要求、出口合规 | iOS |
| E11 | Android：`targetSdkVersion = 36`、`compileSdkVersion = 36`；出 **AAB**；生成上传密钥 keystore 并**备份两处**；确认 Manifest 无 `AD_ID` 权限 | Play 目标 API、AAB、广告 ID | Android |
| E12 | 截图：iPhone 6.9"（2868×1320 横）、iPhone 6.5"（2778×1284 横）、iPad 13"（2752×2064 横）各 4–6 张，无透明通道；Play 手机截图 4–6 张 + 平板 2–4 张；Play 置顶大图 1024×500 | 商店素材 | 是 |
| E13 | （仅选「卖真钱」时）IAP 插件 / RevenueCat、服务端收据校验、「恢复购买」按钮 | 3.1.1、Play Billing | 是 |

## 第 3 步：Google Play Console（工程交出第一个 AAB 后立刻做）

1. [ ] 【用户】**创建应用**：名称 `GROW EVERYTHING`，默认语言 English (US)，类型「游戏」，免费
2. [ ] 【用户】**应用内容（App content）** 逐项填（照 `google-play.md` 第 5–6 节）：
   - [ ] 隐私政策：`https://grow-everything.vercel.app/legal/privacy.html`
   - [ ] 应用访问权限：无需登录，所有功能直接可用
   - [ ] 广告：**不含广告**；广告 ID：**不使用**
   - [ ] 内容分级：IARC 问卷（卡通暴力、偶尔惊吓、用户可互动、无数字购买）
   - [ ] 目标受众：**13–15、16–17、18+**（不勾 13 岁以下）
   - [ ] 数据安全：用户 ID、应用互动、（昵称）、诊断信息；传输加密；可删除；不分享
   - [ ] 账号删除：填 `.../legal/delete-data.html`（需 E6 上线）
   - [ ] 其余（新闻、政府、金融、健康）：否
3. [ ] 【用户】**商店设置**：类别「休闲」，联系邮箱 cityhunters2025@gmail.com
4. [ ] 【用户】**主要商品详情**：粘贴 `google-play.md` 第 8 节英文；添加翻译 → 简体中文
5. [ ] 【用户】上传图标 512、置顶大图 1024×500、截图（需 E12）
6. [ ] 【用户】**测试 → 内部测试**：上传 AAB，自己装一遍（不计入 14 天，但能先发现问题）
7. [ ] 【用户】**测试 → 封闭测试**：新建轨道 → 测试者选第 1 步的 Google 群组 → 上传同一 AAB → 选国家/地区 → 送审 ⏱（通常几天）
8. [ ] 【用户】审核通过后，把 opt-in 链接发给测试者；**记下第 12 人 opt-in 的日期 = 第 1 天**
9. [ ] 【用户 + 工程】14 天内至少发 1 个更新版本，记录收到的反馈和修复
10. [ ] 【用户】满 14 天且 ≥12 人仍在 → 信息中心 → **申请正式版访问权限**（表单答案提前写好）⏱ 约 2 天（二手）
11. [ ] 【用户】获批 → **正式版**：创建版本 → 选国家/地区（无中国大陆）→ 送审 ⏱ 最长约 7 天（二手）

## 第 4 步：App Store Connect

1. [ ] 【用户】协议、税务和银行：**免费 App 只需接受 Free Apps 协议**；选「卖真钱」时还要签 Paid Apps 协议并填税务/银行
2. [ ] 【用户】Certificates, Identifiers & Profiles：注册 Bundle ID `com.groweverything.game`（**与 Android `applicationId` 和 capacitor.config.ts 一致**，定了就不能改）
3. [ ] 【用户】App Store Connect → 我的 App → **新建 App**：平台 iOS，名称 `GROW EVERYTHING`（被占用就用 `Grow Everything: Eat the City`），主语言 English (U.S.)，SKU 如 `grow-everything-ios`
4. [ ] 【用户】**App 信息**：副标题、类别 Games → Action + Casual；隐私政策 URL；内容版权问题（真名已去掉时答「No」）
5. [ ] 【用户】**年龄分级**：按 `app-store.md` 第 5.2 节回答（含 2026-11-16 起新增的「Shared Location」「Dating and Relationships」两项：均为否），预计 9+ 或 13+
6. [ ] 【用户】**App 隐私**：按 `app-store.md` 第 4.2 节填；「用于追踪」全部为否
7. [ ] 【用户】**价格与销售范围**：免费；**取消中国大陆**
8. [ ] 【用户】欧盟 DSA 商户身份声明（个人、不赚钱可选非商户；以后上 IAP 再评估）
9. [ ] 【工程】Xcode Archive → 上传构建版本（需 E1–E10）
10. [ ] 【用户】**TestFlight 内部测试**：自己和团队装一遍（无需审核），iPhone + iPad 各打 3 局，飞行模式试一次
11. [ ] 【用户】版本页：粘贴 `app-store.md` 第 7 节中英文案（推广文本、描述、关键词、Support URL）；上传截图（需 E12）
12. [ ] 【用户】**App 审核信息**：联系人电话邮箱；无需登录；备注写：
    > No login required. Tap Play to start a match immediately — empty seats are filled by AI rivals, so one device is enough to review the full game. Multiplayer: open the app on a second device and join the same room code. The app does not use advertising or tracking. Settings → Delete my data removes the automatically created anonymous account and its data.
13. [ ] 【用户】提交审核 ⏱ 官方：50% 在 24 小时内、90% 在 48 小时内；选「手动发布」，过审后自己点发布

## 第 5 步：上线前最后核对

- [ ] 两边产物 grep 不到反派真名
- [ ] 两边都**看不到** Stripe、网页商店、门户链接、「安装 App」提示
- [ ] 飞行模式能玩单人局
- [ ] 「删除我的数据」真的删掉了 Supabase 里的行（工程在后台查一次）
- [ ] 隐私政策已补「移动 App」段落，`delete-data.html` 能打开
- [ ] 商店描述里写的每一条（无广告、免注册、单人 AI、4 人联机）都和实际版本一致

## 时间线估算（个人 Google 账号）

| 周 | 工程 | Google | Apple |
| --- | --- | --- | --- |
| 第 1 周 | E1–E11 | 招测试者；拿到第一个 AAB 当天送审封闭测试 | — |
| 第 2 周 | E12；修内部测试问题 | 封闭测试开始，第 1–7 天；发 1 个更新 | TestFlight 自测 → 提交审核（1–2 天） |
| 第 3 周 | 修测试反馈 | 第 8–14 天 | **可上线** |
| 第 4 周 | — | 申请正式版（约 2 天）→ 正式版审核（最长约 7 天） | — |
| 第 4–5 周 | — | **可上线** | — |
