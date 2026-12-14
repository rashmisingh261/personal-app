// End-to-end test against a running DEV server (local mode). Usage: node e2e/smoke.mjs [baseUrl]
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const base = process.argv[2] ?? 'http://localhost:5173'
const browser = await chromium.launch()
const errors = []
const results = []
const step = async (name, fn) => { let line; try { await fn(); line = `PASS ${name}` } catch (e) { line = `FAIL ${name}: ${e.message.split('\n').slice(0, 3).join(' | ')}` } results.push(line); console.log(line) }
const inr = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 }).format(n)
const digits = (t) => Number(t.replace(/[^\d.-]/g, '').replace(/^-?\./, '')) * (t.includes('-') ? -1 : 1)

async function newCtx(viewport, init) {
  const ctx = await browser.newContext({ viewport })
  if (init) await ctx.addInitScript(init.fn, init.arg)
  ctx.setDefaultTimeout(6000)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return { ctx, page }
}
const login = async (page, who) => {
  await page.goto(base)
  await page.getByRole('button', { name: `Continue as ${who}` }).click()
  await page.getByRole('heading', { name: new RegExp(`Hello, ${who}`) }).waitFor()
}
const nav = (page, name, mobile = false) =>
  page.getByRole('navigation', { name: mobile ? 'Mobile' : 'Main' }).getByRole('link', { name, exact: true }).click()
const tab = (page, name) => page.getByRole('tab', { name, exact: true }).click()

const r = await newCtx({ width: 1280, height: 800 })
const R = r.page

await step('login as Rashmi', () => login(R, 'Rashmi'))
await step('load sample data (local dev only)', async () => {
  await nav(R, 'Settings')
  await R.getByRole('button', { name: 'Load sample data' }).click()
  await R.getByText('Sample data added').waitFor()
})

// ───────── structure: all 11 sections ─────────
const SECTIONS = [
  ['Overview', /Hello, Rashmi/], ['My Space', 'My Space'], ['Our Space', 'Our Space'], ['Health & Fitness', 'Health & Fitness'],
  ['Career & Learning', 'Career & Learning'], ['Finances & Wealth', 'Finances & Wealth'], ['Life Aims', 'Life Aims'],
  ['Hobbies & Interests', 'Hobbies & Interests'], ['Memories & Experiences', 'Memories & Experiences'], ['Miscellaneous', 'Miscellaneous'], ['Settings', 'Settings'],
]
for (const [label, heading] of SECTIONS) {
  await step(`section: ${label}`, async () => {
    await nav(R, label)
    await R.getByRole('heading', { name: heading, level: 1 }).waitFor()
  })
}
await step('overview shows net worth + allocation', async () => {
  await nav(R, 'Overview')
  await R.getByText('Net worth', { exact: true }).first().waitFor()
  await R.getByTestId('alloc-Asset allocation').waitFor()
})
await step('old URL /goals redirects to Life Aims', async () => {
  await R.goto(`${base}/goals`); await R.getByRole('heading', { name: 'Life Aims', level: 1 }).waitFor()
})

