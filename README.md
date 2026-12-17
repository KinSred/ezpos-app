[English](README.md) | [Tiếng Việt](README.vi.md)

# EzPOS
*(Part of the [EzManager](https://ezmanager.info.vn/) Ecosystem)*

[![Version](https://img.shields.io/badge/release-v1.0.5-2563eb)](https://github.com/KinSred/ezpos-app/releases/tag/v1.0.5)
[![Ecosystem](https://img.shields.io/badge/EzManager-Ecosystem-1d4ed8)](https://ezmanager.info.vn/)
[![Download](https://img.shields.io/badge/download-Windows%20%26%20macOS-047857)](https://ezmanager.info.vn/en/ezpos/download)
[![React 19 + Electron 43](https://img.shields.io/badge/React%2019-Electron%2043-1d4ed8)](package.json)
[![Vite 8](https://img.shields.io/badge/Vite-8-646cff)](package.json)
[![CI](https://github.com/KinSred/ezpos-app/actions/workflows/verify.yml/badge.svg)](https://github.com/KinSred/ezpos-app/actions/workflows/verify.yml)

Offline-first point-of-sale desktop application for retail stores — managing counter checkout, inventory, customer debt, shifts, VietQR payments, and K80 thermal receipt printing on a single machine.

**Official desktop downloads:** [EzManager Download Page](https://ezmanager.info.vn/en/ezpos/download) · [GitHub Releases (`v1.0.5`)](https://github.com/KinSred/ezpos-app/releases/latest) · [Release Notes](RELEASES.md) · [Store & Maintainer Review](docs/review.md)

Cashiers can hold multiple carts simultaneously, scan barcodes from USB scanners or paired phones, apply retail/mid/wholesale pricing tiers, and accept cash, bank transfer, split, or credit payments. Store owners can review invoices, process returns atomically, track customer debt ledgers, reconcile end-of-shift cash, and keep all operational data stored locally in IndexedDB.

![EzPOS retail checkout modal with illustrative VietQR preview](docs/screenshots/ezpos-checkout.webp)

> **Release vs. `main` branch notice:** The latest packaged desktop release is **`v1.0.5`** (`EZPOS.Setup.1.0.5.exe` for Windows and `EZPOS-1.0.5.dmg` for macOS). The `main` branch may contain post-`v1.0.5` security and legal hardening commits that have not yet been packaged into desktop installers.

## Key Features

- **Offline-first local storage (IndexedDB / Dexie)**: Saves products, invoices, inventory movements, customer debt, loyalty points, and shift logs directly on the device with zero mandatory cloud dependency.
- **Fast counter checkout & multi-cart**: Holds multiple active carts, searches products with Vietnamese diacritic-insensitive tokenized matching, supports USB/HID barcode scanners plus remote phone scanning over LAN (paired via 6-digit PIN), and handles retail/mid/wholesale tiers, custom prices, discounts, promotions, and extra fees (`Ctrl+P` / `Cmd+P`).
- **Atomic checkout, refunds & order integrity**: Executes invoice creation, stock deduction, customer debt updates, and loyalty point changes inside a single IndexedDB transaction. Refunds, order deletions, and debt transfers restore balances consistently and prevent double-submission.
- **VietQR payments & thermal K80 printing**: Generates VietQR transfer QR codes (with optional online SePay confirmation check — always confirm incoming funds before releasing goods), prints raw-byte ESC/POS thermal receipts on 80mm printers with strict RFC 1918 LAN IP & port `9100` guardrails, and prints 80mm barcode labels.
- **Inventory, suppliers, customer credit & loyalty**: Records supplier stock intake and cost prices, manages customer credit balances, partial repayments, inter-customer debt transfers, and configurable loyalty point earn/redeem rates.
- **Shift reconciliation, reports & Backup v3**: Tracks opening/closing shifts (including overnight shifts), daily revenue by payment method, and local schema-validated JSON Backup v3 exports with local calendar timestamps.
- **Hardened staff PINs & desktop boundary**: Hashes staff PINs with PBKDF2 (`600,000` iterations), enforces lockout cooldowns and default-PIN rotation, isolates Electron IPC/printer execution boundaries, and links directly to the EzManager Legal & Privacy Center (`v2026.5`).

## Daily Store Workflows

| When you need to | Open | Action |
| --- | --- | --- |
| Serve the next customer while waiting on payment | **POS (Bán Lẻ)** | Hold the current cart and open a separate order |
| Receive stock from suppliers | **Inventory (Kho Hàng)** | Record stock intake, check cost prices, and print barcode labels |
| Track credit customers | **Customers (Công Nợ)** | Review ledger history, record repayments, transfer debt, or check points |
| Close and reconcile a shift | **Reports (Báo Cáo)** | Inspect invoices, returns, and revenue split by payment method |

## Quick Counter Walkthrough (Test on Sample Data)

Download `EZPOS.Setup.1.0.5.exe` (Windows) or `EZPOS-1.0.5.dmg` (macOS) from the [latest release](https://github.com/KinSred/ezpos-app/releases/latest) or the [official EzManager download page](https://ezmanager.info.vn/en/ezpos/download).

On a fresh test profile, open a shift if prompted and sign in with an account that has inventory and reporting access:

1. In **Inventory (Kho Hàng)**, create a product named `"Cà phê"` priced at `25,000 VND` with initial stock `10`.
2. In **POS (Bán Lẻ)**, add `2` units to the cart with default retail price (no discount or extra fee) and complete checkout with `50,000 VND` cash.
3. Open **Reports (Báo Cáo)** to verify the `50,000 VND` invoice, then return to **Inventory (Kho Hàng)** to confirm remaining stock is `8`.

## Architecture Overview

```mermaid
flowchart LR
    Counter["Cashier Counter (Multi-Cart, Barcode / LAN Phone Scanner)"] --> Services["Atomic Domain Services (Checkout, Pricing, Refund, Shift)"]
    Services --> DB["Local IndexedDB via Dexie (Products, Orders, Debt, Shifts, Staff)"]
    Services --> Pay["VietQR Modal & Optional Online SePay Check"]
    Services --> Print["Print Queue & ESC/POS / Raster Engine (RFC 1918 Port 9100 Guard)"]
    DB --> Backup["Schema-Validated Backup v3 (Local JSON + Optional Non-E2EE KVDB Sync)"]
    DB --> Reports["Shift Reconciliation, Debt Ledger & Revenue Reports"]
    Print --> Desktop["Electron 43 Desktop Shell (Hardened IPC & Local Printer Spooler)"]
```

## Data Storage, Backup & Security

- **Device-local by default**: EzPOS stores business data in on-device IndexedDB. The web dev build and Electron desktop app use separate storage profiles; never assume data carries over automatically to another machine.
- **Manual JSON Backup v3**: Before migrating or reinstalling, go to **Settings → Manual Backup (JSON)** and store a protected copy off the counter computer. Restoring a backup replaces all current data — always back up the target device and verify invoice counts, stock levels, and debt balances first.
- **Optional anonymous cloud sync (KVDB)**: Off by default and strictly opt-in. It strips staff PINs and API keys before upload, but order and customer records are **not end-to-end encrypted**.
- **Payments & printers**: Always verify real hardware configurations before going live. Online checks (such as SePay) require active internet, and staff should confirm funds arrived in the bank account before handing over goods on VietQR transfers.

## Local Development & Desktop Packaging

### Prerequisites

- Node.js `24` (matches GitHub Actions CI)
- npm `10+`

### Install and run

```bash
git clone https://github.com/KinSred/ezpos-app.git
cd ezpos-app
npm ci
npm run dev
```

Open the local HTTPS URL printed by Vite. The dev server listens on your local network using a self-signed certificate — use sample data on trusted networks only.

### Available scripts

| Command | Purpose |
| --- | --- |
| `npm run electron:start` | Launch Vite and Electron together (stop any running `npm run dev` on port `5173` first) |
| `npm run lint -- --deny-warnings` | Run Oxlint across the codebase with warnings treated as errors |
| `npm test` | Run the Node.js unit & integrity test suite (`7` files, `79` tests) |
| `npm run build` | Build the production web bundle into `dist/` |
| `npm run electron:build:win` | Package the Windows NSIS installer into `release/` |
| `npm run electron:build:mac` | Package the macOS `.dmg` installer into `release/` |

## Project Structure

```text
ezpos-app/
├── .github/workflows/verify.yml  # GitHub Actions CI (Node 24: Oxlint, node --test, Vite build)
├── build/                        # Desktop app icon & Windows NSIS installer script
├── docs/
│   ├── review.md                 # Store operations & maintainer verification notes
│   └── screenshots/              # Verified EzPOS UI preview screenshot
├── electron/                     # Electron main process & hardened preload IPC bridge
├── src/
│   ├── components/               # Shared logo, lock screen & shift modals
│   ├── contexts/                 # Authentication & staff PIN context
│   ├── core/print/               # ESC/POS encoder, raster layout, adapters & print queue
│   ├── features/                 # POS, Inventory, Customers, History/Reports, Promotions, Staff, Settings
│   ├── services/                 # Atomic checkoutService & refundService transactions
│   ├── utils/                    # Backup v3, local backup filenames, formatting & pricing helpers
│   ├── App.jsx                   # Application shell & screen navigation
│   └── db.js                     # Dexie / IndexedDB schema definition
├── test/                         # 7 Node.js test suites (backup, order, posIntegrity, pricing, printer, security)
├── package.json
├── RELEASES.md
├── README.md
└── README.vi.md
```

## Legal, Privacy & Support

EzPOS is distributed as free offline-first retail desktop software by **EzManager Việt Nam** (`HỘ KINH DOANH CÔNG NGHỆ EZ MANAGER`).

- **Legal & Privacy Center (`v2026.5`)**: [Policies](https://ezmanager.info.vn/en/policies) · [Terms of Service](https://ezmanager.info.vn/en/terms) · [Privacy Policy](https://ezmanager.info.vn/en/privacy)
- **Bug reports**: Open an issue on [GitHub Issues](https://github.com/KinSred/ezpos-app/issues) with your app version, OS, reproduction steps, expected vs. actual behavior — mask customer details and **never attach real store backups**.
- **Direct support**: `tribao.dev@gmail.com` · Zalo / Hotline: `0833 745 633`

## EzManager Ecosystem

| Product | Description | Link |
| --- | --- | --- |
| **EzManager Hub** | Official software suite portal & product overview | [ezmanager.info.vn](https://ezmanager.info.vn/) |
| **EzResort** | Resort, hotel & hospitality operations platform | [ezresort.info.vn](https://ezresort.info.vn/) |
| **EzPOS** | Offline-first point-of-sale desktop application *(this repository)* | [github.com/KinSred/ezpos-app](https://github.com/KinSred/ezpos-app) · [Download](https://ezmanager.info.vn/en/ezpos/download) |
| **EzArrivals** | Airport arrival & flight tracking utility | [arrivals.io.vn](https://arrivals.io.vn/) |
| **EzDistribution** | B2B wholesale & warehouse operations | EzManager Ecosystem (direct onboarding) |
| **EzBook** | Venue & court booking operations platform | [github.com/KinSred/ez-book](https://github.com/KinSred/ez-book) |
| **EzRecon** | Browser-local logistics & COD reconciliation workbench | [github.com/KinSred/ez-recon](https://github.com/KinSred/ez-recon) · [Live Demo](https://kinsred.github.io/ez-recon/) |
| **EzQuant** | Algorithmic trading engine, backtesting lab & risk terminal | [github.com/KinSred/ez-quant](https://github.com/KinSred/ez-quant) |
