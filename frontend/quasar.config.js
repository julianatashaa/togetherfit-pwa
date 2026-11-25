const { checkSupabaseEnv } = require('./build/check-env.cjs')

module.exports = function (ctx) {
  // Production builds (Vercel) fail early and clearly if the public Supabase
  // settings are missing or wrong; dev builds only warn.
  checkSupabaseEnv({ mode: ctx.prod ? 'production' : 'development', root: __dirname, strict: ctx.prod })

  return {
    supportTS: true,

    boot: ['pinia', 'pwa', 'auth'],

    css: ['app.scss'],

    // The app's one icon style: Material Symbols Rounded (sym_r_* names).
    extras: ['material-symbols-rounded'],

    build: {
      target: {
        browser: ['es2020'],
        node: 'es2020'
      }
    },

    devServer: {
      open: false,
      port: 8080
    },

    framework: {
      iconSet: 'material-symbols-rounded',
      config: {},
      plugins: ['Notify']
    },

    animations: [],

    // Installable app (Phase D). See src-pwa/custom-service-worker.ts for
    // what is cached; no push notifications.
    pwa: {
      workboxMode: 'injectManifest',
      injectPwaMetaTags: true,
      swFilename: 'sw.js',
      manifestFilename: 'manifest.json',
      useCredentialsForManifestTag: false,
      extendInjectManifestOptions(cfg) {
        // Precache the offline page too (it lives in public/).
        cfg.globPatterns = ['**/*.{js,css,html,png,svg,woff2,woff,ttf,json,ico}']
      }
    }
  }
}
