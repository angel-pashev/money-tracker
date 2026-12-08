/**
 * Money Tracker – automation that runs inside the Google Sheet (Extensions → Apps Script).
 * No server needed: Google runs these on time-based triggers, for free.
 *
 * Setup: paste this file, adjust CONFIG, run `installTriggers` once and accept the permissions.
 * Status: written before connecting to the real sheet; test each function by hand first.
 */

const CONFIG = {
  /** Who gets the emails. */
  recipients: ['you@example.com', 'partner@example.com'],
  currency: 'EUR',
  locale: 'en-GB',
  transactionsSheet: 'Transactions',
  categoriesSheet: 'Categories',
  backupFolderName: 'Money Tracker backups',
  /** How many weekly backup copies to keep. */
  keepBackups: 12,
  /** Budget alert thresholds (fraction of the monthly budget). */
  alertThresholds: [0.8, 1],
};

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('fillMissingIds').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('budgetAlerts').timeBased().everyDays(1).atHour(20).create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(18).create();
  ScriptApp.newTrigger('backupSpreadsheet').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).create();
}

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

function readTable_(sheetName) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(sheetName);
  if (!sheet) return { sheet: null, headers: {}, rows: [] };
  const [header = [], ...rows] = sheet.getDataRange().getValues();
  const headers = {};
  header.forEach((h, i) => (headers[String(h).trim().toLowerCase()] = i));
  return { sheet, headers, rows };
}

function transactions_() {
  const { headers: h, rows } = readTable_(CONFIG.transactionsSheet);
  return rows
    .filter((r) => r[h.id] && r[h.date] instanceof Date)
    .map((r) => ({
      date: r[h.date],
      month: Utilities.formatDate(r[h.date], Session.getScriptTimeZone(), 'yyyy-MM'),
      type: String(r[h.type]).toLowerCase() === 'income' ? 'income' : 'expense',
      amount: Math.abs(Number(r[h.amount]) || 0),
      category: String(r[h.category] || 'Uncategorized'),
      note: String(r[h.note] || ''),
    }));
}

function budgets_() {
  const { headers: h, rows } = readTable_(CONFIG.categoriesSheet);
  const budgets = {};
  rows.forEach((r) => {
    const budget = Number(r[h.monthly_budget]);
    if (r[h.name] && budget > 0) budgets[String(r[h.name])] = budget;
  });
  return budgets;
}

function money_(value) {
  return new Intl.NumberFormat(CONFIG.locale, { style: 'currency', currency: CONFIG.currency }).format(value);
}

function thisMonth_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
}

function spentByCategory_(list) {
  return list
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => ((acc[t.category] = (acc[t.category] || 0) + t.amount), acc), {});
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

/** Rows typed directly into the sheet get an id, so the app can see and edit them. */
function fillMissingIds() {
  const { sheet, headers: h, rows } = readTable_(CONFIG.transactionsSheet);
  if (!sheet || h.id === undefined) return;
  rows.forEach((r, i) => {
    if (!r[h.id] && r[h.date] && r[h.amount] !== '') {
      sheet.getRange(i + 2, h.id + 1).setValue(Utilities.getUuid());
    }
  });
}

/** Daily: email once per category per threshold per month (80%, 100% of budget). */
function budgetAlerts() {
  const month = thisMonth_();
  const spent = spentByCategory_(transactions_().filter((t) => t.month === month));
  const budgets = budgets_();
  const props = PropertiesService.getScriptProperties();
  const lines = [];

  Object.keys(budgets).forEach((category) => {
    const ratio = (spent[category] || 0) / budgets[category];
    CONFIG.alertThresholds.forEach((threshold) => {
      const key = `alert:${month}:${category}:${threshold}`;
      if (ratio >= threshold && !props.getProperty(key)) {
        props.setProperty(key, '1');
        lines.push(
          `${category}: ${money_(spent[category])} of ${money_(budgets[category])} (${Math.round(ratio * 100)}%)`,
        );
      }
    });
  });

  if (lines.length) {
    MailApp.sendEmail({
      to: CONFIG.recipients.join(','),
      subject: `Budget alert: ${lines.length} categor${lines.length === 1 ? 'y' : 'ies'}`,
      body: `Heads up, these budgets crossed a threshold this month:\n\n${lines.join('\n')}`,
    });
  }
}

/** Sundays: last 7 days + month so far, compared with budgets. */
function weeklySummary() {
  const all = transactions_();
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const week = all.filter((t) => t.date >= weekAgo);
  const month = all.filter((t) => t.month === thisMonth_());
  const sum = (list, type) => list.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
  const budgets = budgets_();
  const spent = spentByCategory_(month);

  const rows = Object.keys(spent)
    .sort((a, b) => spent[b] - spent[a])
    .map((c) => {
      const budget = budgets[c] ? ` / ${money_(budgets[c])}` : '';
      const flag = budgets[c] && spent[c] > budgets[c] ? ' ⚠️' : '';
      return `<tr><td>${c}</td><td style="text-align:right">${money_(spent[c])}${budget}${flag}</td></tr>`;
    })
    .join('');

  const html = `
    <h2>Weekly money summary</h2>
    <p><b>Last 7 days:</b> spent ${money_(sum(week, 'expense'))}, earned ${money_(sum(week, 'income'))}
       (${week.length} transactions).</p>
    <p><b>This month so far:</b> income ${money_(sum(month, 'income'))},
       expenses ${money_(sum(month, 'expense'))},
       left over ${money_(sum(month, 'income') - sum(month, 'expense'))}.</p>
    <table cellpadding="4">${rows}</table>`;

  MailApp.sendEmail({ to: CONFIG.recipients.join(','), subject: 'Weekly money summary', htmlBody: html });
}

/** Mondays: copy the whole spreadsheet into a Drive folder, keep the newest N copies. */
function backupSpreadsheet() {
  const file = DriveApp.getFileById(SpreadsheetApp.getActive().getId());
  const folders = DriveApp.getFoldersByName(CONFIG.backupFolderName);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(CONFIG.backupFolderName);
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  file.makeCopy(`${file.getName()} – backup ${stamp}`, folder);

  const copies = [];
  const it = folder.getFiles();
  while (it.hasNext()) copies.push(it.next());
  copies
    .sort((a, b) => b.getDateCreated() - a.getDateCreated())
    .slice(CONFIG.keepBackups)
    .forEach((f) => f.setTrashed(true));
}
