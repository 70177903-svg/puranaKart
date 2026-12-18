# puranaKart Pakistan — Full-Stack Node.js + Neon Postgres + Vercel Blob Platform

A complete **circular scrap recycling & industrial spare-parts platform** built for the **Pakistani market (PKR / Rs., +92)** using **Node.js**, **Neon Serverless Postgres**, **Vercel Blob**, and **Vercel serverless deployment**.

## Core Features (v2.0)
- **Email-Verified Accounts & RBAC:** Sign up with email → 6-digit verification code (DB-backed, rate-limited, 10-min expiry) → verified account created. Live inbox delivery via `RESEND_API_KEY` (with automatic demo fallback code when unset).
- **Pakistani Market Rates (`Rs.` / PKR):** 24 seeded items across 10 categories (Akhbar/Newspapers, Books & Pages, Gatta/Cartons, Clothes, Tools, Electronics, Appliances, Metals/Copper/Iron, Plastics, Vehicles) with city multipliers (`Lahore`, `Karachi`, `Islamabad / Rawalpindi`, `Faisalabad`, `Sialkot`, `Multan`), freshness timestamps, min-qty notes, and Reject List.
- **Rate Lock Guarantee & Pricing Engine:** Locks `rate_snapshot` at booking time and automatically applies `max(booking_rate, live_rate)` at weighing. Upfront platform fee (waived ≥ Rs. 2,500), promo bonus coupons (`FIRST100`, `BULK10`, `CLEAN50`), and optional free eco gifts.
- **Doorstep OTP / QR Verification + Live Weighing (`#picker`):** Dedicated mobile-first Scrap Hero portal to accept/start trips, verify customer 4-digit OTP or `PKQ-...` token, enter actual digital scale weights, upload scale photos to **Vercel Blob**, and submit for customer confirmation.
- **Full-Split Invoices & Instant Payout Ledger:** Customer confirms weights → auto-generates printable/PDF invoice (`/api/invoices/:orderNo/print`), issues UTR/transaction ref (`Cash`, `JazzCash`, `Easypaisa`, `Bank Transfer`, `Wallet`), and credits real Postgres `wallet_balance` when Wallet is selected.
- **Admin Operations Hub (`#admin`):** KPI dashboard (today's orders, completion %, SLA >2h alerts, PKR paid, KG collected, disputes, RFQs), picker assignment, versioned rate publishing, coupon management, dispute resolution, audit logs, and B2B Factory RFQ management.
- **Factory Spare Parts (B2B):** Grade A/B/C refurbished motors, compressors, copper coils, SMPS units, baled cotton rags, and pressed OCC cardboard bales with RFQ workflow.

## Environment Variables (Set in Vercel & local `.env`)
- `DATABASE_URL` — Neon Postgres pooled connection string *(required)*
- `DATABASE_URL_UNPOOLED` — Neon direct connection string *(optional)*
- `BLOB_READ_WRITE_TOKEN` — Vercel Blob storage token for scale/item photos
- `TOKEN_SECRET` — Strong random secret for HMAC tokens & verification code hashing
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — Initial seeded admin account credentials
- `RESEND_API_KEY` / `EMAIL_FROM` — *(Optional)* Live email delivery via Resend

## Demo Credentials & Sample Codes
- **Admin (`#admin`):** `admin@puranakart.pk` / `admin123`
- **Scrap Hero Picker (`#picker`):** `picker1@puranakart.pk` / `picker123`
- **Customer:** `demo@puranakart.pk` / `demo123`
- **Sample Tracking Codes (`#track`):** `PKP-1001` (Completed + Invoice), `PKP-1002` (Assigned), `PKP-1003` (New)
- **Promo Codes:** `FIRST100`, `BULK10`, `CLEAN50`

## Local Setup & Commands
```bash
node src/db/migrate.js      # Apply schema.sql & idempotently seed Neon Postgres
node server.js              # Start server on http://127.0.0.1:3000
node --test tests/api.test.js
```
*(Schema also auto-bootstraps on first serverless cold start if tables are empty.)*
