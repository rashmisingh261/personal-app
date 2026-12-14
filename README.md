# Life OS — Rashmi & Harsh

A private life dashboard for two people. Every record is **private** (only its owner) or **shared** (both partners).
Installable on phones as a PWA, works on laptops and tablets.

| Section | What's inside |
|---|---|
| **Overview** | Net worth, goals, tasks, streaks, mood, spending, shared activity |
| **My Space** | Everything you own: goals, habits, tasks, notes |
| **Our Space** | The shared couple workspace (only items marked *Shared with partner*) |
| **Health & Fitness** | Workout / sleep / weight / water / steps logs, habits & streaks |
| **Career & Learning** | Skills, courses, certifications, roles, career/learning goals |
| **Finances & Wealth** | Net worth & history, asset / investment / savings / debt allocation, stocks, mutual funds, ESOP/RSU, gold & silver, savings, FDs, emergency fund, loans & cards, cash flow |
| **Life Aims** | Long-term goals and travel plans / bucket list |
| **Hobbies & Interests** | Hobbies with hours spent |
| **Memories & Experiences** | Journal with private photos, trips taken |
| **Miscellaneous** | Tasks & chores, notes & lists |
| **Settings** | Account, household/invite code, theme, display currency |

**Stack:** Vite · React · TypeScript · Tailwind v4 · Recharts · Supabase (Postgres + Auth + Storage + RLS). Hosted free on Vercel Hobby.

## Run locally

```bash
npm install
npm run dev           # http://localhost:5173
```
With no Supabase variables, **development mode only** uses browser storage with two demo users (Rashmi / Harsh) and a
"Load sample data" button in Settings. **Production builds never do this** — without credentials they show a setup error screen.

## How the wealth numbers work (no double counting)

* **Cash & savings** (`accounts`): savings, current, fixed deposits, emergency fund, cash — each pot of money recorded once.
* **Investments** (`holdings`): stocks, mutual funds, ESOP/RSU, gold, silver, other. Value = units × (price − strike). Prices are
  **typed in by you** — the app never fetches or invents market prices. Unvested equity is tracked but **excluded** from net worth.
* **Loans & cards** (`liabilities`): outstanding balance and EMI.
* **Net worth = accounts + vested holdings − liabilities.** Cash-flow transactions never change net worth; update balances yourself.
  Transfers into savings/investments use the category *Savings/Investing transfer* and are excluded from spending and savings-rate.
* **History:** "Record today's net worth" stores a snapshot computed from the records at that moment. Nothing is back-filled.
* A joint account should be recorded **once** (shared). If both partners record it separately, "Everything I can see" counts it twice.
* Currency is a display preference (Settings); amounts are never converted.

## Security model

* Row Level Security on every table; the `anon` role has no access. Reads: own rows + `shared` rows in your household.
  Writes: own rows or shared household rows. Deletes and visibility changes: owner only.
* A trigger sets `owner_id`/`household_id` from the session (cannot be spoofed) and makes them immutable.
* **Only two authorized users:** `allowed_emails` allowlist enforced by a trigger on `auth.users`, plus a 2-member household cap.
* Photos live in a **private** bucket under `<your user id>/…`; a partner can read a photo only while a *shared* record references it.
* Only the public `anon` key is used in the browser. Never put the `service_role` key in any `VITE_` variable.
* The service worker caches only static assets — never API or user data.

## Tests

| Command | What it covers |
|---|---|
| `npm run typecheck` · `npm run lint` | static checks |
| `npm test` | unit tests **and** the real SQL migrations run in an in-process Postgres (PGlite): RLS, allowlist, households, photos, wealth tables |
| `npm run e2e` | Playwright browser test against `npm run dev` (needs `npx playwright install chromium` once) |
| `npm run e2e:prod` | production build checks: setup-error screen, manifest, service worker, offline page (needs `npm run build && npx vite preview --port 4173`) |

> The PGlite suite proves the SQL logic. It is **not** a substitute for testing against a real Supabase project (see DEPLOY.md, step 6).

See **[DEPLOY.md](DEPLOY.md)** for connecting GitHub, Supabase and Vercel (all free tiers).
