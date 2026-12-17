# GROW EVERYTHING 原生 App（iOS + Android）

> 2026-11-04 · 免费游戏，无广告、无内购。上架流程和政策要点见同目录的 `store-checklist.md`。
>
> 状态标记：**已完成** = 在本仓库里做完并验证过 · **需要你在 Mac 上做** · **这里验证不了**

## 1. 做了什么

用 **Capacitor 8**（`@capacitor/core` / `cli` / `ios` / `android` 8.6.0）把现有网页游戏包成 iOS 和 Android App。游戏代码只有一份，App 里装的是专门的 `dist-native/` 构建。

| 内容 | 位置 | 状态 |
| --- | --- | --- |
| Capacitor 配置：`appId com.groweverything.game`，名字 `GROW EVERYTHING`，`webDir dist-native` | `capacitor.config.ts` | 已完成 |
| 原生构建目标 `native`：不含任何门户 SDK（CrazyGames / Poki / GD / Playgama），相对路径，Supabase 联机和埋点照常（读 `.env.local`），反派用中性名字（`VITE_PORTAL_BUILD=1`，构建产物已 grep 确认没有真名） | `tools/build-portal.mjs native`、`vite.portal.config.mjs` | 已完成 |
| `NativePlatform`：切到后台自动暂停（单人局冻结）并静音，回来恢复；震动（吞掉对手、被吞、撞车眩晕、升阶，最短间隔 250 ms）；系统分享面板（安卓 WebView 本身没有分享功能，所以统一走原生分享）；邀请链接一律指向 `https://grow-everything.vercel.app/game/?room=…`，不会是 `capacitor://localhost`；隐私政策 / 用户协议 / 致谢页在系统浏览器打开公网页面 | `game/src/platform/NativePlatform.ts` | 已完成 |
| 安卓返回键：有面板就关面板；对局中弹「离开这一局？」（单人局在弹窗期间暂停）；大厅里回到房间大厅；房间大厅里问「退出游戏？」。不会一按就直接退出 | `NativePlatform.ts`、`game/src/arena/arenaMain.ts`、`game/src/ui/confirm.ts` | 已完成 |
| 只允许横屏：安卓 `sensorLandscape`；iOS iPhone 和 iPad 都只开左右横屏，并设 `UIRequiresFullScreen`（iPad 只横屏时必须这样，否则上传会被拒） | `AndroidManifest.xml`、`ios/App/App/Info.plist` | 已完成 |
| 全屏：iOS 隐藏状态栏；安卓沉浸式（状态栏和导航栏都隐藏，从边缘滑一下临时出现、自动收回）；App 打开时屏幕常亮 | `capacitor.config.ts`（SystemBars）、`MainActivity.java`、`AppDelegate.swift` | 已完成 |
| 刘海 / 灵动岛 / 圆角：页面铺满全屏，HUD、摇杆、冲刺键、大厅按钮都用 `env(safe-area-inset-*)` 往里让 | 已有 CSS + 本次修正 | 已完成（模拟刘海验证） |
| 网页版里的「请横屏」卡片、⛶ 全屏按钮、「添加到主屏幕」提示在 App 里不出现 | `game/src/ui/orientation.ts` | 已完成 |
| 图标和启动图：由 `public/icons/icon.svg` 矢量原图渲染。iOS 1024×1024 无透明通道；安卓传统图标、圆形图标、自适应图标（前景 + 渐变背景）各 5 个密度；启动图是深色底 + 图标 + 字标，和游戏加载画面一致，切换时不闪白 | `tools/render-native-assets.mjs`（`npm run native:assets`） | 已完成 |
| 手机横屏界面小修：房间大厅的公开/私密按钮和昵称框、大厅返回键、热身条的「邀请 / 退出热身」按钮都改到 44 px 高；房间栏里的长提示文字不再把「邀请好友」按钮挤出栏外 | `game/src/arena/HubUi.ts`、`game/src/arena/ArenaUi.ts` | 已完成 |
| 自动测试脚本 | `tools/qa-native.mjs` | 已完成 |

