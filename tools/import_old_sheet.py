"""
One-off migration from the old spreadsheet layout to the app's format.

Reads an .xlsx export of the old sheet ("Общи" day grid + yearly tabs) and writes an
.xlsx with new tabs to import into the SAME Google Sheet (File → Import → Upload →
"Insert new sheet(s)"):

  Транзакции  one row per transaction (the app's database)
  Категории   group / name / type / monthly_budget
  Месец       the familiar day-by-category grid, computed with formulas
  Година      monthly totals per category for a year, computed with formulas

Nothing in the old tabs is changed. History before 2026 is converted from BGN to EUR
at the fixed rate. History only exists as monthly totals per category, so it's imported
as one transaction per category per month, dated the 1st.

Usage:  python tools/import_old_sheet.py private/sheet.xlsx private/import/money-tracker-import.xlsx
"""

import re
import sys
import uuid
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path

import openpyxl
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

BGN_PER_EUR = 1.95583
NOW = datetime.now().replace(microsecond=0).isoformat()
TX_HEADERS = ["id", "date", "type", "amount", "group", "category", "person", "note", "created_at", "created_by"]

# Old names → current names (as used in the "Общи" grid today).
GROUP_RENAMES = {"Техника/образование": "Техника/Образование", "Бизнес": "Big biznis"}
CATEGORY_RENAMES = {
    ("Медицински", "Прегледи"): "Прегледи, изследвания",
    ("Медицински", "Лекарства"): "Лекарства, добавки",
    ("Сметки", "Наем"): "Наем+заем",
    ("Кола", "Необходими разходи(масло,филтри, винетки...)"): "Необходими разходи(масло,винетки.)",
    ("Кола", "Неочаквани разходи"): "Неочаквани поправки",
}
INCOME_GROUP = "Приходи"


def months(start: tuple[int, int], count: int) -> list[tuple[int, int]]:
    y, m = start
    out = []
    for _ in range(count):
        out.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


# Column → month for each yearly tab (headers in the sheet have typos, so this is explicit).
YEAR_TABS = {
    "2022+2023": [(2021, 12)] + months((2022, 1), 9) + months((2022, 11), 14),  # no Oct 2022
    "2024": months((2024, 1), 12),
    "2025": months((2025, 1), 12),
    "2026": months((2026, 1), 11),  # Jan–Nov; December is still in the "Общи" grid
}


def to_eur(amount: float, year: int) -> float:
    return round(amount / BGN_PER_EUR if year < 2026 else amount, 2)


def addends(formula_or_value) -> list[float]:
    """'=4.15+3.3' → [4.15, 3.3]; 6.37 → [6.37]; '47.85' → [47.85]. Subtractions stay merged."""
    if formula_or_value is None or formula_or_value == "":
        return []
    if isinstance(formula_or_value, (int, float)):
        return [float(formula_or_value)]
    text = str(formula_or_value).strip().lstrip("=").replace("SUM(", "").replace(")", "")
    if re.fullmatch(r"[\d.,\s+]+", text):
        return [float(p.replace(",", ".")) for p in text.split("+") if p.strip()]
    return []  # anything fancier: caller falls back to the computed value


def norm(group: str, name: str) -> tuple[str, str]:
    group = GROUP_RENAMES.get(group.strip(), group.strip())
    name = (name or "").strip() or group
    return group, CATEGORY_RENAMES.get((group, name), name)


def category_rows(ws):
    """Yields (row, group, name) for the category block at the top of a tab."""
    group = None
    for r in range(2, ws.max_row + 1):
        a, b = ws.cell(r, 1).value, ws.cell(r, 2).value
        if isinstance(a, str) and a.strip().startswith("Общо"):
            return
        if a:
            group = str(a)
        if group and (a or b):
            yield r, *norm(group, str(b) if b else "")


def tx(d: date, kind: str, amount: float, group: str, category: str, note: str) -> list:
    return [str(uuid.uuid4()), d, kind, amount, group, category, "", note, NOW, "import"]


