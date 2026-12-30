# App Store / Google Play screenshots and feature graphic

Rendered from the real native app web layer (`dist-native`), landscape only, by
`tools/store-shots.mjs`. Nothing is painted over the game: no caption band, no device frame, no
simulated notch. The UI sits inside each device's landscape safe area, as it does on the phone.
Every PNG is RGB (no alpha channel). The script checks its exact pixel size and checks that the
frame is not blank before it writes the file.

## Regenerate (one command)

```bash
node tools/build-portal.mjs native && node tools/store-shots.mjs
```

Subsets: `--langs en`, `--devices ios-6.9,android-phone`, `--shots home,hunt`, `--no-feature`, `--feature-only`,
`--out <dir>`. Seeds: `--seed` (home + Halloween, default 7) and `--paris-seed` (first seed tried for
Paris, default 11). A full run takes about 7 minutes with software WebGL.

The Paris round is kept only when this player's machine topples the Eiffel Tower and finishes #1. If
the autopilot loses, the script tries the next seed. Math.random is seeded, so a rerun on the same
build gives the same shots, but a game change can move them. **Look at every image after a rerun.**

## Files and store slots

Each folder holds 6 shots in zh and en: `<lang>-0N-<shot>.png`. Upload the `zh-*` set to the
Simplified Chinese listing and the `en-*` set to English (U.S.). Upload them in number order.

| Folder | Pixel size | Store slot |
| --- | --- | --- |
| `ios/6.9/` | 2868 × 1320 | App Store Connect: iPhone 6.9″ display (iPhone with Dynamic Island, large). App Store Connect scales these down for 6.3″ / 6.1″ and smaller iPhones |
| `ios/6.3/` | 2622 × 1206 | App Store Connect: iPhone with Dynamic Island, medium display (6.1″ / 6.3″). **Listed as Required in Media Manager on 2026-12-29** (6.9″ is Optional there). Resized from `ios/6.9/`, not rendered by the script: redo it after a re-shoot |
| `ios/6.5/` | 2688 × 1242 | App Store Connect: iPhone 6.5″ display (iPhone with Face ID, large). Optional when 6.9″ is uploaded. Kept so the smaller-phone layout is shown as rendered, not scaled |
| `ios/ipad13/` | 2752 × 2064 | App Store Connect: iPad 13″ display. Required because the app runs on iPad |
| `android/phone/` | 1920 × 1080 (16:9) | Play Console: Phone screenshots |
| `android/tablet/` | 2560 × 1440 (16:9) | Play Console: 7-inch and 10-inch tablet screenshots (the same set works for both) |
| `android/feature-1024x500.png` | 1024 × 500 | Play Console: Feature graphic (required) |

| # | Shot | What it shows |
| --- | --- | --- |
| 01 | `home` | The home screen: the Collector with the Dancing Dragon body kit, Paris (level 3) selected, 1,250 coins |
| 02 | `tiny` | 14 s into a Paris round. A small machine among cones, boxes and cans; "TIER 2" banner |
| 03 | `huge` | 2–4 min in. The player's machine leads (#1) and has just eaten something truck-sized or bigger |
| 04 | `landmark` | The Eiffel Tower coming down. The feed says the supports were knocked out ("it's coming down!") |
| 05 | `hunt` | Halloween Town hunt: the shrunken player (Pumpkin Carriage) with the villain bosses closing in. Native build names: Dr. Zap, The Midnight Chef, The Motel Keeper |
| 06 | `results` | The results card: #1 Champion |

Feature graphic: comes from its own Paris round (`--feature-only` makes it alone), so the frame is
the same whichever subset is run. It is the moment the landmark opens, with no HUD: the player's red
dragon machine in front of the Eiffel Tower, a much bigger rival beside it. The title uses the
home-screen logo lockup (small accent "GROW", heavy "EVERYTHING", `#ffb347` / `#f2efe8`, the game's
UI font stack). It sits top-left, away from the centre, where Play may draw a video play button.

## Known limits (check before upload)

- **06 results shows "+0 Coins".** The test hooks (`?test=1`) skip the coin award, so every scripted
  round shows +0. On a device the card shows the coins earned. Re-shoot this when the game offers a
  way to award coins under test, or drop 06 from the upload.
- Rival names are the game's AI names (Hoover-9, Rustbucket, …). The player's own name is shown as
  "You" / "你". After the mobile-names change (generated names) lands, rerun the script. Feed lines
  that name the player (e.g. 04) then use the generated name.
- Chinese text here renders with WenQuanYi Zen Hei, because the sandbox has no Noto Sans SC or
  PingFang. On iPhone it will be PingFang SC.
- The 3D view renders at the game's own touch pixel ratio (≤ 1.25) and is scaled up to the device
  size, as on a real phone. UI text is drawn at full device resolution.
- Google's help pages were not reachable from the build sandbox. The Play sizes follow
  `docs/business/sales/platforms/google-play.md` §7 and the known rules: 16:9, each side 320–3840 px,
  tablet 16:9. Apple sizes were checked on developer.apple.com on 2026-12-14.