用到的插件只有三个：`@capacitor/app`（前后台、返回键、链接打开 App）、`@capacitor/haptics`（震动）、`@capacitor/share`（分享面板）。状态栏用 Capacitor 8 自带的 SystemBars，没有另装插件。没有广告 SDK，没有内购。

## 2. 日常命令（在仓库根目录）

```bash
npm install                 # 第一次，或 package.json 变了之后
npm run build:native        # 类型检查 → 构建 dist-native → npx cap sync（拷进 ios/ 和 android/）
npm run native:assets       # 只有改了图标 / 启动图设计时才需要
node tools/qa-native.mjs    # 手机横屏 + 模拟刘海的自动测试，截图在 renders/review/mobile/
```

每次改了游戏代码，都要重新跑 `npm run build:native`，再在 Xcode / Android Studio 里重新运行。`.env.local` 里要有 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`、`VITE_PUBLIC_GAME_URL`（和门户构建一样），否则 App 只能单人对 AI。

## 3. iOS：在你的 Mac 上

**需要**：Xcode 26（App Store 现在要求用 iOS 26 SDK 构建）、Node 22、Apple Developer 账号。**不需要 CocoaPods**：工程用的是 Swift Package Manager。

```bash
git pull
npm install
npm run build:native
npx cap open ios            # 打开 ios/App/App.xcodeproj
```

Xcode 第一次打开会自动下载 Swift 包（capacitor-swift-pm 8.6.0），等左侧 Package Dependencies 转完。

**签名**（只做一次）：
1. 左侧选 `App` 工程 → TARGETS 选 `App` → **Signing & Capabilities**
2. 勾 **Automatically manage signing**，**Team** 选你的开发者团队
3. Bundle Identifier 保持 `com.groweverything.game`（Xcode 会自动在开发者后台注册这个 App ID）
4. **General** 页：Version `1.0`，Build `1`（以后每次上传 Build 号 +1）

**真机试玩**：iPhone 用线连 Mac → 顶部设备选你的手机 → ▶ 运行。第一次要在手机「设置 → 通用 → VPN 与设备管理」里信任开发者证书。

**打包上传 App Store Connect**：
1. 先在 [App Store Connect](https://appstoreconnect.apple.com) → 我的 App → ＋ 新建 App：平台 iOS，名称 GROW EVERYTHING，Bundle ID 选 `com.groweverything.game`，SKU 随便填（如 `grow-everything-ios`）
2. Xcode 顶部设备选 **Any iOS Device (arm64)**
3. 菜单 **Product → Archive**，完成后弹出 Organizer
4. **Distribute App → App Store Connect → Upload**，一路默认（自动签名）
5. 十几分钟后在 App Store Connect 的 **TestFlight** 里出现，可以先装给自己和朋友测

出口合规已经在 Info.plist 里声明（`ITSAppUsesNonExemptEncryption = NO`，只用 HTTPS），上传后不会再问。

## 4. Android：在你的 Mac 上

**需要**：Android Studio（自带 JDK 21 和 Android SDK 36）、Google Play 开发者账号。

```bash
npm run build:native
npx cap open android        # 用 Android Studio 打开 android/
```

第一次打开会下载 Gradle 和依赖（几分钟）。手机打开「开发者选项 → USB 调试」，连线后点 ▶ 运行即可试玩。

**上传密钥**（只做一次，非常重要）：
1. Android Studio 菜单 **Build → Generate Signed App Bundle or APK** → 选 **Android App Bundle**
2. **Key store path → Create new**：存成例如 `~/keys/grow-everything-upload.jks`，设密码；Alias `upload`，有效期 25 年以上，证书信息填你的名字/公司
3. **把 `.jks` 文件和两个密码备份到至少两个地方**（比如密码管理器 + 加密 U 盘）。丢了就只能找 Google 重置上传密钥，很麻烦。**不要提交到 GitHub**
4. 建议在 Play Console 开启 **Play App Signing**（新应用默认开启）：Google 保管真正的签名密钥，你的 `.jks` 只是上传密钥

**生成 AAB**：同一个向导选 **release** → Finish，产物在
`android/app/release/app-release.aab`（或 `android/app/build/outputs/bundle/release/`）。
命令行也可以：`cd android && ./gradlew bundleRelease`（需要先在 `android/app/build.gradle` 里配好 `signingConfigs`，用向导更省事）。

**版本号**：`android/app/build.gradle` 里 `versionCode`（每次上传 +1）和 `versionName`（显示给玩家，如 `1.0`）。

上传：Play Console → 你的应用 → **测试 → 内部测试 → 创建新版本** → 上传 AAB。后续封闭测试、正式版流程见 `store-checklist.md` 第 3 步。

## 4b. 删除数据和昵称（商店要求 E5 / E6 / E7）

| 内容 | 位置 | 状态 |
| --- | --- | --- |
| 设置最下方「删除我的数据」（主页设置和房间里的设置都有）：两次确认（第二次的「永久删除」出现后约 0.7 秒才能点，连点两下过不去）→「正在删除…」→ 结果。删除请求发出时，这个页面的其他联网请求（大厅 / 房间心跳、房主租约、埋点）全部暂停，不会再用旧账号的令牌写数据。成功：服务器删账号和全部关联数据，本机立刻清掉进度 / 昵称 / 车 / 关卡 / 登录并**马上重启**（重启前这一页不再写任何游戏数据，对局正在结算发金币也写不回去），重启后提示「数据已删除」，并以新的匿名身份登录。断网或服务器出错：提示原因，**什么都不删**。服务器 20 秒没回应：取消请求，提示「删除可能没有完成，请再试一次」；如果服务器其实已经删了，再点一次时函数会回 `already: true`，App 照常清本机并重启。网站版也有这一行；门户版（CrazyGames 等）没有 | `game/src/ui/deleteData.ts`、`game/src/backend/supabase.ts`（`deleteMyData`、`clearLocalData`）、`HubUi.ts`、`ArenaPanels.ts` | 已完成 |
| Edge Function `delete-account`：只认调用者自己的登录令牌（令牌签名有效但账号已被删除时回 `{ok: true, already: true}`，用于上一次回应丢失后的重试）；删除大厅目录里的临时行，再删 `auth.users`（外键级联删除 players、sessions、events、purchases、match_submissions、telemetry_rate；别人的对局结果里这一行保留，但去掉 ID） | `supabase/functions/delete-account/index.ts` | 已完成，**需要你部署一次**（见下） |
| 删除说明页（中英）：App 名、开发者 ZHULE LI、App 内路径、邮件申请（cityhunters2025@gmail.com）、删什么、30 天内完成 | `public/legal/delete-data.html`（上线地址 `https://grow-everything.vercel.app/legal/delete-data.html`，填进 Play Console 的「账号删除」） | 已完成，随网站部署 |
| 隐私政策加「13. 手机 App」一节（匿名 ID、随机昵称、对局和诊断、不追踪、无广告、不出售、Supabase 代处理、删除方式、不面向 13 岁以下） | `public/legal/privacy.html` | 已完成 |
| 昵称：App 里不能输入昵称，只有随机名字 + 🎲 换一个；以前存的自填昵称第一次打开就换掉。别的玩家一律显示随机名字：对方也是 App（或网站上没改过名字）就显示他自己看到的那个名字（按你的语言），自己输入过名字的网站玩家显示由他的账号 ID（Supabase 匿名账号，随房间状态传过来；还没登录上时用这次连接的玩家 ID）算出的固定随机名字，每台手机看到的都一样，换一次连接也不变；房间列表里的房主同理（用房间号算）。AI 对手名字不变。网站和门户版完全不变 | `game/src/arena/nameWords.ts`、`autoName.ts`（`shownName`） | 已完成 |

