'use strict';

/* Vida — Phase 1 + 2: payments, categories, inbox, dashboard, history, backup,
   receipt reading, items, bill splitting and money owed.
   All data lives in this browser's localStorage on this device only. */
(() => {
  // The preview site (…/vida-preview/) is for testing new features: it keeps all its data
  // under its own names, so it can never touch the real app's data.
  const PREVIEW = /\/vida-preview(\/|$)/.test(location.pathname);
  const NS = PREVIEW ? 'vida-preview:' : 'vida:';

  // Demo mode keeps its sample data under its own key, so your real data is never touched.
  const REAL_KEY = `${NS}data:v1`;
  const DEMO_KEY = `${NS}demo:v1`;
  const DEMO_FLAG = `${NS}demo-on`;
  const DEMO = (() => { try { return localStorage.getItem(DEMO_FLAG) === '1'; } catch { return false; } })();
  const STORAGE_KEY = DEMO ? DEMO_KEY : REAL_KEY;

  function startDemo() {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(window.VidaDemo.build()));
      localStorage.setItem(DEMO_FLAG, '1');
    } catch { alert('Couldn’t start the demo: storage isn’t available.'); return; }
    location.replace(location.pathname + '#home');
    location.reload();
  }
  function exitDemo() {
    try { localStorage.removeItem(DEMO_KEY); localStorage.removeItem(DEMO_FLAG); } catch {}
    location.replace(location.pathname + '#home');
    location.reload();
  }
  // A link like …/vida/?demo=1 opens straight into the demo.
  if (new URLSearchParams(location.search).get('demo') === '1' && !DEMO && window.VidaDemo) { startDemo(); return; }
  const KEY_STORAGE = `${NS}openrouter-key`;   // OpenRouter key, kept apart from data and never exported
  const DAY_MS = 864e5;
  const WEEK_MS = 7 * DAY_MS;

  // Receipt reading via OpenRouter (free image-reading models by default)
  const OPENROUTER = 'https://openrouter.ai/api/v1';
  const PREFERRED_FREE = 'google/gemma-4-26b-a4b-it:free'; // your choice; other free models are backups
  const MAX_IMAGE_EDGE = 2000;                 // px; keeps scans readable and cheap

  const ME = '@me';                            // share/owner key for you
  const SHARED = 'shared';                     // item owner: split evenly across everyone

  const CATEGORIES = [
    { id: 'groceries', name: 'Groceries',     emoji: '🛒', color: '#3f9a63', food: true },
    { id: 'meal-out',  name: 'Meal out',      emoji: '🍽️', color: '#d4862f', food: true },
    { id: 'delivery',  name: 'Delivery meal', emoji: '🛵', color: '#cf5a43', food: true },
    { id: 'drinks',    name: 'Drinks',        emoji: '🥤', color: '#8a63d2', food: true },
    { id: 'clothes',   name: 'Clothes',       emoji: '👕', color: '#3b82c4' },
    { id: 'transport', name: 'Transport',     emoji: '🚆', color: '#6b7685' },
  ];
  const CAT = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
  const UNCAT = { id: null, name: 'Uncategorised', emoji: '❔', color: 'var(--muted-bar)' };

  const TITLES = { home: 'Vida', inbox: 'Inbox', food: 'Food', people: 'People', history: 'History', settings: 'Settings' };

  /* Nutrients Vida tracks. Amounts are per whole item line as bought.
     kind: min = aim to reach, max = keep under, energy = around the target. */
  const NUTRIENTS = [
    { k: 'kcal',      label: 'Calories',        unit: 'kcal', kind: 'energy', group: 'macro', cap: 50000 },
    { k: 'protein',   label: 'Protein',         unit: 'g',    kind: 'min',    group: 'macro', cap: 3000 },
    { k: 'carbs',     label: 'Carbohydrate',    unit: 'g',    kind: 'ref',    group: 'macro', cap: 8000 },
    { k: 'fat',       label: 'Fat',             unit: 'g',    kind: 'max',    group: 'macro', cap: 4000 },
    { k: 'sat_fat',   label: 'Saturated fat',   unit: 'g',    kind: 'max',    group: 'macro', cap: 2000 },
    { k: 'sugar',     label: 'Sugars',          unit: 'g',    kind: 'max',    group: 'macro', cap: 4000 },
    { k: 'fibre',     label: 'Fibre',           unit: 'g',    kind: 'min',    group: 'macro', cap: 1000 },
    { k: 'salt',      label: 'Salt',            unit: 'g',    kind: 'max',    group: 'macro', cap: 500 },
    { k: 'omega3',    label: 'Omega-3',         unit: 'g',    kind: 'min',    group: 'micro', cap: 200 },
    { k: 'iron',      label: 'Iron',            unit: 'mg',   kind: 'min',    group: 'micro', cap: 1000 },
    { k: 'calcium',   label: 'Calcium',         unit: 'mg',   kind: 'min',    group: 'micro', cap: 50000 },
    { k: 'vit_c',     label: 'Vitamin C',       unit: 'mg',   kind: 'min',    group: 'micro', cap: 20000 },
    { k: 'vit_d',     label: 'Vitamin D',       unit: 'µg',   kind: 'min',    group: 'micro', cap: 2000 },
    { k: 'b12',       label: 'Vitamin B12',     unit: 'µg',   kind: 'min',    group: 'micro', cap: 2000 },
    { k: 'folate',    label: 'Folate',          unit: 'µg',   kind: 'min',    group: 'micro', cap: 50000 },
    { k: 'potassium', label: 'Potassium',       unit: 'mg',   kind: 'min',    group: 'micro', cap: 100000 },
    { k: 'magnesium', label: 'Magnesium',       unit: 'mg',   kind: 'min',    group: 'micro', cap: 20000 },
    { k: 'zinc',      label: 'Zinc',            unit: 'mg',   kind: 'min',    group: 'micro', cap: 2000 },
    { k: 'fv',        label: 'Fruit & veg',     unit: 'portions', kind: 'min', group: 'balance', cap: 200 },
  ];
  const NUT = Object.fromEntries(NUTRIENTS.map(d => [d.k, d]));
  const clampNum = (v, cap) => { const n = Number(v); return Number.isFinite(n) ? Math.min(cap, Math.max(0, n)) : 0; };

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
  const money = pence => gbp.format(pence / 100);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const catOf = p => CAT[p.category] || UNCAT;
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toLocalInput = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const cleanName = n => String(n ?? '').trim().replace(/\s+/g, ' ').replace(/^@+/, '').slice(0, 30);
  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
  const cleanDish = d => String(d ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);

  /** "£12.50", "12,50", "1,234.50", "-2.00" → pence (integer) or NaN */
  function parseAmount(raw) {
    let s = String(raw ?? '').replace(/[^\d.,-]/g, '');
    if (s.includes('.') && s.includes(',')) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? Math.round(n * 100) : NaN;
  }
  const penceToInput = p => (p / 100).toFixed(2);

  function timeLabel(iso) {
    const d = new Date(iso);
    const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / DAY_MS);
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

  /* ---------- Shares and money owed ---------- */

  /** How a payment's total is divided: Map of ME / person name → pence. */
  function shares(p) {
    const total = p.amount;
    const others = p.people || [];
    const mode = p.split || 'none';
    const out = new Map();
    if (mode === 'none' || !others.length) { out.set(ME, total); return out; }
    const parts = [ME, ...others];
    const raw = new Map(parts.map(k => [k, 0]));

    if (mode === 'equal') {
      parts.forEach(k => raw.set(k, total / parts.length));
    } else {
      // By item: each item goes to one person or is shared evenly; anything not
      // itemised (service, discounts, rounding) is spread in proportion.
      let itemsTotal = 0;
      for (const it of p.items || []) {
        itemsTotal += it.price;
        if (it.owner === SHARED) parts.forEach(k => raw.set(k, raw.get(k) + it.price / parts.length));
        else {
          const owner = raw.has(it.owner) ? it.owner : ME;
          raw.set(owner, raw.get(owner) + it.price);
        }
      }
      const extra = total - itemsTotal;
      const base = [...raw.values()].reduce((a, b) => a + b, 0);
      parts.forEach(k => raw.set(k, raw.get(k) + (base > 0 ? (extra * raw.get(k)) / base : extra / parts.length)));
    }

    // Round to whole pence; the payer absorbs the rounding so shares add up exactly.
    let assigned = 0;
    for (const [k, v] of raw) { const r = Math.round(v); out.set(k, r); assigned += r; }
    const payer = p.paidBy && out.has(p.paidBy) ? p.paidBy : ME;
    out.set(payer, out.get(payer) + (total - assigned));
    return out;
  }

  const myShare = p => shares(p).get(ME) || 0;
  const sumMine = list => list.reduce((t, p) => t + myShare(p), 0);
  const isShared = p => (p.split !== 'none' && p.people.length > 0) || !!p.paidBy;

  /** Every debt line: { person, dir: +1 they owe you / -1 you owe them, amount, p, settledAt } */
  function debts() {
    const out = [];
    for (const p of data.payments) {
      if (!isShared(p)) continue;
      const sh = shares(p);
      if (!p.paidBy) {
        for (const [k, v] of sh) if (k !== ME && v > 0) out.push({ person: k, dir: 1, amount: v, p, settledAt: p.settled[k] || null });
      } else {
        const v = sh.get(ME) || 0;
        if (v > 0) out.push({ person: p.paidBy, dir: -1, amount: v, p, settledAt: p.settled[p.paidBy] || null });
      }
    }
    return out;
  }

  /** Names used before, most recent first. */
  function knownPeople() {
    const seen = new Map();
    for (const p of [...data.payments].sort(byDateDesc)) {
      for (const n of [...p.people, p.paidBy].filter(Boolean)) {
        const k = n.toLowerCase();
        if (!seen.has(k)) seen.set(k, n);
      }
    }
    return [...seen.values()];
  }

  /* ---------- Storage ---------- */
  let storageOk = true;

  const fresh = () => ({ version: 3, payments: [], profile: null, settings: { lastBackupAt: null, backupSnoozeUntil: null, scans: 0, aiModel: 'free', recapDismissed: null, applePay: { keys: [], lastImportAt: null } } });

  /** Item nutrition: { food, grams, kcal, protein, … } for the whole line as bought. */
  function normaliseNutrition(n) {
    if (!n || typeof n !== 'object') return null;
    const food = n.food !== false;
    const out = { food, grams: food ? clampNum(n.grams, 20000) : 0 };
    for (const d of NUTRIENTS) out[d.k] = food ? clampNum(n[d.k], d.cap) : 0;
    return out;
  }

  function normaliseItem(it, people) {
    const owner = it.owner === SHARED ? SHARED
      : people.find(n => sameName(n, String(it.owner || ''))) || ME;
    const qty = Number(it.qty);
    return {
      id: String(it.id || uid()),
      name: String(it.name).slice(0, 80),
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      price: Math.round(Number(it.price) || 0),
      owner,
      n: normaliseNutrition(it.n),
      // Ingredients the estimate assumed (from AI), or that you corrected (ingEdited).
      ing: typeof it.ing === 'string' ? it.ing.trim().slice(0, 400) : '',
      ingEdited: !!it.ingEdited && typeof it.ing === 'string' && !!it.ing.trim(),
    };
  }

  function normalisePayment(p) {
    const people = Array.isArray(p.people)
      ? p.people.map(cleanName).filter(Boolean).filter((n, i, a) => a.findIndex(m => sameName(m, n)) === i).slice(0, 20)
      : [];
    const settled = {};
    if (p.settled && typeof p.settled === 'object') {
      for (const [k, v] of Object.entries(p.settled)) if (typeof v === 'string' && cleanName(k)) settled[cleanName(k)] = v;
    }
    return {
      id: String(p.id || uid()),
      shop: String(p.shop || 'Unknown').slice(0, 80),
      amount: Math.round(p.amount),
      date: new Date(p.date).toISOString(),
      category: CAT[p.category] ? p.category : null,
      note: String(p.note || '').slice(0, 140),
      createdAt: p.createdAt || new Date().toISOString(),
      via: p.via === 'applepay' ? 'applepay' : null,     // added by the Apple Pay import
      paidBy: p.paidBy ? cleanName(p.paidBy) || null : null,
      split: ['equal', 'items'].includes(p.split) ? p.split : 'none',
      people,
      items: Array.isArray(p.items) ? p.items.filter(it => it && it.name).slice(0, 200).map(it => normaliseItem(it, people)) : [],
      settled,
      // Nutrition: null (nothing to do) | pending | done | error | needs-dish | needs-key
      nutri: ['pending', 'done', 'error', 'needs-dish', 'needs-key', 'skipped'].includes(p.nutri) ? p.nutri : null,
      nutriSig: typeof p.nutriSig === 'string' ? p.nutriSig : null,
      nutriError: typeof p.nutriError === 'string' ? p.nutriError.slice(0, 200) : null,
    };
  }

  function normalise(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.payments)) throw new Error('Not a Vida backup');
    const payments = d.payments
      .filter(p => p && Number.isFinite(p.amount) && p.date && !Number.isNaN(new Date(p.date).getTime()))
      .map(normalisePayment);
    const s = d.settings || {};
    return {
      version: 3,
      payments,
      profile: normaliseProfile(d.profile),
      settings: {
        lastBackupAt: s.lastBackupAt || null,
        backupSnoozeUntil: s.backupSnoozeUntil || null,
        scans: Number.isFinite(s.scans) ? s.scans : 0,
        aiModel: s.aiModel === 'cheap' ? 'cheap' : 'free',
        recapDismissed: typeof s.recapDismissed === 'string' ? s.recapDismissed : null,
        applePay: {
          keys: Array.isArray(s.applePay?.keys) ? s.applePay.keys.filter(k => typeof k === 'string').slice(-3000) : [],
          lastImportAt: typeof s.applePay?.lastImportAt === 'string' ? s.applePay.lastImportAt : null,
        },
      },
    };
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch { storageOk = false; return fresh(); }
    if (!raw) return fresh();
    try { return normalise(JSON.parse(raw)); }
    catch {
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

  const getKey = () => { if (DEMO) return ''; try { return localStorage.getItem(KEY_STORAGE) || ''; } catch { return ''; } };
  const setKey = k => { try { k ? localStorage.setItem(KEY_STORAGE, k) : localStorage.removeItem(KEY_STORAGE); return true; } catch { return false; } };

  let persistAsked = false;
  function askPersist() {
    if (persistAsked) return;
    persistAsked = true;
    navigator.storage?.persist?.().catch(() => {});
  }

  let data = load();

  /* ---------- UI state ---------- */
  const ui = { tab: 'home', period: 'week', offset: 0, foodOffset: 0, search: '', openPerson: null, openReceipts: new Set(), editIng: null };
  let editingId = null;
  let categoryTouched = false;
  let draft = null;           // paidBy / split / people / items / settled for the open sheet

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
      return { start: s, end: e, label };
    }
    const s = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const e = new Date(s.getFullYear(), s.getMonth() + 1, 1);
    const label = offset === 0 ? 'This month' : s.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    return { start: s, end: e, label };
  }

  const inRange = r => data.payments.filter(p => { const t = new Date(p.date); return t >= r.start && t < r.end; });
  const byDateDesc = (a, b) => new Date(b.date) - new Date(a.date);
  const uncategorised = () => data.payments.filter(p => !p.category).sort(byDateDesc);

  /* ---------- Profile and personal daily amounts ---------- */
  const ACTIVITY = {
    low:      { label: 'Mostly sitting', hint: 'desk job, little exercise', pal: 1.4 },
    moderate: { label: 'Some activity',  hint: 'on your feet a lot, or exercise a few times a week', pal: 1.6 },
    high:     { label: 'Very active',    hint: 'physical job or hard exercise most days', pal: 1.8 },
  };
  const DIETS = { all: 'I eat everything', vegetarian: 'Vegetarian', vegan: 'Vegan' };

  function normaliseProfile(pr) {
    if (!pr || typeof pr !== 'object') return null;
    const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 10) / 10 : null; };
    return {
      age: num(pr.age, 13, 110),
      sex: ['female', 'male', 'other'].includes(pr.sex) ? pr.sex : null,
      height: num(pr.height, 100, 250),
      weight: num(pr.weight, 30, 300),
      activity: ['low', 'moderate', 'high'].includes(pr.activity) ? pr.activity : 'moderate',
      diet: ['all', 'vegetarian', 'vegan'].includes(pr.diet) ? pr.diet : 'all',
    };
  }

  /** Daily amounts based on UK reference intakes, adjusted for the profile. Estimates for guidance only. */
  function dailyTargets(pr = data.profile) {
    const sex = pr?.sex || 'other';
    const age = pr?.age || 30;
    const pal = ACTIVITY[pr?.activity || 'moderate'].pal;
    const pick = (male, female) => (sex === 'male' ? male : sex === 'female' ? female : (male + female) / 2);
    let kcal;
    if (pr?.height && pr?.weight) {
      // Mifflin-St Jeor resting energy × activity level
      const base = 10 * pr.weight + 6.25 * pr.height - 5 * age;
      kcal = (base + pick(5, -161)) * pal;
    } else {
      kcal = pick(2500, 2000) * (pal / 1.6);
    }
    kcal = Math.round(kcal / 10) * 10;
    const teen = age < 19;
    return {
      kcal,
      protein: pr?.weight ? 0.75 * pr.weight : pick(55.5, 45),
      carbs: (kcal * 0.52) / 4,
      fat: (kcal * 0.315) / 9,
      sat_fat: (kcal * 0.09) / 9,
      sugar: (90 * kcal) / 2000,
      fibre: age < 17 ? 25 : 30,
      salt: 6,
      omega3: 0.45,
      iron: teen ? pick(11.3, 14.8) : age <= 50 ? pick(8.7, 14.8) : 8.7,
      calcium: teen ? pick(1000, 800) : 700,
      vit_c: 40,
      vit_d: 10,
      b12: 1.5,
      folate: 200,
      potassium: 3500,
      magnesium: pick(300, teen ? 300 : 270),
      zinc: pick(9.5, teen ? 9 : 7),
      fv: 5,
    };
  }

  /* ---------- Nutrition estimates ---------- */
  const isFoodPayment = p => !!CAT[p.category]?.food;
  const nutriSigOf = p => JSON.stringify([p.shop, p.category, p.items.map(it => [it.name, it.qty, it.price, it.ingEdited ? it.ing : ''])]);
  const zeroTotals = () => Object.fromEntries(NUTRIENTS.map(d => [d.k, 0]));

  /** How much of an item counts as yours for nutrition. */
  function myItemFraction(p, it) {
    if (p.split === 'items' && p.people.length) {
      if (it.owner === SHARED) return 1 / (p.people.length + 1);
      return it.owner === ME ? 1 : 0;
    }
    if (p.split === 'equal' && p.people.length) return p.amount > 0 ? myShare(p) / p.amount : 1 / (p.people.length + 1);
    return 1;
  }

  /** Decide what nutrition needs doing for a payment after it changes. Returns true if it should be estimated now. */
  function refreshNutriState(p) {
    if (!isFoodPayment(p)) { p.nutri = null; return false; }
    if (!p.items.length) {
      if (p.nutri !== 'skipped') p.nutri = p.category === 'groceries' ? null : 'needs-dish';
      return false;
    }
    if (p.nutri === 'done' && p.nutriSig === nutriSigOf(p) && p.items.every(it => it.n)) return false;
    if (DEMO) { p.nutri = 'skipped'; return false; }       // no AI in the demo
    p.nutri = getKey() ? 'pending' : 'needs-key';
    p.nutriError = null;
    return p.nutri === 'pending';
  }

  const NUTRITION_PROMPT = `You estimate the nutrition of food and drink bought in the UK, using typical UK values (as in UK food composition tables and supermarket labels).

You get a shop, a type of purchase and numbered lines (name, quantity, price). For each line:
- is_food: true only for food or drink meant to be eaten or drunk. false for bags, fees, tips, service charges, discounts, deposits, household, toiletry and other non-food lines.
- grams: the total edible amount on that line, for the whole quantity. Use the price and shop to judge pack and portion sizes (for example a £1.65 four-pint milk is about 2270 g; a £11.95 restaurant curry is one plate).
- For groceries, give the nutrition of the whole pack(s) bought. For restaurant, takeaway or delivery dishes, give one serving per quantity.
- Nutrients are totals for the whole line: kcal; protein, carbs, fat, sat_fat, sugar, fibre, salt and omega3 in grams; iron, calcium, vit_c, potassium, magnesium and zinc in milligrams; vit_d, b12 and folate in micrograms.
- fv: the number of 80 g UK portions of fruit, vegetables and pulses in the line (fruit juice and smoothies count at most 1 per serving).
- Use 0 for anything absent, and all zeros when is_food is false.
- ingredients: for prepared dishes and drinks (restaurant, takeaway, delivery, café, ready meals, sandwiches, coffees), list the main ingredients with estimated amounts for the whole line, comma-separated, for example "breaded chicken breast ~150 g, white rice ~200 g, katsu curry sauce ~120 ml, side salad ~30 g". For a single plain food (bananas, milk, bread) or a non-food line, use an empty string.
- Some lines include "ingredients confirmed by the person". For those lines, base the whole estimate on exactly those ingredients and amounts, and return them unchanged as ingredients.

Reply with JSON only, in exactly this shape, with one entry per line and the same index numbers:
{"items": [{"index": 0, "is_food": true, "ingredients": "", "grams": 2270, "kcal": 1050, "protein": 82, "carbs": 107, "fat": 39, "sat_fat": 25, "sugar": 107, "fibre": 0, "salt": 2.3, "omega3": 0.1, "iron": 0.5, "calcium": 2720, "vit_c": 0, "vit_d": 0.7, "b12": 20, "folate": 200, "potassium": 3400, "magnesium": 250, "zinc": 9, "fv": 0}]}`;

  const NUTRITION_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['index', 'is_food', 'ingredients', 'grams', ...NUTRIENTS.map(d => d.k)],
          properties: {
            index: { type: 'integer' },
            is_food: { type: 'boolean' },
            ingredients: { type: 'string' },
            grams: { type: 'number' },
            ...Object.fromEntries(NUTRIENTS.map(d => [d.k, { type: 'number' }])),
          },
        },
      },
    },
  };

  async function estimateNutrition(p) {
    const lines = p.items.map((it, i) => `${i}. ${it.name} | quantity ${it.qty} | ${money(it.price)}`
      + (it.ingEdited ? ` | ingredients confirmed by the person: ${it.ing}` : '')).join('\n');
    return askAI({
      what: 'estimate nutrition',
      schemaName: 'nutrition',
      schema: NUTRITION_SCHEMA,
      maxTokens: 8000,
      messages: [
        { role: 'system', content: NUTRITION_PROMPT },
        { role: 'user', content: `Shop: ${p.shop}\nType: ${CAT[p.category].name}\n\n${lines}` },
      ],
    }, parsed => {
      if (!parsed || !Array.isArray(parsed.items)) return null;
      const out = p.items.map(() => null);
      for (const r of parsed.items) {
        const i = Number(r?.index);
        if (Number.isInteger(i) && i >= 0 && i < out.length) {
          out[i] = {
            n: normaliseNutrition({ ...r, food: r.is_food !== false }),
            ing: r.is_food !== false && typeof r.ingredients === 'string' ? r.ingredients.trim().slice(0, 400) : '',
          };
        }
      }
      if (out.filter(x => !x).length > out.length / 2) return null;   // too many lines missing: try another model
      return out.map(x => x || { n: normaliseNutrition({ food: false }), ing: '' });
    });
  }

  const nutriQueue = [];
  let nutriRunning = false;

  function queueNutrition(id) {
    if (!nutriQueue.includes(id)) nutriQueue.push(id);
    runNutriQueue();
  }

  function refreshAfterBackgroundChange() {
    // Don't re-render screens where you might be typing.
    if (ui.tab !== 'history' && ui.tab !== 'settings') render();
    if (sheet.open && editingId) renderNutriStatus();
  }

  async function runNutriQueue() {
    if (nutriRunning) return;
    nutriRunning = true;
    try {
      while (nutriQueue.length) {
        const id = nutriQueue.shift();
        const p = data.payments.find(x => x.id === id);
        if (!p || p.nutri !== 'pending') continue;
        const sig = nutriSigOf(p);
        let result = null, error = null;
        try { result = await estimateNutrition(p); } catch (e) { error = e; }
        const cur = data.payments.find(x => x.id === id);     // data may have been reloaded meanwhile
        if (!cur || nutriSigOf(cur) !== sig || cur.nutri !== 'pending') continue;
        if (result) {
          cur.items.forEach((it, i) => {
            it.n = result[i].n;
            if (!it.ingEdited) it.ing = result[i].ing;      // keep ingredients you corrected
          });
          Object.assign(cur, { nutri: 'done', nutriSig: sig, nutriError: null });
        } else {
          Object.assign(cur, {
            nutri: error?.noKey ? 'needs-key' : 'error',
            nutriError: error?.userMessage || 'Couldn’t estimate nutrition. Please try again.',
          });
        }
        save();
        // Busy or out of free requests: stop here rather than fail every payment in the queue.
        if (error?.tryNext) {
          for (const qid of nutriQueue.splice(0)) {
            const q = data.payments.find(x => x.id === qid);
            if (q && q.nutri === 'pending') Object.assign(q, { nutri: 'error', nutriError: cur.nutriError });
          }
          save();
        }
        refreshAfterBackgroundChange();
      }
    } finally {
      nutriRunning = false;
    }
  }

  /** Your estimated intake per day: Map 'yyyy-mm-dd' → totals. Groceries are spread over 7 days. */
  function dailyIntake() {
    const days = new Map();
    for (const p of data.payments) {
      if (p.nutri !== 'done' || !isFoodPayment(p)) continue;
      const start = startOfDay(new Date(p.date));
      const spread = p.category === 'groceries' ? 7 : 1;
      for (const it of p.items) {
        if (!it.n?.food) continue;
        const f = myItemFraction(p, it) / spread;
        if (!f) continue;
        for (let i = 0; i < spread; i++) {
          const d = new Date(start); d.setDate(d.getDate() + i);
          const key = ymd(d);
          if (!days.has(key)) days.set(key, zeroTotals());
          const t = days.get(key);
          for (const n of NUTRIENTS) t[n.k] += it.n[n.k] * f;
        }
      }
    }
    return days;
  }

  /** Average daily intake for a week, over the days that have logged food (up to today). */
  function weekNutrition(offset) {
    const r = range('week', offset);
    const tomorrow = startOfDay(new Date()); tomorrow.setDate(tomorrow.getDate() + 1);
    const end = r.end < tomorrow ? r.end : tomorrow;
    const intake = dailyIntake();
    const totals = zeroTotals();
    let foodDays = 0;
    for (let d = new Date(r.start); d < end; d.setDate(d.getDate() + 1)) {
      const t = intake.get(ymd(d));
      if (!t || !t.kcal) continue;
      foodDays++;
      for (const n of NUTRIENTS) totals[n.k] += t[n.k];
    }
    const avg = Object.fromEntries(NUTRIENTS.map(n => [n.k, foodDays ? totals[n.k] / foodDays : 0]));
    const pays = inRange(r).filter(isFoodPayment);
    return { r, foodDays, avg, pays };
  }

  const fmtNum = (v, unit) => {
    if (unit === 'kcal') return `${Math.round(v).toLocaleString('en-GB')} kcal`;
    const n = v >= 100 ? Math.round(v).toLocaleString('en-GB') : v >= 20 ? Math.round(v) : Number(v.toFixed(1)).toString();
    return unit === 'portions' ? `${n} portion${n === '1' ? '' : 's'}` : `${n} ${unit}`;
  };

  /** Status of one nutrient against its daily amount. */
  function judge(k, avg, targets) {
    const d = NUT[k];
    const pct = targets[k] ? (avg / targets[k]) * 100 : 0;
    let status = 'ok';
    if (d.kind === 'min' && pct < 70) status = 'low';
    if (d.kind === 'max' && pct > 105) status = 'high';
    if (d.kind === 'energy' && (pct < 80 || pct > 115)) status = pct < 80 ? 'low' : 'high';
    return { d, avg, target: targets[k], pct, status };
  }

  function recapHighlights(w, targets) {
    const hs = [];
    const all = sumMine(w.pays);
    const out = sumMine(w.pays.filter(p => p.category === 'meal-out' || p.category === 'delivery'));
    if (all) hs.push(`You spent <strong>${money(all)}</strong> on food and drink${out ? `, ${Math.round((out / all) * 100)}% of it eating out or on delivery` : ''}.`);
    if (w.foodDays) {
      const judged = NUTRIENTS.map(d => judge(d.k, w.avg[d.k], targets));
      const lows = judged.filter(j => j.status === 'low' && j.d.kind === 'min').sort((a, b) => a.pct - b.pct).slice(0, 2);
      for (const j of lows) hs.push(`<strong>${esc(j.d.label)}</strong> looked low: about ${fmtNum(j.avg, j.d.unit)} a day (aim for ${fmtNum(j.target, j.d.unit)}).`);
      const high = judged.filter(j => j.status === 'high' && j.d.kind === 'max').sort((a, b) => b.pct - a.pct)[0];
      if (high && hs.length < 3) hs.push(`<strong>${esc(high.d.label)}</strong> was high: about ${fmtNum(high.avg, high.d.unit)} a day (keep under ${fmtNum(high.target, high.d.unit)}).`);
      if (hs.length === 1 && !lows.length && !high) hs.push('Nothing stood out as low. Nice week!');
    }
    return hs.slice(0, 3);
  }

  /* ---------- Views ---------- */
  function rowHTML(p, timeOnly = false) {
    const c = catOf(p);
    const when = timeOnly
      ? new Date(p.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      : timeLabel(p.date);
    const mine = myShare(p);
    const extra = [];
    if (p.paidBy) extra.push(`${p.paidBy} paid`);
    else if (isShared(p)) extra.push(`your share of ${money(p.amount)}`);
    if (p.items.length) extra.push(`${p.items.length} item${p.items.length > 1 ? 's' : ''}`);
    if (p.via === 'applepay') extra.push('Apple Pay');
    if (p.note) extra.push(p.note);
    return `<button class="row" type="button" data-action="edit" data-id="${esc(p.id)}">
      <span class="row-icon" style="--c:${c.color}" aria-hidden="true">${c.emoji}</span>
      <span class="row-main">
        <span class="row-title">${esc(p.shop)}</span>
        <span class="row-sub">${esc([c.name, when, ...extra].join(' · '))}</span>
      </span>
      <span class="row-amt">${money(mine)}</span>
    </button>`;
  }

  function needsBackup() {
    if (DEMO || !data.payments.length) return false;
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
    const totals = days.map(d => sumMine(list.filter(p => startOfDay(new Date(p.date)).getTime() === d.getTime())));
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

  function balances() {
    const map = new Map();
    for (const d of debts()) {
      if (d.settledAt) continue;
      const k = d.person.toLowerCase();
      const cur = map.get(k) || { person: d.person, net: 0 };
      cur.net += d.dir * d.amount;
      map.set(k, cur);
    }
    return [...map.values()].filter(b => b.net !== 0);
  }

  function homeView() {
    if (!data.payments.length) {
      return `<div class="empty">
        <div class="big">👋</div>
        <h2>Welcome to Vida</h2>
        <p>Add your first payment to start seeing where your money goes.</p>
        <div class="btn-row" style="justify-content:center">
          <button class="btn primary" type="button" data-action="add">Add a payment</button>
          ${window.VidaDemo ? '<button class="btn secondary" type="button" data-action="start-demo">Try the demo</button>' : ''}
        </div>
      </div>`;
    }

    const r = range(ui.period, ui.offset);
    const prev = range(ui.period, ui.offset - 1);
    const list = inRange(r);
    const total = sumMine(list);
    const prevTotal = sumMine(inRange(prev));

    const groups = CATEGORIES
      .map(c => { const ps = list.filter(p => p.category === c.id); return { c, total: sumMine(ps), count: ps.length }; })
      .filter(g => g.count)
      .sort((a, b) => b.total - a.total);
    const unc = list.filter(p => !p.category);
    if (unc.length) groups.push({ c: UNCAT, total: sumMine(unc), count: unc.length });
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
    const bal = balances();
    const owedToMe = bal.filter(b => b.net > 0).reduce((t, b) => t + b.net, 0);
    const iOwe = -bal.filter(b => b.net < 0).reduce((t, b) => t + b.net, 0);
    if (owedToMe || iOwe) {
      const parts = [];
      if (owedToMe) parts.push(`You’re owed <strong>${money(owedToMe)}</strong>`);
      if (iOwe) parts.push(`you owe <strong>${money(iOwe)}</strong>`);
      const text = parts.join(' and ');
      banners += `<div class="banner info"><p>${text.charAt(0).toUpperCase() + text.slice(1)}.</p>
        <a class="btn secondary" href="#people">People</a></div>`;
    }

    const compare = prevTotal ? `${prev.label}: ${money(prevTotal)}` : '';

    const catHTML = groups.length
      ? `<ul class="cat-list">${groups.map(g => `
          <li class="cat-item">
            <span class="cat-name"><span class="swatch" style="--c:${g.c.color}"></span>${esc(g.c.name)}</span>
            <span class="cat-amt">${money(g.total)}</span>
            <span class="cat-meta">
              <span class="bar" aria-hidden="true"><i style="--c:${g.c.color};width:${Math.max(0, (g.total / max) * 100)}%"></i></span>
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
      <p class="muted small" style="margin:-4px 4px 0">Totals count your share of split bills.</p>
      <h3 class="section-title">By category</h3>
      <section class="card">${catHTML}</section>
      <h3 class="section-title">Recent</h3>
      <div class="rows">${recent.map(p => rowHTML(p)).join('')}</div>`;
  }

  function importBar() {
    const last = data.settings.applePay.lastImportAt;
    return `<div class="import-bar">
      <button class="btn secondary" type="button" data-action="import-applepay">📲 Import Apple Pay payments</button>
      <span class="muted small">${last ? `Last import: ${esc(timeLabel(last))}` : 'Set it up in Settings → Apple Pay'}</span>
    </div>`;
  }

  /** The category last used for this shop, if any. */
  const suggestedCategory = shop => [...data.payments].sort(byDateDesc)
    .find(x => x.category && x.shop.toLowerCase() === shop.toLowerCase())?.category || null;

  function inboxView() {
    const list = uncategorised();
    if (!list.length) {
      return `${importBar()}<div class="empty"><div class="big">✨</div><h2>All sorted</h2>
        <p>Payments you save with “Sort later”, or import from Apple Pay, appear here.</p></div>`;
    }
    return `${importBar()}<p class="muted small" style="margin:0 4px 12px">Tap a category to sort each payment.</p>
      ${list.map(p => {
        const sug = suggestedCategory(p.shop);
        const cats = sug ? [CAT[sug], ...CATEGORIES.filter(c => c.id !== sug)] : CATEGORIES;
        return `
      <article class="inbox-card" data-id="${esc(p.id)}">
        <div class="inbox-top">
          <div><strong>${esc(p.shop)}</strong><div class="muted small">${esc(timeLabel(p.date))}${p.via === 'applepay' ? ' · Apple Pay' : ''}</div></div>
          <span class="amt">${money(p.amount)}</span>
        </div>
        <div class="chips">
          ${cats.map(c => `<button class="chip${c.id === sug ? ' suggested' : ''}" type="button" data-action="quick-cat" data-id="${esc(p.id)}" data-cat="${c.id}">
            <span aria-hidden="true">${c.emoji}</span>${esc(c.name)}${c.id === sug ? ' <span class="sug-tag">last time</span>' : ''}</button>`).join('')}
          <button class="chip" type="button" data-action="edit" data-id="${esc(p.id)}">Edit…</button>
        </div>
      </article>`;
      }).join('')}`;
  }

  function peopleView() {
    const all = debts();
    if (!all.length) {
      return `<div class="empty"><div class="big">🤝</div><h2>No shared bills yet</h2>
        <p>When you add a payment, open <strong>Receipt, items &amp; split</strong> to split it or record that someone else paid. Who owes what shows up here.</p></div>`;
    }
    const people = new Map();
    for (const d of all) {
      const k = d.person.toLowerCase();
      if (!people.has(k)) people.set(k, { person: d.person, open: [], done: [] });
      people.get(k)[d.settledAt ? 'done' : 'open'].push(d);
    }
    const cards = [...people.values()].map(x => {
      const net = x.open.reduce((t, d) => t + d.dir * d.amount, 0);
      x.net = net;
      return x;
    }).sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.person.localeCompare(b.person));

    return cards.map(x => {
      const status = x.net > 0 ? `<span class="owe pos">owes you ${money(x.net)}</span>`
        : x.net < 0 ? `<span class="owe neg">you owe ${money(-x.net)}</span>`
        : `<span class="owe">settled up ✓</span>`;
      const open = x.open.sort((a, b) => byDateDesc(a.p, b.p));
      const isOpen = ui.openPerson === x.person.toLowerCase();
      return `<section class="card person">
        <button class="person-head" type="button" data-action="toggle-person" data-person="${esc(x.person)}" aria-expanded="${isOpen}">
          <span class="avatar" aria-hidden="true">${esc(x.person.charAt(0).toUpperCase())}</span>
          <span class="person-name">${esc(x.person)}</span>
          ${status}
        </button>
        ${isOpen ? `
          ${open.length ? `<ul class="debt-list">${open.map(d => `
            <li>
              <span class="debt-main">
                <span>${esc(d.p.shop)} <span class="muted small">· ${esc(dayLabel(new Date(d.p.date)))}</span></span>
                <span class="muted small">${d.dir > 0 ? `${esc(x.person)} owes you` : `You owe ${esc(x.person)}`} ${money(d.amount)}</span>
              </span>
              <button class="btn secondary small-btn" type="button" data-action="settle" data-id="${esc(d.p.id)}" data-person="${esc(x.person)}">Paid ✓</button>
            </li>`).join('')}</ul>` : ''}
          <div class="btn-row" style="margin-top:10px">
            ${open.length > 1 ? `<button class="btn primary" type="button" data-action="settle-all" data-person="${esc(x.person)}">Settle all with ${esc(x.person)}</button>` : ''}
          </div>
          ${x.done.length ? `<p class="muted small" style="margin:10px 0 0">${x.done.length} bill${x.done.length > 1 ? 's' : ''} already settled.</p>` : ''}
        ` : ''}
      </section>`;
    }).join('');
  }

  function historyListHTML() {
    const q = ui.search.trim().toLowerCase();
    const list = [...data.payments].sort(byDateDesc).filter(p =>
      !q || p.shop.toLowerCase().includes(q) || catOf(p).name.toLowerCase().includes(q) || p.note.toLowerCase().includes(q)
        || p.people.some(n => n.toLowerCase().includes(q)) || (p.paidBy || '').toLowerCase().includes(q)
        || p.items.some(it => it.name.toLowerCase().includes(q)));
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
        <div class="day-head"><span>${esc(dayLabel(new Date(ps[0].date)))}</span><span>${money(sumMine(ps))}</span></div>
        ${ps.map(p => rowHTML(p, true)).join('')}</div>`;
    }
    return html;
  }

  function historyView() {
    return `<input class="search" id="search" type="search" placeholder="Search shops, items, people, notes" value="${esc(ui.search)}" aria-label="Search payments">
      <div id="history-list">${historyListHTML()}</div>`;
  }

  function settingsView() {
    const s = data.settings;
    const last = s.lastBackupAt
      ? new Date(s.lastBackupAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'Never';
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const hasKey = !!getKey();
    const pr = data.profile;
    const t = dailyTargets();
    return `
      ${storageOk ? '' : `<div class="banner warn"><p><strong>Storage isn’t available.</strong> This browser is blocking saving (for example in a private window), so data will be lost when you close Vida.</p></div>`}
      <h3 class="section-title">Learn Vida</h3>
      <section class="card">
        <div class="btn-row">
          <a class="btn secondary" href="guide.html">📖 How to use Vida</a>
          ${DEMO ? '<button class="btn primary" type="button" data-action="exit-demo">Exit demo</button>'
            : window.VidaDemo ? '<button class="btn primary" type="button" data-action="start-demo">🎬 Try the demo</button>' : ''}
        </div>
        <p class="muted small" style="margin-bottom:0">The demo fills Vida with sample payments, receipts, splits and food. Your real data is kept safe and comes back when you exit.</p>
      </section>

      <h3 class="section-title">Receipt reading</h3>
      <section class="card">
        ${DEMO ? `<p style="margin:0">🎬 AI scanning and nutrition estimates are off in the demo. All sample receipts already have their estimates. <strong>Paste text</strong> still works.</p>` : hasKey ? `
          <p style="margin-top:0">✅ Your OpenRouter key is saved <strong>on this device only</strong>. It isn’t included in backups.</p>
          <div class="segmented" role="group" aria-label="AI model">
            <button type="button" data-action="ai-model" data-model="free" aria-pressed="${(s.aiModel || 'free') === 'free'}">Free model</button>
            <button type="button" data-action="ai-model" data-model="cheap" aria-pressed="${s.aiModel === 'cheap'}">Claude Haiku</button>
          </div>
          <p class="muted small">${(s.aiModel || 'free') === 'free'
            ? 'Uses Google Gemma 4 26B (free), with other free models as backups if it’s busy. Limit: about 50 scans a day. Accuracy varies between models.'
            : 'Uses Claude Haiku through OpenRouter: more reliable, and costs a tiny amount of OpenRouter credit per receipt.'}
            Receipts read with AI: <strong>${s.scans}</strong>. <strong>Paste text</strong> is always free.</p>
          <details class="note">
            <summary>If scans fail with a privacy message</summary>
            <p class="small">Some free models are run by providers that may keep or learn from what you send. OpenRouter blocks those unless you allow it in <strong>openrouter.ai → Settings → Privacy</strong>. Only allow it if you’re comfortable sharing cropped receipt photos; otherwise use Paste text or Claude Haiku.</p>
          </details>
          <button class="btn ghost danger" type="button" data-action="remove-key">Remove key</button>
        ` : `
          <p style="margin-top:0"><strong>Paste text</strong> reads receipts for free on your phone. For hard-to-read receipts, <strong>Scan with AI</strong> uses <strong>OpenRouter</strong>, which has free image-reading models (about 50 scans a day).</p>
          <ol class="steps small">
            <li>Sign up at <strong>openrouter.ai</strong>. No payment is needed for free models.</li>
            <li>Go to <strong>Keys</strong>, create a key and copy it. If you never add credit, only free models can run, so you can’t be charged.</li>
            <li>Paste it below. It stays on this device and isn’t included in backups.</li>
          </ol>
          <form class="key-form" id="key-form" autocomplete="off">
            <input id="key-input" type="password" placeholder="sk-or-…" aria-label="OpenRouter key" autocomplete="off" spellcheck="false">
            <button class="btn primary" type="submit">Save</button>
          </form>
        `}
      </section>

      <h3 class="section-title">About you</h3>
      <section class="card">
        <p style="margin-top:0" class="small">Used to work out your daily amounts in the Food tab. Stored only on this device.</p>
        <form class="profile-form" id="profile-form" autocomplete="off">
          <div class="pf-grid">
            <label>Age<input name="age" inputmode="numeric" value="${esc(pr?.age ?? '')}" placeholder="e.g. 28"></label>
            <label>Sex<select name="sex">
              <option value="" ${!pr?.sex ? 'selected' : ''} disabled>Choose…</option>
              <option value="female" ${pr?.sex === 'female' ? 'selected' : ''}>Female</option>
              <option value="male" ${pr?.sex === 'male' ? 'selected' : ''}>Male</option>
              <option value="other" ${pr?.sex === 'other' ? 'selected' : ''}>Prefer not to say</option>
            </select></label>
            <label>Height (cm)<input name="height" inputmode="decimal" value="${esc(pr?.height ?? '')}" placeholder="e.g. 170"></label>
            <label>Weight (kg)<input name="weight" inputmode="decimal" value="${esc(pr?.weight ?? '')}" placeholder="e.g. 65"></label>
          </div>
          <label class="pf-full">Activity<select name="activity">
            ${Object.entries(ACTIVITY).map(([k, a]) => `<option value="${k}" ${(pr?.activity || 'moderate') === k ? 'selected' : ''}>${esc(a.label)}: ${esc(a.hint)}</option>`).join('')}
          </select></label>
          <label class="pf-full">Diet<select name="diet">
            ${Object.entries(DIETS).map(([k, l]) => `<option value="${k}" ${(pr?.diet || 'all') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select></label>
          <button class="btn primary block" type="submit">Save</button>
        </form>
        <p class="muted small" style="margin-bottom:0">${pr ? 'Your' : 'Default (general UK adult)'} daily amounts: about <strong>${fmtNum(t.kcal, 'kcal')}</strong> · ${fmtNum(t.protein, 'g')} protein · ${fmtNum(t.fibre, 'g')} fibre · ${fmtNum(t.iron, 'mg')} iron. Estimates for guidance, not medical advice.</p>
      </section>

      <h3 class="section-title">Apple Pay</h3>
      <section class="card">
        <p style="margin-top:0">An iPhone Shortcut can note every Apple Pay payment you make in shops (shop, amount and time only) in a file in your iCloud Drive. Tap <strong>Import</strong> to bring new ones into your Inbox. Payments you’ve already imported or typed in are skipped.</p>
        <p class="muted small">${data.settings.applePay.lastImportAt ? `Last import: <strong>${esc(timeLabel(data.settings.applePay.lastImportAt))}</strong>` : 'Not imported yet.'}</p>
        <div class="btn-row">
          <button class="btn primary" type="button" data-action="import-applepay">📲 Import payments</button>
          <a class="btn secondary" href="guide.html#applepay">Set up the Shortcut</a>
        </div>
      </section>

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
      <p class="muted small" style="text-align:center">Vida · Phase 3 · Amounts in £ GBP</p>`;
  }

  function nutriRow(j) {
    const verb = j.d.kind === 'max' ? 'limit' : j.d.kind === 'ref' ? 'guide' : j.d.kind === 'energy' ? 'target' : 'aim';
    const note = j.status === 'low' ? ' · low' : j.status === 'high' ? (j.d.kind === 'energy' ? ' · above' : ' · high') : '';
    return `<li class="nrow ${j.status}">
      <div class="nrow-top">
        <span>${esc(j.d.label)}<span class="nrow-note">${note}</span></span>
        <span><strong>${fmtNum(j.avg, j.d.unit)}</strong> <span class="muted">/ ${fmtNum(j.target, j.d.unit)} ${verb}</span></span>
      </div>
      <div class="bar" aria-hidden="true"><i style="width:${Math.min(100, Math.max(0, j.pct))}%"></i></div>
    </li>`;
  }

  /** One receipt in the Food tab: the payment, then its items with your share of the nutrition. */
  function receiptCard(p) {
    const c = catOf(p);
    let mine = 0;
    for (const it of p.items) if (it.n?.food) mine += it.n.kcal * myItemFraction(p, it);
    const status = {
      done: `≈ ${fmtNum(mine, 'kcal')}${p.nutriSig !== nutriSigOf(p) ? ' ✏️' : ''}`,
      pending: 'Estimating…',
      error: 'Not estimated',
      'needs-key': 'Needs key',
      'needs-dish': 'Add what you had',
      skipped: DEMO ? 'Not estimated in demo' : 'Skipped',
    }[p.nutri] || 'Not estimated';
    const owners = new Map([[ME, 'you'], [SHARED, 'shared']]);
    const canAI = !!getKey() && p.nutri !== 'pending';
    const stale = p.nutri === 'done' && p.nutriSig !== nutriSigOf(p);   // ingredients changed since the estimate
    const items = p.items.map((it, i) => {
      const f = myItemFraction(p, it);
      const n = it.n;
      const whose = f === 0 ? `${owners.get(it.owner) || it.owner}’s` : f < 1 ? `your share ${Math.round(f * 100)}%` : '';
      const detail = !n ? 'not estimated yet'
        : !n.food ? 'not food'
        : f === 0 ? 'not counted for you'
        : [fmtNum(n.kcal * f, 'kcal'), `${fmtNum(n.protein * f, 'g')} protein`, `${fmtNum(n.fibre * f, 'g')} fibre`,
           n.fv * f >= 0.1 ? `${fmtNum(n.fv * f, 'portions')} fruit & veg` : ''].filter(Boolean).join(' · ');
      const editing = ui.editIng === `${p.id}:${i}`;
      const showIng = n?.food || it.ingEdited;
      const ingLine = editing ? `
          <form class="ing-form" data-id="${esc(p.id)}" data-i="${i}">
            <label class="small muted" for="ing-${esc(p.id)}-${i}">Ingredients and amounts</label>
            <textarea id="ing-${esc(p.id)}-${i}" name="ing" rows="3" maxlength="400" placeholder="e.g. grilled chicken ~150 g, brown rice ~180 g, broccoli ~80 g">${esc(it.ing)}</textarea>
            <div class="btn-row">
              <button type="button" class="btn secondary small-btn" data-action="cancel-ing">Cancel</button>
              <button type="submit" class="btn primary small-btn">Save</button>
            </div>
          </form>`
        : showIng ? `
          <span class="ing small">${it.ing ? `${it.ingEdited ? 'Your ingredients' : 'Assumed'}: ${esc(it.ing)}` : '<span class="muted">No ingredients listed</span>'}
            ${canAI ? `<button type="button" class="linkish" data-action="edit-ing" data-id="${esc(p.id)}" data-i="${i}">Edit ingredients</button>` : ''}
          </span>` : '';
      return `<li class="ritem${!n?.food || !f ? ' dim' : ''}">
        <span class="ritem-main">
          <span>${it.qty > 1 ? `${esc(it.qty)} × ` : ''}${esc(it.name)}</span>
          <span class="muted small">${whose ? `${esc(whose)} · ` : ''}${esc(detail)}</span>
          ${ingLine}
        </span>
        <span class="ritem-price">${money(it.price)}</span>
      </li>`;
    }).join('');
    const open = ui.openReceipts.has(p.id) ? ' open' : '';
    return `<details class="card receipt" data-id="${esc(p.id)}"${open}>
      <summary>
        <span class="row-icon" style="--c:${c.color}" aria-hidden="true">${c.emoji}</span>
        <span class="row-main">
          <span class="row-title">${esc(p.shop)}</span>
          <span class="row-sub">${esc(dayLabel(new Date(p.date)))} · ${money(myShare(p))}${p.category === 'groceries' ? ' · spread over 7 days' : ''}</span>
        </span>
        <span class="rstatus ${p.nutri === 'done' ? '' : 'muted'}">${status}</span>
      </summary>
      ${items ? `<ul class="ritems">${items}</ul>` : '<p class="muted small" style="margin:8px 0">No items yet.</p>'}
      ${stale ? '<p class="stale-note small">✏️ Ingredients changed. Tap <strong>Re-estimate</strong> to update the numbers.</p>' : ''}
      <div class="receipt-actions">
        <button class="btn secondary small-btn" type="button" data-action="edit" data-id="${esc(p.id)}">Edit receipt</button>
        ${canAI && p.items.length ? `<button class="btn ${stale ? 'primary' : 'secondary'} small-btn" type="button" data-action="reestimate" data-id="${esc(p.id)}">↻ Re-estimate</button>` : ''}
      </div>
    </details>`;
  }

  function foodView() {
    const targets = dailyTargets();
    const foodPays = data.payments.filter(isFoodPayment);
    if (!foodPays.length) {
      return `<div class="empty"><div class="big">🥗</div><h2>No food yet</h2>
        <p>Save Groceries, Meal out, Delivery or Drinks payments with items, and Vida estimates the nutrition for you.</p>
        <button class="btn primary" type="button" data-action="add">Add a payment</button></div>`;
    }

    let banners = '';
    const by = st => foodPays.filter(p => p.nutri === st);
    const needKey = by('needs-key'), pending = by('pending'), errors = by('error');
    const dishes = by('needs-dish').sort(byDateDesc);
    const older = foodPays.filter(p => p.nutri === null && p.items.length);
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    if (needKey.length) {
      banners += `<div class="banner warn"><p>${plural(needKey.length, 'payment')} waiting for your OpenRouter key to estimate nutrition.</p>
        <a class="btn primary" href="#settings">Settings</a></div>`;
    }
    if (pending.length) banners += `<div class="banner info"><p>⏳ Estimating nutrition for ${plural(pending.length, 'payment')}…</p></div>`;
    if (errors.length) {
      banners += `<div class="banner warn"><p>Couldn’t estimate ${plural(errors.length, 'payment')}. ${esc(errors[0].nutriError || '')}</p>
        <button class="btn primary" type="button" data-action="retry-nutri">Retry</button></div>`;
    }
    if (older.length && getKey()) {
      banners += `<div class="banner info"><p>${plural(older.length, 'earlier food payment')} with items ${older.length === 1 ? 'hasn’t' : 'haven’t'} been estimated yet. Uses ${older.length} of your ~50 free AI requests a day.</p>
        <button class="btn primary" type="button" data-action="estimate-old">Estimate</button></div>`;
    }

    const dishHTML = dishes.length ? `
      <h3 class="section-title">What did you have?${dishes.length > 5 ? ` (${dishes.length})` : ''}</h3>
      ${dishes.slice(0, 5).map(p => `
        <form class="card dish-form" data-id="${esc(p.id)}" autocomplete="off">
          <p class="dish-head">${p.category === 'drinks' ? '🥤 What did you drink at' : '🍽️ What did you have at'} <strong>${esc(p.shop)}</strong>? <span class="muted small">${esc(dayLabel(new Date(p.date)))} · ${money(p.amount)}</span></p>
          <div class="add-person">
            <input name="dish" placeholder="${p.category === 'drinks' ? 'e.g. Oat flat white, large' : 'e.g. Chicken katsu curry, gyoza'}" maxlength="120" aria-label="What you had at ${esc(p.shop)}">
            <button class="btn primary" type="submit">Add</button>
          </div>
          <button class="linkish small" type="button" data-action="skip-dish" data-id="${esc(p.id)}">Skip this one</button>
        </form>`).join('')}` : '';

    // Weekly recap: last week, until dismissed.
    let recap = '';
    const last = weekNutrition(-1);
    const lastKey = ymd(last.r.start);
    if (last.pays.some(p => p.nutri === 'done') && data.settings.recapDismissed !== lastKey) {
      const hs = recapHighlights(last, targets);
      if (hs.length) {
        recap = `<section class="card recap">
          <div class="recap-head"><h2>Last week</h2>
            <button class="icon-btn" type="button" data-action="dismiss-recap" data-week="${lastKey}" aria-label="Hide last week’s recap">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
          <ul>${hs.map(h => `<li>${h}</li>`).join('')}</ul>
        </section>`;
      }
    }

    const w = weekNutrition(ui.foodOffset);
    const nav = `<div class="period-nav card-ish">
        <button class="icon-btn" type="button" data-action="food-shift" data-dir="-1" aria-label="Previous week">
          <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
        <h2>${esc(w.r.label)}</h2>
        <button class="icon-btn" type="button" data-action="food-shift" data-dir="1" aria-label="Next week" ${ui.foodOffset >= 0 ? 'disabled' : ''}>
          <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
      </div>`;

    let body;
    if (!w.foodDays) {
      body = `<section class="card"><p class="muted" style="margin:0">No estimated food for this week yet.</p></section>`;
    } else {
      const judged = Object.fromEntries(NUTRIENTS.map(d => [d.k, judge(d.k, w.avg[d.k], targets)]));
      const lows = NUTRIENTS.filter(d => d.kind === 'min' && judged[d.k].status === 'low');
      const highs = NUTRIENTS.filter(d => d.kind === 'max' && judged[d.k].status === 'high');
      const flags = `
        <section class="card">
          <p class="muted small" style="margin:0 0 10px">Daily averages over ${plural(w.foodDays, 'day')} with logged food. Groceries are spread over the 7 days after you buy them.</p>
          ${lows.length ? `<p class="flag-title">Possibly low</p><div class="chips">${lows.map(d => `<span class="chip flag low">${esc(d.label)}</span>`).join('')}</div>` : ''}
          ${highs.length ? `<p class="flag-title">Above the limit</p><div class="chips">${highs.map(d => `<span class="chip flag high">${esc(d.label)}</span>`).join('')}</div>` : ''}
          ${!lows.length && !highs.length ? '<p style="margin:0">✅ Nothing looks low or over the limit this week.</p>' : ''}
        </section>`;
      const group = g => NUTRIENTS.filter(d => d.group === g).map(d => nutriRow(judged[d.k])).join('');
      const spend = k => sumMine(w.pays.filter(p => p.category === k));
      const count = k => w.pays.filter(p => p.category === k).length;
      body = `${flags}
        <h3 class="section-title">Energy &amp; macros</h3>
        <section class="card"><ul class="nlist">${group('macro')}</ul></section>
        <h3 class="section-title">Vitamins &amp; minerals</h3>
        <section class="card"><ul class="nlist">${group('micro')}</ul></section>
        <h3 class="section-title">Food balance</h3>
        <section class="card">
          <ul class="nlist">${nutriRow(judged.fv)}</ul>
          <div class="balance-grid">
            <div><span class="big-num">${count('meal-out')}</span><span class="muted small">meals out</span></div>
            <div><span class="big-num">${count('delivery')}</span><span class="muted small">deliveries</span></div>
            <div><span class="big-num">${money(spend('groceries'))}</span><span class="muted small">groceries</span></div>
            <div><span class="big-num">${money(spend('meal-out') + spend('delivery'))}</span><span class="muted small">eating out &amp; delivery</span></div>
          </div>
        </section>`;
    }

    const pr = data.profile;
    const dietNote = pr?.diet === 'vegan'
      ? '<p class="small">🌱 On a vegan diet, vitamin B12, vitamin D, iodine, omega-3, iron and calcium are worth keeping an eye on.</p>'
      : pr?.diet === 'vegetarian' ? '<p class="small">🌱 On a vegetarian diet, vitamin B12, iron and omega-3 are worth keeping an eye on.</p>' : '';

    const receipts = w.pays.filter(p => p.items.length).sort(byDateDesc);
    const receiptsHTML = receipts.length ? `
      <h3 class="section-title">Receipts ${ui.foodOffset === 0 ? 'this week' : 'in this week'} (${receipts.length})</h3>
      ${receipts.map(receiptCard).join('')}` : '';

    return `${banners}${dishHTML}${recap}${nav}${body}${receiptsHTML}
      ${pr ? '' : `<div class="banner info" style="margin-top:14px"><p>Using general UK adult amounts. Add your details for personalised ones.</p><a class="btn secondary" href="#settings">About you</a></div>`}
      ${dietNote}
      <p class="muted small disclaimer">Estimates from what you buy, not exact measurements, and not medical advice. Food you don’t log here (meals at home from untracked shopping, food others buy) isn’t counted.</p>`;
  }

  const VIEWS = { home: homeView, inbox: inboxView, food: foodView, people: peopleView, history: historyView, settings: settingsView };

  const DEMO_TIPS = {
    home: 'Home shows <strong>your share</strong> of spending by week or month. Tap <strong>+</strong> to add a payment, or tap one below to see it.',
    inbox: 'Payments saved with <strong>Sort later</strong> wait here. Tap a category to sort one.',
    food: 'Vida estimates nutrition from your receipts. Scroll down to <strong>Receipts this week</strong> and open one to see items and the ingredients the AI assumed.',
    people: 'Split bills land here. Tap a person to see each bill and mark it <strong>Paid ✓</strong>.',
    history: 'Every payment, grouped by day. Try searching for <strong>pizza</strong> or <strong>Sam</strong>.',
    settings: 'When you use Vida for real, add your OpenRouter key and your details here.',
  };

  function demoBar() {
    return `<div class="demo-bar">
      <div><strong>🎬 Demo mode</strong><span class="small"> · sample data. Your real data is safe.</span></div>
      <button class="btn secondary small-btn" type="button" data-action="exit-demo">Exit demo</button>
    </div>
    <p class="demo-tip small">💡 ${DEMO_TIPS[ui.tab]}</p>`;
  }

  function render() {
    $('#title').textContent = TITLES[ui.tab];
    $$('.tab').forEach(t => t.setAttribute('aria-current', t.dataset.tab === ui.tab ? 'page' : 'false'));
    $('#view').innerHTML = (PREVIEW ? '<div class="preview-bar">🧪 <strong>Preview version</strong> · for testing. Its data is separate from your real Vida.</div>' : '')
      + (DEMO ? demoBar() : '') + VIEWS[ui.tab]();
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
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 5000 : 2800);
  }

  /* ---------- Add / edit sheet ---------- */
  const sheet = $('#sheet');
  const form = $('#pay-form');
  const more = $('#f-more');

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
    $('#f-amount').value = p.amount != null ? penceToInput(p.amount)
      : Number.isFinite(prefill.amount) ? penceToInput(prefill.amount) : '';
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

    draft = {
      paidBy: p.paidBy || null,
      split: p.split || 'none',
      people: [...(p.people || [])],
      items: (p.items || []).map(it => ({ ...it })),
      settled: { ...(p.settled || {}) },
      scanning: false,
      scanMsg: '',
    };
    more.open = !!payment && (isShared(payment) || payment.items.length > 0);
    renderMore();

    sheet.showModal();
    const target = !$('#f-amount').value ? $('#f-amount') : !$('#f-shop').value ? $('#f-shop') : null;
    if (target) setTimeout(() => target.focus(), 50);
  }

  function closeSheet() { sheet.close(); editingId = null; draft = null; }

  /** The draft as a payment-shaped object, using the amount currently typed. */
  function draftPayment() {
    const amount = parseAmount($('#f-amount').value);
    return {
      amount: Number.isFinite(amount) ? amount : 0,
      paidBy: draft.paidBy,
      split: draft.split,
      people: draft.people,
      items: draft.items.map(it => ({ ...it, price: Number.isFinite(it.price) ? it.price : 0 })),
    };
  }

  function ownerOptions(selected) {
    const opts = [[ME, 'Me'], ...draft.people.map(n => [n, n]), [SHARED, 'Shared']];
    return opts.map(([v, l]) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(l)}</option>`).join('');
  }

  function summaryHTML() {
    const p = draftPayment();
    const lines = [];
    const itemsTotal = p.items.reduce((t, it) => t + it.price, 0);
    if (p.items.length && p.amount && itemsTotal !== p.amount) {
      const diff = p.amount - itemsTotal;
      lines.push(`<span class="muted">Items add up to ${money(itemsTotal)}. The ${money(Math.abs(diff))} ${diff > 0 ? 'extra (service, fees)' : 'difference (discounts)'} is ${p.split === 'items' ? 'shared in proportion' : 'included in the total'}.</span>`);
    }
    if (!p.amount) return lines.join('<br>');
    const sh = shares(p);
    const mine = sh.get(ME) || 0;
    if (p.split !== 'none' && p.people.length) {
      lines.push(`Your share: <strong>${money(mine)}</strong> of ${money(p.amount)}`);
      if (!p.paidBy) {
        const owed = [...sh].filter(([k, v]) => k !== ME && v > 0).map(([k, v]) => `${esc(k)} owes you ${money(v)}`);
        if (owed.length) lines.push(owed.join(' · '));
      } else if (mine > 0) lines.push(`You owe ${esc(p.paidBy)} ${money(mine)}`);
    } else if (p.paidBy) {
      lines.push(`You owe ${esc(p.paidBy)} <strong>${money(mine)}</strong>`);
    }
    return lines.join('<br>');
  }

  function updateMoreHint() {
    const bits = [];
    if (draft.items.length) bits.push(`${draft.items.length} item${draft.items.length > 1 ? 's' : ''}`);
    if (draft.split === 'equal') bits.push('split equally');
    if (draft.split === 'items') bits.push('split by item');
    if (draft.paidBy) bits.push(`${draft.paidBy} paid`);
    $('#f-more-hint').textContent = bits.join(' · ');
  }

  function renderMore() {
    const known = knownPeople().filter(n => !draft.people.some(m => sameName(m, n)));
    const splitBtn = (v, l) => `<button type="button" data-split="${v}" aria-pressed="${draft.split === v}">${l}</button>`;
    const showOwners = draft.split === 'items' && draft.people.length > 0;

    $('#f-more-body').innerHTML = `
      <div class="field">
        <span class="label">Items</span>
        <div class="items" id="f-items">
          ${draft.items.map((it, i) => `
            <div class="item-row${showOwners ? ' with-owner' : ''}" data-i="${i}">
              <input class="it-name" value="${esc(it.name)}" placeholder="Item" aria-label="Item name" maxlength="80">
              <span class="it-price-wrap"><span>£</span><input class="it-price" value="${Number.isFinite(it.price) ? penceToInput(it.price) : ''}" inputmode="decimal" placeholder="0.00" aria-label="Item price"></span>
              ${showOwners ? `<select class="it-owner" aria-label="Whose item">${ownerOptions(it.owner)}</select>` : ''}
              <button type="button" class="icon-btn it-del" data-more="del-item" aria-label="Remove item">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
            </div>`).join('')}
        </div>
        ${draft.items.length ? `<p class="muted small items-total" id="f-items-total"></p>` : ''}
        <div class="btn-row receipt-btns">
          <button type="button" class="btn secondary" data-more="paste-open" aria-expanded="${!!draft.pasteOpen}">📋 Paste text <span class="tag">free</span></button>
          <button type="button" class="btn secondary" data-more="scan" ${draft.scanning ? 'disabled' : ''}>📷 ${draft.scanning ? 'Reading…' : 'Scan with AI'}</button>
          <button type="button" class="btn secondary" data-more="add-item">+ Add item</button>
        </div>
        ${draft.pasteOpen ? `
        <div class="paste-box">
          <p class="muted small">In <strong>Photos</strong>, open the receipt, press and hold on the text, tap <strong>Select All</strong> then <strong>Copy</strong>. Paste it here. Vida picks out the items on your phone, and nothing is sent anywhere.</p>
          <textarea id="f-paste" rows="5" placeholder="Paste receipt text here" aria-label="Receipt text" spellcheck="false" autocapitalize="off"></textarea>
          <div class="btn-row">
            <button type="button" class="btn secondary" data-more="paste-cancel">Cancel</button>
            <button type="button" class="btn primary" data-more="paste-go">Get items</button>
          </div>
        </div>` : ''}
        ${draft.scanMsg ? `<p class="scan-msg small" role="status">${draft.scanMsg}</p>` : ''}
      </div>

      <div class="field">
        <span class="label">Split</span>
        <div class="segmented three" role="group" aria-label="Split">
          ${splitBtn('none', 'Just me')}${splitBtn('equal', 'Equally')}${splitBtn('items', 'By item')}
        </div>
      </div>

      <div class="field">
        <span class="label">${draft.split === 'none' ? 'Did someone else pay?' : 'Who else was there?'}</span>
        <div class="chips">
          ${draft.people.map(n => `<span class="chip on">${esc(n)}<button type="button" class="chip-x" data-more="remove-person" data-name="${esc(n)}" aria-label="Remove ${esc(n)}">×</button></span>`).join('')}
          ${known.slice(0, 6).map(n => `<button type="button" class="chip" data-more="add-known" data-name="${esc(n)}">+ ${esc(n)}</button>`).join('')}
        </div>
        <div class="add-person">
          <input id="f-newperson" placeholder="Add a name" maxlength="30" autocomplete="off" autocapitalize="words" aria-label="Add a person">
          <button type="button" class="btn secondary" data-more="add-person">Add</button>
        </div>
      </div>

      ${draft.people.length ? `
      <div class="field">
        <span class="label">Who paid?</span>
        <div class="chips">
          <button type="button" class="chip${!draft.paidBy ? ' on' : ''}" data-more="paid-by" data-name="">Me</button>
          ${draft.people.map(n => `<button type="button" class="chip${draft.paidBy && sameName(draft.paidBy, n) ? ' on' : ''}" data-more="paid-by" data-name="${esc(n)}">${esc(n)}</button>`).join('')}
        </div>
      </div>` : ''}

      <div class="split-summary" id="f-summary"></div>
      <p class="nutri-status small" id="f-nutri" hidden></p>`;
    refreshSummary();
    updateMoreHint();
    renderNutriStatus();
  }

  function refreshSummary() {
    const box = $('#f-summary');
    if (box) { const h = summaryHTML(); box.innerHTML = h; box.hidden = !h; }
    const tot = $('#f-items-total');
    if (tot) tot.textContent = `Items total: ${money(draft.items.reduce((t, it) => t + (Number.isFinite(it.price) ? it.price : 0), 0))}`;
  }

  function addPerson(raw) {
    const name = cleanName(raw);
    if (!name) return;
    if (sameName(name, 'me')) { toast('You’re already included as “Me”.'); return; }
    const existing = knownPeople().find(n => sameName(n, name)) || name;
    if (!draft.people.some(n => sameName(n, existing))) draft.people.push(existing);
    if (draft.split === 'none' && draft.people.length === 1 && !draft.paidBy) {
      // A name with "Just me" most often means they paid for you.
      draft.paidBy = existing;
    }
    renderMore();
  }

  $('#f-more-body').addEventListener('click', e => {
    const splitBtn = e.target.closest('[data-split]');
    if (splitBtn) { draft.split = splitBtn.dataset.split; renderMore(); return; }
    const el = e.target.closest('[data-more]');
    if (!el) return;
    const row = el.closest('.item-row');
    switch (el.dataset.more) {
      case 'add-item':
        draft.items.push({ id: uid(), name: '', qty: 1, price: NaN, owner: ME });
        renderMore();
        $$('#f-items .it-name').at(-1)?.focus();
        break;
      case 'del-item':
        draft.items.splice(Number(row.dataset.i), 1);
        renderMore();
        break;
      case 'scan':
        $('#f-receipt').click();
        break;
      case 'paste-open':
        draft.pasteOpen = !draft.pasteOpen;
        renderMore();
        if (draft.pasteOpen) $('#f-paste')?.focus();
        break;
      case 'paste-cancel':
        draft.pasteOpen = false;
        renderMore();
        break;
      case 'paste-go': {
        const text = $('#f-paste').value;
        if (!text.trim()) { $('#f-paste').focus(); break; }
        const parsed = parseReceiptText(text);
        draft.pasteOpen = !parsed.items.length;
        if (!parsed.items.length) {
          draft.scanMsg = 'Couldn’t find any items with prices in that text. Check it was copied from the receipt, or add items by hand.';
          renderMore();
          $('#f-paste').value = text;
          break;
        }
        applyItems(parsed.items, parsed.total, null, 'Found');
        renderMore();
        break;
      }
      case 'add-person':
        addPerson($('#f-newperson').value);
        break;
      case 'add-known':
        addPerson(el.dataset.name);
        break;
      case 'remove-person': {
        const n = el.dataset.name;
        draft.people = draft.people.filter(m => !sameName(m, n));
        if (draft.paidBy && sameName(draft.paidBy, n)) draft.paidBy = null;
        draft.items.forEach(it => { if (it.owner !== ME && it.owner !== SHARED && sameName(it.owner, n)) it.owner = ME; });
        renderMore();
        break;
      }
      case 'paid-by':
        draft.paidBy = el.dataset.name || null;
        renderMore();
        break;
    }
  });

  $('#f-more-body').addEventListener('input', e => {
    const row = e.target.closest('.item-row');
    if (!row) return;
    const it = draft.items[Number(row.dataset.i)];
    if (e.target.classList.contains('it-name')) it.name = e.target.value;
    if (e.target.classList.contains('it-price')) it.price = e.target.value.trim() === '' ? NaN : parseAmount(e.target.value);
    refreshSummary();
    updateMoreHint();
  });

  $('#f-more-body').addEventListener('change', e => {
    if (!e.target.classList.contains('it-owner')) return;
    draft.items[Number(e.target.closest('.item-row').dataset.i)].owner = e.target.value;
    refreshSummary();
  });

  $('#f-more-body').addEventListener('keydown', e => {
    if (e.target.id === 'f-newperson' && e.key === 'Enter') { e.preventDefault(); addPerson(e.target.value); }
  });

  $('#f-amount').addEventListener('input', () => { if (draft) refreshSummary(); });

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
  $('#f-cats').addEventListener('change', () => { categoryTouched = true; renderNutriStatus(); });

  /** One line in the sheet saying where this payment's nutrition estimate stands. */
  function renderNutriStatus() {
    const box = $('#f-nutri');
    if (!box) return;
    const cat = $('#f-cats input:checked')?.value;
    if (!CAT[cat]?.food) { box.hidden = true; return; }
    box.hidden = false;
    const p = editingId ? data.payments.find(x => x.id === editingId) : null;
    let html = '🥗 Nutrition is estimated automatically when you save items.';
    if (p?.nutri === 'done') {
      const t = zeroTotals();
      for (const it of p.items) if (it.n?.food) for (const d of NUTRIENTS) t[d.k] += it.n[d.k] * myItemFraction(p, it);
      html = `🥗 Your share: about <strong>${fmtNum(t.kcal, 'kcal')}</strong> · ${fmtNum(t.protein, 'g')} protein · ${fmtNum(t.fv, 'portions')} of fruit &amp; veg. Changing items re-estimates it.`;
    } else if (p?.nutri === 'pending') html = '🥗 Estimating nutrition…';
    else if (p?.nutri === 'error') html = `🥗 Couldn’t estimate nutrition: ${esc(p.nutriError || '')} Saving tries again.`;
    else if (p?.nutri === 'needs-key') html = '🥗 Add your OpenRouter key in Settings to estimate nutrition.';
    else if (p?.nutri === 'needs-dish') html = '🥗 Add what you had as an item (e.g. “Chicken katsu curry”) to estimate nutrition.';
    box.innerHTML = html;
  }
  sheet.addEventListener('click', e => {
    if (e.target === sheet || e.target.closest('[data-close]')) closeSheet();
  });
  sheet.addEventListener('close', () => { editingId = null; });

  function showError(msg) { const el = $('#f-error'); el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'nearest' }); }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const amount = parseAmount($('#f-amount').value);
    const shop = $('#f-shop').value.trim();
    const dateVal = $('#f-date').value;
    const date = new Date(dateVal);
    const items = draft.items.filter(it => it.name.trim() || Number.isFinite(it.price));
    const err = !Number.isFinite(amount) || amount <= 0 ? 'Enter an amount above £0.'
      : amount > 10_000_000 ? 'That amount looks too large.'
      : !shop ? 'Enter the shop name.'
      : !dateVal || Number.isNaN(date.getTime()) ? 'Choose a date and time.'
      : items.some(it => !it.name.trim()) ? 'Give every item a name, or remove it.'
      : items.some(it => !Number.isFinite(it.price)) ? 'Give every item a price, or remove it.'
      : draft.split !== 'none' && !draft.people.length ? 'Add who you split it with, or choose “Just me”.'
      : draft.split === 'items' && !items.length ? 'Add items (or scan the receipt) to split by item.'
      : '';
    if (err) { if (err.includes('item') || err.includes('split')) more.open = true; showError(err); return; }

    const checked = $('#f-cats input:checked');
    const category = checked && checked.value ? checked.value : null;
    const people = draft.people;
    const existing = editingId ? data.payments.find(x => x.id === editingId) : null;
    const fields = normalisePayment({
      id: editingId || uid(),
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      nutri: existing?.nutri, nutriSig: existing?.nutriSig, nutriError: existing?.nutriError,
      amount, shop, date: date.toISOString(), category, note: $('#f-note').value.trim(),
      paidBy: draft.paidBy, split: people.length ? draft.split : 'none', people,
      items: items.map(it => ({ ...it, name: it.name.trim() })),
      // Keep "paid back" marks only for people still on the bill.
      settled: Object.fromEntries(Object.entries(draft.settled).filter(([k]) => people.some(n => sameName(n, k)))),
    });

    if (editingId) {
      const idx = data.payments.findIndex(x => x.id === editingId);
      if (idx >= 0) data.payments[idx] = fields;
    } else {
      data.payments.push(fields);
      askPersist();
    }
    const wasEditing = !!editingId;
    const estimate = refreshNutriState(fields);
    save();
    closeSheet();
    render();
    toast(wasEditing ? 'Payment updated' : category ? `Saved to ${CAT[category].name}` : 'Saved to Inbox');
    if (estimate) queueNutrition(fields.id);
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

  /* ---------- Receipt: crop ---------- */
  const cropDlg = $('#crop');
  const cropImg = $('#crop-img');
  const cropBox = $('#crop-box');
  let crop = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };
  let cropUrl = null;

  function placeCropBox() {
    Object.assign(cropBox.style, {
      left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%`,
    });
  }

  function closeCrop() {
    cropDlg.close();
    if (cropUrl) { URL.revokeObjectURL(cropUrl); cropUrl = null; }
    cropImg.removeAttribute('src');
  }

  $('#f-receipt').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (DEMO) {
      draft.scanMsg = 'Scanning uses AI, so it’s off in the demo. Try <strong>📋 Paste text</strong> instead.';
      renderMore();
      return;
    }
    if (!getKey()) {
      draft.scanMsg = 'To scan with AI, add your free OpenRouter key in <a href="#settings" data-close-sheet>Settings</a> first. Or use <strong>Paste text</strong>, which needs no key.';
      renderMore();
      return;
    }
    cropUrl = URL.createObjectURL(file);
    crop = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };
    cropImg.onload = () => placeCropBox();
    cropImg.onerror = () => { closeCrop(); toast('Couldn’t open that image.'); };
    cropImg.src = cropUrl;
    cropDlg.showModal();
  });

  cropDlg.addEventListener('click', e => { if (e.target.closest('[data-crop-cancel]')) closeCrop(); });
  cropDlg.addEventListener('cancel', e => { e.preventDefault(); closeCrop(); });

  // Drag the box to move it, or a corner to resize it (pointer events work for touch and mouse).
  let drag = null;
  cropBox.addEventListener('pointerdown', e => {
    e.preventDefault();
    const rect = cropImg.getBoundingClientRect();
    drag = { handle: e.target.dataset.h || 'move', startX: e.clientX, startY: e.clientY, start: { ...crop }, rect };
    cropBox.setPointerCapture(e.pointerId);
  });
  cropBox.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = (e.clientX - drag.startX) / drag.rect.width;
    const dy = (e.clientY - drag.startY) / drag.rect.height;
    const s = drag.start;
    const MIN = 0.08;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    let { x, y, w, h } = s;
    if (drag.handle === 'move') {
      x = clamp(s.x + dx, 0, 1 - s.w);
      y = clamp(s.y + dy, 0, 1 - s.h);
    } else {
      if (drag.handle.includes('l')) { x = clamp(s.x + dx, 0, s.x + s.w - MIN); w = s.x + s.w - x; }
      if (drag.handle.includes('r')) { w = clamp(s.w + dx, MIN, 1 - s.x); }
      if (drag.handle.includes('t')) { y = clamp(s.y + dy, 0, s.y + s.h - MIN); h = s.y + s.h - y; }
      if (drag.handle.includes('b')) { h = clamp(s.h + dy, MIN, 1 - s.y); }
    }
    crop = { x, y, w, h };
    placeCropBox();
  });
  const endDrag = () => { drag = null; };
  cropBox.addEventListener('pointerup', endDrag);
  cropBox.addEventListener('pointercancel', endDrag);

  /** Cropped region → JPEG base64, long edge at most MAX_IMAGE_EDGE. */
  function croppedJpeg() {
    const nw = cropImg.naturalWidth, nh = cropImg.naturalHeight;
    const sx = Math.round(crop.x * nw), sy = Math.round(crop.y * nh);
    const sw = Math.max(1, Math.round(crop.w * nw)), sh = Math.max(1, Math.round(crop.h * nh));
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sw * scale);
    canvas.height = Math.round(sh * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cropImg, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  }

  $('#crop-go').addEventListener('click', async () => {
    let image;
    try { image = croppedJpeg(); } catch { closeCrop(); toast('Couldn’t prepare that image.'); return; }
    closeCrop();
    if (!draft) return;
    draft.scanning = true;
    draft.scanMsg = 'Reading your receipt… this can take up to a minute.';
    more.open = true;
    renderMore();
    try {
      const result = await readReceipt(image);
      data.settings.scans += 1;
      save();
      if (!draft) return;                     // sheet was closed while reading
      applyReceipt(result);
    } catch (err) {
      if (!draft) return;
      draft.scanMsg = esc(err.userMessage || 'Something went wrong reading the receipt. Please try again.');
    } finally {
      if (draft) { draft.scanning = false; renderMore(); }
    }
  });

  function applyReceipt(r) {
    if (!r.is_receipt || !r.items.length) {
      draft.scanMsg = 'That doesn’t look like a receipt or order. Try another photo, or add items by hand.';
      return;
    }
    const items = r.items
      .filter(it => it.name && Number.isFinite(it.line_total))
      .map(it => ({ name: it.name, qty: it.quantity, price: Math.round(it.line_total * 100) }));
    applyItems(items, Number.isFinite(r.total) ? Math.round(r.total * 100) : null, r.shop, 'Read');
  }

  /** Put found items (prices in pence) into the open sheet, and fill shop/amount if empty. */
  function applyItems(found, total, shop, verb) {
    const items = found.map(it => ({
      id: uid(), name: String(it.name).slice(0, 80), qty: it.qty > 0 ? it.qty : 1, price: it.price, owner: ME,
    }));
    if (draft.items.length && !confirm(`Replace the ${draft.items.length} item(s) already listed with the ${items.length} found on the receipt?`)) {
      draft.scanMsg = 'Kept your existing items.';
      return;
    }
    draft.items = items;
    const notes = [`✅ ${verb} ${items.length} item${items.length > 1 ? 's' : ''}. Check them below and fix anything that looks wrong.`];
    if (!$('#f-shop').value.trim() && shop) { $('#f-shop').value = String(shop).slice(0, 80); suggestCategory(); }
    const typed = parseAmount($('#f-amount').value);
    if (total && !(typed > 0)) $('#f-amount').value = penceToInput(total);
    else if (!total && !(typed > 0)) $('#f-amount').value = penceToInput(items.reduce((t, it) => t + it.price, 0));
    else if (total && typed > 0 && total !== typed) notes.push(`The receipt total is ${money(total)}, but this payment is ${money(typed)}.`);
    draft.scanMsg = notes.map(esc).join('<br>');
  }

  /* ---------- Receipt: free reading of pasted text (on the phone, no AI) ---------- */
  const PRICE_END = /(-?)\s*£?\s*(\d{1,5}[.,]\d{2})\s*(-)?\s*[A-Z*]?\s*$/;
  const SKIP_LINE = /\b(sub\s?-?total|change|cash|card|visa|master\s?card|amex|contactless|vat|tax|tender\w*|auth\w*|merchant|terminal|aid|pan|debit|payment|points|tel|phone|www|thank|reg\s?no|store|receipt|copy|balance|due)\b/i;
  const DISCOUNT = /\b(sav(ing|ings|ed)?|discount|off|promo\w*|voucher|offer|multi\s?buy|reduc\w*|clubcard price|nectar price|coupon|deal)\b/i;
  const TOTAL_LINE = /\b(total|to pay|amount due|balance due)\b/i;
  const QTY_PREFIX = /^(\d{1,3})\s*(x|@|×)\s*/i;
  const ONLY_NUMBERS = /^[\d\s@x×£.,*-]*$/i;

  /** Tidy an all-caps till name: "MILK SEMI 2PT" → "Milk semi 2pt". */
  function tidyName(s) {
    let n = s.replace(/[£*]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (n === n.toUpperCase() && /[A-Z]{2}/.test(n)) n = n.charAt(0) + n.slice(1).toLowerCase();
    return n.slice(0, 80);
  }

  /** Find item lines and the total in text copied from a receipt or delivery order. */
  function parseReceiptText(text) {
    const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const items = [];
    const names = [];            // lines with words but no price
    const loosePrices = [];      // lines that are only a price
    let total = null;

    for (const line of lines) {
      const m = line.match(PRICE_END);
      if (!m) {
        if (!TOTAL_LINE.test(line) && !SKIP_LINE.test(line) && /[a-z]{2,}/i.test(line)) names.push(line);
        continue;
      }
      const value = Math.round(Number.parseFloat(m[2].replace(',', '.')) * 100);
      const negative = m[1] === '-' || m[3] === '-';
      let name = line.slice(0, m.index).trim();

      if (TOTAL_LINE.test(line)) {
        // "TOTAL" is the amount paid; "SUBTOTAL" and "TOTAL SAVINGS" are summaries, not items.
        if (!/sub/i.test(line) && !DISCOUNT.test(line)) total = Math.max(total ?? 0, value);
        continue;
      }
      if (SKIP_LINE.test(line) || /\byou saved\b/i.test(line)) continue;

      let qty = 1;
      if (!name || ONLY_NUMBERS.test(name)) {
        // "5 @ 0.14   0.70" under a name line, or a price on its own line.
        const q = name.match(/^(\d{1,3})\s*(x|@|×)/i);
        if (q && names.length) { qty = Number(q[1]); name = names.pop(); }
        else { loosePrices.push(negative ? -value : value); continue; }
      }
      const qm = name.match(QTY_PREFIX);
      if (qm) { qty = Number(qm[1]); name = name.slice(qm[0].length); }
      name = tidyName(name);
      if (!name) continue;
      items.push({ name, qty, price: negative || DISCOUNT.test(name) ? -value : value });
    }

    // Some copies put all names first and all prices after (column by column):
    // pair the last names with the prices, since headers sit at the top.
    if (!items.length && loosePrices.length && names.length >= loosePrices.length) {
      const tail = names.slice(-loosePrices.length);
      tail.forEach((n, i) => {
        const nm = tidyName(n.replace(QTY_PREFIX, ''));
        items.push({ name: nm, qty: 1, price: DISCOUNT.test(nm) ? -Math.abs(loosePrices[i]) : loosePrices[i] });
      });
    }
    return { items: items.slice(0, 200), total };
  }

  /* ---------- Receipt: reading with Claude ---------- */
  const RECEIPT_PROMPT = `You read photos of shop receipts and screenshots of food delivery orders (for example Deliveroo, Uber Eats or Just Eat), mostly from the UK and priced in pounds.

For every purchased line, return:
- name: a clear, human-readable name. Expand till abbreviations (for example "TSCO CHKN BRST FLLT" becomes "Chicken breast fillets"). Keep dish names as the menu writes them.
- quantity: how many were bought on that line (1 if not shown).
- line_total: the amount charged for that line in pounds, after any per-line multi-buy price.

Also include, as separate lines: discounts, promotions, vouchers and loyalty savings with negative line_total; and delivery fees, service charges, bag charges and tips with positive line_total.
Do not include subtotals, VAT summaries, payment or card details, cash tendered or change.
total is the final amount paid, or null if it is not visible. shop is the store or restaurant name, or null if it is not visible.
If the image is not a receipt or order, set is_receipt to false and return an empty items list.

Reply with JSON only, in exactly this shape:
{"is_receipt": true, "shop": "Tesco", "total": 6.95, "items": [{"name": "Semi-skimmed milk", "quantity": 1, "line_total": 1.65}]}`;

  const RECEIPT_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['is_receipt', 'shop', 'total', 'items'],
    properties: {
      is_receipt: { type: 'boolean' },
      shop: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      total: { anyOf: [{ type: 'number' }, { type: 'null' }] },
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'quantity', 'line_total'],
          properties: {
            name: { type: 'string' },
            quantity: { type: 'number' },
            line_total: { type: 'number' },
          },
        },
      },
    },
  };

  const userError = msg => Object.assign(new Error(msg), { userMessage: msg });
  // A failure that another model might not have (busy, unavailable, unsupported): try the next one.
  const tryNext = msg => Object.assign(userError(msg), { tryNext: true });

  /** OpenRouter's model list, fetched once per app session. */
  let modelsPromise = null;
  async function openRouterModels() {
    modelsPromise ||= fetch(`${OPENROUTER}/models`).then(r => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(j => j.data || []);
    try { return await modelsPromise; } catch { modelsPromise = null; throw userError('Couldn’t reach OpenRouter. Check your internet connection and try again.'); }
  }

  const readsImages = m => (m.architecture?.input_modalities || []).includes('image');
  const supports = (m, p) => (m.supported_parameters || []).includes(p);

  /** Which models to try, in order. Free ones change over time, so they're picked from the live list. */
  async function candidateModels() {
    const list = await openRouterModels();
    const choice = data.settings.aiModel || 'free';
    if (choice === 'cheap') {
      const haiku = list.filter(m => /^anthropic\/claude-haiku/.test(m.id) && !m.id.endsWith(':free') && readsImages(m))
        .sort((a, b) => (b.created || 0) - (a.created || 0))[0];
      if (!haiku) throw userError('The paid model isn’t available on OpenRouter right now. Switch to the free model in Settings.');
      return [haiku];
    }
    const free = list.filter(m => m.id.endsWith(':free') && readsImages(m) && supports(m, 'response_format'))
      .sort((a, b) => Number(b.id === PREFERRED_FREE) - Number(a.id === PREFERRED_FREE)
        || Number(supports(b, 'structured_outputs')) - Number(supports(a, 'structured_outputs')));
    if (!free.length) throw userError('No free image-reading models are available on OpenRouter right now. Try again later, or use Paste text.');
    return free.slice(0, 3);
  }

  /** One chat request to OpenRouter that must come back as JSON. `what` names the task in error messages. */
  async function callOpenRouter(model, apiKey, { messages, schema, schemaName, what, maxTokens = 4000 }) {
    const strict = supports(model, 'structured_outputs');
    let res;
    try {
      res = await fetch(`${OPENROUTER}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Vida',
        },
        body: JSON.stringify({
          model: model.id,
          max_tokens: maxTokens,
          messages,
          response_format: strict
            ? { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } }
            : { type: 'json_object' },
        }),
      });
    } catch {
      throw userError('Couldn’t reach OpenRouter. Check your internet connection and try again.');
    }

    let body = null;
    try { body = await res.json(); } catch {}
    const err = body?.error;
    if (!res.ok || err) {
      const status = err?.code || res.status;
      const msg = String(err?.message || '');
      if (status === 401) throw userError('Your OpenRouter key wasn’t accepted. Check it in Settings.');
      if (status === 402) throw userError('Your OpenRouter account needs credit (or has a negative balance). Check openrouter.ai/settings/credits.');
      if (/data policy|privacy|training|logging/i.test(msg)) {
        throw tryNext('OpenRouter’s privacy settings block the free models. See the note under Receipt reading in Settings.');
      }
      if (status === 429) throw tryNext('The free models are busy or you’ve hit today’s free limit (about 50 a day). Try again later.');
      if ([400, 404, 408, 502, 503].includes(status)) throw tryNext(`The AI model couldn’t ${what} right now. Try again shortly.`);
      throw userError(`Something went wrong trying to ${what}. Please try again.`);
    }

    const text = String(body?.choices?.[0]?.message?.content ?? '')
      .replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
    try { return JSON.parse(text); } catch { throw tryNext('The reply couldn’t be understood. Please try again.'); }
  }

  /** Try each candidate model in turn until one answers and `check` accepts the reply. */
  async function askAI(request, check) {
    const apiKey = getKey();
    if (!apiKey) throw Object.assign(userError('Add your OpenRouter key in Settings first.'), { noKey: true });
    if (!navigator.onLine) throw userError('You’re offline. Connect to the internet and try again.');
    // The key belongs to the person using this device and stays on it,
    // so calling OpenRouter straight from the browser is intended here.
    let last;
    for (const model of await candidateModels()) {
      try {
        const out = check(await callOpenRouter(model, apiKey, request));
        if (out) return out;
        last = tryNext('The reply couldn’t be understood. Please try again.');
      } catch (e) { last = e; if (!e.tryNext) throw e; }
    }
    throw last;
  }

  async function readReceipt(base64Jpeg) {
    return askAI({
      what: 'read this receipt',
      schemaName: 'receipt',
      schema: RECEIPT_SCHEMA,
      messages: [
        { role: 'system', content: RECEIPT_PROMPT },
        { role: 'user', content: [
          { type: 'text', text: 'Read this receipt.' },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64Jpeg}` } },
        ] },
      ],
    }, parsed => {
      if (!parsed || !Array.isArray(parsed.items)) return null;
      parsed.items = parsed.items
        .map(it => ({ name: String(it?.name ?? '').trim(), quantity: Number(it?.quantity) || 1, line_total: Number(it?.line_total) }))
        .filter(it => it.name && Number.isFinite(it.line_total));
      parsed.total = parsed.total !== null && Number.isFinite(Number(parsed.total)) ? Number(parsed.total) : null;
      parsed.shop = typeof parsed.shop === 'string' && parsed.shop.trim() ? parsed.shop.trim() : null;
      parsed.is_receipt = parsed.is_receipt !== false;
      return parsed;
    });
  }

  // Link inside the sheet's scan message that jumps to Settings.
  $('#f-more-body').addEventListener('click', e => { if (e.target.closest('[data-close-sheet]')) closeSheet(); });

  /* ---------- Apple Pay import ----------
     The Shortcut appends one line per payment to iCloud Drive/Shortcuts/Vida/payments.txt:
       VIDA|2026-12-01T08:55:12+00:00|COSTA COFFEE 43021|£3.65                         */
  const MERCHANTS = [
    [/^tfl\b|transport for london/i, 'TfL'], [/^tesco/i, 'Tesco'], [/^sainsbury/i, "Sainsbury's"],
    [/^asda\b/i, 'Asda'], [/^(m\s?&\s?s|marks\s?(&|and)\s?spencer)/i, 'M&S'], [/^waitrose/i, 'Waitrose'],
    [/^co-?op\b/i, 'Co-op'], [/^lidl/i, 'Lidl'], [/^aldi/i, 'Aldi'], [/^morrisons/i, 'Morrisons'],
    [/^pret\b/i, 'Pret'], [/^costa\b/i, 'Costa Coffee'], [/^starbucks/i, 'Starbucks'], [/^caff?e\s?nero/i, 'Caffè Nero'],
    [/^greggs/i, 'Greggs'], [/^mcdonald/i, "McDonald's"], [/^itsu\b/i, 'Itsu'], [/^wagamama/i, 'Wagamama'],
    [/^nando/i, "Nando's"], [/^leon\b/i, 'Leon'], [/^boots\b/i, 'Boots'], [/^deliveroo/i, 'Deliveroo'],
    [/^uber\s*\*?\s*eats/i, 'Uber Eats'], [/^uber\b/i, 'Uber'], [/^just\s?eat/i, 'Just Eat'],
    [/^(amzn|amazon)/i, 'Amazon'], [/^trainline/i, 'Trainline'], [/^zara\b/i, 'Zara'], [/^uniqlo/i, 'Uniqlo'],
  ];

  /** "SQ *COSTA COFFEE 43021 LONDON GB" → "Costa Coffee" */
  function tidyMerchant(raw) {
    let s = String(raw || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/^(sq|sumup|zettle|i?zettle|ztl|sp|paypal|pp|crv|lsp|tst|cko|stripe)\s*\*\s*/i, '');
    for (const [re, name] of MERCHANTS) if (re.test(s)) return name;
    s = s.replace(/[#*]+/g, ' ')
      .replace(/\b(ltd|limited|plc|uk|gb|gbr|london|store|stores|branch)\b\.?/ig, ' ')
      .replace(/\b\d{2,}\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (s && s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|[\s&'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
    // Reuse the spelling of a shop you've used before ("Pizza Express" vs "PIZZAEXPRESS").
    const squash = t => t.toLowerCase().replace(/[^a-z0-9]/g, '');
    const known = data.payments.map(x => x.shop).find(n => squash(n) && squash(s).startsWith(squash(n)));
    return (known || s || 'Apple Pay payment').slice(0, 80);
  }

  /** Lines from the log → [{ key, date, raw, amount }]. Unreadable lines are counted, not fatal. */
  function parseApplePayLog(text) {
    const out = [];
    let skipped = 0;
    for (const line of String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
      const parts = line.split('|').map(x => x.trim());
      if (parts[0].toUpperCase() !== 'VIDA' || parts.length < 4) { skipped++; continue; }
      const amount = parseAmount(parts[parts.length - 1]);
      const raw = parts.slice(2, -1).join(' ').trim();
      let date = new Date(parts[1]);
      if (Number.isNaN(date.getTime())) date = new Date(parts[1].replace(' at ', ' '));
      if (!raw || !(amount > 0) || Number.isNaN(date.getTime())) { skipped++; continue; }
      const minute = date.toISOString().slice(0, 16);
      out.push({ key: `${minute}|${raw.toLowerCase()}|${amount}`, date, raw, amount });
    }
    return { entries: out, skipped };
  }

  function importApplePay(text) {
    const { entries, skipped } = parseApplePayLog(text);
    const ap = data.settings.applePay;
    const seen = new Set(ap.keys);
    let added = 0, already = 0;
    for (const e of entries) {
      if (seen.has(e.key)) { already++; continue; }
      seen.add(e.key);
      ap.keys.push(e.key);
      const shop = tidyMerchant(e.raw);
      // Typed in by hand already? Same amount and shop within 30 minutes.
      const dup = data.payments.find(x => x.amount === e.amount && x.shop.toLowerCase() === shop.toLowerCase()
        && Math.abs(new Date(x.date) - e.date) < 30 * 60000);
      if (dup) { already++; continue; }
      data.payments.push(normalisePayment({
        id: uid(), createdAt: new Date().toISOString(), via: 'applepay',
        shop, amount: e.amount, date: e.date.toISOString(), category: null, note: '',
      }));
      added++;
    }
    ap.keys = ap.keys.slice(-3000);
    ap.lastImportAt = new Date().toISOString();
    save();
    if (added) location.hash = '#inbox';
    render();
    const parts = [added ? `Imported ${added} payment${added === 1 ? '' : 's'}` : 'No new payments'];
    if (already) parts.push(`${already} already in Vida`);
    if (skipped) parts.push(`${skipped} line${skipped === 1 ? '' : 's'} not understood`);
    toast(parts.join(' · '));
    return { added, already, skipped };
  }
  window.__vidaImportApplePay = importApplePay;   // used by the test page only

  $('#applepay-file').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { importApplePay(await file.text()); }
    catch { toast('Couldn’t read that file. Pick payments.txt from iCloud Drive → Shortcuts → Vida.'); }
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
  function settle(p, person, when = new Date().toISOString()) {
    const key = Object.keys(p.settled).find(k => sameName(k, person)) || person;
    p.settled[key] = when;
  }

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
        if (refreshNutriState(p)) queueNutrition(p.id);
        save();
        const card = el.closest('.inbox-card');
        card?.classList.add('leaving');
        setTimeout(render, card ? 180 : 0);
        toast(`${p.shop} → ${CAT[p.category].name}`, {
          label: 'Undo', run: () => { p.category = null; refreshNutriState(p); save(); render(); },
        });
        break;
      }
      case 'toggle-person': {
        const k = el.dataset.person.toLowerCase();
        ui.openPerson = ui.openPerson === k ? null : k;
        render();
        break;
      }
      case 'settle': {
        const p = data.payments.find(x => x.id === id);
        if (!p) break;
        const person = el.dataset.person;
        settle(p, person);
        save(); render();
        toast(`Marked as paid back`, { label: 'Undo', run: () => {
          for (const k of Object.keys(p.settled)) if (sameName(k, person)) delete p.settled[k];
          save(); render();
        } });
        break;
      }
      case 'settle-all': {
        const person = el.dataset.person;
        const open = debts().filter(d => !d.settledAt && sameName(d.person, person));
        const net = open.reduce((t, d) => t + d.dir * d.amount, 0);
        const msg = net > 0 ? `Mark all ${open.length} bills with ${person} as paid back (${money(net)} to you)?`
          : net < 0 ? `Mark all ${open.length} bills with ${person} as paid back (${money(-net)} from you)?`
          : `Mark all ${open.length} bills with ${person} as settled?`;
        if (!confirm(msg)) break;
        const when = new Date().toISOString();
        open.forEach(d => settle(d.p, person, when));
        save(); render();
        toast(`Settled up with ${person}`, { label: 'Undo', run: () => {
          open.forEach(d => { for (const k of Object.keys(d.p.settled)) if (sameName(k, person) && d.p.settled[k] === when) delete d.p.settled[k]; });
          save(); render();
        } });
        break;
      }
      case 'ai-model':
        data.settings.aiModel = el.dataset.model === 'cheap' ? 'cheap' : 'free';
        save(); render();
        break;
      case 'start-demo':
        if (confirm('Start the demo? Vida will show sample data. Your real data is kept safe and comes back when you exit.')) startDemo();
        break;
      case 'exit-demo': exitDemo(); break;
      case 'food-shift': ui.foodOffset = Math.min(0, ui.foodOffset + Number(el.dataset.dir)); render(); break;
      case 'retry-nutri':
      case 'estimate-old': {
        if (!getKey()) { location.hash = '#settings'; toast('Add your OpenRouter key first.'); break; }
        const list = data.payments.filter(p => isFoodPayment(p) && p.items.length
          && (action === 'retry-nutri' ? p.nutri === 'error' : p.nutri === null));
        list.forEach(p => { p.nutri = 'pending'; p.nutriError = null; });
        save(); render();
        list.forEach(p => queueNutrition(p.id));
        break;
      }
      case 'edit-ing':
        ui.editIng = `${id}:${el.dataset.i}`;
        ui.openReceipts.add(id);
        render();
        $(`#ing-${CSS.escape(id)}-${el.dataset.i}`)?.focus();
        break;
      case 'cancel-ing': ui.editIng = null; render(); break;
      case 'reestimate': {
        const p = data.payments.find(x => x.id === id);
        if (!p || !p.items.length) break;
        if (!getKey()) { location.hash = '#settings'; toast('Add your OpenRouter key first.'); break; }
        Object.assign(p, { nutri: 'pending', nutriError: null });
        ui.openReceipts.add(p.id);
        save(); render();
        queueNutrition(p.id);
        toast('Re-estimating… uses 1 free AI request');
        break;
      }
      case 'skip-dish': {
        const p = data.payments.find(x => x.id === id);
        if (p) { p.nutri = 'skipped'; save(); render(); }
        break;
      }
      case 'dismiss-recap':
        data.settings.recapDismissed = el.dataset.week;
        save(); render();
        break;
      case 'remove-key':
        if (confirm('Remove your OpenRouter key from this device? You can add it again any time.')) {
          setKey(''); render(); toast('API key removed');
        }
        break;
      case 'import-applepay': $('#applepay-file').click(); break;
      case 'export': exportData(); break;
      case 'import': $('#import-file').click(); break;
      case 'snooze-backup':
        data.settings.backupSnoozeUntil = new Date(Date.now() + DAY_MS).toISOString();
        save(); render(); toast('Reminder snoozed until tomorrow');
        break;
      case 'wipe':
        if (DEMO) { if (confirm('Reset the demo to its sample data?')) startDemo(); break; }
        if (confirm('Delete ALL Vida data on this device (payments, people and your profile)? This cannot be undone unless you have a backup. (Your OpenRouter key is kept; remove it under Receipt reading.)')
          && confirm('Are you sure? Every payment will be permanently deleted.')) {
          data = fresh(); save(); render(); toast('All data deleted');
        }
        break;
    }
  });

  document.addEventListener('submit', e => {
    if (e.target.id === 'profile-form') {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      data.profile = normaliseProfile(f);
      save(); render();
      const missing = ['age', 'sex', 'height', 'weight'].filter(k => !data.profile[k]);
      toast(missing.length ? `Saved. Add ${missing.join(', ')} for better amounts.` : 'Saved your details');
      return;
    }
    if (e.target.classList.contains('ing-form')) {
      e.preventDefault();
      const p = data.payments.find(x => x.id === e.target.dataset.id);
      const it = p?.items[Number(e.target.dataset.i)];
      if (!it) return;
      const text = String(new FormData(e.target).get('ing') || '').trim().replace(/\s+/g, ' ').slice(0, 400);
      it.ing = text;
      it.ingEdited = !!text;           // empty = let the AI choose ingredients again
      ui.editIng = null;
      save(); render();                // no AI call until you tap Re-estimate
      toast('Saved. Tap Re-estimate to update the numbers.');
      return;
    }
    if (e.target.classList.contains('dish-form')) {
      e.preventDefault();
      const p = data.payments.find(x => x.id === e.target.dataset.id);
      const dish = cleanDish(new FormData(e.target).get('dish'));
      if (!p || !dish) return;
      p.items = [normaliseItem({ name: dish, qty: 1, price: p.amount, owner: ME }, p.people)];
      if (refreshNutriState(p)) queueNutrition(p.id);
      save(); render();
      toast(`Added to ${p.shop}`);
      return;
    }
    if (e.target.id !== 'key-form') return;
    e.preventDefault();
    const key = $('#key-input').value.trim();
    if (!/^sk-or-[\w-]{20,}$/.test(key)) { toast('That doesn’t look like an OpenRouter key (it starts with sk-or-).'); return; }
    if (!setKey(key)) { toast('Couldn’t save the key on this device.'); return; }
    render();
    toast('OpenRouter key saved on this device');
    requeueNutrition(true);
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'search') {
      ui.search = e.target.value;
      $('#history-list').innerHTML = historyListHTML();
    }
  });

  $('#fab').addEventListener('click', () => openSheet(null));

  // Remember which receipts are open, so background updates don't close them.
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (!d.classList?.contains('receipt')) return;
    if (d.open) ui.openReceipts.add(d.dataset.id); else ui.openReceipts.delete(d.dataset.id);
  }, true);

  /* ---------- Routing ---------- */
  function route() {
    const tab = location.hash.slice(1);
    ui.tab = VIEWS[tab] ? tab : 'home';
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  // Re-render when returning to the app (e.g. a new day began, or data changed in another tab).
  const idle = () => !sheet.open && !cropDlg.open;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && idle()) { data = load(); render(); } });
  window.addEventListener('storage', e => { if (e.key === STORAGE_KEY && idle()) { data = load(); render(); } });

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
      data.payments.push(normalisePayment({ id: uid(), createdAt: new Date().toISOString(), shop, amount, date: new Date().toISOString() }));
      save();
      location.hash = '#inbox';
      toast(`${shop} saved to Inbox`);
      return;
    }
    openSheet(null, { shop, amount });
  }

  // An Anthropic key from an earlier test build is no longer used.
  try { localStorage.removeItem('vida:apikey'); } catch {}

  // Older saves had no split/items fields; store the upgraded shape once.
  if (data.payments.length) save();

  /** Start estimates that were interrupted (or waiting for a key). */
  function requeueNutrition(includeNeedsKey = false) {
    if (!getKey()) return;
    for (const p of data.payments) {
      if (includeNeedsKey && p.nutri === 'needs-key') p.nutri = 'pending';
      if (p.nutri === 'pending') queueNutrition(p.id);
    }
    save();
  }

  // Meals and drinks saved before nutrition existed (or with no items yet): ask about recent ones.
  function askAboutRecentDishes() {
    const since = Date.now() - 14 * DAY_MS;
    let changed = false;
    for (const p of data.payments) {
      if (p.nutri === null && !p.items.length && isFoodPayment(p) && p.category !== 'groceries'
        && new Date(p.date).getTime() >= since) { p.nutri = 'needs-dish'; changed = true; }
    }
    if (changed) save();
  }
  askAboutRecentDishes();

  // Estimates made before ingredients existed used a shorter signature: upgrade them so they don't look changed.
  (function upgradeNutriSigs() {
    const oldSig = p => JSON.stringify([p.shop, p.category, p.items.map(it => [it.name, it.qty, it.price])]);
    let changed = false;
    for (const p of data.payments) {
      if (p.nutri === 'done' && p.nutriSig === oldSig(p)) { p.nutriSig = nutriSigOf(p); changed = true; }
    }
    if (changed) save();
  })();
  requeueNutrition(true);

  route();
  handleIncoming();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
