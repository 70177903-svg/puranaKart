# puranaKart — Full-Stack Node.js Scrap, Recycling & Factory Spare-Parts Platform

A complete **Node.js full-stack web product** inspired by the user experience of ScrapUncle and tailored for a two-sided circular business:
1. **Fair-Profit Scrap & Used Item Buying (Sellers):** Households, offices, bookshops, and workshops sell newspapers, books/pages, boxes, clothes, tools, electronics, appliances, metals, and plastics at transparent live rates with digital scale weighing and instant payout.
2. **Industrial Spare-Parts & Raw Material Supply (Factories):** Collected items are sorted, dismantled, bench-tested, and supplied as **Grade A / B spare parts** (motors, compressors, copper windings, PCBs, bearings) and **Grade C raw feedstock** (pressed OCC cardboard bales, white book pulp, cotton wiping rags) to verified factories and manufacturing industries.

## Color Theme
Matched directly to the **puranaKart** logo (`puranakart-logo.jpg`):
- `#0B4625` — Deep Forest Green (Truck & "Purana" brand primary, headers, dark cards)
- `#158A24` — Fresh Leaf Green (Recycling arrow, leaf & "cart" secondary accent)
- `#D8EDE0` — Soft Mint Sage (Badges, borders, secondary surfaces)
- `#F4FAF5` — Clean Eco White (Main light surface & backgrounds)

## Project Structure
- `server.js` — Node.js HTTP server serving static frontend & REST APIs
- `src/config.js` — Server port, theme tokens, demo admin credentials
- `src/db/store.js` — Atomic JSON database (`data/db.json`) with auto-seeding
- `src/seed/seedData.js` — Seeded 24 scrap/item rate cards across 10 categories, 8 factory spare-part SKUs, sample pickups & RFQs
- `src/routes/api.js` — REST API endpoints (`/api/rates`, `/api/pickups`, `/api/spare-parts`, `/api/factory-rfqs`, `/api/auth/*`, `/api/analytics`)
- `src/utils/auth.js` & `src/utils/http.js` — HMAC token auth, OTP flow, JSON/HTTP helpers
- `public/` — Responsive SPA (`index.html`, `css/styles.css`, `js/icons.js`, `js/app.js`)
- `tests/api.test.js` — End-to-end API integration tests (`node --test`)

## Quick Start
1. Ensure **Node.js v18+** is installed (`node -v`).
2. Start the server:
   ```bash
   node server.js
   ```
   *(If using PowerShell and `npm` shows an ExecutionPolicy error for `npm.ps1`, use `node server.js` or `npm.cmd start` instead.)*
3. Open `http://127.0.0.1:3000` in your browser.
4. Run automated tests:
   ```bash
   node --test tests/api.test.js
   ```
   *(Or `npm.cmd test`)*

## Demo Credentials & Sample Tracking Codes
- **Admin Hub Login (`#admin`):** `admin@puranakart.local` / `admin123`
- **Sample Pickup Tracking Codes (`#track`):** `PKP-1001`, `PKP-1002`, `PKP-1003`
