# SpendWise

A modern personal finance tracker built with plain HTML, CSS and JavaScript. Record income and expenses, see where your money goes, and export your data. No build step, no backend, no sign-up.

**Live demo:** https://temitope616.github.io/spendwise/

![SpendWise dashboard](docs/screenshot.png)

## Features

- **Dashboard summary:** current balance, total income and total expenses, each with a transaction count
- **Add, edit and delete transactions:** name, amount, category, date, and income/expense type
- **Charts (Chart.js):**
  - Spending by category (doughnut chart with a breakdown list of amounts and percentages)
  - Income vs expenses by month (bar chart with the monthly net in the tooltip)
- **Filters:** type, category, period (this month, last 30 days, this year, custom range) and a name search. Filters update the summary, charts and history together.
- **Sorting:** history sorts by date or by amount
- **CSV export:** downloads the transactions that match the current filters
- **Persistence:** data is saved in the browser's `localStorage`
- **Dark mode:** follows your system setting until you choose a theme with the toggle
- **Responsive:** works on phones, tablets and desktops
- **Sample data:** one click fills an empty app with six months of example data

## Getting started

No installation is needed.

```bash
git clone https://github.com/temitope616/spendwise.git
cd spendwise
```

Then open `index.html` in a browser. Chart.js and the Inter font load from a CDN, so you need an internet connection the first time.

## Project structure

```
spendwise/
├── index.html      # Page layout and markup
├── style.css       # Theme tokens, components, responsive rules
├── script.js       # App logic: store, calculations, rendering, events
├── docs/
│   └── screenshot.png
├── README.md
└── REPORT.md       # Project report
```

## How it works

`script.js` is split into five layers:

| Layer | Responsibility |
|---|---|
| Config | Categories, colors, currency and date formatting helpers |
| Store | Create, read, update and delete transactions, saved to `localStorage` |
| Selectors | Pure functions for filtering, totals, grouping by category or month, sorting and CSV |
| UI | Renders the summary cards, table, charts and legend |
| Controllers | Form, filters, table actions, export, theme |

All money arithmetic is done in integer cents to avoid floating-point rounding errors.

To change the currency, edit `CURRENCY` and `LOCALE` at the top of `script.js`.

## Tech stack

- HTML5, CSS3 (custom properties, grid, flexbox)
- Vanilla JavaScript (ES2020)
- [Chart.js 4](https://www.chartjs.org/)
