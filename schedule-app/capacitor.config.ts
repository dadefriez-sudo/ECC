import type { CapacitorConfig } from '@capacitor/cli';

// appId is the bundle identifier / application ID registered with Apple and
// Google — permanent once a build is first submitted to either store. See
// appstore-assets/CAPACITOR.md.
const config: CapacitorConfig = {
  appId: 'com.keystoneplanner.app',
  appName: 'Keystone',
  webDir: 'dist',
  server: {
    // Clerk needs a top-level redirect through its own Frontend API domain
    // to sync a session inside a WebView (cookies aren't reliable there) —
    // without this, Capacitor's default WebViewClient treats that as
    // off-origin navigation and hands it to the device's system browser
    // instead of handling it in-app. The browser then can't do anything
    // with Clerk's return redirect to https://localhost/... (that's only
    // meaningful as Capacitor's own in-app origin), which is what produced
    // the "localhost refused to connect" error on sign-in. Covers a
    // development-instance publishable key (pk_test_...); a production
    // instance on a custom domain (see Clerk Dashboard once one's set up)
    // needs that domain added here too.
    // The second entry is the production Clerk instance on keystonedailyplanner.com (its sign-in
    // pages live on clerk. and accounts. subdomains of it).
    // The WebView's own origin. Clerk's production keys only accept requests from
    // an origin on our own domain, and Capacitor's default (https://localhost)
    // isn't. Nothing is ever fetched from this host: Capacitor serves the app's
    // bundled files for it locally. Do not add a DNS record for it, or anyone who
    // controlled that record could serve a page the backend's CORS list trusts.
    // Moving the origin starts the WebView's localStorage empty; the on-device
    // mirror (src/data/localMirror.js) restores the person's data on first launch.
    // The backend (backend/src/app.js) must list this same origin.
    hostname: 'app.keystonedailyplanner.com',
    allowNavigation: ['*.clerk.accounts.dev', '*.keystonedailyplanner.com', 'keystonedailyplanner.com'],
  },
  plugins: {
    SplashScreen: {
      // main.jsx hides this itself the instant the app has rendered — the
      // app has never had a splash of its own to hand off to, so there's
      // nothing worth waiting the plugin's own default ~3s timer out for.
      launchAutoHide: false,
      backgroundColor: '#111113',
    },
    LocalNotifications: {
      // Without this, the plugin falls back to Android's own generic "i"
      // info-dialog icon in the status bar (see
      // LocalNotificationManager.getDefaultSmallIcon in the plugin's
      // Android source) — this points it at the white silhouette in
      // android/app/src/main/res/drawable/ic_stat_keystone.xml instead.
      // iconColor tints the notification's icon background circle in the
      // notification shade (the status bar icon itself is always plain
      // white/monochrome per Android's own rules, regardless of this).
      smallIcon: 'ic_stat_keystone',
      iconColor: '#e0c15a',
    },
  },
};

export default config;