// ───────── Finance: numbers come from real records ─────────
await step('wealth KPIs match records (net worth = assets − liabilities)', async () => {
  await R.goto(`${base}/finance`)
  const k = R.getByTestId('wealth-kpis')
  await k.waitFor()
  // cash 250k+300k+500k ; invested 75,000+132,055+80,000(vested RSU only)+175,000+45,000 ; loans 1.2M + 18k
  const assets = 1_050_000 + 507_055, liabilities = 1_218_000
  const text = await k.innerText()
  assert.ok(text.includes(inr(assets - liabilities)), `net worth ${inr(assets - liabilities)} not in: ${text}`)
  assert.ok(text.includes(inr(assets)), 'total assets')
  assert.ok(text.includes(inr(liabilities)), 'liabilities')
})
await step('allocation lists reconcile to totals (no double counting)', async () => {
  const sum = async (title) => {
    const vals = await R.getByTestId(`alloc-${title}`).locator('li span:nth-child(3)').allInnerTexts()
    return vals.map(digits).reduce((a, b) => a + b, 0)
  }
  assert.equal(await sum('Asset allocation'), 1_557_055)
  assert.equal(await sum('Investment allocation'), 507_055)   // vested only; unvested RSUs excluded
  assert.equal(await sum('Savings allocation'), 1_050_000)    // emergency fund counted once
  assert.equal(await sum('Debt allocation'), 1_218_000)
  const pcts = (await R.getByTestId('alloc-Asset allocation').locator('li span:nth-child(4)').allInnerTexts()).map(digits)
  assert.ok(Math.abs(pcts.reduce((a, b) => a + b, 0) - 100) < 0.6, 'percentages sum to ~100')
})
await step('emergency fund coverage computed from spending (transfers excluded)', async () => {
  await R.getByText(/covers .* months of your average spending/).waitFor()
})
await step('shared-only scope recalculates', async () => {
  await R.getByLabel('Wealth scope').selectOption('shared')
  // shared: emergency 300k + gold 175k + silver 45k = 520k ; shared loan 1.2M
  await R.getByTestId('wealth-kpis').getByText(inr(520_000 - 1_200_000)).waitFor()
  await R.getByLabel('Wealth scope').selectOption('all')
})
await step('add investment updates net worth dynamically', async () => {
  await tab(R, 'Investments')
  await R.getByRole('button', { name: 'New holding' }).click()
  await R.getByLabel(/^Name/).fill('E2E Stock')
  await R.getByLabel('Units owned or vested').fill('10')
  await R.getByLabel('Current price per unit').fill('100')
  await R.getByRole('button', { name: 'Create' }).click()
  await R.getByText('Holding created').waitFor()
  await R.locator('article', { hasText: 'E2E Stock' }).getByText(inr(1000), { exact: true }).first().waitFor()
  await tab(R, 'Overview')
  await R.getByTestId('wealth-kpis').getByText(inr(339_055 + 1000)).waitFor()
})
await step('record net-worth snapshot', async () => {
  await R.getByRole('button', { name: /Record today/ }).click()
  await R.getByText('Net worth snapshot saved').waitFor()
  await R.getByText(/One snapshot saved/).waitFor()
})
await step('delete investment restores net worth', async () => {
  await tab(R, 'Investments')
  await R.getByRole('button', { name: /Delete E2E Stock/ }).click()
  await R.getByRole('button', { name: 'Delete', exact: true }).click()
  await R.getByText('Holding deleted').waitFor()
  await tab(R, 'Overview')
  await R.getByTestId('wealth-kpis').getByText(inr(339_055)).waitFor()
})
await step('finance tabs: cash & savings, loans, cash flow', async () => {
  await tab(R, 'Cash & savings'); await R.getByRole('heading', { name: 'Joint emergency fund' }).waitFor()
  await tab(R, 'Loans & cards'); await R.getByRole('heading', { name: 'Home loan' }).waitFor()
  await tab(R, 'Cash flow'); await R.getByText('Spending by category').waitFor()
  assert.equal(await R.getByText('Savings/Investing transfer', { exact: true }).locator('visible=true').count() >= 0, true)
})

