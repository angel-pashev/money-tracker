# Money Tracker: idea & architecture

## The idea

We track household money (salaries, expenses, the flow in between) in a Google Sheet.
Adding rows there is tedious, especially on a phone, and the sheet gives no real
analytics. This app is a fast front door to that same sheet:

- **Quick entry** on phone and desktop (installable PWA, one tap to add).
- **Analytics**: monthly cash flow, spending by category, savings rate, trends.
- **Warnings & suggestions**: over-budget, "on pace to exceed", unusual months,
  unusually large expenses, good/bad savings months.
- **Automation**: budget alert emails, a weekly summary email, automatic backups.

**The spreadsheet stays.** It's the database, it's the backup, and we can still open it,
fix typos, or build a pivot table whenever we want.

## Key decisions

| Decision                                  | Why                                                                                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Google Sheet as the database**          | No extra database to run or pay for. Built-in version history. Two people add a few hundred rows a month, far below Sheets API limits.                                 |
| **Angular SPA, no backend**               | Each person signs in with Google in the browser; the app calls the Sheets API with _their own_ token. No server and no secrets in the frontend.                        |
| **Spartan UI (brain + helm) on Tailwind** | shadcn-style components we own (copied into `libs/ui`); same stack as our other project. Charts use Spartan's chart helm (TanStack Charts) with the same theme tokens. |
| **Vercel hosting**                        | Static build, free tier, preview deploys. Revisit only if we ever monetize.                                                                                            |
| **Apps Script for scheduled jobs**        | Runs inside the sheet on Google's timers and sends from the owner's Gmail: reminders, weekly email, backups. Still no server.                                          |
| **Storage behind one interface**          | `LedgerRepository` is the only seam. Moving to Supabase or Postgres + .NET later = one new class + one provider change.                                                |

## Security model

- **No API key** for data. Users sign in with Google (OAuth token model, scope
  `spreadsheets`) and every request carries that user's own access token.
- **Google enforces access**: only accounts the sheet is shared with (edit access) can
  read or write. Anyone else who opens the app gets `403` and sees nothing.
- While the Google Cloud OAuth app is in **Testing** mode, only listed test users can
  sign in at all.
- `allowedEmails` in the config adds a friendly "not allowed" message. It's a UX
  guard, not a security boundary.
- The OAuth Client ID and spreadsheet ID are public by design.
- Notes and categories that start with `= + - @` are stored as text (prefixed `'`), so
  nobody can inject a formula through the app.

## Sheet layouts

`sheetLayout` in the environment picks one of two layouts. Both sit behind
`LedgerRepository`, so the rest of the app doesn't know which one is used.

### `grid` (default): the original workflow

We keep typing into the `Общи` tab exactly as before, and the app types into it too
(`GridLedgerRepository`, pure logic in `core/data/grid/grid-layout.ts`):

- **Current month** = the month after the last one filled in a year tab (`2026`, …).
  Every amount in the `Общи` day grid is one transaction: `=4.15+3.3` is two.
- **Adding** 12.50 for _Супермаркет_ on the 3rd writes into that row and day, as a person
  would: empty → `12.5`, `6.37` → `=6.37+12.5`. Salaries go into the `Заплати` row of the
  year tab for the current month.
- **Editing/deleting** rewrites only that one amount inside the cell. The app re-reads
  the cell first and refuses if it changed since loading, then reloads (ids are cell
  positions, so they shift).
- **Closed months** come from the year tabs as monthly totals per category (BGN before
  2026 converted to EUR), plus salaries/bonuses from the history rows at the bottom of
  `Общи`. They're read-only in the app.
- **Closing a month** (Settings → Месец, or the dashboard reminder): a preview of each
  category's total, then one all-or-nothing write that fills the month's column in the
  year tab (matching rows by name, else by position for renamed rows), continues the
  summary-row formulas and clears the `Общи` days. It re-reads the sheet first and
  refuses if anything changed since the preview. Closing December first creates
  next year's tab as a copy of this year's without amounts, in one request, so a dropped
  connection can't leave a half-made year (`core/data/grid/month-closing.ts`).
  Until a month is closed, the app only accepts dates in that month.
- **Repeating payments** live in a small `Повтарящи` tab
  (`id | name | type | group | category | amount | day`), created by the app on first
  save. A payment counts as done for the month when there's an entry in the same
  category with the same amount.
