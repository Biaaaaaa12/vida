'use strict';

/* Vida — Phase 1: payments, categories, inbox, dashboard, history, backup.
   All data lives in this browser's localStorage on this device only. */
(() => {
  const STORAGE_KEY = 'vida:data:v1';
  const DAY_MS = 864e5;
  const WEEK_MS = 7 * DAY_MS;

  const CATEGORIES = [
    { id: 'groceries', name: 'Groceries',     emoji: '🛒', color: '#3f9a63' },
    { id: 'meal-out',  name: 'Meal out',      emoji: '🍽️', color: '#d4862f' },
    { id: 'delivery',  name: 'Delivery meal', emoji: '🛵', color: '#cf5a43' },
    { id: 'drinks',    name: 'Drinks',        emoji: '🥤', color: '#8a63d2' },
    { id: 'clothes',   name: 'Clothes',       emoji: '👕', color: '#3b82c4' },
    { id: 'transport', name: 'Transport',     emoji: '🚆', color: '#6b7685' },
  ];
  const CAT = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
  const UNCAT = { id: null, name: 'Uncategorised', emoji: '❔', color: 'var(--muted-bar)' };

  const TITLES = { home: 'Vida', inbox: 'Inbox', history: 'History', settings: 'Settings' };

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
  const money = pence => gbp.format(pence / 100);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const catOf = p => CAT[p.category] || UNCAT;
  const sum = list => list.reduce((t, p) => t + p.amount, 0);
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toLocalInput = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  /** "£12.50", "12,50", "1,234.50" → pence (integer) or NaN */
  function parseAmount(raw) {
    let s = String(raw ?? '').replace(/[^\d.,-]/g, '');
    if (s.includes('.') && s.includes(',')) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? Math.round(n * 100) : NaN;
  }

  function timeLabel(iso) {
    const d = new Date(iso);
    const today = startOfDay(new Date());
    const diff = Math.round((today - startOfDay(d)) / DAY_MS);
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (diff === 0) return `Today ${time}`;
    if (diff === 1) return `Yesterday ${time}`;
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ` ${time}`;
  }

  function dayLabel(d) {
    const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / DAY_MS);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-GB', opts);
  }

  /* ---------- Storage ---------- */
  let storageOk = true;

  const fresh = () => ({ version: 1, payments: [], settings: { lastBackupAt: null, backupSnoozeUntil: null } });

  function normalise(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.payments)) throw new Error('Not a Vida backup');
    const payments = d.payments
      .filter(p => p && Number.isFinite(p.amount) && p.date && !Number.isNaN(new Date(p.date).getTime()))
      .map(p => ({
        id: String(p.id || uid()),
        shop: String(p.shop || 'Unknown').slice(0, 80),
        amount: Math.round(p.amount),
        date: new Date(p.date).toISOString(),
        category: CAT[p.category] ? p.category : null,
        note: String(p.note || '').slice(0, 140),
        createdAt: p.createdAt || new Date().toISOString(),
      }));
    const s = d.settings || {};
    return { version: 1, payments, settings: { lastBackupAt: s.lastBackupAt || null, backupSnoozeUntil: s.backupSnoozeUntil || null } };
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch { storageOk = false; return fresh(); }
    if (!raw) return fresh();
    try { return normalise(JSON.parse(raw)); }
    catch {
      // Keep the unreadable copy rather than overwriting it.
      try { localStorage.setItem(`${STORAGE_KEY}:unreadable:${Date.now()}`, raw); } catch {}
      return fresh();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      storageOk = true;
    } catch {
      storageOk = false;
      toast('Couldn’t save on this device. Export a backup from Settings.');
    }
  }

  let persistAsked = false;
  function askPersist() {
    if (persistAsked) return;
    persistAsked = true;
    navigator.storage?.persist?.().catch(() => {});
  }

  let data = load();

  /* ---------- UI state ---------- */
  const ui = { tab: 'home', period: 'week', offset: 0, search: '' };
  let editingId = null;
  let categoryTouched = false;

  /* ---------- Periods ---------- */
  function range(type, offset) {
    const now = new Date();
    if (type === 'week') {
      const s = startOfDay(now);
      s.setDate(s.getDate() - ((s.getDay() + 6) % 7) + offset * 7); // Monday
      const e = new Date(s); e.setDate(e.getDate() + 7);
      const last = new Date(e); last.setDate(last.getDate() - 1);
      const label = offset === 0 ? 'This week' : offset === -1 ? 'Last week'
        : `${s.getDate()} ${s.toLocaleDateString('en-GB', { month: 'short' })} – ${last.getDate()} ${last.toLocaleDateString('en-GB', { month: 'short' })}`;
      return { start: s, end: e, label, short: offset === 0 ? 'last week' : 'the week before' };
    }
    const s = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const e = new Date(s.getFullYear(), s.getMonth() + 1, 1);
    const label = offset === 0 ? 'This month' : s.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    return { start: s, end: e, label, short: offset === 0 ? 'last month' : 'the month before' };
  }

  const inRange = r => data.payments.filter(p => { const t = new Date(p.date); return t >= r.start && t < r.end; });
  const byDateDesc = (a, b) => new Date(b.date) - new Date(a.date);
  const uncategorised = () => data.payments.filter(p => !p.category).sort(byDateDesc);

  /* ---------- Views ---------- */
  function rowHTML(p, timeOnly = false) {
    const c = catOf(p);
    const when = timeOnly
      ? new Date(p.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      : timeLabel(p.date);
    return `<button class="row" type="button" data-action="edit" data-id="${esc(p.id)}">
      <span class="row-icon" style="--c:${c.color}" aria-hidden="true">${c.emoji}</span>
      <span class="row-main">
        <span class="row-title">${esc(p.shop)}</span>
        <span class="row-sub">${esc(c.name)} · ${esc(when)}${p.note ? ' · ' + esc(p.note) : ''}</span>
      </span>
      <span class="row-amt">${money(p.amount)}</span>
    </button>`;
  }

  function needsBackup() {
    if (!data.payments.length) return false;
    const s = data.settings;
    const now = Date.now();
    if (s.backupSnoozeUntil && now < new Date(s.backupSnoozeUntil).getTime()) return false;
    const since = s.lastBackupAt
      ? new Date(s.lastBackupAt).getTime()
      : Math.min(...data.payments.map(p => new Date(p.createdAt).getTime()));
    return now - since > WEEK_MS;
  }

  function daysChart(r, list) {
    const days = [];
    for (let d = new Date(r.start); d < r.end; d.setDate(d.getDate() + 1)) days.push(new Date(d));
    const totals = days.map(d => sum(list.filter(p => startOfDay(new Date(p.date)).getTime() === d.getTime())));
    const max = Math.max(...totals, 1);
    const todayT = startOfDay(new Date()).getTime();
    const cols = `grid-template-columns: repeat(${days.length}, 1fr)`;
    const bars = totals.map((t, i) => {
      const label = `${dayLabel(days[i])}: ${money(t)}`;
      const cls = ['day-col', t ? '' : 'no-spend', days[i].getTime() === todayT ? 'today' : ''].filter(Boolean).join(' ');
      return `<div class="${cls}" style="height:${t ? Math.max(6, (t / max) * 100) : 4}%" title="${esc(label)}"></div>`;
    }).join('');
    const labels = ui.period === 'week'
      ? days.map(d => `<span>${d.toLocaleDateString('en-GB', { weekday: 'narrow' })}</span>`).join('')
      : days.map(d => `<span>${[1, 8, 15, 22, 29].includes(d.getDate()) ? d.getDate() : ''}</span>`).join('');
    return `<div class="days" style="${cols}" role="img" aria-label="Spending per day">${bars}</div>
            <div class="day-labels" style="${cols}" aria-hidden="true">${labels}</div>`;
  }

  function homeView() {
    if (!data.payments.length) {
      return `<div class="empty">
        <div class="big">👋</div>
        <h2>Welcome to Vida</h2>
        <p>Add your first payment to start seeing where your money goes.</p>
        <button class="btn primary" type="button" data-action="add">Add a payment</button>
      </div>`;
    }

    const r = range(ui.period, ui.offset);
    const prev = range(ui.period, ui.offset - 1);
    const list = inRange(r);
    const total = sum(list);
    const prevTotal = sum(inRange(prev));

    const groups = CATEGORIES
      .map(c => { const ps = list.filter(p => p.category === c.id); return { c, total: sum(ps), count: ps.length }; })
      .filter(g => g.count)
      .sort((a, b) => b.total - a.total);
    const unc = list.filter(p => !p.category);
    if (unc.length) groups.push({ c: UNCAT, total: sum(unc), count: unc.length });
    const max = Math.max(...groups.map(g => g.total), 1);

    const inboxCount = uncategorised().length;
    let banners = '';
    if (needsBackup()) {
      banners += `<div class="banner warn">
        <p><strong>Time for a backup.</strong> Your data only lives on this device.</p>
        <div class="banner-actions">
          <button class="btn secondary" type="button" data-action="snooze-backup">Later</button>
          <button class="btn primary" type="button" data-action="export">Back up</button>
        </div></div>`;
    }
    if (inboxCount) {
      banners += `<div class="banner info">
        <p>${inboxCount} payment${inboxCount > 1 ? 's' : ''} to sort.</p>
        <a class="btn primary" href="#inbox">Sort now</a></div>`;
    }

    const compare = prevTotal ? `${prev.label}: ${money(prevTotal)}` : '';

    const catHTML = groups.length
      ? `<ul class="cat-list">${groups.map(g => `
          <li class="cat-item">
            <span class="cat-name"><span class="swatch" style="--c:${g.c.color}"></span>${esc(g.c.name)}</span>
            <span class="cat-amt">${money(g.total)}</span>
            <span class="cat-meta">
              <span class="bar" aria-hidden="true"><i style="--c:${g.c.color};width:${(g.total / max) * 100}%"></i></span>
              <span>${Math.round((g.total / (total || 1)) * 100)}% · ${g.count} payment${g.count > 1 ? 's' : ''}</span>
            </span>
          </li>`).join('')}</ul>`
      : `<p class="muted small" style="margin:0">No payments in this period.</p>`;

    const recent = [...data.payments].sort(byDateDesc).slice(0, 5);

    return `${banners}
      <div class="segmented" role="group" aria-label="Period">
        <button type="button" data-action="period" data-period="week" aria-pressed="${ui.period === 'week'}">Week</button>
        <button type="button" data-action="period" data-period="month" aria-pressed="${ui.period === 'month'}">Month</button>
      </div>
      <section class="card" aria-label="Spending total">
        <div class="period-nav">
          <button class="icon-btn" type="button" data-action="shift" data-dir="-1" aria-label="Previous ${ui.period}">
            <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
          <h2>${esc(r.label)}</h2>
          <button class="icon-btn" type="button" data-action="shift" data-dir="1" aria-label="Next ${ui.period}" ${ui.offset >= 0 ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
        </div>
        <div class="total">${money(total)}</div>
        <p class="compare">${esc(compare) || '&nbsp;'}</p>
        ${daysChart(r, list)}
      </section>
      <h3 class="section-title">By category</h3>
      <section class="card">${catHTML}</section>
      <h3 class="section-title">Recent</h3>
      <div class="rows">${recent.map(p => rowHTML(p)).join('')}</div>`;
  }

  function inboxView() {
    const list = uncategorised();
    if (!list.length) {
      return `<div class="empty"><div class="big">✨</div><h2>All sorted</h2>
        <p>Payments you save with “Sort later” appear here.</p></div>`;
    }
    return `<p class="muted small" style="margin:0 4px 12px">Tap a category to sort each payment.</p>
      ${list.map(p => `
      <article class="inbox-card" data-id="${esc(p.id)}">
        <div class="inbox-top">
          <div><strong>${esc(p.shop)}</strong><div class="muted small">${esc(timeLabel(p.date))}</div></div>
          <span class="amt">${money(p.amount)}</span>
        </div>
        <div class="chips">
          ${CATEGORIES.map(c => `<button class="chip" type="button" data-action="quick-cat" data-id="${esc(p.id)}" data-cat="${c.id}">
            <span aria-hidden="true">${c.emoji}</span>${esc(c.name)}</button>`).join('')}
          <button class="chip" type="button" data-action="edit" data-id="${esc(p.id)}">Edit…</button>
        </div>
      </article>`).join('')}`;
  }

  function historyListHTML() {
    const q = ui.search.trim().toLowerCase();
    const list = [...data.payments].sort(byDateDesc).filter(p =>
      !q || p.shop.toLowerCase().includes(q) || catOf(p).name.toLowerCase().includes(q) || p.note.toLowerCase().includes(q));
    if (!list.length) {
      return data.payments.length
        ? `<div class="empty"><p>No payments match “${esc(ui.search)}”.</p></div>`
        : `<div class="empty"><div class="big">🧾</div><h2>No payments yet</h2><p>Tap + to add one.</p></div>`;
    }
    const groups = new Map();
    for (const p of list) {
      const key = ymd(new Date(p.date));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    let html = '';
    for (const ps of groups.values()) {
      html += `<div class="rows" style="margin-bottom:12px">
        <div class="day-head"><span>${esc(dayLabel(new Date(ps[0].date)))}</span><span>${money(sum(ps))}</span></div>
        ${ps.map(p => rowHTML(p, true)).join('')}</div>`;
    }
    return html;
  }

  function historyView() {
    return `<input class="search" id="search" type="search" placeholder="Search shops, categories, notes" value="${esc(ui.search)}" aria-label="Search payments">
      <div id="history-list">${historyListHTML()}</div>`;
  }

  function settingsView() {
    const s = data.settings;
    const last = s.lastBackupAt
      ? new Date(s.lastBackupAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'Never';
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return `
      ${storageOk ? '' : `<div class="banner warn"><p><strong>Storage isn’t available.</strong> This browser is blocking saving (for example in a private window), so data will be lost when you close Vida.</p></div>`}
      <h3 class="section-title">Backup</h3>
      <section class="card">
        <p style="margin-top:0">Your data is stored <strong>only on this device</strong>. Save a backup file to iCloud Drive or Files regularly; Vida reminds you weekly.</p>
        <p class="muted small">Last backup: <strong>${esc(last)}</strong> · ${data.payments.length} payment${data.payments.length === 1 ? '' : 's'} stored</p>
        <div class="btn-row">
          <button class="btn primary" type="button" data-action="export">Export backup</button>
          <button class="btn secondary" type="button" data-action="import">Restore backup</button>
        </div>
      </section>

      <h3 class="section-title">Install on iPhone</h3>
      <section class="card">
        ${standalone ? `<p style="margin:0">✅ Vida is installed on your home screen.</p>` : `
        <ol class="steps">
          <li>Open Vida in <strong>Safari</strong>.</li>
          <li>Tap the <strong>Share</strong> button.</li>
          <li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
        </ol>
        <p class="muted small" style="margin-bottom:0">Use Vida from the home-screen icon so your data stays in one place.</p>`}
      </section>

      <h3 class="section-title">Categories</h3>
      <section class="card">
        <div class="chips">${CATEGORIES.map(c => `<span class="chip"><span aria-hidden="true">${c.emoji}</span>${esc(c.name)}</span>`).join('')}</div>
        <p class="muted small" style="margin-bottom:0">Custom categories come in a later update.</p>
      </section>

      <h3 class="section-title">Danger zone</h3>
      <section class="card">
        <button class="btn ghost danger block" type="button" data-action="wipe">Delete all data on this device</button>
      </section>
      <p class="muted small" style="text-align:center">Vida · Phase 1 · Amounts in £ GBP</p>`;
  }

  const VIEWS = { home: homeView, inbox: inboxView, history: historyView, settings: settingsView };

  function render() {
    $('#title').textContent = TITLES[ui.tab];
    $$('.tab').forEach(t => t.setAttribute('aria-current', t.dataset.tab === ui.tab ? 'page' : 'false'));
    $('#view').innerHTML = VIEWS[ui.tab]();
    const n = uncategorised().length;
    const badge = $('#inbox-badge');
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : String(n);
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    el.hidden = false;
    if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.run(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 5000 : 2400);
  }

  /* ---------- Add / edit sheet ---------- */
  const sheet = $('#sheet');
  const form = $('#pay-form');

  $('#f-cats').innerHTML =
    CATEGORIES.map(c => `<label class="chip"><input type="radio" name="category" value="${c.id}"><span aria-hidden="true">${c.emoji}</span>${esc(c.name)}</label>`).join('') +
    `<label class="chip"><input type="radio" name="category" value=""><span aria-hidden="true">⏳</span>Sort later</label>`;

  function setCategory(id) {
    const input = $(`#f-cats input[value="${id || ''}"]`);
    if (input) input.checked = true;
  }

  function openSheet(payment, prefill = {}) {
    editingId = payment ? payment.id : null;
    categoryTouched = !!payment;
    const p = payment || {};
    $('#sheet-title').textContent = payment ? 'Edit payment' : 'Add payment';
    $('#f-amount').value = p.amount != null ? (p.amount / 100).toFixed(2)
      : Number.isFinite(prefill.amount) ? (prefill.amount / 100).toFixed(2) : '';
    $('#f-shop').value = p.shop || prefill.shop || '';
    $('#f-date').value = toLocalInput(p.date ? new Date(p.date) : new Date());
    $('#f-note').value = p.note || '';
    $$('#f-cats input').forEach(i => { i.checked = false; });
    if (payment) setCategory(payment.category);
    else if (prefill.shop) suggestCategory();
    $('#f-delete').hidden = !payment;
    $('#f-error').hidden = true;
    $('#shop-list').innerHTML = [...new Set(data.payments.map(x => x.shop))]
      .sort((a, b) => a.localeCompare(b)).map(s => `<option value="${esc(s)}">`).join('');
    sheet.showModal();
    // Focus the first empty field (amount first) without forcing the keyboard on pre-filled forms.
    const target = !$('#f-amount').value ? $('#f-amount') : !$('#f-shop').value ? $('#f-shop') : null;
    if (target) setTimeout(() => target.focus(), 50);
  }

  function closeSheet() { sheet.close(); editingId = null; }

  /** Pre-select the category last used for this shop. */
  function suggestCategory() {
    if (categoryTouched || editingId) return;
    const shop = $('#f-shop').value.trim().toLowerCase();
    if (!shop) return;
    const match = [...data.payments].sort(byDateDesc).find(p => p.category && p.shop.toLowerCase() === shop);
    $$('#f-cats input').forEach(i => { i.checked = false; });
    if (match) setCategory(match.category);
  }

  $('#f-shop').addEventListener('input', suggestCategory);
  $('#f-cats').addEventListener('change', () => { categoryTouched = true; });
  sheet.addEventListener('click', e => {
    if (e.target === sheet || e.target.closest('[data-close]')) closeSheet();
  });

  form.addEventListener('submit', e => {
    e.preventDefault();
    const amount = parseAmount($('#f-amount').value);
    const shop = $('#f-shop').value.trim();
    const dateVal = $('#f-date').value;
    const date = new Date(dateVal);
    const err = !Number.isFinite(amount) || amount <= 0 ? 'Enter an amount above £0.'
      : amount > 10_000_000 ? 'That amount looks too large.'
      : !shop ? 'Enter the shop name.'
      : !dateVal || Number.isNaN(date.getTime()) ? 'Choose a date and time.'
      : '';
    if (err) { const el = $('#f-error'); el.textContent = err; el.hidden = false; return; }

    const checked = $('#f-cats input:checked');
    const category = checked && checked.value ? checked.value : null;
    const fields = { amount, shop, date: date.toISOString(), category, note: $('#f-note').value.trim() };

    if (editingId) {
      const p = data.payments.find(x => x.id === editingId);
      if (p) Object.assign(p, fields);
    } else {
      data.payments.push({ id: uid(), createdAt: new Date().toISOString(), ...fields });
      askPersist();
    }
    const wasEditing = !!editingId;
    save();
    closeSheet();
    render();
    toast(wasEditing ? 'Payment updated' : category ? `Saved to ${CAT[category].name}` : 'Saved to Inbox');
  });

  $('#f-delete').addEventListener('click', () => {
    const idx = data.payments.findIndex(x => x.id === editingId);
    if (idx < 0) return;
    const [removed] = data.payments.splice(idx, 1);
    save();
    closeSheet();
    render();
    toast('Payment deleted', { label: 'Undo', run: () => { data.payments.push(removed); save(); render(); } });
  });

  /* ---------- Backup ---------- */
  function markBackedUp() {
    data.settings.lastBackupAt = new Date().toISOString();
    data.settings.backupSnoozeUntil = null;
    save();
    render();
  }

  async function exportData() {
    const name = `vida-backup-${ymd(new Date())}.json`;
    const json = JSON.stringify({ app: 'vida', exportedAt: new Date().toISOString(), ...data }, null, 2);
    const file = new File([json], name, { type: 'application/json' });
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare?.({ files: [file] })) {
      try {
        // Share only the file: adding a title makes iOS "Save to Files" save an extra text file.
        await navigator.share({ files: [file] });
        markBackedUp();
        toast('Backup saved');
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    markBackedUp();
    toast('Backup downloaded');
  }

  $('#import-file').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const incoming = normalise(JSON.parse(await file.text()));
      const ok = confirm(`Replace the ${data.payments.length} payment(s) on this device with the ${incoming.payments.length} payment(s) in this backup?`);
      if (!ok) return;
      data = incoming;
      save();
      render();
      toast(`Restored ${incoming.payments.length} payment(s)`);
    } catch {
      toast('That file isn’t a Vida backup.');
    }
  });

  /* ---------- Actions ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const { action, id } = el.dataset;
    switch (action) {
      case 'add': openSheet(null); break;
      case 'edit': { const p = data.payments.find(x => x.id === id); if (p) openSheet(p); break; }
      case 'period': ui.period = el.dataset.period; ui.offset = 0; render(); break;
      case 'shift': ui.offset = Math.min(0, ui.offset + Number(el.dataset.dir)); render(); break;
      case 'quick-cat': {
        const p = data.payments.find(x => x.id === id);
        if (!p) break;
        p.category = el.dataset.cat;
        save();
        const card = el.closest('.inbox-card');
        card?.classList.add('leaving');
        setTimeout(render, card ? 180 : 0);
        toast(`${p.shop} → ${CAT[p.category].name}`, {
          label: 'Undo', run: () => { p.category = null; save(); render(); },
        });
        break;
      }
      case 'export': exportData(); break;
      case 'import': $('#import-file').click(); break;
      case 'snooze-backup':
        data.settings.backupSnoozeUntil = new Date(Date.now() + DAY_MS).toISOString();
        save(); render(); toast('Reminder snoozed until tomorrow');
        break;
      case 'wipe':
        if (confirm('Delete ALL Vida data on this device? This cannot be undone unless you have a backup.')
          && confirm('Are you sure? Every payment will be permanently deleted.')) {
          data = fresh(); save(); render(); toast('All data deleted');
        }
        break;
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'search') {
      ui.search = e.target.value;
      $('#history-list').innerHTML = historyListHTML();
    }
  });

  $('#fab').addEventListener('click', () => openSheet(null));

  /* ---------- Routing ---------- */
  function route() {
    const tab = location.hash.slice(1);
    ui.tab = VIEWS[tab] ? tab : 'home';
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  // Re-render when returning to the app (e.g. a new day began, or data changed in another tab).
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) { data = load(); render(); } });
  window.addEventListener('storage', e => { if (e.key === STORAGE_KEY && !sheet.open) { data = load(); render(); } });

  /* ---------- Links from iPhone Shortcuts (used in Phase 4) ----------
     ?shop=Tesco&amount=12.50          → opens the add sheet pre-filled
     ?shop=Tesco&amount=12.50&later=1  → saves straight to the Inbox    */
  function handleIncoming() {
    const q = new URLSearchParams(location.search);
    if (!q.has('shop') && !q.has('amount')) return;
    const shop = (q.get('shop') || '').trim().slice(0, 80);
    const amount = parseAmount(q.get('amount'));
    history.replaceState(null, '', location.pathname + location.hash);
    if (q.get('later') === '1' && shop && amount > 0) {
      data.payments.push({ id: uid(), createdAt: new Date().toISOString(), shop, amount, date: new Date().toISOString(), category: null, note: '' });
      save();
      location.hash = '#inbox';
      toast(`${shop} saved to Inbox`);
      return;
    }
    openSheet(null, { shop, amount });
  }

  route();
  handleIncoming();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
