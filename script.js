/* =========================================================
   SpendWise — personal finance tracker
   Vanilla JS. Structure:
     1. Config      – categories, colors, formatting
     2. Store       – localStorage-backed transaction CRUD
     3. Selectors   – pure functions: filtering, totals, grouping
     4. UI          – rendering (summary, table, charts, legend)
     5. Controllers – form, filters, export, theme
   ========================================================= */

(() => {
  'use strict';

  /* ---------- 1. Config ---------- */

  const STORAGE_KEY = 'spendwise.transactions.v1';
  const THEME_KEY = 'spendwise.theme';
  const CURRENCY = 'USD';
  const LOCALE = 'en-US';

  // Expense categories each own a fixed categorical slot, so a category keeps its
  // color no matter which filters are active. [light, dark] per slot.
  const EXPENSE_CATEGORIES = [
    { name: 'Food & Dining',  color: ['#257de0', '#338ced'] },
    { name: 'Housing',        color: ['#f47230', '#e76624'] },
    { name: 'Transport',      color: ['#00b894', '#00a888'] },
    { name: 'Utilities',      color: ['#f2a600', '#d28e05'] },
    { name: 'Shopping',       color: ['#ee7fac', '#e24d8b'] },
    { name: 'Health',         color: ['#008a17', '#0aac23'] },
    { name: 'Entertainment',  color: ['#6a4ce2', '#9887ef'] },
    { name: 'Other',          color: ['#ec4647', '#eb6263'] },
  ];
  const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Investments', 'Gifts', 'Other Income'];

  const money = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY });
  const fmtMoney = (n) => money.format(n);
  const fmtDate = (iso) =>
    new Date(iso + 'T00:00:00').toLocaleDateString(LOCALE, { month: 'short', day: 'numeric', year: 'numeric' });
  const fmtMonth = (key) =>
    new Date(key + '-01T00:00:00').toLocaleDateString(LOCALE, { month: 'short', year: '2-digit' });

  // Local-date ISO string (YYYY-MM-DD) — avoids UTC off-by-one from toISOString().
  const toISODate = (d) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const todayISO = () => toISODate(new Date());

  // All arithmetic in integer cents to avoid floating-point drift.
  const toCents = (n) => Math.round(Number(n) * 100);
  const fromCents = (c) => c / 100;

  const uid = () =>
    (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  const escapeHTML = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const $ = (id) => document.getElementById(id);

  const isDark = () => {
    const t = document.documentElement.getAttribute('data-theme');
    if (t) return t === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  };
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  const categoryColor = (name) => {
    const cat = EXPENSE_CATEGORIES.find((c) => c.name === name);
    if (cat) return cat.color[isDark() ? 1 : 0];
    return cssVar('--income'); // income categories share the income color
  };

  /* ---------- 2. Store ---------- */

  const Store = {
    items: [],

    load() {
      try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        this.items = Array.isArray(raw) ? raw.filter(Store.isValid) : [];
      } catch {
        this.items = [];
      }
    },
    save() {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.items));
    },
    isValid(t) {
      return t && typeof t.id === 'string' && (t.type === 'income' || t.type === 'expense') &&
        typeof t.name === 'string' && Number.isFinite(t.amount) && t.amount > 0 &&
        /^\d{4}-\d{2}-\d{2}$/.test(t.date) && typeof t.category === 'string';
    },
    add(data) {
      const tx = { id: uid(), ...data, createdAt: Date.now() };
      this.items.push(tx);
      this.save();
      return tx;
    },
    update(id, data) {
      const i = this.items.findIndex((t) => t.id === id);
      if (i === -1) return null;
      this.items[i] = { ...this.items[i], ...data };
      this.save();
      return this.items[i];
    },
    remove(id) {
      this.items = this.items.filter((t) => t.id !== id);
      this.save();
    },
    get(id) {
      return this.items.find((t) => t.id === id);
    },
  };

  /* ---------- 3. Selectors (pure) ---------- */

  const filterTransactions = (items, f) => {
    const q = f.search.trim().toLowerCase();
    return items.filter((t) =>
      (f.type === 'all' || t.type === f.type) &&
      (f.category === 'all' || t.category === f.category) &&
      (!f.from || t.date >= f.from) &&
      (!f.to || t.date <= f.to) &&
      (!q || t.name.toLowerCase().includes(q))
    );
  };

  const computeTotals = (items) => {
    let income = 0, expense = 0, incomeCount = 0, expenseCount = 0;
    for (const t of items) {
      if (t.type === 'income') { income += toCents(t.amount); incomeCount++; }
      else { expense += toCents(t.amount); expenseCount++; }
    }
    return {
      income: fromCents(income),
      expense: fromCents(expense),
      balance: fromCents(income - expense),
      incomeCount,
      expenseCount,
    };
  };

  // Expense totals per category, in the fixed category order, zero rows dropped.
  const spendingByCategory = (items) => {
    const sums = new Map();
    for (const t of items) {
      if (t.type !== 'expense') continue;
      sums.set(t.category, (sums.get(t.category) || 0) + toCents(t.amount));
    }
    const known = EXPENSE_CATEGORIES.map((c) => c.name);
    return [...sums.entries()]
      .sort((a, b) => known.indexOf(a[0]) - known.indexOf(b[0]))
      .map(([name, cents]) => ({ name, total: fromCents(cents) }));
  };

  // Income and expense per month for the most recent `limit` months in the data.
  const monthlyTotals = (items, limit = 12) => {
    const map = new Map();
    for (const t of items) {
      const key = t.date.slice(0, 7);
      const m = map.get(key) || { income: 0, expense: 0 };
      m[t.type] += toCents(t.amount);
      map.set(key, m);
    }
    return [...map.keys()].sort().slice(-limit).map((key) => ({
      key,
      income: fromCents(map.get(key).income),
      expense: fromCents(map.get(key).expense),
    }));
  };

  const sortTransactions = (items, mode) => {
    const [field, dir] = mode.split('-');
    const sign = dir === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      const primary = field === 'amount'
        ? a.amount - b.amount
        : a.date.localeCompare(b.date);
      return sign * (primary || (a.createdAt || 0) - (b.createdAt || 0));
    });
  };

  const toCSV = (items) => {
    const cell = (v) => {
      const s = String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Date', 'Name', 'Type', 'Category', 'Amount'];
    const rows = items.map((t) => [
      t.date, t.name, t.type, t.category,
      (t.type === 'expense' ? -t.amount : t.amount).toFixed(2),
    ]);
    return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  };

  /* ---------- 4. UI ---------- */

  const state = {
    editingId: null,
    filters: { type: 'all', category: 'all', from: '', to: '', search: '' },
    sort: 'date-desc',
  };

  const charts = { category: null, monthly: null };

  const icons = {
    edit: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zm17.7-10.2a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>',
    del: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>',
  };

  const UI = {
    render() {
      const visible = filterTransactions(Store.items, state.filters);
      UI.renderSummary(visible);
      UI.renderTable(visible);
      UI.renderCategoryChart(visible);
      UI.renderMonthlyChart(visible);
    },

    renderSummary(items) {
      const t = computeTotals(items);
      $('balanceValue').textContent = fmtMoney(t.balance);
      $('incomeValue').textContent = fmtMoney(t.income);
      $('expenseValue').textContent = fmtMoney(t.expense);
      $('incomeCount').textContent = `${t.incomeCount} transaction${t.incomeCount === 1 ? '' : 's'}`;
      $('expenseCount').textContent = `${t.expenseCount} transaction${t.expenseCount === 1 ? '' : 's'}`;
      $('balanceSub').textContent = isFiltered() ? 'Filtered view' : 'All transactions';
    },

    renderTable(items) {
      const body = $('txBody');
      const rows = sortTransactions(items, state.sort);
      body.innerHTML = rows.map((t) => {
        const sign = t.type === 'income' ? '+' : '−';
        return `
          <tr data-id="${t.id}">
            <td class="cell-name"><span class="tx-name">${escapeHTML(t.name)}</span></td>
            <td class="cell-cat"><span class="badge"><i style="background:${categoryColor(t.category)}"></i>${escapeHTML(t.category)}</span></td>
            <td class="cell-date">${fmtDate(t.date)}</td>
            <td class="num amount-${t.type}">${sign}${fmtMoney(t.amount)}</td>
            <td class="cell-actions">
              <div class="row-actions">
                <button type="button" class="edit" data-action="edit" aria-label="Edit ${escapeHTML(t.name)}" title="Edit">${icons.edit}</button>
                <button type="button" class="del" data-action="delete" aria-label="Delete ${escapeHTML(t.name)}" title="Delete">${icons.del}</button>
              </div>
            </td>
          </tr>`;
      }).join('');

      const hasAny = Store.items.length > 0;
      $('emptyState').hidden = hasAny;
      $('noMatch').hidden = !hasAny || rows.length > 0;
      document.querySelector('.tx-table').hidden = rows.length === 0;
    },

    chartTheme() {
      return {
        text: cssVar('--text-secondary'),
        grid: cssVar('--grid'),
        surface: cssVar('--surface-1'),
        income: cssVar('--income'),
        expense: cssVar('--expense'),
      };
    },

    tooltipBase(theme) {
      return {
        backgroundColor: isDark() ? '#2a2b2e' : '#ffffff',
        titleColor: isDark() ? '#efefef' : '#191919',
        bodyColor: isDark() ? '#efefef' : '#191919',
        borderColor: theme.grid,
        borderWidth: 1,
        padding: 10,
        boxPadding: 4,
        usePointStyle: true,
      };
    },

    renderCategoryChart(items) {
      const data = spendingByCategory(items);
      const total = data.reduce((s, d) => s + toCents(d.total), 0);
      const empty = data.length === 0;
      $('catEmpty').hidden = !empty;
      document.querySelector('.chart-card .chart-body').hidden = empty;
      $('catTotal').textContent = empty ? '' : fmtMoney(fromCents(total));

      // Legend doubles as the data table for the chart.
      $('categoryLegend').innerHTML = data.map((d) => {
        const pct = total ? (toCents(d.total) / total) * 100 : 0;
        return `<li><i class="swatch" style="background:${categoryColor(d.name)}"></i>
          <span>${escapeHTML(d.name)}</span>
          <span class="pct">${pct.toFixed(1)}%</span>
          <span class="amt">${fmtMoney(d.total)}</span></li>`;
      }).join('');

      if (typeof Chart === 'undefined') return;
      const theme = UI.chartTheme();
      const dataset = {
        data: data.map((d) => d.total),
        backgroundColor: data.map((d) => categoryColor(d.name)),
        borderColor: theme.surface,
        borderWidth: 2,
        hoverOffset: 6,
      };

      if (!charts.category) {
        charts.category = new Chart($('categoryChart'), {
          type: 'doughnut',
          data: { labels: data.map((d) => d.name), datasets: [dataset] },
          options: {
            cutout: '68%',
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                ...UI.tooltipBase(theme),
                callbacks: {
                  label: (ctx) => {
                    const sum = ctx.dataset.data.reduce((a, b) => a + b, 0);
                    const pct = sum ? ((ctx.parsed / sum) * 100).toFixed(1) : 0;
                    return ` ${ctx.label}: ${fmtMoney(ctx.parsed)} (${pct}%)`;
                  },
                },
              },
            },
          },
        });
      } else {
        charts.category.data.labels = data.map((d) => d.name);
        charts.category.data.datasets[0] = dataset;
        Object.assign(charts.category.options.plugins.tooltip, UI.tooltipBase(theme));
        charts.category.update();
      }
    },

    renderMonthlyChart(items) {
      const data = monthlyTotals(items);
      const empty = data.length === 0;
      $('monthEmpty').hidden = !empty;
      document.querySelector('.chart-bar').hidden = empty;
      if (typeof Chart === 'undefined') return;

      const theme = UI.chartTheme();
      const barStyle = {
        borderRadius: { topLeft: 4, topRight: 4 },
        borderSkipped: 'bottom',
        borderColor: theme.surface,
        borderWidth: { left: 1, right: 1 },
        maxBarThickness: 28,
        categoryPercentage: 0.7,
        barPercentage: 0.9,
      };
      const datasets = [
        { label: 'Income', data: data.map((d) => d.income), backgroundColor: theme.income, ...barStyle },
        { label: 'Expenses', data: data.map((d) => d.expense), backgroundColor: theme.expense, ...barStyle },
      ];
      const labels = data.map((d) => fmtMonth(d.key));
      const scales = {
        x: { grid: { display: false }, border: { color: theme.grid }, ticks: { color: theme.text } },
        y: {
          beginAtZero: true,
          grid: { color: theme.grid },
          border: { display: false },
          ticks: {
            color: theme.text,
            maxTicksLimit: 5,
            callback: (v) => new Intl.NumberFormat(LOCALE, {
              style: 'currency', currency: CURRENCY, notation: 'compact', maximumFractionDigits: 1,
            }).format(v),
          },
        },
      };

      if (!charts.monthly) {
        charts.monthly = new Chart($('monthlyChart'), {
          type: 'bar',
          data: { labels, datasets },
          options: {
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales,
            plugins: {
              legend: { display: false },
              tooltip: {
                ...UI.tooltipBase(theme),
                callbacks: {
                  label: (ctx) => ` ${ctx.dataset.label}: ${fmtMoney(ctx.parsed.y)}`,
                  footer: (list) => {
                    const inc = list.find((i) => i.datasetIndex === 0)?.parsed.y || 0;
                    const exp = list.find((i) => i.datasetIndex === 1)?.parsed.y || 0;
                    return `Net: ${fmtMoney(fromCents(toCents(inc) - toCents(exp)))}`;
                  },
                },
              },
            },
          },
        });
      } else {
        charts.monthly.data.labels = labels;
        charts.monthly.data.datasets = datasets;
        charts.monthly.options.scales = scales;
        Object.assign(charts.monthly.options.plugins.tooltip, UI.tooltipBase(theme));
        charts.monthly.update();
      }
    },

    toast(msg) {
      const el = $('toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(UI._toastTimer);
      UI._toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
    },
  };

  const isFiltered = () => {
    const f = state.filters;
    return f.type !== 'all' || f.category !== 'all' || f.from || f.to || f.search.trim();
  };

  /* ---------- 5. Controllers ---------- */

  const fillSelect = (select, groups, selected) => {
    select.innerHTML = groups.map((g) => {
      const opts = g.options.map((o) =>
        `<option value="${escapeHTML(o.value)}"${o.value === selected ? ' selected' : ''}>${escapeHTML(o.label)}</option>`
      ).join('');
      return g.label ? `<optgroup label="${escapeHTML(g.label)}">${opts}</optgroup>` : opts;
    }).join('');
  };

  const asOptions = (names) => names.map((n) => ({ value: n, label: n }));

  /* --- Form --- */
  const Form = {
    el: $('txForm'),

    type() {
      return this.el.querySelector('input[name="type"]:checked').value;
    },

    syncCategories(selected) {
      const names = this.type() === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES.map((c) => c.name);
      fillSelect($('txCategory'), [{ options: asOptions(names) }], selected || names[0]);
    },

    read() {
      return {
        type: this.type(),
        name: $('txName').value.trim(),
        amount: Number($('txAmount').value),
        category: $('txCategory').value,
        date: $('txDate').value,
      };
    },

    validate(d) {
      const errors = [];
      const mark = (id, bad) => $(id).setAttribute('aria-invalid', bad ? 'true' : 'false');
      mark('txName', !d.name); if (!d.name) errors.push('a name');
      const badAmt = !Number.isFinite(d.amount) || d.amount <= 0;
      mark('txAmount', badAmt); if (badAmt) errors.push('an amount above 0');
      const badDate = !/^\d{4}-\d{2}-\d{2}$/.test(d.date);
      mark('txDate', badDate); if (badDate) errors.push('a date');
      $('formError').textContent = errors.length ? `Please enter ${errors.join(', ')}.` : '';
      return errors.length === 0;
    },

    reset() {
      state.editingId = null;
      this.el.reset();
      $('typeExpense').checked = true;
      this.syncCategories();
      $('txDate').value = todayISO();
      $('formError').textContent = '';
      this.el.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
      $('formTitle').textContent = 'Add transaction';
      $('submitBtn').textContent = 'Add transaction';
      $('cancelEdit').hidden = true;
      document.querySelector('.form-card').classList.remove('editing');
    },

    startEdit(id) {
      const t = Store.get(id);
      if (!t) return;
      state.editingId = id;
      $(t.type === 'income' ? 'typeIncome' : 'typeExpense').checked = true;
      this.syncCategories(t.category);
      $('txName').value = t.name;
      $('txAmount').value = t.amount.toFixed(2);
      $('txDate').value = t.date;
      $('formTitle').textContent = 'Edit transaction';
      $('submitBtn').textContent = 'Save changes';
      $('cancelEdit').hidden = false;
      const card = document.querySelector('.form-card');
      card.classList.add('editing');
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('txName').focus({ preventScroll: true });
    },

    submit(e) {
      e.preventDefault();
      const data = this.read();
      if (!this.validate(data)) return;
      data.amount = fromCents(toCents(data.amount)); // normalise to 2 dp

      if (state.editingId) {
        Store.update(state.editingId, data);
        UI.toast('Transaction updated');
      } else {
        Store.add(data);
        UI.toast(`${data.type === 'income' ? 'Income' : 'Expense'} added`);
      }
      this.reset();
      Filters.syncCategoryOptions();
      UI.render();
    },

    init() {
      this.el.addEventListener('submit', (e) => this.submit(e));
      this.el.querySelectorAll('input[name="type"]').forEach((r) =>
        r.addEventListener('change', () => this.syncCategories())
      );
      $('cancelEdit').addEventListener('click', () => this.reset());
      this.reset();
    },
  };

  /* --- Filters --- */
  const Filters = {
    // Category options follow the type filter; categories present only in
    // stored data (e.g. from an older version) are still offered.
    syncCategoryOptions() {
      const type = state.filters.type;
      const used = new Set(Store.items.map((t) => t.category));
      const expense = EXPENSE_CATEGORIES.map((c) => c.name);
      const income = [...INCOME_CATEGORIES];
      used.forEach((c) => { if (!expense.includes(c) && !income.includes(c)) expense.push(c); });

      const groups = [{ options: [{ value: 'all', label: 'All categories' }] }];
      if (type !== 'income') groups.push({ label: 'Expenses', options: asOptions(expense) });
      if (type !== 'expense') groups.push({ label: 'Income', options: asOptions(income) });

      const valid = groups.some((g) => g.options.some((o) => o.value === state.filters.category));
      if (!valid) state.filters.category = 'all';
      fillSelect($('filterCategory'), groups, state.filters.category);
    },

    applyRange(range) {
      const now = new Date();
      let from = '', to = '';
      if (range === 'month') {
        from = toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
        to = toISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
      } else if (range === 'last30') {
        const start = new Date(now);
        start.setDate(start.getDate() - 29);
        from = toISODate(start);
        to = toISODate(now);
      } else if (range === 'year') {
        from = `${now.getFullYear()}-01-01`;
        to = `${now.getFullYear()}-12-31`;
      }
      if (range !== 'custom') {
        $('filterFrom').value = from;
        $('filterTo').value = to;
        state.filters.from = from;
        state.filters.to = to;
      }
    },

    reset() {
      state.filters = { type: 'all', category: 'all', from: '', to: '', search: '' };
      $('filterType').value = 'all';
      $('filterRange').value = 'all';
      $('filterFrom').value = '';
      $('filterTo').value = '';
      $('filterSearch').value = '';
      this.syncCategoryOptions();
      UI.render();
    },

    init() {
      $('filterType').addEventListener('change', (e) => {
        state.filters.type = e.target.value;
        this.syncCategoryOptions();
        UI.render();
      });
      $('filterCategory').addEventListener('change', (e) => {
        state.filters.category = e.target.value;
        UI.render();
      });
      $('filterRange').addEventListener('change', (e) => {
        this.applyRange(e.target.value);
        UI.render();
      });
      ['filterFrom', 'filterTo'].forEach((id) =>
        $(id).addEventListener('change', () => {
          let from = $('filterFrom').value, to = $('filterTo').value;
          if (from && to && from > to) { [from, to] = [to, from]; $('filterFrom').value = from; $('filterTo').value = to; }
          state.filters.from = from;
          state.filters.to = to;
          $('filterRange').value = from || to ? 'custom' : 'all';
          UI.render();
        })
      );
      let searchTimer;
      $('filterSearch').addEventListener('input', (e) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { state.filters.search = e.target.value; UI.render(); }, 150);
      });
      $('resetFilters').addEventListener('click', () => this.reset());
      $('sortBy').addEventListener('change', (e) => { state.sort = e.target.value; UI.render(); });
      this.syncCategoryOptions();
    },
  };

  /* --- Table actions (event delegation) --- */
  const initTableActions = () => {
    $('txBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const id = btn.closest('tr').dataset.id;
      const tx = Store.get(id);
      if (!tx) return;

      if (btn.dataset.action === 'edit') {
        Form.startEdit(id);
      } else if (btn.dataset.action === 'delete') {
        if (!confirm(`Delete "${tx.name}" (${fmtMoney(tx.amount)})?`)) return;
        Store.remove(id);
        if (state.editingId === id) Form.reset();
        Filters.syncCategoryOptions();
        UI.render();
        UI.toast('Transaction deleted');
      }
    });
  };

  /* --- CSV export --- */
  const exportCSV = () => {
    const items = sortTransactions(filterTransactions(Store.items, state.filters), 'date-asc');
    if (!items.length) { UI.toast('Nothing to export'); return; }
    const blob = new Blob(['\uFEFF' + toCSV(items)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: `spendwise-transactions-${todayISO()}.csv`,
    });
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    UI.toast(`Exported ${items.length} transaction${items.length === 1 ? '' : 's'}`);
  };

  /* --- Theme --- */
  const initTheme = () => {
    $('themeBtn').addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem(THEME_KEY, next);
      UI.render();
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (!localStorage.getItem(THEME_KEY)) UI.render();
    });
  };

  /* --- Sample data --- */
  const loadSampleData = () => {
    const now = new Date();
    const day = (monthsAgo, d) => toISODate(new Date(now.getFullYear(), now.getMonth() - monthsAgo, d));
    const samples = [];
    for (let m = 5; m >= 0; m--) {
      const maxDay = m === 0 ? now.getDate() : 28;
      const d = (n) => day(m, Math.min(n, maxDay));
      samples.push(
        { type: 'income', name: 'Monthly salary', amount: 4200, category: 'Salary', date: d(1) },
        { type: 'expense', name: 'Rent', amount: 1450, category: 'Housing', date: d(1) },
        { type: 'expense', name: 'Groceries', amount: 280 + m * 17.35, category: 'Food & Dining', date: d(6) },
        { type: 'expense', name: 'Electricity & internet', amount: 135.4, category: 'Utilities', date: d(9) },
        { type: 'expense', name: 'Metro pass', amount: 96, category: 'Transport', date: d(3) },
        { type: 'expense', name: 'Dinner out', amount: 62.5 + m * 8, category: 'Food & Dining', date: d(14) },
      );
      if (m % 2 === 0) samples.push({ type: 'income', name: 'Design project', amount: 850, category: 'Freelance', date: d(18) });
      if (m % 2 === 1) samples.push({ type: 'expense', name: 'Concert tickets', amount: 120, category: 'Entertainment', date: d(20) });
      if (m % 3 === 0) samples.push({ type: 'expense', name: 'New sneakers', amount: 139.99, category: 'Shopping', date: d(22) });
      if (m === 2) samples.push({ type: 'expense', name: 'Dentist', amount: 180, category: 'Health', date: d(11) });
    }
    samples.forEach((s, i) => Store.items.push({
      id: uid(), ...s, amount: fromCents(toCents(s.amount)), createdAt: Date.now() + i,
    }));
    Store.save();
    Filters.syncCategoryOptions();
    UI.render();
    UI.toast('Sample data loaded');
  };

  /* ---------- Boot ---------- */
  const init = () => {
    if (typeof Chart !== 'undefined') {
      Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
      Chart.defaults.font.size = 12;
    }
    Store.load();
    Form.init();
    Filters.init();
    initTableActions();
    initTheme();
    $('exportBtn').addEventListener('click', exportCSV);
    $('sampleBtn').addEventListener('click', loadSampleData);
    UI.render();
  };

  document.addEventListener('DOMContentLoaded', init);
})();