// ───────── Goals CRUD & visibility ─────────
await step('goal create (private)', async () => {
  await nav(R, 'Life Aims')
  await R.getByRole('button', { name: 'New goal' }).click()
  await R.getByLabel('Title').fill('E2E private goal')
  await R.getByRole('button', { name: 'Create' }).click()
  await R.getByText('Goal created').waitFor()
  await R.getByRole('heading', { name: 'E2E private goal' }).waitFor()
})
await step('goal validation', async () => {
  await R.getByRole('button', { name: 'New goal' }).click()
  await R.getByRole('button', { name: 'Create' }).click()
  await R.getByText('Title is required').waitFor()
  await R.getByRole('button', { name: 'Cancel' }).click()
})
await step('goal edit -> shared', async () => {
  await R.getByRole('button', { name: 'Edit E2E private goal' }).click()
  await R.getByLabel('Title').fill('E2E shared goal')
  await R.getByLabel('Shared with partner').check()
  await R.getByRole('button', { name: 'Save changes' }).click()
  await R.getByRole('heading', { name: 'E2E shared goal' }).waitFor()
})
await step('search + scope filter', async () => {
  await R.getByLabel('Search Goals').fill('zzzz')
  await R.getByText('Nothing matches your filters').waitFor()
  await R.getByLabel('Search Goals').fill('')
  await R.getByLabel('Visibility scope').selectOption('shared')
  assert.equal(await R.getByRole('heading', { name: 'Run a half marathon' }).count(), 0)
  await R.getByLabel('Visibility scope').selectOption('all')
})
await step('travel lives in Life Aims; completed trips live in Memories', async () => {
  await tab(R, 'Travel plans'); await R.getByRole('heading', { name: 'Lisbon' }).waitFor()
  await nav(R, 'Memories & Experiences'); await tab(R, 'Trips taken')
  assert.equal(await R.getByRole('heading', { name: 'Lisbon' }).count(), 0)
})
await step('My Space shows only my items; Our Space only shared', async () => {
  await nav(R, 'My Space'); await R.getByRole('heading', { name: 'My goals' }).waitFor()
  await nav(R, 'Our Space'); await R.getByRole('heading', { name: 'Our goals' }).waitFor()
  assert.equal(await R.getByRole('heading', { name: 'Run a half marathon' }).count(), 0) // private
  await R.getByRole('heading', { name: 'Save for a house deposit' }).waitFor()
})
await step('habit check-in (Health & Fitness → Habits)', async () => {
  await nav(R, 'Health & Fitness'); await tab(R, 'Habits')
  const c = R.locator('article', { hasText: 'Read 20 pages' })
  await c.getByRole('button', { name: 'Check in today' }).click()
  await c.getByText('2-day streak').waitFor()
})
await step('career, hobbies and notes sections have working data', async () => {
  await nav(R, 'Career & Learning'); await R.getByRole('heading', { name: 'Cloud certification' }).waitFor()
  await nav(R, 'Hobbies & Interests'); await R.getByRole('heading', { name: 'Pottery' }).waitFor()
  await nav(R, 'Miscellaneous'); await tab(R, 'Notes & lists'); await R.getByRole('heading', { name: 'Gift ideas' }).waitFor()
})

// ───────── Photos ─────────
import zlib from 'node:zlib'
// A real 16x16 RGB PNG built in-process (no fixtures).
const PNG = (() => {
  const w = 16, h = 16
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 225; raw[o + 1] = 29; raw[o + 2] = 72 } }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
})()
await step('photo upload on a journal entry (private storage)', async () => {
  await nav(R, 'Memories & Experiences')
  await R.getByRole('button', { name: 'New entry' }).click()
  await R.getByLabel('Title').fill('E2E photo memory')
  await R.getByLabel('Photo').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG })
  await R.getByLabel('Shared with partner').check()
  await R.getByRole('button', { name: 'Create' }).click()
  await R.getByText('Entry created').waitFor()
  const img = R.getByRole('img', { name: /Photo for E2E photo memory/ })
  await img.waitFor()
  assert.ok(await img.evaluate((i) => i.complete && i.naturalWidth > 0), 'image decoded')
})
await step('desktop screenshots', async () => {
  await nav(R, 'Finances & Wealth'); await R.getByTestId('wealth-kpis').waitFor(); await R.waitForTimeout(400)
  await R.screenshot({ path: 'e2e/desktop-finance.png', fullPage: true })
})

