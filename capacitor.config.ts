import type { CapacitorConfig } from '@capacitor/cli';

// Native iOS / Android shells for GROW EVERYTHING (Capacitor). The web layer is the portal-style
// build in dist-native/ (npm run build:native = node tools/build-portal.mjs native + npx cap sync).
// See docs/mobile/README.md for Xcode / Android Studio steps.
const config: CapacitorConfig = {
  appId: 'com.groweverything.game',
  appName: 'GROW EVERYTHING',
  webDir: 'dist-native',
  // Matches the boot screen (#16181a): no white flash between the launch screen and the first paint.
  backgroundColor: '#16181a',
  ios: {
    // The game draws edge to edge; HUD/lobby CSS pads itself with env(safe-area-inset-*).
    contentInset: 'never',
    // WKWebView: no rubber-band scrolling or link previews in a game.
    scrollEnabled: false,
    allowsLinkPreview: false,
  },
  // android.webContentsDebuggingEnabled stays unset: Chrome remote debugging (chrome://inspect)
  // works in debug builds and is off in release builds.
  plugins: {
    // Core plugin (Capacitor 8): status bar hidden on iOS / iPadOS; status + navigation bars hidden
    // on Android (immersive, swipe from the edge shows them briefly). Light icons if they appear.
    // insetsHandling 'css': the page draws under the cutout and pads itself (viewport-fit=cover).
    SystemBars: { hidden: true, style: 'DARK', insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
