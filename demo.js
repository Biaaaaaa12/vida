'use strict';

/* Vida demo data: a realistic fortnight of payments, receipts, splits and food,
   with nutrition and ingredients already estimated, so nothing calls the AI.
   Loaded by index.html; app.js uses window.VidaDemo.build() when demo mode starts. */
window.VidaDemo = (() => {
  const KEYS = ['kcal', 'protein', 'carbs', 'fat', 'sat_fat', 'sugar', 'fibre', 'salt', 'omega3', 'iron',
    'calcium', 'vit_c', 'vit_d', 'b12', 'folate', 'potassium', 'magnesium', 'zinc', 'fv'];

  /** Nutrition for a whole line, values in the order of KEYS. */
  const N = (grams, ...v) => Object.fromEntries([['food', true], ['grams', grams], ...KEYS.map((k, i) => [k, v[i] || 0])]);
  const NOT_FOOD = { food: false };

  let n = 0;
  const id = () => `demo-${++n}`;
  const item = (name, pounds, nutrition, extra = {}) => ({
    id: id(), name, qty: extra.qty || 1, price: Math.round(pounds * 100), owner: extra.owner || '@me',
    n: nutrition, ing: extra.ing || '', ingEdited: false,
  });

  function build(now = new Date()) {
    n = 0;
    // Payments sit on natural days before today (never in the future), so daily averages stay realistic.
    const tw = d => d;
    const lw = d => d;
    let nudge = 0;
    const at = (daysAgo, h, m = 0) => {
      const d = new Date(now); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0);
      if (d > now) d.setTime(now.getTime() - (++nudge) * 25 * 60000);
      return d.toISOString();
    };
    const pay = (fields) => {
      const p = {
        id: id(), note: '', createdAt: fields.date, paidBy: null, split: 'none', people: [], items: [], settled: {},
        nutri: null, nutriSig: null, nutriError: null, ...fields,
      };
      if (p.items.length && p.nutri === null) p.nutri = 'done';
      p.amount = Math.round(p.amount * 100);
      return p;
    };

    const payments = [
      // ---- This week ----
      pay({ shop: 'TfL', amount: 2.80, date: at(tw(0), 8, 41), category: 'transport' }),
      pay({ shop: 'Costa Coffee', amount: 3.65, date: at(tw(0), 8, 55), category: 'drinks', nutri: 'needs-dish' }),
      pay({ shop: 'Boots', amount: 6.50, date: at(tw(0), 12, 20), category: null }),
      pay({
        shop: 'Wagamama', amount: 16.85, date: at(tw(1), 19, 10), category: 'meal-out',
        items: [
          item('Chicken katsu curry', 13.50, N(500, 1000, 45, 130, 32, 6, 15, 6, 3.6, 0.3, 3, 80, 8, 0.3, 0.5, 60, 900, 80, 3, 1),
            { ing: 'breaded chicken breast ~150 g, white rice ~200 g, katsu curry sauce ~120 ml, mixed leaf salad ~30 g' }),
          item('Mango & passion fruit juice', 3.35, N(400, 180, 1, 42, 0.5, 0.1, 40, 1, 0, 0, 0.5, 20, 60, 0, 0, 30, 400, 20, 0.2, 1),
            { ing: 'mango juice ~200 ml, apple juice ~100 ml, passion fruit juice ~100 ml' }),
        ],
      }),
      pay({ shop: 'TfL', amount: 2.80, date: at(tw(1), 8, 38), category: 'transport' }),
      pay({
        shop: 'Pret', amount: 3.45, date: at(tw(2), 9, 5), category: 'drinks',
        items: [item('Oat flat white', 3.45, N(310, 130, 2, 16, 6, 0.6, 9, 2, 0.2, 0, 0.6, 300, 0, 1.5, 0.8, 0, 350, 30, 0.4, 0),
          { ing: 'espresso ~60 ml, oat drink ~250 ml' })],
      }),
      pay({
        shop: 'Deliveroo', amount: 34.40, date: at(tw(2), 20, 15), category: 'delivery',
        split: 'items', people: ['Sam'],
        items: [
          item('Margherita pizza', 11.95, N(470, 1100, 48, 140, 38, 20, 12, 7, 4.5, 0.2, 4, 900, 10, 0.5, 1, 120, 900, 80, 6, 1),
            { ing: 'pizza dough ~250 g, tomato sauce ~80 g, mozzarella ~120 g, basil ~2 g' }),
          item('Pepperoni pizza', 13.95, N(500, 1300, 58, 140, 55, 26, 12, 7, 6, 0.2, 4.5, 950, 8, 0.5, 1.5, 120, 1000, 85, 7, 1),
            { owner: 'Sam', ing: 'pizza dough ~250 g, tomato sauce ~80 g, mozzarella ~110 g, pepperoni ~60 g' }),
          item('Garlic bread to share', 5.50, N(200, 680, 15, 80, 32, 14, 3, 4, 2.2, 0.1, 2, 120, 0, 0.2, 0, 60, 250, 30, 1, 0),
            { owner: 'shared', ing: 'baguette ~150 g, garlic butter ~40 g, parsley ~2 g' }),
          item('Delivery fee', 2.49, NOT_FOOD),
          item('Service fee', 0.51, NOT_FOOD),
        ],
      }),
      pay({
        shop: 'Tesco', amount: 17.45, date: at(tw(3), 18, 30), category: 'groceries',
        items: [
          item('Semi-skimmed milk 4 pints', 1.65, N(2270, 1050, 82, 107, 39, 25, 107, 0, 2.3, 0.1, 0.5, 2720, 0, 0.7, 20, 200, 3400, 250, 9, 0)),
          item('Wholemeal bread 800 g', 1.40, N(800, 1880, 80, 320, 24, 4, 24, 56, 7.2, 0.4, 20, 840, 0, 0, 0, 320, 2000, 600, 14, 0)),
          item('Chicken breast fillets 640 g', 4.50, N(640, 680, 154, 0, 9, 2.5, 0, 0, 0.8, 0.2, 3, 30, 0, 0.6, 2, 30, 2400, 190, 5, 0)),
          item('Bananas', 0.70, N(600, 534, 7, 120, 2, 0.6, 72, 16, 0, 0, 1.6, 30, 52, 0, 0, 120, 2140, 160, 0.9, 7.5), { qty: 5 }),
          item('Spinach 200 g', 1.20, N(200, 46, 6, 3, 0.8, 0.1, 0.8, 4.4, 0.3, 0.3, 5.4, 200, 56, 0, 0, 390, 1100, 160, 1, 2.5)),
          item('Salmon fillets x2', 4.25, N(240, 500, 50, 0, 32, 6, 0, 0, 0.4, 5.5, 0.8, 30, 0, 17, 7, 60, 900, 70, 1, 0)),
          item('Greek yogurt 500 g', 1.85, N(500, 650, 30, 25, 50, 33, 25, 0, 0.5, 0.2, 0.3, 650, 0, 0.3, 2, 30, 800, 60, 2.5, 0)),
          item('Brown rice 1 kg', 1.30, N(1000, 3570, 75, 760, 28, 6, 9, 34, 0, 0.2, 18, 230, 0, 0, 0, 200, 2500, 1430, 20, 0)),
          item('Broccoli 350 g', 0.85, N(350, 120, 15, 7, 2, 0.3, 6, 9, 0.1, 0.1, 2.5, 150, 280, 0, 0, 380, 1100, 70, 1.5, 4)),
          item('Clubcard price saving', -0.75, NOT_FOOD),
          item('Bag for life', 0.50, NOT_FOOD),
        ],
      }),
      pay({ shop: 'Zara', amount: 29.99, date: at(tw(4), 13, 12), category: 'clothes' }),
      pay({
        shop: 'Uber Eats', amount: 21.97, date: at(tw(5), 19, 45), category: 'delivery',
        split: 'equal', people: ['Alex'], paidBy: 'Alex',
        items: [
          item('Chicken pad thai', 12.99, N(450, 850, 40, 110, 28, 5, 18, 5, 4.2, 0.3, 3, 90, 10, 0.4, 0.6, 80, 700, 90, 4, 1.5),
            { ing: 'rice noodles ~180 g, chicken thigh ~120 g, egg ~50 g, beansprouts ~60 g, peanuts ~20 g, pad thai sauce ~60 ml' }),
          item('Vegetable spring rolls', 5.99, N(200, 460, 8, 52, 24, 3, 6, 4, 1.4, 0.4, 1.5, 40, 8, 0, 0, 40, 300, 30, 0.8, 1),
            { ing: 'spring roll pastry ~80 g, cabbage ~50 g, carrot ~30 g, glass noodles ~20 g, sweet chilli dip ~30 ml' }),
          item('Delivery fee', 2.99, NOT_FOOD),
        ],
      }),
      // ---- Last week ----
      pay({
        shop: 'Dishoom', amount: 61.00, date: at(lw(8), 20, 0), category: 'meal-out',
        split: 'equal', people: ['Sam', 'Alex'], settled: { Alex: at(0, 7, 0) },
        items: [
          item('Chicken ruby', 14.90, N(450, 800, 50, 20, 55, 25, 12, 5, 3.5, 0.4, 4, 150, 15, 0.5, 0.8, 60, 900, 80, 4, 1.5),
            { ing: 'chicken thigh ~200 g, tomato & butter curry sauce ~200 ml, cream ~30 ml, spices ~5 g' }),
          item('House black daal', 8.90, N(350, 520, 22, 50, 26, 15, 4, 16, 2.5, 0.1, 6, 100, 4, 0.2, 0.3, 250, 900, 120, 3, 2),
            { ing: 'black urad lentils ~150 g, kidney beans ~40 g, butter ~25 g, cream ~25 ml, tomato ~50 g' }),
          item('Garlic naan x2', 8.40, N(260, 780, 22, 120, 22, 10, 6, 5, 2.6, 0, 3, 200, 0, 0, 0, 80, 300, 40, 1.5, 0),
            { qty: 2, ing: 'naan dough ~220 g, garlic butter ~30 g, coriander ~2 g' }),
          item('Steamed basmati rice', 4.50, N(300, 390, 8, 85, 1, 0.2, 0, 1, 0, 0, 0.6, 10, 0, 0, 0, 10, 100, 25, 1.2, 0)),
          item('Mango lassi x3', 14.70, N(900, 720, 24, 120, 18, 11, 110, 3, 0.6, 0, 0.6, 750, 75, 0.3, 1.5, 60, 1200, 90, 3, 3),
            { qty: 3, ing: 'yogurt ~450 g, mango pulp ~360 g, milk ~90 ml, cardamom' }),
          item('Service charge', 9.60, NOT_FOOD),
        ],
      }),
      pay({
        shop: "Sainsbury's", amount: 17.40, date: at(lw(9), 17, 50), category: 'groceries',
        items: [
          item('Free range eggs x6', 2.10, N(360, 470, 40, 1, 33, 9, 1, 0, 1.1, 0.4, 6, 180, 0, 5.8, 3.6, 170, 450, 40, 4, 0)),
          item('Porridge oats 1 kg', 1.10, N(1000, 3750, 110, 600, 80, 14, 10, 90, 0.1, 0, 38, 520, 0, 0, 0, 560, 3600, 1300, 36, 0)),
          item('Frozen mixed berries 500 g', 2.50, N(500, 210, 5, 40, 1.5, 0.1, 30, 20, 0, 0.5, 4, 120, 100, 0, 0, 120, 800, 90, 1, 6)),
          item('Cheddar 400 g', 3.75, N(400, 1660, 100, 0, 140, 87, 0, 0, 7, 0.8, 1.2, 2900, 0, 1.2, 4, 100, 400, 110, 16, 0)),
          item('Chickpeas x2 tins', 1.30, N(480, 550, 34, 75, 12, 1.5, 2, 20, 1.2, 0.2, 7, 180, 4, 0, 0, 320, 900, 140, 5, 3)),
          item('Peppers x3', 1.65, N(450, 130, 4, 20, 1.5, 0.3, 18, 8, 0, 0.1, 2, 40, 650, 0, 0, 150, 900, 50, 1, 5.5)),
          item('Wholewheat pasta 500 g', 1.20, N(500, 1700, 65, 320, 12, 2, 15, 45, 0, 0.2, 18, 200, 0, 0, 0, 220, 1100, 600, 14, 0)),
          item('Hummus 200 g', 1.30, N(200, 600, 14, 22, 50, 5, 1, 12, 1.6, 0.6, 3, 80, 2, 0, 0, 120, 400, 90, 2.5, 0)),
          item('Satsumas 600 g', 1.50, N(600, 280, 5, 60, 1, 0, 55, 10, 0, 0, 0.8, 200, 180, 0, 0, 100, 1000, 70, 0.5, 6)),
          item('Oat drink 1 L', 1.40, N(1000, 450, 10, 60, 15, 1.5, 32, 8, 1, 0, 0, 1200, 0, 7.5, 3.8, 0, 1000, 80, 0, 0),
            { ing: '' }),
          item('Nectar price saving', -0.40, NOT_FOOD),
        ],
      }),
      pay({ shop: 'Trainline', amount: 24.60, date: at(lw(10), 7, 15), category: 'transport' }),
      pay({
        shop: 'Pret', amount: 6.95, date: at(lw(10), 13, 0), category: 'meal-out',
        items: [
          item('Chicken & avocado sandwich', 5.50, N(250, 520, 30, 40, 26, 5, 4, 6, 1.8, 0.2, 2.5, 120, 6, 0.2, 0.4, 70, 600, 60, 2, 0.5),
            { ing: 'malted bread ~100 g, chicken breast ~60 g, avocado ~40 g, basil mayo ~20 g, rocket ~10 g' }),
          item('Fruit pot', 1.45, N(150, 70, 1, 15, 0.2, 0, 13, 2, 0, 0, 0.4, 20, 50, 0, 0, 30, 250, 15, 0.2, 1.5),
            { ing: 'melon ~60 g, pineapple ~50 g, grapes ~40 g' }),
        ],
      }),
      pay({ shop: 'Uniqlo', amount: 19.90, date: at(lw(11), 15, 30), category: 'clothes' }),
    ];

    for (const p of payments) if (p.nutri === 'done') p.nutriSig = sig(p);

    return {
      app: 'vida', version: 3,
      payments,
      profile: { age: 28, sex: 'female', height: 165, weight: 60, activity: 'moderate', diet: 'all' },
      settings: { lastBackupAt: now.toISOString(), backupSnoozeUntil: null, scans: 6, aiModel: 'free', recapDismissed: null },
    };
  }

  // Must match nutriSigOf in app.js so demo receipts don't show as changed.
  const sig = p => JSON.stringify([p.shop, p.category, p.items.map(it => [it.name, it.qty, Math.round(it.price), it.ingEdited ? it.ing : ''])]);

  return { build };
})();