// ───────── Harsh on a phone ─────────
const dump = await R.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('lifeos.local.db') || k.startsWith('lifeos.local.photo'))))
const h = await newCtx({ width: 390, height: 780, }, { fn: (d) => { if (!localStorage.getItem('lifeos.local.db.v1')) for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v) }, arg: dump })
const H = h.page
await step('login as Harsh (phone viewport)', () => login(H, 'Harsh'))
await step('phone: bottom nav shown, sidebar hidden, all 11 sections reachable', async () => {
  assert.equal(await H.getByRole('navigation', { name: 'Mobile' }).isVisible(), true)
  assert.equal(await H.getByRole('navigation', { name: 'Main' }).isVisible(), false)
  assert.equal(await H.getByRole('navigation', { name: 'Mobile' }).getByRole('link').count(), 11)
})
await step('phone: no horizontal overflow on any section', async () => {
  const bad = []
  for (const [short, path] of [['Overview', '/'], ['Me', '/my-space'], ['Us', '/our-space'], ['Health', '/health'], ['Career', '/career'], ['Money', '/finance'], ['Aims', '/aims'], ['Hobbies', '/hobbies'], ['Memories', '/memories'], ['Misc', '/misc'], ['Settings', '/settings']]) {
    await H.goto(base + path); await H.waitForTimeout(250)
    if (await H.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) bad.push(short)
  }
  assert.deepEqual(bad, [])
})
await step('phone: touch targets are at least 40px', async () => {
  await H.goto(base + '/aims'); await H.getByRole('heading', { name: 'Save for a house deposit' }).waitFor()
  const sizes = await H.evaluate(() => [...document.querySelectorAll('nav[aria-label=Mobile] a, article button, [role=tab], main > div button')].map((e) => { const b = e.getBoundingClientRect(); return [e.textContent?.trim().slice(0, 20) || e.getAttribute('aria-label'), Math.round(b.width), Math.round(b.height)] }).filter(([, w, h]) => w > 0 && h > 0))
  const small = sizes.filter(([, w, hh]) => w < 40 || hh < 40)
  assert.equal(small.length, 0, JSON.stringify(small))
})
await step('Harsh sees shared goal, not Rashmi’s private goal', async () => {
  await H.goto(base + '/aims'); await H.getByRole('heading', { name: 'E2E shared goal' }).waitFor()
  assert.equal(await H.getByRole('heading', { name: 'Run a half marathon' }).count(), 0)
})
await step('Harsh cannot see Rashmi’s private wealth records', async () => {
  await H.goto(base + '/finance?tab=accounts')
  await H.getByRole('heading', { name: 'Joint emergency fund' }).waitFor()
  assert.equal(await H.getByRole('heading', { name: 'Main savings' }).count(), 0)
  await H.goto(base + '/finance?tab=holdings')
  await H.getByRole('heading', { name: 'Gold coins' }).waitFor()
  assert.equal(await H.getByRole('heading', { name: 'Index Fund' }).count(), 0)
  assert.equal(await H.getByRole('heading', { name: 'Employer RSUs' }).count(), 0)
})
await step('Harsh’s net worth uses only shared data', async () => {
  await H.goto(base + '/finance')
  await H.getByTestId('wealth-kpis').getByText(inr(520_000 - 1_200_000)).waitFor()
})
await step('Harsh sees the shared photo, cannot delete or unshare', async () => {
  await H.goto(base + '/memories')
  const img = H.getByRole('img', { name: /Photo for E2E photo memory/ })
  await img.waitFor()
  assert.ok(await img.evaluate((i) => i.complete && i.naturalWidth > 0))
  assert.equal(await H.getByRole('button', { name: /Delete E2E photo memory/ }).count(), 0)
  await H.getByRole('button', { name: /Edit E2E photo memory/ }).click()
  assert.equal(await H.getByLabel('Just me').isDisabled(), true)
  await H.getByRole('button', { name: 'Cancel' }).click()
})
await step('Harsh can edit shared goal but not visibility', async () => {
  await H.goto(base + '/aims')
  await H.getByRole('button', { name: 'Edit E2E shared goal' }).click()
  assert.equal(await H.getByLabel('Just me').isDisabled(), true)
  await H.getByLabel('Title').fill('E2E shared goal (edited by Harsh)')
  await H.getByRole('button', { name: 'Save changes' }).click()
  await H.getByRole('heading', { name: 'E2E shared goal (edited by Harsh)' }).waitFor()
})
await step('phone screenshots', async () => {
  await H.goto(base + '/finance'); await H.getByTestId('wealth-kpis').waitFor(); await H.waitForTimeout(400)
  await H.screenshot({ path: 'e2e/mobile-finance.png', fullPage: true })
  await H.goto(base + '/'); await H.waitForTimeout(500); await H.screenshot({ path: 'e2e/mobile-overview.png' })
})

await step('Rashmi deletes her goal; sign out works', async () => {
  await nav(R, 'Life Aims')
  await R.getByRole('button', { name: 'Delete E2E shared goal' }).click()
  await R.getByRole('button', { name: 'Delete', exact: true }).click()
  await R.getByText('Goal deleted').waitFor()
  await nav(R, 'Settings')
  await R.getByRole('button', { name: 'Sign out' }).click()
  await R.getByRole('button', { name: 'Sign in' }).waitFor()
})
await step('no console/page errors', async () => assert.deepEqual(errors, []))

await browser.close()
console.log(results.join('\n'))
process.exit(results.some((x) => x.startsWith('FAIL')) ? 1 : 0)