def main(src: str, dst: str) -> None:
    values = openpyxl.load_workbook(src, data_only=True)
    formulas = openpyxl.load_workbook(src, data_only=False)
    rows: list[list] = []
    categories: dict[tuple[str, str], None] = {}  # ordered set

    # Current categories first, in grid order.
    grid_v, grid_f = values["Общи"], formulas["Общи"]
    for _, group, name in category_rows(grid_f):
        categories[(group, name)] = None

    # 1. Monthly totals per category from the yearly tabs.
    for tab, cols in YEAR_TABS.items():
        ws = values[tab]
        for r, group, name in category_rows(formulas[tab]):
            categories.setdefault((group, name), None)
            for i, (y, m) in enumerate(cols):
                v = ws.cell(r, 3 + i).value
                if isinstance(v, (int, float)) and v > 0:
                    rows.append(tx(date(y, m, 1), "expense", to_eur(v, y), group, name, "Месечна сума (импорт)"))

    # October 2022 has no column with categories; keep its total so the history adds up.
    rows.append(tx(date(2022, 10, 1), "expense", to_eur(5458.0, 2022), "Други", "Неразпределени",
                   "Месечна сума без категории (импорт)"))
    categories.setdefault(("Други", "Неразпределени"), None)

    # 2. December 2026: the current "Общи" grid, one transaction per amount.
    for r, group, name in category_rows(grid_f):
        for c in range(4, 35):
            day = grid_f.cell(1, c).value
            raw = grid_f.cell(r, c).value
            if raw in (None, "") or not isinstance(day, (int, float)):
                continue
            parts = addends(raw) or [float(grid_v.cell(r, c).value or 0)]
            for amount in parts:
                if amount:
                    rows.append(tx(date(2026, 12, int(day)), "expense", round(amount, 2), group, name, ""))

    # 3. Income. Before 2026: monthly history at the bottom of "Общи" (BGN), Dec 2021–Dec 2025.
    for i, (y, m) in enumerate(months((2021, 12), 49)):
        r = 35 + i
        for col, label in ((5, "Заплати"), (6, "Бонуси")):
            raw = grid_f.cell(r, col).value
            parts = addends(raw) or ([grid_v.cell(r, col).value] if isinstance(grid_v.cell(r, col).value, (int, float)) else [])
            for amount in parts:
                if amount and amount > 0:
                    rows.append(tx(date(y, m, 1), "income", to_eur(amount, y), INCOME_GROUP, label, "Импорт"))
    # 2026: row "Заплати" in the 2026 tab (EUR), Jan–Nov.
    ws_f, ws_v = formulas["2026"], values["2026"]
    salary_row = next(r for r in range(30, 40) if ws_f.cell(r, 1).value == "Заплати")
    for i, (y, m) in enumerate(YEAR_TABS["2026"]):
        raw = ws_f.cell(salary_row, 3 + i).value
        parts = addends(raw) or ([ws_v.cell(salary_row, 3 + i).value] if isinstance(ws_v.cell(salary_row, 3 + i).value, (int, float)) else [])
        for amount in parts:
            if amount:
                rows.append(tx(date(y, m, 1), "income", round(amount, 2), INCOME_GROUP, "Заплати", "Импорт"))
    categories[(INCOME_GROUP, "Заплати")] = None
    categories[(INCOME_GROUP, "Бонуси")] = None

    rows.sort(key=lambda t: (t[1], t[2], t[4], t[5]))
    write_workbook(dst, rows, list(categories))
    print_summary(rows)


