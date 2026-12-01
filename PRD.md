# Vida — Product Requirements Document (v0.4)

_Status: Phases 1–3 live (release **v3**) · Phase 4 built, in testing on the preview site · Owner: you · Last updated: 1 Dec 2026_

## 1. Summary

Vida is a personal iPhone web app that turns everyday spending into two kinds of insight: **where your money goes** and **what you're actually eating**. You log a payment (by hand, or imported from Apple Pay), and for food you add the receipt. Vida lists each item, splits shared bills, and estimates nutrition. Weekly and monthly views show spending by category alongside nutrient gaps, macros and food balance.

## 2. Problem

- Spending is hard to see by category (e.g. how much went on delivery this month).
- Shared bills make it unclear what you personally spent and who owes whom.
- There's no easy link between what you buy and what you eat, so nutrient gaps go unnoticed.

Money and food matter **equally**; linking them is the point of Vida.

## 3. Users

- **Primary and only user:** you, on your iPhone.
- Other people appear only as **names** in bill splits and debts. They don't use Vida.

## 4. Goals and success measures (after one month of use)

| Goal | Success measure |
|---|---|
| Capture spending reliably | 90%+ of Apple Pay payments in Vida and categorised |
| Understand spending | Can instantly answer "how much did I spend on X this month?" |
| Improve diet | Spotted at least one nutrient gap and acted on it |
| Keep splits fair | No forgotten debts; all splits settled or visibly outstanding |

### Non-goals (for now)

- Budgets, spending limits or nutrition targets (Vida shows insights only).
- Multiple users, accounts, or syncing between devices.
- Bank or open-banking connections.
- Automatic Deliveroo/Uber Eats menu lookup (no public access; order screenshots are used instead).
- Medical-grade nutrition advice.

## 5. Platform and architecture

