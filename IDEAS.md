# Ideas

Ideas not built yet, roughly in order of value. See [ARCHITECTURE.md](ARCHITECTURE.md)
for how things fit together.

## Next up

- **Start the new month before closing the old one.** Until December is closed, January
  expenses can't be entered. Hold them on the device and add them after closing.
- **Show the last known data right away**, then refresh: faster start, readable offline.
- **Smarter push notifications.** Today they fire on fixed days without checking the
  sheet ("pay the rent if you haven't yet"). Skipping paid ones would need the server to
  read the sheet (a service account) or Apps Script to trigger the sends.

## Subscriptions

The page works from the `Абонаменти` row and the `Повтарящи` tab. These need new columns
in `Повтарящи`; `Общи` stays as it is.

- **Yearly billing** with a renewal date and a reminder before it charges. Today every
  subscription counts as monthly.
- **Trial end dates**, and cancelled subscriptions kept as history.
- **Who uses it**: one of us or both.
- **Price changes**: a payment is matched by exact amount, so a new price shows as unpaid.
  Offer to update the price instead.

## Business expenses

The page works from the `Big biznis` row (called `Бизнес` in the `2025` tab; the app
treats them as one).

- **Household totals without business**, so it doesn't skew the average, the savings rate
  and the warnings.
- **What each expense was for** (hosting, domain, ads…) and **business income**, to see
  profit. The grid has no place for notes, so this needs its own tab.

## Sign-in for weeks

The app renews Google's 1-hour token on the next tap (a popup flashes). To never see
even that: a small Vercel function does the OAuth code flow, keeps the refresh token in
an encrypted cookie and hands the app fresh access tokens. Needs a client secret in
Vercel env vars, and the Google app moved from Testing to Production (in Testing,
refresh tokens expire after 7 days).

## Later

- **Upgrade `@vercel/blob` to 3.x** (clears the `npm audit` warnings), then retest push.
- **Bank statement import.** Upload the bank's CSV, get a suggested category per line
  (from past entries), confirm in bulk, write into `Общи`. Depends on the bank's export.
- **Natural-language questions** ("where did our money go in October?") via an LLM.
- **Edit renamed rows.** The close-month preview matches a renamed `Общи` row to the
  year-tab row in the same position (e.g. `Общи/Бебе` → `Техника/Образование` in
  `2026`). If that's wrong, rename the year-tab row or add a rename in
  `core/data/grid/grid-layout.ts`.
- **Move off Sheets** (Supabase or Postgres + .NET) if it ever outgrows the
  spreadsheet: one new `LedgerRepository`, see ARCHITECTURE.md.
