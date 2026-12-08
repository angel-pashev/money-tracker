/**
 * Money Tracker – emails and backups that run inside the Google Sheet, on Google's servers.
 * No server, no API key, no third party: the script runs as you and sends from your Gmail.
 *
 * Setup (once):
 *   1. In the sheet: Extensions → Apps Script, replace Code.gs with this file, Save.
 *   2. Project Settings → Time zone: (GMT+02:00) Sofia.
 *   3. Pick `previewEmails` in the toolbar → Run → accept the permissions.
 *      You get every email the script can send right now, to yourself only.
 *   4. Fill in CONFIG below if you want, then run `installTriggers` once.
 *
 * It reads the sheet the same way the app does:
 *   - `Общи`: categories down (group in A, name in B, up to the `Общо` row),
 *     days 1–31 across from column D (day numbers in row 1).
 *   - Year tabs (`2026`, `2025`, …): the same categories down, January–December in C..N,
 *     and a `Заплати` row. The month in `Общи` is the one after the last month filled in
 *     a year tab. Amounts before 2026 are BGN and get converted to EUR.
 *   - `Повтарящи` (written by the app): repeating payments.
 *   - `Категории` (optional): `group | name | type | monthly_budget`.
 *
 * Jobs (each email is sent once; entering the payment or closing the month stops it):
 *   - weeklySummary  Sundays 18:00: the month so far, the last 7 days, each group against
 *                    its usual month, salary and what's left.
 *   - dailyCheck     every day 09:00, emails only when there's something to say:
 *                    a group well above its usual month or over budget, repeating
 *                    payments due and not entered, a finished month not closed yet.
 *                    Each alert is sent once.
 *   - backupSpreadsheet  Mondays 03:00: a copy in Drive, newest 12 kept.
 */

const CONFIG = {
  /** Who gets the emails. Empty = only you (the account that installed the triggers). */
  recipients: [],
  /** Link to the app in the emails, e.g. 'https://your-app.vercel.app'. Empty = no link. */
  appUrl: '',
  currency: 'EUR',
  locale: 'bg-BG',
  /** Alert when a group is this much above its usual month… */
  aboveUsualRatio: 1.25,
  /** …and at least this many euros above it (so small groups don't spam). */
  aboveUsualMinimum: 50,
  /** How many closed months make "usual". */
  usualMonths: 3,
  /** Budget alerts at 80% and 100% (only for groups with a budget in `Категории`). */
  budgetThresholds: [0.8, 1],
  /**
   * Repeating payments (rent, leasing…): the `day` set in the app is the last day to pay.
   * Reminders go out this many days before, on the day, and once more when it's late,
   * until the payment is entered in `Общи`.
   */
  recurringDaysAhead: 3,
  backupFolderName: 'Money Tracker backups',
  keepBackups: 12,
};

const GRID_SHEET = 'Общи';
const CATEGORIES_SHEET = 'Категории';
const RECURRING_SHEET = 'Повтарящи';
const SALARY = 'Заплати';
const TOTAL_ROW = 'Общо';
const BGN_PER_EUR = 1.95583;
const EUR_SINCE = '2026-01';
/** Old group names in year tabs → the names in `Общи` today. */
const GROUP_RENAMES = { 'Техника/образование': 'Техника/Образование', Бизнес: 'Big biznis' };
const MONTH_NAMES = [
  'януари', 'февруари', 'март', 'април', 'май', 'юни',
  'юли', 'август', 'септември', 'октомври', 'ноември', 'декември',
];

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(18).create();
  ScriptApp.newTrigger('dailyCheck').timeBased().everyDays(1).atHour(9).create();
  ScriptApp.newTrigger('backupSpreadsheet').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).create();
}

