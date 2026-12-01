# Vida — Product Requirements Document (v0.1)

_Status: Draft · Owner: you · Last updated: 1 Dec 2026_

## 1. Summary

Vida is a personal iPhone web app that turns everyday Apple Pay spending into two kinds of insight: **where your money goes** and **what you're actually eating**. After you pay, you categorise the payment. For food purchases, you can scan the receipt so Vida lists each item, splits shared bills, and estimates nutrients. Weekly and monthly views then show spending by category alongside nutrition gaps, macros and food balance.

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
| Capture spending reliably | 90%+ of Apple Pay payments categorised |
| Understand spending | Can instantly answer "how much did I spend on X this month?" |
| Improve diet | Spotted at least one nutrient gap and acted on it |
| Keep splits fair | No forgotten debts; all splits settled or visibly outstanding |

### Non-goals (for now)

- Budgets, spending limits or nutrition targets (Vida shows insights only).
- Multiple users, accounts, or syncing between devices.
- Bank or open-banking connections.
- Automatic Deliveroo/Uber Eats menu lookup (no public access; screenshots are used instead).
- Medical-grade nutrition advice.

## 5. Platform and architecture

- **Web app** built and tested on a laptop, published to **GitHub Pages**, and used on iPhone via Safari → *Add to Home Screen*, so it opens full-screen like a normal app.
- **Data is stored only on the iPhone** (in the browser's on-device storage). Nothing is stored on a server. Data entered on the laptop while testing stays on the laptop.
- **The code is public on GitHub; personal data never is.**
- **AI:** receipt reading (and later nutrient estimates) uses **OpenRouter** with **your own OpenRouter key**, which you paste into Vida's Settings and which is stored only on the phone. OpenRouter is called directly from the browser; no Vida server exists.
- **Currency:** £ GBP.

## 6. Features

### 6.1 Payments and categories (Phase 1)

- Add a payment: shop name, amount, date/time and category.
- Categories: **Clothes, Drinks, Groceries, Meal out, Delivery meal, Transport.** You can add your own later.
- An **"Uncategorised" inbox** for payments captured but not yet sorted.
- Edit or delete any payment.

### 6.2 Spending insights (Phase 1)

- **Live dashboard:** this week's and this month's totals by category, plus a simple chart.
- Switch between **week** and **month**, and browse previous periods.
- Totals use **your share** of split bills, not the full bill.

### 6.3 Backup (Phase 1)

- **Export** all data to a backup file you can save to iCloud Drive or Files.
- **Import** a backup to restore.
- **Weekly reminder** inside Vida when no backup has been made for 7 days.

### 6.4 Receipt scanning (Phase 2)

- Attach a **photo** of a paper receipt or a **screenshot** of a delivery app order.
- **Crop before sending**, so card numbers or addresses can be cut out first.
- Photos go to the AI **only when you tap Read receipt**. Vida doesn't keep the image; only the item list is saved.
- The AI returns a list of items with name, quantity and price, which you can check and edit. Discounts appear as negative items; delivery and service fees as their own items.
- **Two ways to read a receipt:**
  - **Paste text (free, default):** copy the receipt's text with iPhone Live Text (in Photos, press and hold, Select All, Copy) and paste it into Vida. Vida finds items, prices, discounts and the total on the phone, with no AI and nothing sent anywhere. Till abbreviations stay as printed.
  - **Scan with AI (free by default):** OpenRouter's free image-reading models (IDs ending `:free`), picked automatically from OpenRouter's live model list, preferring ones that support strict JSON output. If one is busy or unavailable, Vida tries up to three. Free use is limited to about 50 requests a day without buying credit.
  - **Optional paid model:** Claude Haiku through OpenRouter, selectable in Settings, for more reliable reading at a tiny cost per receipt (needs OpenRouter credit).
- **No receipt?** Add items by hand (e.g. "chicken katsu curry"). AI estimates of ingredients and nutrients from dish names come in Phase 3.

### 6.5 Bill splitting and money owed (Phase 2)

- Split a payment **equally** between people, or **item by item**: each item goes to you, one named person, or is **shared** evenly. Anything not itemised (service, discounts) is shared in proportion.
- Record that **someone else paid** (for you alone or for a split bill).
- Vida records **your actual spend** for spending totals and **your items** for nutrition.
- Track **who owes you** and **who you owe**, by name.
- **Total per person** (e.g. "Sam owes you £23.40 across 3 bills").
- **Mark as paid back** to settle a debt.

### 6.6 Food items and nutrition (Phase 3)

- **Source:** AI estimates through OpenRouter (Gemma 4 26B free by default), from each item's name, quantity, price and the shop. One request per payment.
- **When:** automatically in the background when you save a Groceries, Meal out, Delivery meal or Drinks payment with items, and again whenever its items change. Earlier payments can be estimated from the Food tab.
- **What's tracked (extended set):** calories, protein, carbohydrate, fat, saturated fat, sugars, fibre, salt, omega-3, iron, calcium, vitamin C, vitamin D, vitamin B12, folate, potassium, magnesium, zinc, and fruit & veg portions.
- Non-food lines (bags, fees, tips, discounts) are recognised and count as zero.
- **Your share only:** by-item splits count your items plus your part of shared items; equal splits count your share of the bill.
- **Groceries:** nutrients are **spread evenly over the 7 days** from the purchase date.
- **Meals out, delivery and drinks:** counted on the day. If one is saved **without items**, the Food tab asks **"What did you have?"**. Type the dish and it's estimated (or skip it).

### 6.7 Nutrition insights and weekly recap (Phase 3)

- **Food tab** (its own tab): week by week, daily averages over the days with logged food.
- **Possibly low / Above the limit** highlights, then bars for energy and macros, vitamins and minerals, and food balance (fruit & veg, meals out, deliveries, grocery vs eating-out spend).
- **Personal daily amounts** from **About you** in Settings (age, sex, height, weight, activity, diet; stored on the phone). Calories use the Mifflin-St Jeor formula × activity level; other amounts follow UK reference intakes. Without a profile, general UK adult amounts are used.
- **Vegetarian / vegan** notes highlight nutrients worth watching (e.g. B12, iron, omega-3).
- **Weekly recap card** at the top of the Food tab for last week: money and food together in up to 3 plain-language highlights, which you can hide.
- A clear note that the figures are estimates, not medical advice, and that food not logged in Vida isn't counted.

### 6.8 Apple Pay capture (Phase 4)

- An **iPhone Shortcuts automation** runs on each Wallet/Apple Pay payment and passes the shop name and amount to Vida.
- **Preferred behaviour:** a notification to tap when convenient.
- **Known risk:** tapping a Shortcuts notification usually opens the Shortcuts app, not Vida. **Fallback to test:** a quick pop-up from the Shortcut right after paying, with *Categorise now* opening Vida pre-filled and *Later* saving the payment to Vida's Uncategorised inbox.
- Setup instructions are included in Vida.

## 7. Design

- **Clean and minimal:** calm, simple finance-app look with a single accent colour.
- Designed for **iPhone first**, usable one-handed, and works on a laptop for testing.
- Supports **light and dark mode**.
- Adding a payment takes **at most 3 taps** when the shop and amount are pre-filled.

## 8. Privacy and security

- All personal data and the API key stay on the iPhone.
- Only cropped receipt images (and later typed dish names) are sent to OpenRouter and the model provider it routes to, and only when you tap Scan or Estimate. Paste text sends nothing.
- OpenRouter doesn't log prompts by default, and by default it won't route to providers that log or train on data. Some free models may need that privacy setting relaxed at openrouter.ai; Vida explains this in Settings and leaves the choice to you.
- No analytics, tracking or third-party scripts that see your data.
- Clearing Safari website data deletes Vida's data, which is why backups and reminders matter.

## 9. Build phases

| Phase | Scope |
|---|---|
| **1** | Add and categorise payments, Uncategorised inbox, weekly/monthly dashboard, export/import, backup reminder, home-screen install |
| **2** | Receipt photo/screenshot scanning with crop, item lists, splits (equal and itemised), money owed both ways, settle up |
| **3** | Nutrient estimates per item, AI estimates from dish names, 7-day grocery spread, nutrition insights, weekly recap |
| **4** | Apple Pay Shortcut automation and in-app setup guide |

## 10. Risks and open questions

1. **Notification → Vida:** can a Shortcut notification open Vida directly? Needs testing on your iPhone; the pop-up fallback is defined above.
2. **Data loss:** on-device storage can be wiped by clearing Safari data, or by iOS if the app goes unused for a long time. This is mitigated by backups and reminders; syncing could be considered later.
3. **AI accuracy:** receipt abbreviations (e.g. "TSCO CHKN BRST") and nutrient estimates may be wrong. You can always review and edit.
4. **AI cost and limits:** free models cost nothing but allow about 50 requests a day and change over time; their accuracy varies. Claude Haiku via OpenRouter costs a tiny amount per scan. Paste text is free. Vida shows a running count of AI scans in Settings.
8. **Paste-text accuracy:** the free reader relies on how Live Text copies a receipt. Unusual layouts may need items fixed by hand; AI scanning is the fallback.
9. **Nutrition accuracy and coverage:** estimates come from names and prices, not labels, and free models vary. Intake is under-counted when food isn't logged (home cooking from untracked shopping, meals others pay for without a split). Estimates share the ~50 free requests a day with receipt scans.
5. **Key in the browser:** stored only on your phone. Anyone with access to your unlocked phone could find it. Without credit on the OpenRouter account, only free models can run, so the key can't run up charges.
6. **Laptop vs phone data:** test data on the laptop won't appear on the phone. Export/import can move it if needed.
7. **Home-screen app vs Safari storage (affects Phase 4):** on iPhone, Vida added to the home screen keeps its data separate from Vida opened in a Safari tab. A Shortcut that opens a Vida link (`?shop=…&amount=…`) may open it in Safari, so the payment would not reach the home-screen app's data. Options to investigate in Phase 4: have the Shortcut collect payments in a file or list that Vida imports when opened, or check whether newer iOS versions open home-screen web app links in the app itself.
