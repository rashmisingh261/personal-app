// Checks the PRODUCTION build served by `vite preview` (no Supabase env vars on purpose).
// Usage: npm run build && npx vite preview --port 4173   then   node e2e/prod.mjs http://localhost:4173
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const base = process.argv[2] ?? 'http://localhost:4173'
const browser = await chromium.launch()
const results = []
const step = async (name, fn) => { try { await fn(); results.push(`PASS ${name}`) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n').slice(0, 3).join(' | ')}`) } }

const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

await step('production without Supabase credentials shows a setup error (no insecure fallback)', async () => {
  await page.goto(base)
  await page.getByRole('heading', { name: 'Supabase is not configured' }).waitFor()
  assert.equal(await page.getByRole('button', { name: /Continue as/ }).count(), 0, 'no demo login in production')
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lifeos.local')))
  assert.deepEqual(keys, [], 'nothing written to browser storage')
})
await step('manifest is valid and installable', async () => {
  const m = await (await page.request.get(`${base}/manifest.webmanifest`)).json()
  assert.equal(m.display, 'standalone')
  assert.equal(m.start_url, '/')
  assert.match(m.background_color, /^#/); assert.match(m.theme_color, /^#/)
  const sizes = m.icons.map((i) => i.sizes)
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'))
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'))
  for (const i of m.icons) assert.equal((await page.request.get(base + i.src)).status(), 200, i.src)
  assert.equal((await page.request.get(`${base}/apple-touch-icon.png`)).status(), 200)
  assert.equal(await page.locator('link[rel=manifest]').count(), 1)
})
await step('service worker registers and activates', async () => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  const reg = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state)
  assert.equal(reg, 'activated')
})
await step('offline navigation shows the offline page and does not pretend to save', async () => {
  await page.reload(); await page.evaluate(() => navigator.serviceWorker.ready)
  await ctx.setOffline(true)
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'You’re offline' }).waitFor()
  assert.match(await page.locator('body').innerText(), /Nothing you do while offline is saved or queued/)
  await ctx.setOffline(false)
})
await step('SW never caches cross-origin/API traffic (source check)', async () => {
  const sw = await (await page.request.get(`${base}/sw.js`)).text()
  assert.match(sw, /url\.origin !== self\.location\.origin\) return/)
})
await step('no page errors', async () => assert.deepEqual(errors, []))
await browser.close()
console.log(results.join('\n'))
process.exit(results.some((x) => x.startsWith('FAIL')) ? 1 : 0)
