# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
One person, the owner, on their own Mac. Daily job: see how much they can still spend today, which bills are coming this month, and where the money went, across their NLB and Revolut accounts.

## Product Purpose
NOMAD is a local-only personal finance app. It syncs NLB and Revolut through Enable Banking (plus CSV imports), sorts payments with merchant rules, detects subscriptions, price hikes and unusual spending, and projects a daily safe-to-spend amount. Success: the owner opens it, understands the month in seconds, and trusts every number.

## Positioning
Private (runs only on the owner's computer, no cloud, no AI at runtime) and explainable: every figure comes from plain, deterministic math the owner can trace. Built for Slovenian banks and the owner's own categories.

## Operating Context
Opened on a desktop browser at localhost, sometimes checked on a phone-sized window. Backend FastAPI + SQLite (`finance.db`), frontend React + Vite + Tailwind 3. Bank consent lasts 180 days and must be renewed.

## Capabilities and Constraints
- Two-layer data (`raw_transactions` → `transactions`), rebuilt from rules; receipt splits and Flik reimbursement links must keep working.
- Categories are the owner's own list in `core/database.py`, including `Stave` (betting), `Najem športa`, `Gotovina`.
- Hiding a subscription ("ni naročnina") is stored separately from transactions so it can always be undone.

## Brand Commitments
- UI in Slovenian (default) and English, switchable; stored data and categories stay Slovenian, only labels change.
- Name NOMAD with its logo: broken ring plus a vertical accent bar.
- Tagline: **Explore. Discover. Understand.** Line: *The journey through your data.*
- Brand description: NOMAD explores the unknown, navigates through data and discovers patterns hidden beneath the surface. Voice: an explorer's curiosity, never hype; every discovery stays traceable to the owner's own numbers.

## Evidence on Hand
Real bank data in `finance.db` (never commit or publish it). No testimonials, customers or external claims exist; none may be invented.

## Product Principles
1. Every number is explainable from the owner's own data.
2. Nothing is removed or hidden without asking first, showing the effect, and offering undo.
3. The owner's decisions override the original brief.
4. Private by default: nothing leaves the computer.

## Accessibility & Inclusion
WCAG 2.2 AA contrast; meaning never by color alone; charts readable by keyboard and touch (tap-to-inspect).
