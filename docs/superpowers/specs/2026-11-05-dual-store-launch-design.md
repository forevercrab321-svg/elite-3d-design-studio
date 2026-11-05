# GROW EVERYTHING 双平台同步上线（iOS + Android）设计

> 2026-11-05 · 用 superpowers brainstorming 流程整理 · 状态：待创意总监（用户）批准

## 1. 目的

把 GROW EVERYTHING 作为**免费手机游戏**同时上架 Apple App Store 和 Google Play，带 2026-11 新做的车身套件和彩绘皮肤。用户已开通 Apple Developer 和 Google Play 开发者账号（**Google 是个人账号**）。

## 2. 用户已拍板

| 事项 | 决定 |
| --- | --- |
| 平台 | iOS 和 Android **同一天**对外发布 |
| 收费 | 1.0 **只用金币**买皮肤，不卖真钱、不接应用内购买、不放广告（真钱外观留到 1.1） |
| 皮肤 | 现有涂装、帽子、喇叭 + 8 款车身套件 + 3 款彩绘（`game/src/entities/BodyKit.ts`） |
| Google 账号 | 个人账号 → 必须先跑 **至少 12 人、连续 14 天** 的封闭测试，才能申请正式发布 |

## 3. 目标 / 非目标 / 反目标

**目标**
1. 安卓：每次推送代码，GitHub 云端自动打出**签名的 AAB**（上传 Play）和一个**可直接安装的 APK**（给测试者），不依赖这台云机器的网络限制。
2. iOS：同一套云端流程在 macOS 机器上**编译检查**（不签名），保证用户在 Mac 上 Archive 前代码就是能编译的；正式包由用户在 Mac 的 Xcode 里 Archive 上传。
3. 两个商店都会要求的合规功能（下文第 5 节 E5–E9）。
4. 两边商店的截图和图片素材（第 5 节 E12）。
5. 一份按天排的上线时间表，让两边同一天点"发布"。

**非目标（1.0 不做）**：应用内购买、广告、邀请链接直接拉起 App（Universal Links / App Links）、云存档、iPad 专属界面。

**反目标（做了就算失败）**
- 包里出现反派真名（Yang Yongxin / Hannibal / Norman Bates / 杨永信 / 汉尼拔 / 诺曼·贝茨）。
- App 里出现网页付款链接或 Stripe。
- 上架后靠热更新改玩法（苹果 2.5.19 禁止）。
- 签名密钥（keystore、密码）进 git 仓库或出现在聊天里。

## 4. 构建方式（Approaches）

| 方案 | 怎么做 | 取舍 |
| --- | --- | --- |
| **A. GitHub Actions 云端构建（选定，安卓）** | `.github/workflows/mobile.yml`：Ubuntu 机器 `npm ci` → `build:native` → Gradle 出 AAB + APK；签名材料从 GitHub Secrets 读取；没有 Secrets 时只出未签名 debug APK 并照样检查编译 | 每次推送自动出包，不用用户每次开 Android Studio；需要用户一次性把签名密钥放进 GitHub Secrets |
| B. 全部在用户 Mac 上构建 | Android Studio + Xcode 手动打包 | 每次发版都要用户操作，出错要来回传日志 |
| C. 放行本云机器的 Google 下载域名 | 我在这里直接跑 Gradle | iOS 仍需 Mac；云机器重启会丢缓存；还要改环境网络设置 |

**iOS 正式包**用用户 Mac 上的 Xcode 26 Archive → 上传 App Store Connect（苹果签名在云端做需要导出证书和描述文件，1.0 不值得）。云端 macOS 机器只做 `xcodebuild` 不签名编译检查。

选 A 的理由：用户关心的是结果，安卓每次发版不该依赖用户手动操作；A 也顺带给 iOS 做了编译检查。

## 5. 要做的工程（编号沿用 `docs/mobile/store-checklist.md`）