- **Progressive Web App (PWA):** plain HTML, CSS and JavaScript with no frameworks and no server of its own. Published free on **GitHub Pages** at **biaaaaaa12.github.io/vida** and used on iPhone via Safari → *Add to Home Screen*, so it opens full-screen with its own icon.
- **Works offline:** a service worker keeps a copy of the app and always checks for the newest version first, so updates arrive the next time you open it with internet.
- **Data is stored only on the phone** (the browser's on-device storage). The code is public on GitHub; personal data never is.
- **AI:** receipt scanning and nutrition estimates use **OpenRouter** with **your own OpenRouter key** (pasted into Settings, stored only on the phone, never in backups), called directly from the app.
- **Currency:** £ GBP.

### Releases and testing

| Name | What it is |
|---|---|
| `main` branch | What the live site publishes |
| **v3** (tag) | Bookmark of the live version before Phase 4: Phases 1–3, receipts with ingredients, demo mode and guide. Lets us roll back in one step. |
| `phase-4-apple-pay` branch | Phase 4 work, backed up on GitHub, not yet live |
| **Preview site** (biaaaaaa12.github.io/vida-preview) | A test copy of the branch (without guide screenshots). It keeps its data, key and offline cache under separate names, so testing there can never touch the real app. |

## 6. Features

### 6.1 Payments and categories (Phase 1)

- Add a payment: amount, shop, date/time, category and an optional note.
- Categories: **Groceries, Meal out, Delivery meal, Drinks, Clothes, Transport.**
- **Shop memory:** typing a shop you've used before pre-selects the category you used last time.
- **Sort later** puts a payment in the **Inbox**, where one tap sorts it (with Undo).
- Edit or delete any payment (delete has Undo).

### 6.2 Spending insights (Phase 1)

- **Home dashboard:** week or month total, a bar per day, spending by category with percentages, and recent payments. Browse previous periods.
- Totals use **your share** of split bills, not the full bill. Home also shows "You're owed / you owe" when money is outstanding.
- **History:** every payment grouped by day with day totals; search shops, items, people and notes.

### 6.3 Backup (Phase 1)

- **Export** all data (payments, people, profile) to a backup file for iCloud Drive or Files; **Restore** from one.
- **Weekly reminder** on Home when no backup has been made for 7 days (snooze until tomorrow).
- The OpenRouter key is never included in backups.

### 6.4 Receipts and items (Phase 2)

Open **Receipt, items & split** on any payment. Three ways to add items:

- **📋 Paste text (free):** copy the receipt's text with iPhone Live Text and paste it. Vida finds items, prices, quantities ("5 @ £0.14"), discounts and the total on the phone, with no AI and nothing sent anywhere. Till abbreviations stay as printed.
- **📷 Scan with AI:** take or pick a photo of a paper receipt or delivery-app order, **crop out card numbers and addresses**, then read it. Uses **Google Gemma 4 26B (free)** via OpenRouter first, with other free image-reading models as backups if it's busy (up to 3 tried). About 50 free requests a day. Optional **Claude Haiku** (paid, tiny cost) in Settings for more reliable reading. Photos aren't kept; only the item list is saved.
- **+ Add item:** type items by hand.

Discounts are negative items; delivery and service fees are their own items. Items are always editable.

### 6.5 Bill splitting and money owed (Phase 2)

- Split **equally**, or **by item**: each item goes to you, one named person, or is **shared** evenly. Anything not itemised (service, discounts) is shared in proportion.
- Record **who paid**, including someone paying just for you.
- **People tab:** balance per person ("Sam owes you £37.03", "you owe Alex £10.99"), each bill listed, **Paid ✓** per bill and **Settle all**, with Undo.
- Vida records **your share** for spending and **your items** for nutrition.

### 6.6 Nutrition estimates (Phase 3)

- **When:** automatically in the background when you save a Groceries, Meal out, Delivery meal or Drinks payment with items, and again when its items change (one AI request per payment). Older payments can be estimated from the Food tab.
- **What:** calories, protein, carbohydrate, fat, saturated fat, sugars, fibre, salt, omega-3, iron, calcium, vitamin C, vitamin D, vitamin B12, folate, potassium, magnesium, zinc, and fruit & veg portions (19 in all). Non-food lines (bags, fees, tips, discounts) count as zero.
- **Ingredients:** for dishes and drinks the AI also lists the **ingredients and amounts it assumed** (e.g. "breaded chicken breast ~150 g, white rice ~200 g…"). You can **Edit ingredients**; saving makes no AI call and marks the receipt ✏️ changed. **↻ Re-estimate** (one request) then recalculates using **exactly** your ingredients, which are kept for future estimates.
- **Your share only:** by-item splits count your items plus your part of shared items; equal splits count your share of the bill.
- **Groceries** are spread evenly over the **7 days** from purchase; meals, deliveries and drinks count on the day.
- **"What did you have?"**: meals out, deliveries and drinks from the last 14 days saved **without items** get a question in the Food tab ("🥤 What did you drink at Costa Coffee?"). Type the dish to estimate it, or skip.

### 6.7 Food tab and insights (Phase 3)

- **Last week recap card:** money and food together in up to 3 plain-language highlights (e.g. "Vitamin D looked low…"); can be hidden.
- **Week by week:** daily averages over the days with logged food, **Possibly low / Above the limit** highlights, and bars for energy & macros, vitamins & minerals, and food balance (fruit & veg, meals out, deliveries, grocery vs eating-out spend).
- **Receipts this week:** each food receipt with your estimated calories; open one to see every item with your share of calories, protein, fibre and fruit & veg, others' items greyed out, the assumed ingredients, **Edit receipt** and **↻ Re-estimate**.
- **Personal daily amounts** from **Settings → About you** (age, sex, height, weight, activity, diet). Calories use Mifflin-St Jeor × activity level; other amounts follow UK reference intakes. Without a profile, general UK adult amounts are used. Vegetarian and vegan notes highlight nutrients worth watching.
- A clear note that figures are estimates, not medical advice, and that food not logged in Vida isn't counted.

### 6.8 Apple Pay import (Phase 4 — in testing)

- **How it works:** an iPhone **Shortcuts automation** (Wallet → "When I tap any of my cards") appends one line per Apple Pay payment, `VIDA|date|shop|amount`, to **iCloud Drive → Shortcuts → Vida → payments.txt**, and can show a "Saved for Vida" notification. In Vida, **📲 Import Apple Pay payments** (Inbox or Settings → Apple Pay) reads that file via the iPhone file picker.
- **New payments land in the Inbox**, marked "Apple Pay", with the category you used last time for that shop highlighted.
- **No duplicates:** lines already imported are skipped, and so are payments you already typed in by hand (same shop and amount within 30 minutes). Unreadable lines and refunds are skipped and counted.
- **Shop names are tidied:** card-terminal prefixes, store numbers and place names are removed ("SQ \*COSTA COFFEE 43021 LONDON GB" → "Costa Coffee", "TFL TRAVEL CH" → "TfL"), and names you've used before are reused.
- **Setup and testing:** step-by-step instructions in the guide (Settings → Apple Pay → Set up the Shortcut), including a **Vida test payment** shortcut to test without spending money.
- **Why a file:** an iPhone Shortcut can't open a home-screen web app directly (links open in Safari, which has separate storage), so a shared file is the reliable bridge.
- **Scope:** only Apple Pay tapped in shops. Online orders, physical cards, cash and Google Pay are still added with **+**. Manual entry is unchanged.

### 6.9 Help and onboarding

- **Demo mode** (Settings → Learn Vida, the empty Home screen, or the link `…/vida/?demo=1`): a realistic fortnight of sample payments, receipts with ingredients, splits and food, with a 💡 tip on every screen. AI is switched off in the demo. Your real data is kept under separate storage and comes back unchanged on **Exit demo**.
- **Guide page** (`guide.html`, Settings → How to use Vida): eight illustrated steps with iPhone screenshots: install, add a payment, receipts, split a bill, spending, food, settings and the Apple Pay Shortcut.

## 7. Design

- **Clean and minimal:** calm finance-app look with one teal accent colour; rounded cards; category colours and emoji for quick scanning.
- **iPhone first**, usable one-handed; six tabs (Home, Inbox, Food, People, History, Settings) and a floating **+**.
- **Light and dark mode.**
- Adding a payment takes **at most 3 taps** once the shop and amount are filled in.

## 8. Privacy and security

- All personal data, your profile and the OpenRouter key stay on the iPhone.
- Only a **cropped** receipt photo, or item names and prices for nutrition, are sent to OpenRouter and the model provider it routes to, and only when scanning or estimating. Paste text sends nothing.
- The Apple Pay log holds only shop, amount and time (never card details), lives in your own iCloud Drive, and is read only when you pick it in the file picker.
- OpenRouter doesn't log prompts by default and won't route to providers that log or train on data unless you allow it at openrouter.ai; Vida explains this in Settings and leaves the choice to you.
- No analytics, tracking or third-party scripts that see your data.

## 9. Build phases

| Phase | Scope | Status |
|---|---|---|
| **1** | Payments, categories, Inbox, Home dashboard, History, backup and reminder, home-screen install, offline | ✅ Live |
| **2** | Receipts (Paste text, Scan with AI with crop, manual), items, splits, People and money owed | ✅ Live |
| **3** | Nutrition estimates, ingredients with edit and re-estimate, 7-day grocery spread, "What did you have?", Food tab, personal amounts, weekly recap | ✅ Live |
| **Extras** | Demo mode, guide page, hackday slide | ✅ Live (slide kept locally) |
| **4** | Apple Pay import via Shortcut log file, name tidying, duplicate protection, setup guide | 🧪 On the preview site, waiting for iPhone testing |

### Possible later ideas

- Custom categories.
- Budgets or nutrition targets, if wanted later.
- Syncing between devices.

## 10. Risks and open questions

1. **Shortcuts menu names (Phase 4):** the setup steps couldn't be checked on a real iPhone and may differ slightly between iOS versions. To confirm during testing.
2. **Merchant names (Phase 4):** Apple Pay shop names vary; tidying covers common UK shops, and others are cleaned generically. You can rename any payment.
3. **Data loss:** on-device storage can be wiped by clearing Safari data or deleting the app. Mitigated by backups and the weekly reminder; syncing could come later.
4. **AI accuracy:** receipt abbreviations and nutrition estimates can be wrong, and free models vary. Everything is editable, and ingredients can be corrected before re-estimating.
5. **AI limits:** free models allow about 50 requests a day, shared between scans and nutrition estimates, and the list of free models changes over time (Vida picks from the live list). Claude Haiku is the paid fallback.
6. **Paste-text accuracy:** depends on how Live Text copies a receipt; unusual layouts may need fixing by hand.
7. **Nutrition coverage:** intake is under-counted when food isn't logged (home cooking from untracked shopping, meals others pay for without a split).
8. **Key in the browser:** stored only on your phone; anyone with your unlocked phone could find it. Without OpenRouter credit, only free models run, so it can't run up charges.
9. **Laptop vs phone data:** test data on the laptop doesn't appear on the phone; export/import can move it.

**Resolved:** whether a Shortcut notification could open Vida directly, and the home-screen vs Safari storage split. Both are avoided by the Phase 4 log-file design.
