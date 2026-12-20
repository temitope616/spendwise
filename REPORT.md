# SpendWise: Project Report

**Project:** SpendWise, a personal finance tracker
**Technologies:** HTML5, CSS3, vanilla JavaScript, Chart.js 4
**Repository:** https://github.com/temitope616/spendwise
**Live demo:** https://temitope616.github.io/spendwise/
**Date:** December 2026

---

## 1. Introduction

Many people find it hard to see where their money goes each month. SpendWise is a web application that lets a user record income and expenses, see totals and their current balance at a glance, and spot spending patterns through charts.

The project was built without a framework or backend to show that a complete, polished app can be made with the core web technologies alone. It runs entirely in the browser and stores data on the user's device.

## 2. Objectives

1. Build a clean, modern fintech-style dashboard.
2. Let users add income and expense transactions with a name, amount, category and date.
3. Calculate total income, total expenses and the current balance correctly.
4. Show a transaction history that users can edit and delete.
5. Visualise spending by category with Chart.js.
6. Provide date and category filters.
7. Export transactions to CSV.
8. Keep data between visits with `localStorage`.
9. Make the interface fully responsive.

All nine objectives were met.

## 3. Features

| Feature | Description |
|---|---|
| Summary cards | Balance, total income and total expenses, with transaction counts |
| Transaction form | One form for adding and editing; the category list changes with the income/expense switch |
| Validation | Name required, amount above zero, valid date; errors appear inline |
| History table | Sortable by date or amount; edit and delete buttons on each row; delete asks for confirmation |
| Category chart | Doughnut chart of expenses with a breakdown list of amounts and percentages |
| Monthly chart | Income and expenses side by side for up to the last 12 months; tooltip shows the net |
| Filters | Type, category, preset or custom date range, and name search |
| CSV export | Exports the filtered transactions; expenses are written as negative amounts |
| Persistence | Transactions and theme choice saved in `localStorage` |
| Dark mode | Follows the system setting; a toggle overrides it |
| Responsive layout | Breakpoints at 1080px, 900px and 640px; on phones the table becomes stacked cards |
| Sample data | Loads six months of example transactions for demos |

## 4. System design

### 4.1 File structure

The app uses three files, as required:

- **index.html:** the structure of the page (header, summary, filters, form, charts, history).
- **style.css:** design tokens (colours, spacing, radii) as CSS custom properties, then components, then responsive rules.
- **script.js:** all behaviour, wrapped in a single function so nothing leaks into the global scope.

### 4.2 JavaScript architecture

`script.js` is organised into five layers, each with one job:

1. **Config:** category lists, chart colours, and helpers for formatting money and dates.
2. **Store:** the single source of truth. It loads, saves, adds, updates and removes transactions in `localStorage`, and it validates stored records on load so corrupted data cannot break the app.
3. **Selectors:** pure functions that take data and return results without side effects: `filterTransactions`, `computeTotals`, `spendingByCategory`, `monthlyTotals`, `sortTransactions` and `toCSV`. Because they are pure, they are easy to reason about and to test.
4. **UI:** functions that render the summary, table, charts and legend from the current data and filters.
5. **Controllers:** connect user actions (form submit, filter changes, row buttons, export, theme toggle) to the store and trigger a re-render.

Every change follows the same flow: **user action → Store update → `UI.render()`**. Rendering always starts from the stored data and the current filters, so the summary, charts and table can never disagree with each other.

### 4.3 Data model

Each transaction is stored as:

```json
{
  "id": "uuid",
  "type": "income | expense",
  "name": "Groceries",
  "amount": 280.00,
  "category": "Food & Dining",
  "date": "2026-12-06",
  "createdAt": 1766000000000
}
```

Amounts are always stored as positive numbers; the `type` field decides whether they add to or subtract from the balance.

## 5. Implementation highlights

### 5.1 Accurate calculations

JavaScript numbers are floating point, so `0.1 + 0.2` gives `0.30000000000000004`. To avoid this, SpendWise converts every amount to whole cents before adding, then converts back for display:

```js
const toCents = (n) => Math.round(Number(n) * 100);
const fromCents = (c) => c / 100;
```

Balance is calculated as `income − expenses` in cents.

### 5.2 Dates without time-zone bugs

`Date.toISOString()` uses UTC, which can shift a date by one day depending on the user's time zone. SpendWise builds `YYYY-MM-DD` strings from local date parts instead. Because that format sorts in calendar order, date filters can compare strings directly.

### 5.3 Consistent chart colours

Each expense category has its own fixed colour, so "Housing" is always the same colour whatever filters are active. The palette was chosen to stay distinguishable for people with colour-vision deficiencies, and a separate set of shades is used in dark mode. A breakdown list next to the doughnut chart shows the exact values, so the chart is not the only way to read the data.

### 5.4 Safe rendering and export

- Transaction names are escaped before being inserted into the page, which prevents HTML or script injection.
- CSV cells containing commas, quotes or line breaks are quoted correctly, and the file starts with a UTF-8 BOM so Excel shows special characters properly.

### 5.5 Responsive design

The layout uses CSS Grid and Flexbox. On narrow screens the summary cards stack, the filters wrap into two columns, the form moves above the charts, and the history table turns into stacked cards so nothing needs horizontal scrolling.

## 6. Testing

| Test | Result |
|---|---|
| Totals with sample data: income 6 × $4,200 + 3 × $850 = $27,750 | Passed |
| Balance = income − expenses ($27,750.00 − $13,343.63 = $14,406.37) | Passed |
| Category percentages add up to 100% | Passed |
| Desktop layout (1280px) renders without overlap | Passed |
| Mobile layout has no horizontal overflow | Passed, after a fix (see section 7) |
| JavaScript syntax check (`node --check`) | Passed |

Layout tests were done with headless Microsoft Edge screenshots.

## 7. Challenges and solutions

| Challenge | Solution |
|---|---|
| The page scrolled sideways on narrow screens | Grid items grew to fit the chart canvas. Fixed with `min-width: 0` and `minmax(0, 1fr)` columns. |
| Hidden radio buttons in the Expense/Income switch spilled outside the page | They were absolutely positioned without a positioned parent. Fixed by making the switch `position: relative`. |
| Elements marked `hidden` still showed on mobile | Component `display` rules overrode the `hidden` attribute. Fixed with a global `[hidden] { display: none !important; }` rule. |
| Floating-point rounding in totals | All sums are done in integer cents. |

## 8. Limitations

- Data lives only in one browser on one device; clearing browser data deletes it.
- There is a single currency (USD by default, changeable in `script.js`).
- There are no user accounts, budgets or recurring transactions.

## 9. Future improvements

- Monthly budgets per category, with alerts when a budget is close to being exceeded
- Recurring transactions (rent, salary, subscriptions)
- CSV import to restore or migrate data
- Optional cloud sync so data is shared across devices
- Multi-currency support
- Installable app (PWA) with offline support

## 10. Conclusion

SpendWise meets all of its objectives: users can record, edit, delete, filter, chart and export their transactions, and the data is kept between visits. The layered JavaScript design keeps the code readable and reusable, and doing money calculations in cents keeps the totals accurate. The project shows that a polished, responsive finance dashboard can be built with HTML, CSS and vanilla JavaScript alone.