| 编号 | 内容 | 我的设计决定 |
| --- | --- | --- |
| CI | `.github/workflows/mobile.yml` | 触发：推送到当前分支、手动触发。Job 1（ubuntu）：Node 22、JDK 21、`npm ci`、`npm run build:native`（`.env.local` 的 Supabase URL / anon key / 公开网址从 Secrets 注入，都是公开值）、`./gradlew bundleRelease assembleRelease`（有签名 Secrets）或 `assembleDebug`（没有）；产物上传为 Actions artifact。Job 2（macos）：`xcodebuild -scheme App -sdk iphonesimulator build CODE_SIGNING_ALLOWED=NO`。构建后 grep 反派真名，命中即失败 |
| 签名 | Android 上传密钥 | 用户在 Mac 上用一条 `keytool` 命令生成，备份两处；把 base64 后的 keystore、密码、别名填进 GitHub Secrets（`ANDROID_KEYSTORE_B64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`）。Play 后台开启 Play App Signing |
| 版本号 | versionCode / versionName | versionName 从 `package.json` 取（1.0.0）；versionCode 用 CI 运行编号，保证每次上传递增 |
| E5 | 设置里「删除我的数据」 | 新 Supabase Edge Function `delete-account`：用调用者的 JWT 确认身份，删除该匿名用户在 `players`、对局、埋点表里的行和 `auth.users` 记录；客户端二次确认 → 调函数 → 清本地进度和登录 → 重新匿名登录。只在手机版显示（网站和门户版不变）。函数需要用户在 Supabase 部署一次（给命令） |
| E6 | `public/legal/delete-data.html` | 中英双语：App 名、开发者、App 内删除路径、邮件申请方式、删除内容、30 天内完成。随网站一起部署 |
| E7 | 昵称 | 手机版改成**随机生成名字**（形容词 + 名词，英文/中文各一套，过脏词过滤），去掉自由输入框，可点「换一个」；网站版不变 |
| E8 | 反派名字 | 手机版用温和名字：Dr. Zap / 电击博士、The Midnight Chef / 午夜厨师、The Motel Keeper / 旅馆老板（门户版名字不变）；CI grep 确认包里没有真名和 "Cannibal" "Psycho" |
| E9 | 设置页联系方式 | 设置里加：联系邮箱、隐私政策、使用条款、删除数据（系统浏览器打开） |
| 隐私政策 | `public/legal/privacy.html` | 加「手机 App」一节：收集什么（匿名 ID、昵称、对局数据、诊断）、不追踪、不卖数据、如何删除 |
| E12 | 商店素材 | 用游戏真实画面渲染：iPhone 6.9"（2868×1320）、6.5"（2778×1284）、iPad 13"（2752×2064）横屏各 5 张；Play 手机 5 张 + 平板 2 张 + 置顶大图 1024×500；无透明通道；画面里展示新皮肤 |

## 6. 上线时间表（个人账号）

| 天 | Google Play | Apple |
| --- | --- | --- |
| D0 | CI 出第一个签名 AAB → 内部测试轨道自测 | 用户 Mac Archive → TestFlight |
| D1 | 开封闭测试，邀请 **15–20 人**（目标 12 人全程留下） | TestFlight 自测 |
| D1–D14 | 封闭测试 14 天，期间修 bug 推新版本（不影响计时） | 填商店资料、隐私标签、年龄分级 |
| ~D10 | — | 提交审核，选「**手动发布**」 |
| D15 | 申请正式版权限（Google 审核通常几天） | 审核通过后等待 |
| 同一天 | 正式版发布 | 点「发布此版本」 |

## 7. 评审后补充的决定（标「我的决定」的请创意总监过目）

- **包名**：用户已在商店后台注册过包名（2026-11-05），**以用户注册的为准**；仓库里现在是 `com.groweverything.game`（capacitor.config.ts、android/app/build.gradle、iOS 工程），不一致就改仓库。注册后永远不能改。
- **反派造型（用户拍板 2026-11-05）**：手机版**只改名字**，模型不改；用户接受苹果 5.2 可能以肖像/版权理由拒审的风险。
- **别人的昵称（我的决定）**：手机版不显示任何人自己打的字。网站玩家进同一个房间时，手机上显示的是由对方 ID 生成的随机名字（同一个人每次都一样）。这样 App 里没有用户生成文字，不需要举报/屏蔽系统；代价是网站上的好友在手机上看到的名字和他自己起的不一样。
- **APK 给谁（我的决定）**：云端出的 APK 是 debug 版，包名加 `.dev` 后缀，只给用户自己的手机试玩，能和商店版并存；封闭测试的 12 人一律从 Play 安装（侧载不算测试人数）。AAB 由用户从 Actions 下载后手动上传 Play，1.0 不做自动上传（省一个服务账号密钥）。
- **哪些构建签名（我的决定）**：普通推送只出 debug 包和编译检查；只有手动触发或打 `v*` 标签才出签名 AAB。App 版本号单独放在 `mobile/version.json`（versionName 1.0.0），versionCode = 100 + CI 运行编号；iOS 的 build 号在 Xcode 里手动加。macOS 编译检查只在手动触发、打标签时跑（私有仓库 macOS 分钟数是 Linux 的 10 倍）。
- **反派真名检查**：手机版有自己的构建开关（门户版也设了 `VITE_PORTAL_BUILD=1`，不能共用）；CI 检查对大小写敏感，内部 id `cannibal` 不算命中。
- **删除数据**：删 `auth.users` 那一行会级联删掉 players、sessions、events、match_submissions、purchases、telemetry_rate，对局记录里的 player_id 置空，所以 Edge Function 只需删 auth 用户。

## 8. 留给实现者自行决定

CI 缓存策略、APK/AAB 命名、截图机位的具体选择、随机名字词库的具体词、Edge Function 的错误提示文案。

## 9. 需要用户亲手做（我会给逐步提示词）

1. Mac 上生成安卓上传密钥并填 GitHub Secrets（一次）。
2. Supabase 部署 `delete-account` 函数（一条命令）。
3. Mac 上 Xcode Archive 上传 TestFlight；App Store Connect 建 App、填资料。
4. Play Console 建 App、开封闭测试、找测试者。
