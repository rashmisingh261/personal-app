// End-to-end test of the month-wise finance tracking UI against a running DEV server (local mode).
// Usage: node e2e/finance.mjs [baseUrl]
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const base = process.argv[2] ?? 'http://localhost:5173'
const browser = await chromium.launch()
const errors = []
let failed = 0
const step = async (name, fn) => { try { await fn(); console.log(`PASS ${name}`) } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' | ')}`) } }
const inr = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 }).format(n)
const iso = (d) => d.toISOString().slice(0, 10)
const today = new Date(); const T = (y, m, d) => iso(new Date(Date.UTC(today.getUTCFullYear() + y, today.getUTCMonth() + m, d)))

async function session(viewport, storageState) {
  const ctx = await browser.newContext({ viewport, storageState }); ctx.setDefaultTimeout(6000)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(base)
  if (!storageState) await page.getByRole('button', { name: 'Continue as Rashmi' }).click()
  await page.getByRole('heading', { name: /Hello, Rashmi/ }).waitFor()
  await page.goto(`${base}/finance?tab=loans`)
  return page
}
const P = await session({ width: 1280, height: 900 })
const tab = (name) => P.getByRole('tab', { name, exact: true }).click()
const save = () => P.getByRole('dialog').getByRole('button', { name: /^Save/ }).click()
const kpi = (id) => P.getByTestId(id).innerText()

// ───────── Loans ─────────
const disb = T(0, -3, 1), start = T(0, -2, 5)
await step('add a loan (asks disbursement, EMI start, due day, rate, tenure)', async () => {
  await P.getByRole('button', { name: 'Add your first loan' }).click()
  await P.getByLabel(/^Loan name/).fill('Car loan')
  await P.getByLabel(/^Lender/).fill('HDFC')
  await P.getByLabel(/^Original loan amount/).fill('1200000')
  await P.getByLabel(/^Loan disbursement date/).fill(disb)
  await P.getByLabel(/^Interest rate/).fill('9')
  await P.getByLabel(/^Loan tenure/).fill('60')
  await P.getByLabel(/^Monthly EMI/).fill('24909.24')
  await P.getByLabel(/^EMI start date/).fill(start)
  assert.equal(await P.getByLabel(/^EMI due day/).inputValue(), '5')           // synced from the start date
  assert.equal(await P.getByLabel(/^Current outstanding principal/).inputValue(), '1200000')
  assert.equal(await P.getByLabel(/^Outstanding principal as of/).inputValue(), disb)
  await save()
  await P.getByRole('button', { name: 'Open Car loan' }).waitFor()
})
await step('loan with unpaid EMIs shows overdue', async () => {
  await P.getByRole('button', { name: 'Open Car loan' }).click()
  await P.getByText(/EMIs? (is|are) overdue/).waitFor()
})
await step('mark EMI #1 paid → principal split uses the real rate', async () => {
  await P.getByRole('button', { name: 'Mark EMI 1 paid' }).click()
  await P.getByText(/marked paid/).waitFor()
  const k = await kpi('loan-kpis')
  assert.ok(k.includes(inr(1200000 - 15909.24)), `outstanding principal ${inr(1200000 - 15909.24)} not in ${k}`)
  const row = await P.getByTestId('emi-schedule').locator('tbody tr').first().innerText()
  assert.ok(row.includes(inr(9000)), `interest 9,000 expected in row: ${row}`)
  assert.ok(/Paid/.test(row))
})
await step('cannot pay the same EMI twice', async () => {
  assert.equal(await P.getByRole('button', { name: 'Mark EMI 1 paid' }).count(), 0)
})
await step('partial payment on EMI #2 → Partially paid', async () => {
  await P.getByRole('button', { name: 'Part-pay EMI 2' }).click()
  await P.getByLabel(/^Amount paid/).fill('10000')
  await save()
  await P.getByText('Partially paid').first().waitFor()
})
await step('overpaying an EMI is rejected', async () => {
  await P.getByRole('button', { name: 'Part-pay EMI 2' }).click()
  await P.getByLabel(/^Amount paid/).fill('99999')
  await save()
  await P.getByText(/only has/).waitFor()
  await P.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
})
await step('prepayment reduces principal', async () => {
  const before = await kpi('loan-kpis')
  await P.getByRole('button', { name: 'Prepay principal' }).click()
  await P.getByLabel(/^Extra principal repaid/).fill('50000')
  await save()
  await P.getByText('Prepayment (extra principal)').waitFor()
  assert.notEqual(await kpi('loan-kpis'), before)
})
await step('deleting a payment recalculates', async () => {
  const before = await P.getByTestId('payment-history').locator('li').count()
  await P.getByRole('button', { name: 'Delete payment' }).first().click()
  await P.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await P.waitForFunction((n) => document.querySelectorAll('[data-testid=payment-history] li').length === n - 1, before)
})

await step('loan Edit button opens the form and saves', async () => {
  await P.getByRole('button', { name: 'Edit loan' }).click()
  await P.getByLabel(/^Lender/).fill('SBI')
  await save()
  await P.getByText('SBI', { exact: false }).first().waitFor()
})

// ───────── Credit cards ─────────
await step('add a card (asks statement day and due day)', async () => {
  await P.goto(`${base}/finance?tab=cards`)
  await P.getByRole('button', { name: 'Add your first card' }).click()
  await P.getByLabel(/^Card name/).fill('HDFC Regalia')
  await P.getByLabel(/^Bank/).fill('HDFC')
  await P.getByLabel(/^Credit limit/).fill('100000')
  await P.getByLabel(/^Billing cycle/).fill('10')
  await P.getByLabel(/^Payment due day/).fill('28')
  await P.getByLabel(/^Already billed and unpaid/).fill('3000')
  await save()
  await P.getByRole('button', { name: 'Open HDFC Regalia' }).waitFor()
})
await step('purchase goes to unbilled; earlier dues is a separate bill', async () => {
  await P.getByRole('button', { name: 'Open HDFC Regalia' }).click()
  await P.getByRole('button', { name: 'Add transaction' }).click()
  await P.getByLabel(/^Amount/).fill('5000')
  await P.getByLabel(/^Description/).fill('Groceries')
  await save()
  await P.getByTestId('card-txns').first().waitFor()
  const k = await kpi('card-kpis')
  assert.ok(k.includes(inr(8000)), `outstanding 8,000 in ${k}`)
  assert.ok(k.includes('billed ₹3,000') && k.includes('unbilled ₹5,000'), k)
})
await step('pay the earlier dues in full → outstanding drops, not an expense', async () => {
  await P.getByRole('button', { name: /Pay Earlier dues.* in full/ }).click()
  assert.equal(await P.getByLabel(/^Amount paid/).inputValue(), '3000')
  await save()
  await P.getByTestId('card-payments').locator('li').first().waitFor()
  const k = await kpi('card-kpis')
  assert.ok(k.includes(inr(5000)) && k.includes('billed ₹0'), k)
})
await step('cannot overpay a bill', async () => {
  await P.getByRole('button', { name: 'Add transaction' }).click()
  await P.getByLabel(/^Amount/).fill('100')
  await P.getByLabel(/^Date/).fill(T(0, -2, 1))                    // old purchase → already-generated statement
  await save()
  await P.getByRole('button', { name: /Pay .* in full/ }).first().waitFor()
  await P.getByRole('button', { name: /Part-pay/ }).first().click()
  await P.getByLabel(/^Amount paid/).fill('999999')
  await save()
  await P.getByText(/only has/).waitFor()
  await P.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
})

// ───────── Savings goals ─────────
await step('create emergency fund and log a contribution', async () => {
  await P.goto(`${base}/finance?tab=savings`)
  await P.getByRole('button', { name: 'Create emergency fund' }).click()
  await P.getByLabel(/^Target amount/).fill('100000')
  await P.getByLabel(/^Initial balance/).fill('10000')
  await save()
  await P.getByRole('button', { name: 'Open Emergency Fund' }).click()
  await P.getByRole('button', { name: 'Add entry' }).click()
  await P.getByLabel(/^Amount/).fill('5000')
  await save()
  await P.getByTestId('goal-entries').locator('li').first().waitFor()
  const k = await kpi('goal-kpis')
  assert.ok(k.includes(inr(15000)) && k.includes('15.0% complete'), k)
})
await step('withdrawal above balance is rejected', async () => {
  await P.getByRole('button', { name: 'Add entry' }).click()
  await P.getByLabel(/^Type/).selectOption('withdrawal')
  await P.getByLabel(/^Amount/).fill('999999')
  await save()
  await P.getByText(/can’t withdraw more/).waitFor()
  await P.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
})

// ───────── Monthly + overview ─────────
await step('monthly view reflects loans, cards and savings', async () => {
  await P.goto(`${base}/finance?tab=monthly`)
  const k = await kpi('monthly-kpis')
  assert.ok(/loan repayments/i.test(k), k)
  assert.ok(/saved & invested\s*\n*\s*₹5,000/i.test(k), `savings: ${k.replace(/\n+/g, " ")}`)
  await P.getByTestId('monthly-compare').waitFor()
  await P.getByTestId('year-totals').waitFor()
})
await step('month switcher works', async () => {
  await P.getByRole('button', { name: 'Previous month' }).click()
  await P.getByTestId('monthly-liabilities').waitFor()
})
await step('overview net worth counts tracked loan, card and goal', async () => {
  await P.goto(`${base}/finance`)
  const t = await P.getByTestId('wealth-kpis').innerText()
  assert.ok(/net worth\s*\n*\s*-₹11,/i.test(t), `loan debt should push net worth negative: ${t}`)
  assert.ok(t.includes('₹15,000') || /liabilities/i.test(t), t)
})
await step('data persists after reload', async () => {
  await P.goto(`${base}/finance?tab=loans`); await P.getByRole('button', { name: 'Open Car loan' }).waitFor()
})

await step('loan Delete button removes the loan (and its payments)', async () => {
  await P.goto(`${base}/finance?tab=loans`)
  await P.getByRole('button', { name: 'Open Car loan' }).click()
  await P.getByRole('button', { name: 'Delete loan' }).click()
  await P.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await P.getByRole('button', { name: 'Add loan' }).waitFor()
  assert.equal(await P.getByRole('button', { name: 'Open Car loan' }).count(), 0)
})

// ───────── Mobile ─────────
const M = await session({ width: 390, height: 800 }, await P.context().storageState())
for (const t of ['loans', 'cards', 'savings', 'monthly']) {
  await step(`mobile: ${t} has no horizontal page overflow`, async () => {
    await M.goto(`${base}/finance?tab=${t}`)
    await M.waitForTimeout(500)
    const over = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(over <= 1, `page overflows by ${over}px`)
  })
}
if (process.env.SHOTS) {
  const { mkdirSync } = await import('node:fs'); mkdirSync(process.env.SHOTS, { recursive: true })
  for (const [name, pg] of [['desktop', P], ['mobile', M]]) {
        await pg.goto(`${base}/finance?tab=cards`); await pg.getByRole('button', { name: 'Open HDFC Regalia' }).click(); await pg.waitForTimeout(500)
    await pg.screenshot({ path: `${process.env.SHOTS}/${name}-card.png`, fullPage: true })
    await pg.goto(`${base}/finance?tab=monthly`); await pg.waitForTimeout(700)
    await pg.screenshot({ path: `${process.env.SHOTS}/${name}-monthly.png`, fullPage: true })
  }
}
await step('no console errors', async () => { assert.deepEqual(errors, []) })
await browser.close()
console.log(failed ? `\n${failed} step(s) FAILED` : '\nall finance steps passed')
process.exit(failed ? 1 : 0)