**部署删除函数**（一次，在装了 Supabase CLI 并 `supabase link` 过这个项目的电脑上，仓库根目录）：

```bash
supabase functions deploy delete-account
```

函数用 Supabase 运行环境自带的 `SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`，不需要另外设密钥。部署前 App 里的删除会提示「服务器暂时无法完成删除」，数据不动。部署后在真机删一次，再到 Supabase 后台 Table Editor 里确认 `players` 里那一行没了（store-checklist 第 5 步）。

测试：`node tools/qa-native.mjs`（断网路径：提示需要联网、本机数据不动；两次确认；设置里没有输入框）、`node --experimental-strip-types --no-warnings tools/qa-native-privacy.mjs [--lang zh]`（模拟 Supabase 的成功路径、房间列表房主名、两个页面同房间时对方自己输入的名字不出现在大厅 / 对局 / 播报 / 结算）、`node --experimental-strip-types --no-warnings tools/mobile-names-test.mjs`（名字规则）。

## 5. 这里验证过什么

在 Linux 沙盒里用 Playwright Chromium 模拟手机：844×390 横屏、触屏、3 倍像素密度，并用 Chrome 调试协议模拟 iPhone 刘海安全区（左右各 47 px、底部 21 px），打开静态托管的 `dist-native`：

- 冷启动无页面错误，房间大厅约 10 秒出现（软件渲染，真机会快得多）
- 手指点「快速开始」→ 开局；左侧拖动摇杆，车会动；点 DASH 能冲刺
- 摇杆、DASH、HUD、排行榜、小地图、表情按钮全部在安全区内，按钮 ≥ 44 px，互不重叠，没有文字被截断
- 返回键：对局中弹出离开确认 →「继续玩」回到对局 →「离开」回到大厅；面板打开时返回键关面板；大厅里返回键回房间大厅
- 邀请链接是 `https://grow-everything.vercel.app/game/?room=…`
- 断网（沙盒连不上 Supabase）时自动退回单人对 AI，不会卡死
- 门户构建（CrazyGames）没受影响：`qa-crazygames-instant` / `qa-crazygames-invite` 通过，CrazyGames 包里不含 Capacitor 代码

