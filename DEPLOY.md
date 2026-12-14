# Deploying Life OS (all free tiers)

GitHub Free (private repo) → Vercel Hobby (hosting) → Supabase Free (database, auth, photo storage). No paid add-ons are needed;
do not enter a card anywhere. Hobby is for personal, non-commercial use — which this is.

## 1. GitHub (private repository)
```bash
git remote add origin https://github.com/rashmisingh261/personal-app.git   # already done if you used the assistant's push
git push -u origin main
```
Then on GitHub → repo → Settings → General → Danger Zone → **Change visibility → Private** (verify the lock icon).
If asked for a password, use a Personal Access Token (Settings → Developer settings → Tokens, scope `repo`) or `gh auth login`.

## 2. Supabase (free project)
1. supabase.com → New project (Free plan). Save the database password somewhere safe.
2. **SQL editor** → run each file in order, one at a time: `supabase/migrations/0001_init.sql`, `0002_allowlist.sql`, `0003_photos.sql`, `0004_wealth_and_sections.sql`, `0005_grants.sql`.
3. **Authorize the two people** (SQL editor):
   ```sql
   insert into public.allowed_emails (email) values ('rashmisingh261@outlook.com'), ('shukla18harsh@gmail.com');
   ```
   Use lowercase. Nobody else can create an account, even if they find the site.
4. Authentication → Sign In / Providers → Email: enabled. Either keep "Confirm email" on (users click the emailed link) or turn it off for simplicity.
   Optionally also turn **off** "Allow new users to sign up" *after* both accounts exist.
5. Authentication → URL Configuration: Site URL = your Vercel URL (step 3); add `http://localhost:5173` as an extra redirect URL.
6. Project Settings → API: copy **Project URL** and the **anon public** key. (Never use `service_role` in the app.)
7. Storage → you should see a private bucket **photos** (created by migration 0003). Free plan: 1 GB storage, 5 MB per file (enforced).

## 3. Vercel (Hobby)
1. vercel.com → sign in **with GitHub** → Add New → Project → import `personal-app`. Framework preset: Vite (auto-detected).
2. Environment Variables (Production + Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
3. Deploy. Every push to `main` now redeploys automatically; pull requests get preview URLs.
4. Use the generated `https://<project>.vercel.app` URL (HTTPS, permanent). A custom domain is optional and costs money — skip it.

## 4. First use
1. Rashmi opens the site → Create account (same email as in the allowlist) → *Start a new household*.
2. Settings → copy the **invite code** and send it to Harsh.
3. Harsh opens the site → Create account → *Join your partner's household* → paste the code.

## 5. Install on phones
* **iPhone (Safari only):** open the URL → Share → **Add to Home Screen** → Add.
* **Android (Chrome):** open the URL → ⋮ → **Install app** (or "Add to Home screen").
* Laptop (Chrome/Edge): install icon in the address bar.

## 6. Verify against the real project (please do this once)
Automated tests cover the SQL in a local Postgres; run this checklist on your live site:
1. Both of you can sign in; data persists after sign-out/in and appears on your other device after a refresh.
2. Rashmi creates a *private* goal → Harsh must not see it. Share it → Harsh sees it; Harsh can edit but not delete or unshare.
3. Add a private account/holding → Harsh's Finances page must not show it.
4. Add a journal entry with a photo, shared → Harsh sees the photo; private → he doesn't.
5. Try signing up with a third email → must be rejected ("not authorized").

## Free-tier notes
* Supabase Free pauses a project after ~1 week of inactivity; opening the dashboard (or the app) and clicking *Restore* resumes it. Data is kept.
* The Supabase Free plan has no managed backups; export your data occasionally (Table editor → Export CSV).
* Vercel Hobby limits are far above what two people will use.

## Month-wise finance tracking (migration 0006)

Loans, credit cards and savings goals are tracked month by month. After pulling this version, run
`supabase/migrations/0006_finance_tracking.sql` once in the Supabase SQL editor (same way as 0001–0005), then reload the app.
Until it is run the rest of the app works and the new tabs show a short setup notice.

- **Loans**: enter amount, rate, tenure, EMI, first EMI date and due day. Interest/principal for each EMI is calculated from the rate.
- **Credit cards**: enter the statement day and payment due day. Monthly statements are generated automatically; pay each bill in full or in part.
- **Savings goals**: log contributions, withdrawals and interest; balances are always calculated from the entries.
- **Monthly**: income, spending, loan repayments, card bills, savings and liabilities for any month, with comparisons.
- To avoid double counting, once you add a loan/card in the new tabs, delete the old copy under "Other debts".