- No place for _person_ or _note_, so the form hides them. Budgets are monthly
  limits per group, set in Settings → Бюджети and kept in a `Категории` tab
  (`group | name | type | monthly_budget`, `core/data/grid/budgets.ts`).
- Changing a category row in `Общи` means updating the renames in `grid-layout.ts`
  only if old year tabs use a different name.

- **No closed month yet** (a new spreadsheet): a `Първи месец` row under the block (month
  as `YYYY-MM` in column B) says which month `Общи` holds. Ignored once a month is closed.

**Entries that fail to save** stay on the device (`UnsavedEntries`, localStorage
`mt.unsaved`) with a "try again" banner. The entry is stored before the write starts, along
with the cell and value about to be written, so a retry notices a write that did arrive and
doesn't add it twice. Writes run one at a time. A month can't be closed while any are waiting.

**Which spreadsheet**: `spreadsheetId` from the environment, unless this device connected
another one (`SheetConnection`, localStorage `mt.sheet-id`). `/connect` checks a pasted link
with `layoutProblems` (read only) or creates an empty spreadsheet in the user's Drive
(`blankWorkbook`), then reloads the page so nothing of the old sheet stays in memory. The
shell opens it when Google refuses the account (`NoAccessError`).

### `list`: one row per transaction

**`Транзакции` tab**: one row per transaction, header row required.
Columns are found **by header name**, so order doesn't matter and extra columns are ignored.

| id   | date       | type             | amount                  | group              | category    | person | note | created_at    | created_by |
| ---- | ---------- | ---------------- | ----------------------- | ------------------ | ----------- | ------ | ---- | ------------- | ---------- |
| uuid | 2026-03-14 | expense / income | 42.50 (always positive) | Необходими разходи | Супермаркет | Общи   | Лидл | ISO timestamp | email      |

Categories have two levels, like the original sheet: `group` (e.g. _Сметки_) and
`category` (e.g. _Ток_). Groups without sub-categories repeat the group name in both columns.
Income uses the group _Приходи_ (_Заплати_, _Бонуси_).

**`Категории` tab**: `group | name | type | monthly_budget`. The add form offers these
categories. Budgets are summed per group, and warnings work per group.

**View tabs** (formulas only, never edited by the app):

- `Месец`: the familiar day-by-day grid for the month in `B1`, built with `SUMIFS`
  over `Транзакции`.
- `Година`: totals per group per month for the year in `B1`.

Rules that keep it robust:

- Rows are matched by **`id`**, never by row number: the app re-reads the id column
  right before an update or delete, so sorting or editing the sheet by hand in between
  is safe.
- Rows without an `id` or a valid date are ignored (totals, notes).
- Dates are read as serial numbers or text (ISO or day-first); amounts tolerate
  `1.234,56`, `1,234.56` and currency symbols.

#### Migrating to the list layout

The old layout (day grid on `Общи`, monthly year tabs in BGN, then EUR from 2026) was
converted once by [tools/import_old_sheet.py](tools/import_old_sheet.py):

- History before the current month is imported as **one row per category per month**
  (dated the 1st, note _Месечна сума (импорт)_, `created_by = import`). BGN is converted
  to EUR at the fixed rate 1.95583.
- The current month's grid is imported as individual transactions (`=4.15+3.3`
  becomes two rows).
- Income comes from the monthly history (salaries, bonuses) and the 2026 _Заплати_ row.
- Known gaps: Jan/Feb 2026 salaries aren't in the sheet; Oct 2022 has only a total
  (imported as _Други › Неразпределени_). The side tabs (Бонуси, Апартамент, Кола, …)
  are left as they are.
- The "unusually large expense" insight ignores imported monthly totals.

The spreadsheet copy and the generated import file live in `private/`, which is gitignored.

## Code structure