截图：`renders/review/mobile/`（大厅、对局、摇杆、离开确认、大厅、邀请面板）。

## 6. 这里验证不了（需要你在真机上看）

- **没有编译过原生工程**：沙盒里没有 Xcode（不是 Mac），安卓 SDK 和 Gradle 依赖的下载地址（dl.google.com）被网络屏蔽。工程是 `npx cap add` 官方模板生成并 `cap sync` 过的，改动都是标准写法，但第一次编译要在你的 Mac 上完成。如果报错，把错误贴给我
- **真机才能测的**：震动手感、后台切换暂停、系统分享面板、链接跳 Safari/Chrome、刘海真实位置、安卓返回键、沉浸式全屏、性能和发热（真机 GPU）
- **iPhone 横屏 Home 指示条**：底部安全区已经让出来了，真机确认一下 DASH 按钮不贴着它
- **安卓大屏**：Android 16 起，平板 / 折叠屏（最短边 ≥ 600dp）会忽略「只横屏」设置，App 会被允许竖屏或自由缩放。游戏能适配，但竖屏时界面会挤，需要真机看一眼
- **在线联机**：沙盒连不上 Supabase，联机房间要在真机联网时测一局

## 7. 还没做的（之后再决定）

- **点邀请链接直接打开 App**（iOS Universal Links / 安卓 App Links）：App 端代码已经能读链接里的房间号，但还需要在 Vercel 上放 `apple-app-site-association` 和 `assetlinks.json`、在 Xcode 里加 Associated Domains。现在点邀请链接会在浏览器里打开网页版，同样能进同一个房间
- **存档**：金币和解锁存在 App 的本地存储里，删除 App 就没了；以后可以换成服务器存档
- `store-checklist.md` 里的 E12（商店截图）另行制作
- 广告和内购：按你的决定，首发不接