def write_workbook(dst: str, rows: list[list], categories: list[tuple[str, str]]) -> None:
    wb = openpyxl.Workbook()
    bold = Font(bold=True)
    head = PatternFill("solid", fgColor="E4E4E7")
    money = '#,##0.00 "€";-#,##0.00 "€";;@'

    # Транзакции
    ws = wb.active
    ws.title = "Транзакции"
    ws.append(TX_HEADERS)
    for row in rows:
        ws.append(row)
    for cell in ws[1]:
        cell.font, cell.fill = bold, head
    for r in range(2, ws.max_row + 1):
        ws.cell(r, 2).number_format = "yyyy-mm-dd"
        ws.cell(r, 4).number_format = "#,##0.00"
    ws.freeze_panes = "A2"
    for col, width in zip("ABCDEFGHIJ", (38, 12, 9, 11, 22, 34, 10, 30, 20, 12)):
        ws.column_dimensions[col].width = width

    # Категории
    wc = wb.create_sheet("Категории")
    wc.append(["group", "name", "type", "monthly_budget"])
    for group, name in categories:
        wc.append([group, name, "income" if group == INCOME_GROUP else "expense", None])
    for cell in wc[1]:
        cell.font, cell.fill = bold, head
    wc.column_dimensions["A"].width, wc.column_dimensions["B"].width = 24, 38

    expense_cats = [c for c in categories if c[0] != INCOME_GROUP]
    tx = "'Транзакции'!"

    # Месец: same shape as the old "Общи" grid, for the month in B1.
    wm = wb.create_sheet("Месец")
    wm["A1"], wm["B1"] = "Месец:", date(2026, 12, 1)
    wm["B1"].number_format = "mmmm yyyy"
    wm["C1"] = "← смени датата, за да видиш друг месец"
    wm.append(["Група", "Категория", "Общо"] + list(range(1, 32)))
    for i, (group, name) in enumerate(expense_cats):
        r = 3 + i
        wm.cell(r, 1, group)
        wm.cell(r, 2, name)
        wm.cell(r, 3, f"=SUM(D{r}:AH{r})")
        for d in range(1, 32):
            col = get_column_letter(3 + d)
            wm.cell(r, 3 + d, f'=SUMIFS({tx}$D:$D,{tx}$C:$C,"expense",{tx}$E:$E,$A{r},{tx}$F:$F,$B{r},'
                              f'{tx}$B:$B,DATE(YEAR($B$1),MONTH($B$1),{col}$2))')
    last = 2 + len(expense_cats)
    total_r, income_r, saved_r = last + 1, last + 2, last + 3
    wm.cell(total_r, 1, "Общо разходи")
    wm.cell(income_r, 1, "Приходи")
    wm.cell(saved_r, 1, "Спестени")
    for c in range(3, 35):
        col = get_column_letter(c)
        wm.cell(total_r, c, f"=SUM({col}3:{col}{last})")
    month_start, month_end = "DATE(YEAR($B$1),MONTH($B$1),1)", "EDATE(DATE(YEAR($B$1),MONTH($B$1),1),1)"
    wm.cell(income_r, 3, f'=SUMIFS({tx}$D:$D,{tx}$C:$C,"income",{tx}$B:$B,">="&{month_start},{tx}$B:$B,"<"&{month_end})')
    wm.cell(saved_r, 3, f"=C{income_r}-C{total_r}")
    style_view(wm, money, bold, head, header_row=2, total_rows=(total_r, income_r, saved_r), first_value_col=3)

    # Година: monthly totals per category for the year in B1.
    wy = wb.create_sheet("Година")
    wy["A1"], wy["B1"] = "Година:", 2026
    wy.append(["Група", "Категория"] + ["Януари", "Февруари", "Март", "Април", "Май", "Юни", "Юли",
                                       "Август", "Септември", "Октомври", "Ноември", "Декември", "Общо"])
    for i, (group, name) in enumerate(expense_cats):
        r = 3 + i
        wy.cell(r, 1, group)
        wy.cell(r, 2, name)
        for m in range(1, 13):
            wy.cell(r, 2 + m, f'=SUMIFS({tx}$D:$D,{tx}$C:$C,"expense",{tx}$E:$E,$A{r},{tx}$F:$F,$B{r},'
                              f'{tx}$B:$B,">="&DATE($B$1,{m},1),{tx}$B:$B,"<"&EDATE(DATE($B$1,{m},1),1))')
        wy.cell(r, 15, f"=SUM(C{r}:N{r})")
    total_r, income_r, saved_r = last + 1, last + 2, last + 3
    wy.cell(total_r, 1, "Общо разходи")
    wy.cell(income_r, 1, "Приходи")
    wy.cell(saved_r, 1, "Спестени")
    for c in range(3, 16):
        col = get_column_letter(c)
        wy.cell(total_r, c, f"=SUM({col}3:{col}{last})")
        if c < 15:
            m = c - 2
            wy.cell(income_r, c, f'=SUMIFS({tx}$D:$D,{tx}$C:$C,"income",{tx}$B:$B,">="&DATE($B$1,{m},1),'
                                 f'{tx}$B:$B,"<"&EDATE(DATE($B$1,{m},1),1))')
        else:
            wy.cell(income_r, c, f"=SUM(C{income_r}:N{income_r})")
        wy.cell(saved_r, c, f"={col}{income_r}-{col}{total_r}")
    style_view(wy, money, bold, head, header_row=2, total_rows=(total_r, income_r, saved_r), first_value_col=3)

    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    wb.save(dst)
    print(f"Wrote {dst}: {len(rows)} transactions, {len(categories)} categories")


def style_view(ws, money, bold, head, header_row, total_rows, first_value_col):
    ws["A1"].font = bold
    for cell in ws[header_row]:
        cell.font, cell.fill = bold, head
    for r in range(header_row + 1, ws.max_row + 1):
        for c in range(first_value_col, ws.max_column + 1):
            ws.cell(r, c).number_format = money
    for r in total_rows:
        for cell in ws[r]:
            cell.font = bold
    ws.freeze_panes = ws.cell(header_row + 1, first_value_col)
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 22, 34


def print_summary(rows: list[list]) -> None:
    totals = defaultdict(lambda: [0.0, 0.0])
    for _, d, kind, amount, *_ in rows:
        totals[d.year][0 if kind == "expense" else 1] += amount
    print("Year   expenses EUR   income EUR")
    for year in sorted(totals):
        e, i = totals[year]
        print(f"{year}   {e:12,.2f}   {i:12,.2f}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