/** Sends every email the script would send now, to you only, without marking anything as sent. */
function previewEmails() {
  const me = Session.getEffectiveUser().getEmail();
  const ledger = readLedger_();
  send_(weeklyEmail_(ledger), [me], '[Проба] ');
  const alerts = dailyAlerts_(ledger, false);
  if (alerts) send_(alerts.email, [me], '[Проба] ');
  else Logger.log('dailyCheck: nothing to report today.');
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

function weeklySummary() {
  send_(weeklyEmail_(readLedger_()));
}

function dailyCheck() {
  const alerts = dailyAlerts_(readLedger_(), true);
  if (alerts) {
    send_(alerts.email);
    alerts.markSent();
  }
}

/** A copy of the whole spreadsheet in Drive, keeping the newest N. */
function backupSpreadsheet() {
  const file = DriveApp.getFileById(SpreadsheetApp.getActive().getId());
  const folders = DriveApp.getFoldersByName(CONFIG.backupFolderName);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(CONFIG.backupFolderName);
  file.makeCopy(`${file.getName()} – backup ${today_()}`, folder);

  const copies = [];
  const it = folder.getFiles();
  while (it.hasNext()) copies.push(it.next());
  copies
    .sort((a, b) => b.getDateCreated() - a.getDateCreated())
    .slice(CONFIG.keepBackups)
    .forEach((f) => f.setTrashed(true));
}

// ---------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------

function weeklyEmail_(ledger) {
  const today = today_();
  const weekAgo = addDays_(today, -6);
  const expenses = ledger.entries.filter((e) => e.type === 'expense');
  const week = expenses.filter((e) => e.date >= weekAgo && e.date <= today);
  const spent = sum_(expenses);
  const salary = sum_(ledger.entries.filter((e) => e.type === 'income'));
  const byGroup = totalsByGroup_(expenses);
  const groups = Object.keys(byGroup).sort((a, b) => byGroup[b] - byGroup[a]);
  const due = recurringStatus_(ledger).filter((r) => !r.added);

  const rows = groups
    .map((group) => {
      const usual = ledger.usual[group];
      const budget = ledger.budgets[group];
      const notes = [];
      if (usual) notes.push(`обикновено ${money_(usual)}`);
      if (budget) notes.push(`бюджет ${money_(budget)}`);
      const over = (budget && byGroup[group] > budget) || isAboveUsual_(byGroup[group], usual);
      return row_(group + (over ? ' ⚠️' : ''), money_(byGroup[group]), notes.join(' · '));
    })
    .join('');

  const lines = [
    `<p><b>Последните 7 дни:</b> ${money_(sum_(week))} (${week.length} разхода)</p>`,
    `<p><b>${monthLabel_(ledger.month)} досега:</b> ${money_(spent)} разходи` +
      (salary ? `, ${money_(salary)} заплати, остават ${money_(salary - spent)}` : '') +
      (ledger.usualTotal ? ` · обикновено за месец ${money_(ledger.usualTotal)}` : '') +
      '</p>',
    rows ? `<table cellpadding="4" style="border-collapse:collapse">${rows}</table>` : '<p>Още няма разходи.</p>',
  ];
  if (due.length) {
    lines.push(
      '<p><b>Повтарящи, още не са въведени:</b></p><ul>' +
        due.map((r) => `<li>${esc_(r.item.name)}: ${money_(r.item.amount)}, на ${dayLabel_(r.date)}</li>`).join('') +
        '</ul>',
    );
  }
  if (ledger.month < monthOf_(today)) lines.push(closeReminder_(ledger.month));

  return { subject: `Седмицата: ${money_(sum_(week))} · ${monthLabel_(ledger.month)} ${money_(spent)}`, html: lines.join('') };
}

/** What dailyCheck would send, or null. With `onlyNew`, skips alerts already sent. */
function dailyAlerts_(ledger, onlyNew) {
  const props = PropertiesService.getScriptProperties();
  const today = today_();
  const items = [];
  const isNew = (key) => !onlyNew || !props.getProperty(key);

  const byGroup = totalsByGroup_(ledger.entries.filter((e) => e.type === 'expense'));
  Object.keys(byGroup).forEach((group) => {
    const usual = ledger.usual[group];
    const key = `above:${ledger.month}:${group}`;
    if (isAboveUsual_(byGroup[group], usual) && isNew(key)) {
      items.push({
        key,
        html: `<b>${esc_(group)}</b>: ${money_(byGroup[group])} този месец, обикновено ${money_(usual)} ` +
          `(+${Math.round((byGroup[group] / usual - 1) * 100)}%)`,
      });
    }
    const budget = ledger.budgets[group];
    if (!budget) return;
    CONFIG.budgetThresholds.forEach((threshold) => {
      const budgetKey = `budget:${ledger.month}:${group}:${threshold}`;
      if (byGroup[group] >= budget * threshold && isNew(budgetKey)) {
        items.push({
          key: budgetKey,
          html: `<b>${esc_(group)}</b>: ${money_(byGroup[group])} от бюджет ${money_(budget)} ` +
            `(${Math.round((byGroup[group] / budget) * 100)}%)`,
        });
      }
    });
  });

  const soon = addDays_(today, CONFIG.recurringDaysAhead);
  recurringStatus_(ledger)
    .filter((r) => !r.added && r.date <= soon)
    .forEach((r) => {
      const stage = today < r.date ? 'soon' : today === r.date ? 'due' : 'late';
      const key = `recurring:${ledger.month}:${r.item.id}:${stage}`;
      const when = {
        soon: `до ${dayLabel_(r.date)}`,
        due: 'днес е последният ден',
        late: `закъснява от ${dayLabel_(r.date)}`,
      }[stage];
      if (isNew(key)) {
        items.push({
          key,
          html: `<b>${esc_(r.item.name)}</b> ${money_(r.item.amount)}: ${when}, още не е въведено`,
        });
      }
    });

  const closeKey = `close:${ledger.month}`;
  if (ledger.month < monthOf_(today) && isNew(closeKey)) {
    items.push({ key: closeKey, html: closeReminder_(ledger.month) });
  }

  if (!items.length) return null;
  return {
    email: {
      subject: items.length === 1 ? 'Money Tracker: 1 напомняне' : `Money Tracker: ${items.length} напомняния`,
      html: '<ul>' + items.map((i) => `<li style="margin-bottom:6px">${i.html}</li>`).join('') + '</ul>',
    },
    markSent: () => items.forEach((i) => props.setProperty(i.key, today)),
  };
}

function closeReminder_(month) {
  return `<b>${monthLabel_(month)}</b> свърши, но не е приключен: отвори приложението → Настройки → Месец, ` +
    `за да прехвърлиш сумите в годишния раздел.`;
}

function send_(email, recipients, prefix) {
  const to = recipients || (CONFIG.recipients.length ? CONFIG.recipients : [Session.getEffectiveUser().getEmail()]);
  const link = CONFIG.appUrl ? `<p><a href="${CONFIG.appUrl}">Отвори Money Tracker</a></p>` : '';
  MailApp.sendEmail({
    to: to.join(','),
    subject: (prefix || '') + email.subject,
    htmlBody: `<div style="font-family:sans-serif;font-size:14px">${email.html}${link}</div>`,
  });
}

// ---------------------------------------------------------------------------
// Reading the sheet
// ---------------------------------------------------------------------------

/**
 * {month, entries, usual, usualTotal, budgets, recurring}
 * entries: every amount in `Общи` for the month ({type, date, group, category, amount}),
 * plus the month's salary from the year tab.
 */
function readLedger_() {
  const book = SpreadsheetApp.getActive();
  const yearTabs = book
    .getSheets()
    .filter((s) => /^\d{4}$/.test(s.getName()))
    .map((s) => ({ year: s.getName(), values: s.getDataRange().getValues() }));

  const closed = closedMonths_(yearTabs);
  const lastClosed = Object.keys(closed).sort().pop();
  const month = lastClosed ? addMonths_(lastClosed, 1) : monthOf_(today_());

  const grid = book.getSheetByName(GRID_SHEET);
  if (!grid) throw new Error(`Няма раздел „${GRID_SHEET}“.`);
  const range = grid.getDataRange();
  const entries = gridEntries_(range.getFormulas(), range.getValues(), month);

  const tab = yearTabs.find((t) => t.year === month.slice(0, 4));
  if (tab) {
    const row = tab.values.find((r) => text_(r[0]) === SALARY);
    const col = 2 + Number(month.slice(5)) - 1;
    const salary = row ? num_(row[col]) : 0;
    if (salary > 0) entries.push({ type: 'income', date: `${month}-01`, group: 'Приходи', category: SALARY, amount: salary });
  }

  // "Usual": the average of the last N closed months, per group and in total.
  const recent = Object.keys(closed).sort().slice(-CONFIG.usualMonths);
  const usual = {};
  recent.forEach((m) =>
    Object.keys(closed[m]).forEach((g) => (usual[g] = (usual[g] || 0) + closed[m][g] / recent.length)),
  );
  const usualTotal = Object.keys(usual).reduce((s, g) => s + usual[g], 0);

  return { month, entries, usual, usualTotal, budgets: budgets_(book), recurring: recurring_(book) };
}

/** Closed months from the year tabs: {'2026-11': {group: euros}}. */
function closedMonths_(yearTabs) {
  const months = {};
  yearTabs.forEach((tab) => {
    categoryRows_(tab.values).forEach(({ row, group }) => {
      for (let i = 0; i < 12; i++) {
        const amount = num_(tab.values[row][2 + i]);
        if (!(amount > 0)) continue;
        const month = `${tab.year}-${String(i + 1).padStart(2, '0')}`;
        const euros = month < EUR_SINCE ? amount / BGN_PER_EUR : amount;
        months[month] = months[month] || {};
        months[month][group] = (months[month][group] || 0) + euros;
      }
    });
  });
  return months;
}

function gridEntries_(formulas, values, month) {
  const entries = [];
  const last = daysInMonth_(month);
  const days = [];
  (values[0] || []).forEach((v, col) => {
    if (col >= 3 && typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= last) days.push([col, v]);
  });
  categoryRows_(values).forEach(({ row, group, category }) => {
    days.forEach(([col, day]) => {
      cellAmounts_(formulas[row][col], values[row][col]).forEach((amount) => {
        if (amount > 0) {
          entries.push({ type: 'expense', date: `${month}-${String(day).padStart(2, '0')}`, group, category, amount });
        }
      });
    });
  });
  return entries;
}

/** The category block at the top of a tab, up to the `Общо` row. */
function categoryRows_(values) {
  const rows = [];
  let group = '';
  for (let r = 1; r < values.length; r++) {
    const a = text_(values[r][0]);
    const b = text_(values[r][1]);
    if (a.startsWith(TOTAL_ROW)) break;
    if (a) group = GROUP_RENAMES[a] || a;
    if (group && (a || b)) rows.push({ row: r, group, category: b || group });
  }
  return rows;
}

/** `=4.15+3.3` → [4.15, 3.3]; other formulas → their value; numbers typed as text count too. */
function cellAmounts_(formula, value) {
  const f = text_(formula);
  if (/^=\s*\d+(?:[.,]\d+)?(?:\s*\+\s*\d+(?:[.,]\d+)?)*\s*$/.test(f)) {
    return f.slice(1).split('+').map((part) => Number(part.trim().replace(',', '.')));
  }
  const amount = num_(value);
  return amount > 0 ? [amount] : [];
}

/** Monthly budget per group from the optional `Категории` tab. */
function budgets_(book) {
  const sheet = book.getSheetByName(CATEGORIES_SHEET);
  if (!sheet) return {};
  const [header = [], ...rows] = sheet.getDataRange().getValues();
  const h = headers_(header);
  const budgets = {};
  rows.forEach((r) => {
    const budget = num_(r[h.monthly_budget]);
    const group = text_(r[h.group]) || text_(r[h.name]);
    if (group && budget > 0 && text_(r[h.type]) !== 'income') budgets[group] = (budgets[group] || 0) + budget;
  });
  return budgets;
}

function recurring_(book) {
  const sheet = book.getSheetByName(RECURRING_SHEET);
  if (!sheet) return [];
  const [header = [], ...rows] = sheet.getDataRange().getValues();
  const h = headers_(header);
  return rows
    .map((r) => ({
      id: text_(r[h.id]),
      name: text_(r[h.name]),
      type: text_(r[h.type]) === 'income' ? 'income' : 'expense',
      group: text_(r[h.group]),
      category: text_(r[h.category]),
      amount: num_(r[h.amount]),
      day: Math.round(num_(r[h.day])) || 1,
    }))
    .filter((i) => i.id && i.group && i.amount > 0);
}

/** Same rule as the app: added when the month has an entry in that category with that amount. */
function recurringStatus_(ledger) {
  const unused = ledger.entries.slice();
  return ledger.recurring
    .map((item) => {
      const date = `${ledger.month}-${String(Math.min(item.day, daysInMonth_(ledger.month))).padStart(2, '0')}`;
      const i = unused.findIndex(
        (e) => e.type === item.type && e.group === item.group && e.category === item.category &&
          Math.abs(e.amount - item.amount) < 0.01,
      );
      if (i !== -1) unused.splice(i, 1);
      return { item, date, added: i !== -1 };
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function isAboveUsual_(spent, usual) {
  return !!usual && spent >= usual * CONFIG.aboveUsualRatio && spent - usual >= CONFIG.aboveUsualMinimum;
}

function totalsByGroup_(entries) {
  return entries.reduce((acc, e) => ((acc[e.group] = (acc[e.group] || 0) + e.amount), acc), {});
}

function sum_(entries) {
  return entries.reduce((s, e) => s + e.amount, 0);
}

function headers_(header) {
  const h = {};
  header.forEach((name, i) => (h[text_(name).toLowerCase()] = i));
  return h;
}

function text_(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function num_(value) {
  if (typeof value === 'number') return value;
  const n = Number(text_(value).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function esc_(value) {
  return text_(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function row_(label, amount, note) {
  return `<tr><td>${esc_(label)}</td><td style="text-align:right"><b>${amount}</b></td>` +
    `<td style="color:#888">${esc_(note)}</td></tr>`;
}

function money_(value) {
  return new Intl.NumberFormat(CONFIG.locale, { style: 'currency', currency: CONFIG.currency }).format(value);
}

function today_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function monthOf_(date) {
  return date.slice(0, 7);
}

function addMonths_(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function addDays_(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function daysInMonth_(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function monthLabel_(month) {
  const name = MONTH_NAMES[Number(month.slice(5)) - 1];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function dayLabel_(date) {
  return `${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`;
}
