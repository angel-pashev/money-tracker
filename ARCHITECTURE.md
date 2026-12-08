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
| **Apps Script for scheduled jobs**        | Runs inside the sheet on Google's timers: alerts, weekly email, backups, filling missing ids. Still no server.                                                         |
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

## Data model (sheet format)

**`Транзакции` tab**: the source of truth, one row per transaction, header row required.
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
- Rows without an `id` or a valid date are ignored (totals, notes). The Apps Script
  `fillMissingIds` job gives ids to rows typed by hand, so the app picks them up.
- Dates are read as serial numbers or text (ISO or day-first); amounts tolerate
  `1.234,56`, `1,234.56` and currency symbols.

### Migration from the old sheet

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
    state/ledger.store.ts    signal store: data, status, optimistic writes + rollback
    analytics/               pure functions: totals, category spend, insights (unit tested)
  shared/
    components/              stat-card, month-switcher, transaction-list, ledger-state
    pipes/                   money (currency/locale from config)
    utils/                   dates, CSV export
  layout/shell/              header, bottom nav (mobile), floating add button, add/edit sheet host
  features/                  one folder per route, each lazy-loaded
    auth/                    login page
    dashboard/               page + cashflow chart, category breakdown, insights list
    transactions/            page, add/edit sheet, TransactionEditor (opens the sheet from anywhere)
    settings/                reload, export CSV, sign out
libs/ui/                     Spartan helm components (generated, ours to edit)
apps-script/Code.gs          scheduled jobs that run inside the sheet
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
- A `401` (token expired after ~1h) signs the user out and sends them to the login page.
  Signing in again doesn't show the consent screen again.

## Backups

1. **Google Sheets version history**: automatic, restores any point in time.
2. **Weekly copy** of the whole file into a Drive folder (`backupSpreadsheet`, keeps 12).
3. **Export CSV** from Settings: opens in Excel.

## Migrating off Sheets later

When we outgrow Sheets (multi-household, bank sync, heavy history):

1. Create the tables (`transactions`, `categories`) with the same fields.
2. One-off script: read the sheet and insert the rows (ids and timestamps carry over).
3. Add `SupabaseLedgerRepository` / `ApiLedgerRepository implements LedgerRepository`.
4. Switch the provider in `app.config.ts`. Components, store and analytics stay unchanged.

Analytics are pure functions, so they could also move server-side unchanged.

## Ideas for later

- Bank statement CSV import with category suggestions (biggest typing saver).
- Recurring transactions (rent, salaries) auto-filled each month.
- Budgets editable in the app (today: the `Категории` tab).
- Natural-language questions ("where did our money go in October?") via an LLM.
- Dark mode toggle (Spartan theme already supports `.dark`).
