# TODO

Ideas not built yet, roughly in order of value. See [ARCHITECTURE.md](ARCHITECTURE.md)
for how things fit together.

## Next up

- **Last-used categories first** in the add form, so everyday entries are one tap.
- **Budgets in the app.** Set a monthly limit per group in Settings, saved to a
  `Категории` tab (`group | name | type | monthly_budget`). Warnings already work as soon
  as budgets exist; today they can only be typed into the sheet.
- **Smarter push notifications.** Today they fire on fixed days without checking the
  sheet ("pay the rent if you haven't yet"). Skipping paid ones would need the server to
  read the sheet (a service account) or Apps Script to trigger the sends.

## Sign-in for weeks

The app renews Google's 1-hour token on the next tap (a popup flashes). To never see
even that: a small Vercel function does the OAuth code flow, keeps the refresh token in
an encrypted cookie and hands the app fresh access tokens. Needs a client secret in
Vercel env vars, and the Google app moved from Testing to Production (in Testing,
refresh tokens expire after 7 days).

## Later

- **Bank statement import.** Upload the bank's CSV, get a suggested category per line
  (from past entries), confirm in bulk, write into `Общи`. Depends on the bank's export.
- **Natural-language questions** ("where did our money go in October?") via an LLM.
- **Edit renamed rows.** The close-month preview matches a renamed `Общи` row to the
  year-tab row in the same position (e.g. `Общи/Бебе` → `Техника/Образование` in
  `2026`). If that's wrong, rename the year-tab row or add a rename in
  `core/data/grid/grid-layout.ts`.
- **Move off Sheets** (Supabase or Postgres + .NET) if it ever outgrows the
  spreadsheet: one new `LedgerRepository`, see ARCHITECTURE.md.
