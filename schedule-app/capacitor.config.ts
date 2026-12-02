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
    // PLANNED (release 2, not yet applied): Clerk's production keys only accept
    // requests from an origin on our own domain, but the app runs at
    // https://localhost. Setting `hostname: 'app.keystonedailyplanner.com'` here fixes
    // that, and also moves the WebView's localStorage to a new, empty origin. The
    // on-device mirror (src/data/localMirror.js) exists so that move loses nothing:
    // release 1 copies the data to a private file, release 2 restores from it. Don't
    // change the hostname until release 1 has reached everyone.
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
