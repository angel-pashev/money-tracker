import { Cell, columnLetter, Row } from '../sheets/sheets-api';
import { GRID_SHEET, SALARY, START_MONTH_LABEL } from './grid-layout';

/** Starting categories for a new spreadsheet. They can be renamed in the sheet afterwards. */
const CATEGORIES: [group: string, names: string[]][] = [
  ['Необходими разходи', ['Супермаркет', 'Ресторант', 'Хигиена и домакинство']],
  ['Сметки', ['Наем / ипотека', 'Ток', 'Вода', 'Отопление', 'Интернет и телефон']],
  ['Кола', ['Гориво', 'Поддръжка', 'Застраховки и данъци']],
  ['Медицински', ['Прегледи и изследвания', 'Лекарства и добавки']],
  ['Дрехи', ['']],
  ['Развлечения', ['']],
  ['Почивки', ['']],
  ['Подаръци', ['']],
  ['Абонаменти', ['']],
  ['Други', ['']],
];
const MONTHS = [
  'Януари',
  'Февруари',
  'Март',
  'Април',
  'Май',
  'Юни',
  'Юли',
  'Август',
  'Септември',
  'Октомври',
  'Ноември',
  'Декември',
];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

const LABELS: Row[] = CATEGORIES.flatMap(([group, names]) =>
  names.map((name, i): Row => [i === 0 ? group : '', name]),
);
/** 1-based rows of the category block. */
const FIRST = 2;
const LAST = FIRST + LABELS.length - 1;
const TOTAL = LAST + 1;

const columnSum = (col: number): string =>
  `=SUM(${columnLetter(col)}${FIRST}:${columnLetter(col)}${LAST})`;

/** The `Общи` tab: categories down, days across, starting in `month`. */
export function blankGridRows(month: string): Row[] {
  return [
    ['Категория', '', 'Общо', ...DAYS],
    ...LABELS.map((labels, i): Row => [...labels, `=SUM(D${FIRST + i}:AH${FIRST + i})`]),
    ['Общо', '', columnSum(2), ...DAYS.map((day) => columnSum(day + 2))],
    [],
    [START_MONTH_LABEL, month],
  ];
}

/** A year tab: the same categories, January to December across. */
export function blankYearRows(): Row[] {
  const columns = MONTHS.map((_, i) => columnLetter(i + 2));
  return [
    ['Категория', '', ...MONTHS],
    ...LABELS.map((labels): Row => [...labels]),
    ['Общо', '', ...MONTHS.map((_, i) => columnSum(i + 2))],
    [SALARY],
    ['Остава', '', ...columns.map((c) => `=${c}${TOTAL + 1}-${c}${TOTAL}`)],
  ];
}

/** Body for the Sheets API `spreadsheets.create`: an empty spreadsheet in our layout. */
export function blankWorkbook(title: string, month: string): unknown {
  return {
    properties: { title, locale: 'bg_BG', timeZone: 'Europe/Sofia' },
    sheets: [
      tab(GRID_SHEET, blankGridRows(month), 3, 34),
      tab(month.slice(0, 4), blankYearRows(), 2, 14),
    ],
  };
}

function tab(title: string, rows: Row[], frozenColumns: number, columnCount: number): unknown {
  return {
    properties: {
      title,
      gridProperties: {
        rowCount: 100,
        columnCount,
        frozenRowCount: 1,
        frozenColumnCount: frozenColumns,
      },
    },
    data: [
      {
        startRow: 0,
        startColumn: 0,
        columnMetadata: [{ pixelSize: 170 }, { pixelSize: 190 }],
        rowData: rows.map((row, r) => ({
          values: row.map((value) => cell(value, r === 0 || r === TOTAL - 1)),
        })),
      },
    ],
  };
}

function cell(value: Cell, bold: boolean): unknown {
  const key =
    typeof value === 'number'
      ? 'numberValue'
      : String(value).startsWith('=')
        ? 'formulaValue'
        : 'stringValue';
  return {
    ...(value === '' ? {} : { userEnteredValue: { [key]: value } }),
    ...(bold ? { userEnteredFormat: { textFormat: { bold: true } } } : {}),
  };
}
