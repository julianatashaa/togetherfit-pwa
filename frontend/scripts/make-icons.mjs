// Renders the app icons (public/icons/*) from the TogetherFit heart, with
// the Chromium that Playwright already installed. Re-run after changing
// the logo:   cd frontend && node scripts/make-icons.mjs
//
//   icon-<n>.png        rounded coral square, transparent corners ("any")
//   maskable-512.png    full-bleed coral, heart inside the 80% safe zone
//                       (Android crops these to circles/squircles)
//   apple-icon-<n>.png  full-bleed square (iOS rounds the corners itself)
//   ms-icon-144x144.png full-bleed (Windows tiles)
//   safari-pinned-tab.svg  single-colour heart
import { writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { chromium } from 'playwright'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
const CORAL = '#C93A35'

// Heart path in a 64x64 box (same as src/assets/logo.svg).
const HEART = 'M32 50s-15-9.4-15-21.4a8.6 8.6 0 0 1 15-5.6 8.6 8.6 0 0 1 15 5.6C47 40.6 32 50 32 50z'

// scale: how big the heart is relative to the canvas (1 = as in the logo).
function svg({ size, rounded, heartScale }) {
  const r = rounded ? size * 0.22 : 0
  const s = (size / 64) * heartScale
  const offset = (size - 64 * s) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${r}" fill="${CORAL}"/>
  <g transform="translate(${offset} ${offset + size * 0.02}) scale(${s})">
    <path d="${HEART}" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>
  </g>
</svg>`
}

const jobs = [
  ...[128, 192, 256, 384, 512].map((n) => ({ file: `icon-${n}x${n}.png`, size: n, rounded: true, heartScale: 1.15 })),
  { file: 'maskable-512x512.png', size: 512, rounded: false, heartScale: 0.95 },
  ...[120, 152, 167, 180].map((n) => ({ file: `apple-icon-${n}x${n}.png`, size: n, rounded: false, heartScale: 1.15 })),
  { file: 'ms-icon-144x144.png', size: 144, rounded: false, heartScale: 1.15 }
]

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const job of jobs) {
  await page.setViewportSize({ width: job.size, height: job.size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(job)}</body></html>`)
  await page.locator('svg').screenshot({ path: join(OUT, job.file), omitBackground: true })
  console.log('wrote', job.file)
}
await browser.close()

writeFileSync(
  join(OUT, 'safari-pinned-tab.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="${HEART}" fill="none" stroke="#000" stroke-width="5" stroke-linejoin="round"/></svg>\n`
)
console.log('wrote safari-pinned-tab.svg')
