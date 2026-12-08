# TODO

Ideas not built yet, roughly in order of value. See [ARCHITECTURE.md](ARCHITECTURE.md)
for how things fit together.

## Next up

- **Quick add from the home screen.** Open straight into the add form (e.g. `/?add`
  from the PWA shortcut), amount focused, last-used categories first.
- **Budgets in the app.** Set a monthly limit per group in Settings, saved to a
  `Категории` tab (`group | name | type | monthly_budget`). Warnings already work as soon
  as budgets exist; today they can only be typed into the sheet.
- **Push notifications** for the same reminders the Apps Script emails send (repeating
  payments, close the month). Apps Script can't sign Web Push messages, so: the app
  subscribes (Angular service worker) and saves the subscription in an `Известия` tab;
  Apps Script decides what to send and calls a small Vercel function (`/api/push`, shared
  secret, VAPID keys in env vars) that delivers it. iPhone: only from the Home Screen app.

## Sign-in lasts 1 hour

Google's browser sign-in hands out 1-hour access tokens and no refresh token. That's
fixed by Google, not a setting. Two options:

1. **Quiet renew (small).** When the token runs out, ask Google for a new one on the
   next tap (`prompt: ''`): a popup flashes and closes, no consent screen, no sign-out.
2. **Stay signed in for weeks (bigger).** A small Vercel function does the OAuth
   code flow, keeps the refresh token in an encrypted cookie and hands the app fresh
   access tokens. Needs a client secret in Vercel env vars, and the Google app moved
   from Testing to Production (in Testing, refresh tokens expire after 7 days).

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