```
src/app/
  core/                      app-wide, no UI
    config/                  APP_CONFIG token (from src/environments), demo-mode switch
    auth/                    Google sign-in (GIS token client), guards
    models/                  Transaction, Category (group › name), LedgerData
    data/
      ledger.repository.ts   ← the storage seam (abstract class used as DI token)
      sheets/                Google Sheets implementation + pure row mapping
      demo/                  localStorage implementation with sample data
      grid/                  the Общи grid + year tabs layout, closing a month
    state/ledger.store.ts    signal store: data, status, optimistic writes + rollback
    analytics/               pure functions: totals, group spend, insights, year views (unit tested)
    recurring/               repeating payments: due/added logic + store (Повтарящи tab)
    theme/                   light/dark/system theme
  shared/
    components/              stat-card, month-switcher, transaction-list, ledger-state
    pipes/                   money (currency/locale from config)
    utils/                   dates, CSV export, grouped category options
  layout/shell/              header, bottom nav (mobile), floating add button, add/edit sheet host
  features/                  one folder per route, each lazy-loaded
    auth/                    login page
    dashboard/               page + cashflow chart, category breakdown, insights list
    transactions/            page, add/edit sheet, TransactionEditor (opens the sheet from anywhere)
    year/                    year review vs last year, savings over time
    recurring/               manage repeating payments
    business/                the business row (Big biznis / Бизнес)
    subscriptions/           the Абонаменти row + its named repeating payments
    close-month/             preview + confirm closing the month
    settings/                reload, export CSV, theme, sign out
libs/ui/                     Spartan helm components (generated, ours to edit)
apps-script/Code.gs          scheduled jobs that run inside the sheet
api/push.mjs                 register / remove a phone for push, send a test (Vercel)
api/push-cron.mjs            daily: send the reminders due today (Vercel cron)
tools/import_old_sheet.py    one-off converter from the old sheet layout
```

Conventions:

- Standalone components, `OnPush`, signals everywhere (`signal`, `computed`,
  `linkedSignal`, `input`, `model`). Forms use Angular **Signal Forms**.
- Templates live in separate `.html` files (generated Spartan files excepted).
- Every route is lazy-loaded; the shell is lazy too, so the login page stays small.
- Reusable components only where they're reused. No speculative abstractions.
- Business logic lives in pure functions (`core/analytics`, `sheet-mapping`) with unit
  tests; components stay thin.

## Data flow

```
UI (components) ──► LedgerStore (signals) ──► LedgerRepository
                        ▲   optimistic update      ├─ SheetsLedgerRepository → Sheets API (user's token)
                        └── rollback + toast       └─ DemoLedgerRepository  → localStorage
```

- On login, the shell loads everything once (`batchGet` of both tabs). Analytics are
  `computed` signals over that in-memory data, so they're instant.
- Writes update the UI first, then persist; on failure they roll back and show a toast.
- Google tokens last ~1h. When one runs out the user stays signed in: the next tap asks
  Google for a new one (`prompt: ''`, the popup only flashes). Browsers allow that popup
  only right after a tap, so on opening the app with an old token the shell shows a
  "Продължи" bar instead. A `401` mid-session gets a new token and retries once.
- Links that open the add form: `?add` (Home Screen shortcut) and `?pay=<id>` (a reminder
  notification, filled in from that repeating payment), see `layout/shell/quick-add-links.ts`.

## Push notifications

```
app (Settings → Известия) ── push address + reminders ──► /api/push ──► Vercel Blob (one file per phone)
Vercel cron, daily ──► /api/push-cron ──► Google / Apple push service ──► phone ──► service worker shows it
```

- The browser gets the push address from Google/Apple (`SwPush.requestSubscription`);
  the app sends it with the reminder list to `/api/push`, and again whenever either
  changes (checked each time the app opens).
- `/api/push` only accepts Google tokens issued to this app (checked with Google), whichever
  spreadsheet is connected. In Testing, only the project's test users can get one;
  `/api/push-cron` only Vercel's `CRON_SECRET`.
- No checks against the sheet: reminders fire on their days. The Apps Script emails are
  the ones that check whether a payment was entered.
- Angular's service worker shows the notification and opens the app on tap
  (`notification.data.onActionClick`), so there's no custom worker code.

## Backups

1. **Google Sheets version history**: automatic, restores any point in time.
2. **Weekly copy** of the whole file into a Drive folder (`backupSpreadsheet`, keeps 4).
3. **Export CSV** from Settings: opens in Excel.

## Migrating off Sheets later

When we outgrow Sheets (multi-household, bank sync, heavy history):

1. Create the tables (`transactions`, `categories`) with the same fields.
2. One-off script: read the sheet and insert the rows (ids and timestamps carry over).
3. Add `SupabaseLedgerRepository` / `ApiLedgerRepository implements LedgerRepository`.
4. Switch the provider in `app.config.ts`. Components, store and analytics stay unchanged.

Analytics are pure functions, so they could also move server-side unchanged.

## Ideas for later

See [IDEAS.md](IDEAS.md).
