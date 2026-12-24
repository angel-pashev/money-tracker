# Money Tracker

Household money tracker that uses a **Google Sheet as its database**. Angular 22 +
Spartan UI + Tailwind, hosted on Vercel. See [ARCHITECTURE.md](ARCHITECTURE.md) for the
idea and the design decisions, and [IDEAS.md](IDEAS.md) for what's next.

## Run it

```bash
npm install
npm start          # http://localhost:4200
npm test           # unit tests (Vitest)
npm run build      # production build → dist/money-tracker/browser
```

With no Google settings configured the app runs in **demo mode**: sample data stored in
your browser, no sign-in needed. Everything works except saving to a real sheet.

## Connect the real spreadsheet

### 1. Prepare the sheet

With `sheetLayout: 'grid'` (the default) nothing needs preparing: the app reads and writes
the existing `Общи` grid and year tabs. See [ARCHITECTURE.md](ARCHITECTURE.md#sheet-layouts).

For `sheetLayout: 'list'`, the app needs a `Транзакции` tab with this header row (order doesn't matter):

```
id | date | type | amount | group | category | person | note | created_at | created_by
```

and a `Категории` tab: `group | name | type | monthly_budget`.

To bring over the old sheet's history, convert a downloaded copy (`.xlsx`) once:

```bash
pip install openpyxl
python tools/import_old_sheet.py private/sheet.xlsx private/import/money-tracker-import.xlsx
```

Then in Google Sheets: **File → Import → Upload** the generated file → **Insert new
sheet(s)**. That adds `Транзакции`, `Категории` and two formula views, `Месец` and
`Година`. Old tabs stay untouched; hide them once you trust the new ones.
Keep `private/` out of git (it already is).

### 2. Google Cloud (one time, ~15 min, free)

1. <https://console.cloud.google.com> → create a project (e.g. "money-tracker").
2. **APIs & Services → Library** → enable **Google Sheets API**.
3. **Google Auth Platform / OAuth consent screen**: user type _External_, keep it in
   **Testing**, add both of your Google accounts as **test users**.
4. **Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorized JavaScript origins: `http://localhost:4200` and your Vercel URL
     (e.g. `https://money-tracker-xxx.vercel.app`).
5. Copy the **Client ID**.

### 3. Configure the app

Edit [src/environments/environment.ts](src/environments/environment.ts):

```ts
googleClientId: '1234-abc.apps.googleusercontent.com',
spreadsheetId: '<the long id in the sheet URL: /spreadsheets/d/<THIS>/edit>',
allowedEmails: ['you@gmail.com', 'partner@gmail.com'],
currency: 'EUR',
locale: 'bg-BG',
people: ['Общи', 'Ангел', 'Деси'],
sheetLayout: 'grid',
```

Neither value is secret; access is enforced by Google (the signed-in user needs edit
access to the sheet).

### Someone else with their own sheet

`spreadsheetId` is only the default. Another person can use the same deployed app with
their own spreadsheet:

1. Google Cloud → **Google Auth Platform → Audience** → add their Gmail as a **test user**.
   They don't need a Google Cloud project or any API setup.
2. Don't share your spreadsheet with them.
3. They open the app and sign in. Google refuses them the default sheet, so the app asks
   for theirs: paste a link (the layout is checked first) or create an empty one.

The choice is kept per device; change it in **Settings → Данни → Смени таблицата**.

### 4. Automation (optional)

In the sheet: **Extensions → Apps Script**, paste [apps-script/Code.gs](apps-script/Code.gs),
set the project's time zone to Sofia, run `previewEmails` once (accept the permissions;
it sends every email it would send today, only to you), then run `installTriggers`.
It reads `Общи`, the year tabs and `Повтарящи` (the `grid` layout) and sends from your
own Gmail:

- a Sunday summary: the month so far, the last 7 days, each group against its usual month;
- reminders, checked daily and silent otherwise, each sent once: a repeating payment
  that isn't entered yet 4 days before its day, on the day and 3 days after (rent on
  the 7th → 3rd, 7th, 10th); a finished month that isn't closed;
- a weekly copy of the spreadsheet in Drive, only the newest 4 kept.

`CONFIG.recipients` empty = only the account that installed it.

## Deploy to Vercel

1. Push the repo to GitHub and import it in Vercel. [vercel.json](vercel.json) already
   sets the build command, output folder and SPA rewrites.
2. Add the Vercel URL to the OAuth client's authorized JavaScript origins.
3. On your phones: open the site → _Add to Home Screen_.

### Push notifications (optional)

Reminders on fixed days of the month (repeating payments, close the month), sent by a
daily Vercel cron job (`api/push-cron.mjs`, ~08:00–10:00 Sofia time) through Google's or
Apple's push service. Each phone turns them on in **Settings → Известия**.

1. Vercel → project → **Storage** → Create **Blob** store, access **Private**, connect it to
   the project (adds `BLOB_READ_WRITE_TOKEN`).
2. Vercel → project → Settings → **Environment Variables**:
   - `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`: generate once with
     `npx web-push generate-vapid-keys`; the public key must also be `pushPublicKey` in
     `src/environments/environment.ts`.
   - `CRON_SECRET`: any long random string (Vercel sends it to the cron job).
3. Redeploy. Then on each phone: Settings → Известия → Включи → Изпрати пробно.

## Project layout

```
src/app/core       config, auth, models, data (repository seam), store, analytics
src/app/shared     reusable components, pipes, utils
src/app/layout     app shell (nav, add button, add/edit sheet)
src/app/features   lazy-loaded pages: auth, dashboard, transactions, year, recurring, close-month, settings
libs/ui            Spartan UI helm components (generated; add more with `npx ng g @spartan-ng/cli:ui <name>`)
apps-script        Google Apps Script jobs for the sheet (emails, backups)
api                Vercel functions: push notifications (register a phone, daily cron)
tools              one-off import from the old sheet layout (Python)
```
