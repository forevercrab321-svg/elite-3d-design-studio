# Shorts 发布排期（YouTube @groweverythinggame；TikTok 登录后同步）

> 发布时间：美东时间晚上 7:30（每天固定）。每条都是真实对局 + VoxCPM2 英文配音。视频文件在 `release/youtube-shorts/`。

> **2026-10-26 用户定调：这段时间全部推 Halloween Town。** 卖点：上头。前半场吃到最大、以为赢定了，后半场被打回原形、被反派追着锤；从要赢到被锤，几秒之内反转。每条都要有这个情绪落差。

| 日期（美东 19:30） | 视频 | 标题 | 状态 |
| --- | --- | --- | --- |
| 10/29 周四 | `v5-halloween-survive.mp4`：最小的活下来，最大的被电倒 | I was the smallest. The villains came for the biggest. 🎃 | 已给 side agent 定时提示词 |
| 10/30 周五 | `v6-halloween-one-second.mp4`：最后 1 秒反派就在身后，活下来 | ONE second left. He was RIGHT behind me. 🎃 | 已给 side agent 定时提示词 |
| 10/31 周六 万圣节 | `v8-halloween-419-to-zero.mp4`：吃掉 5 个对手 → 419 吨全场第一 → 灯灭缩到 120 kg → 躲了快 3 分钟 → 被抓，0 kg 倒数第一 | 419 tonnes → ZERO. Last place. 🎃 | 已做好，主推 |
| 11/1 周日 | `v7-halloween-eaten-first.mp4`：第一个被吃 → 复仇到 21.9 吨 → 灯灭缩小 → 两个反派贴身 → 活下来第 3 | I got eaten FIRST. Then the villains came. 🎃 | 已做好 |
| 11/2 周一 | `v9-halloween-flawless.mp4`：先手吃掉对手 → 一口吞下 Chomp → 363 吨 → 缩小后两个反派 10 米内追 → 从没被吃，冠军 | Never eaten. CHAMPION. 🎃 | 已做好 |
| 待定 | 蛋之谷：按喇叭叫醒女孩，隐身躲过反派 | The secret that saved me in Halloween Town 🥚 | 未录 |

v7–v9 都是 `tools/shorts/moments.mjs` 录的真实对局（种子 5、7、3），分镜在 `tools/shorts/beats/halloween-moments-seed*.json`，配音每句都用 Whisper 转写核对过。输赢交替排：赢 → 输 → 输得更惨 → 逆袭 → 完美。

巴黎（`v4-playtest-paris.mp4`）先不排，万圣节过后再发。

> **2026-10-29 用户补充：不一定要赢，要拍出所有有趣的事。** 被吃、被反派抓、自己冲刺撞墙被电晕、反派差一点扑到、反派抓走别人，都是素材；输的局一样能做成一条。录制改用 `tools/shorts/moments.mjs`：平时快进，一有危险（比你大的对手靠近、冲刺、反派 10 米内）自动切回实时，所以每个瞬间都能看清。录完用 `tools/shorts/find-moments.mjs <目录>` 列出这一局所有可剪的瞬间和帧号，再挑角度。

**每条标题和字幕的「上头」写法：** 前 1 秒抛出反差（「我是最大的」/「我是最小的」），中间不断加码（倒计时、反派越来越近），结尾给结局，然后问「Would you survive?」引导评论和点进去玩。

## 圣诞小镇（2026-12-17 起）

> 卖点：圣诞老人从天上空投礼物，金色礼物一口长很多，谁抢到谁翻身；最后推倒巨型圣诞树。录制：`CITY=christmas SEED=n node tools/shorts/moments.mjs`（礼物、金色礼物、雪橇、推倒圣诞树都会自动切回实时）。开场雪橇镜头：`tools/shorts/sleigh-clip.mjs`。配乐：`tools/shorts/xmas-bed.py`（游戏内圣诞曲，离线渲染）。

| 日期（美东 19:30） | 视频 | 标题 | 状态 |
| --- | --- | --- | --- |
| 12/19 周六 | `v10-christmas-champion.mp4`：雪橇飞过 → 小车抢礼物 → 一口吃两个对手 → 金色礼物 +17 吨 → 推倒巨型圣诞树 → 冠军 | I ate the WHOLE of Christmas. 🎄 | 已做好 |
| 12/22 周二 | `v11-christmas-robbed.mp4`：金色礼物就在房子后面 → 被 Scrapper 抢走 → 第二个金色礼物又被他抢走 → 第 2 名 | Santa's favourite is Scrapper. 🎄 | 已做好 |

两条都是真实对局（种子 1、2），分镜在 `tools/shorts/beats/christmas-*.json`，配音每句都用 Whisper 转写核对过。圣诞地图要等网站重新部署后才能玩到，发布前先确认链接里能选到圣诞小镇。
