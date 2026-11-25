/*
 * TogetherFit service worker (quasar.config.js > pwa > workboxMode:
 * 'injectManifest'). No push notifications.
 *
 * What it caches -- and what it never does:
 *   * The app itself (JS, CSS, icons, index.html, offline.html) is
 *     precached at install, so the app opens with no connection.
 *   * Page loads are NETWORK FIRST: online you always get the newest app;
 *     offline you get the saved copy (the app then shows its offline
 *     banner); if even that is missing, offline.html.
 *   * Google Fonts are cached so the app looks right offline.
 *   * Supabase (your data, login, live updates) is NEVER cached or replayed
 *     -- those requests go straight to the network, so nobody ever sees or
 *     acts on stale round data.
 */

declare const self: ServiceWorkerGlobalScope & typeof globalThis & { skipWaiting: () => void }

import { clientsClaim } from 'workbox-core'
import { precacheAndRoute, cleanupOutdatedCaches, matchPrecache } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { ExpirationPlugin } from 'workbox-expiration'

// A new version takes over straight away (the app has no local data that a
// version change could break).
self.skipWaiting()
clientsClaim()

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

registerRoute(
  new NavigationRoute(
    async ({ request }) => {
      try {
        const response = await fetch(request)
        if (response.ok) return response
        throw new Error(`HTTP ${response.status}`)
      } catch {
        return (await matchPrecache('index.html')) ?? (await matchPrecache('offline.html')) ?? Response.error()
      }
    },
    { denylist: [/sw\.js$/, /workbox-(.)*\.js$/] }
  )
)

// Google Fonts: the stylesheet changes rarely; the font files never do.
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({ cacheName: 'google-fonts-css' })
)
registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts-files',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 })
    ]
  })
)

// Everything else -- notably *.supabase.co -- has no route, so Workbox
// leaves it to the network untouched.
