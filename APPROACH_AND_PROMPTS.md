# SmartSeat — Engineering Approach & AI Prompt Log

**Project:** SmartSeat – Restaurant Reservation & Seating Management System  
**Tech Stack:** React 19, Vite 8, Tailwind CSS 4, Lucide React, Node.js (`node:http`, `node:sqlite`)  
**Workspace:** `smartseat` (Frontend `http://localhost:5174` · Backend API `http://localhost:3001`)

---

## 1. Problem & Architectural Approach

### Problem Statement
Small and mid-sized restaurants frequently rely on spreadsheets or manual logs to coordinate tables, walk-ins, reservations, and customer follow-ups. This creates four core operational problems:
1. Overlapping reservations (double bookings) on the same table or by the same customer.
2. Suboptimal table utilization (e.g., assigning a 2-person party to a 6-seat table).
3. Missed guest communication (no confirmations, reminders, modification alerts, or cancellation records).
4. Zero visibility into peak dining hours, table utilization, and true no-show rates.

### Architecture Overview

SmartSeat is built as a modular full-stack application with a unified host/owner workspace (no separate admin module or extra login barrier):

```mermaid
flowchart LR
    UI["React + Tailwind UI\n(Dashboard, Floor Plan, Reservations, Waitlist, Analytics)"] --> Hooks["useRestaurantData + reservationService\n(Sync Refs + localStorage + Centralized Validation)"]
    Hooks -->|"/api proxy"| API["Node.js HTTP API\n(server/index.js)"]
    API --> Notif["NotificationService & ReminderScheduler\n(Idempotency, Retries, IANA Timezones)"]
    API --> Analytics["AnalyticsService & ReportExportService\n(SQL Aggregations, PDF & Excel)"]
    Notif --> DB[("SQLite Database\nserver/data/smartseat.db")]
    Analytics --> DB
    Notif --> Providers["Email (Resend / SendGrid)\nWhatsApp (Twilio / Meta)\nSMS (ENABLE_SMS=false)"]
```

### Core Technical Decisions

1. **Centralized Validation & Race-Condition Protection**
   - Overlap rule implemented in `src/utils/timeUtils.js` (`doTimeRangesOverlap`): `newStart < existingEnd && newEnd > existingStart` (supports back-to-back bookings like `18:00–19:30` and `19:30–21:00`).
   - Status classification in `src/utils/tableAllocation.js`: `CONFIRMED`, `RESERVED`, `SEATED`, and `CHECKED_IN` block tables; `COMPLETED`, `CANCELLED`, `NO_SHOW`, and `REJECTED` never block bookings.
   - Same-customer duplicate prevention (`getCustomerConflicts`): normalizes phone digits and blocks overlapping active bookings for the same mobile number with `"This customer already has an active reservation for this time slot."`.
   - Atomic persistence in `src/services/reservationService.js` + synchronous `tablesRef`/`reservationsRef` in `src/hooks/useRestaurantData.js` + `submittingRef` in `src/components/ReservationModal.jsx` prevent double-click race conditions before writing to `localStorage`.

2. **Intelligent Best-Fit Table Allocation (`src/utils/tableAllocation.js`)**
   - `findSuitableTables`: filters `table.capacity >= guests` with zero time conflicts and sorts by `capacity ASC`, then table number (`T1`–`T10`).
   - `suggestAlternativeSlots`: scans nearby time windows (`±30m` to `±180m` and next day) when no table fits.
   - `suggestSplitCombination`: identifies pairs of free tables that can seat large parties together, alongside one-click Waitlist entry and promotion (`promoteWaitlistReservation`).

3. **Full-Stack Notification System (`server/services/`)**
   - Provider credentials reside strictly in server environment variables (`server/config.js`), never exposed in frontend code.
   - `NotificationService` (`server/services/notificationService.js`) enforces `UNIQUE(idempotency_key)` in SQLite (`server/db.js`), dispatches asynchronously, schedules exponential-backoff retries (`5s`, `15s`, `45s`) for transient `429`/`5xx`/network errors, and processes provider delivery webhooks (`SENT` → `DELIVERED`).
   - **Delivery honesty:** Missing credentials or provider errors are recorded as `FAILED` with the exact `failureReason` and staff **Retry** controls—never marked `SENT` or `DELIVERED` without provider confirmation.
   - **Modification diffing:** `hasModificationChanges` triggers modification alerts only when `date`, `startTime`, `endTime`, `guests`, or `tableId` actually change.
   - **Timezone-aware reminders:** `reminderScheduler.js` uses `Intl.DateTimeFormat` (`zonedDateTimeToUtcMs`) to trigger 24-hour and 2-hour reminders strictly for active `CONFIRMED`/`RESERVED` bookings.
   - **Feature flag (`ENABLE_SMS=false`):** Preserves Twilio SMS integration code while cleanly disabling Twilio calls and hiding SMS UI/errors when disabled.

4. **Database-Aggregated Analytics & Exports (`server/services/analyticsService.js`, `reportExportService.js`)**
   - All metrics (KPI overview, reservation trends, table utilization, weekday × hour heatmap, cancellation reasons, no-show rate) are computed via indexed SQLite `COUNT`, `SUM`, `AVG`, and `GROUP BY` queries scoped by `restaurant_id` and date range.
   - **No-show denominator accuracy:** Excludes future bookings (`date > today` or `date = today AND start_time > nowTime` in the restaurant timezone).
   - **Revenue & permission integrity:** Computes revenue strictly from `SUCCEEDED` rows in `payments` (displaying `Unavailable` when no payment records exist) and restricts financial data/exports (`403 Forbidden`) when `x-staff-role` is `HOST`.
   - Generates real downloadable `%PDF-1.4` PDFs and multi-sheet SpreadsheetML Excel (`.xls`) workbooks.

---

## 2. Project Structure

```text
smartseat/
├── .env.example
├── package.json
├── vite.config.js                     # Proxies /api -> http://localhost:3001
├── server/
│   ├── config.js                      # Server env & ENABLE_SMS feature flag
│   ├── db.js                          # SQLite schema, indexes & CRUD helpers
│   ├── index.js                       # Node HTTP API & webhooks
│   └── services/
│       ├── providers.js               # Resend, SendGrid, Twilio, Meta WhatsApp adapters
│       ├── notificationService.js     # Confirmations, reminders, diffs, retries, idempotency
│       ├── reminderScheduler.js       # 24h & 2h IANA timezone-aware reminder runner
│       ├── analyticsService.js        # SQL aggregations & multi-restaurant isolation
│       └── reportExportService.js     # PDF & Excel workbook generator
├── src/
│   ├── App.jsx
│   ├── data/seedData.js               # 10 tables (T1-T10), 4 dining zones, sample bookings
│   ├── hooks/useRestaurantData.js     # Sync refs, localStorage + backend API sync
│   ├── services/
│   │   ├── reservationService.js      # Centralized reservation validation & persistence
│   │   └── notificationApi.js         # Frontend REST client for notifications & analytics
│   ├── utils/
│   │   ├── tableAllocation.js         # Best-fit allocation, conflict & customer checks
│   │   └── timeUtils.js               # Overlap checks, mobile normalization, formatting
│   └── components/
│       ├── Sidebar.jsx & TopBar.jsx
│       ├── DashboardView.jsx          # Live KPIs, occupancy bar, today's schedule
│       ├── FloorPlanView.jsx          # Visual dining zones & table status controls
│       ├── ReservationsView.jsx       # Search, filters, check-in/out, no-show, retry
│       ├── ReservationModal.jsx       # Smart allocation, alternatives, waitlist & prefs
│       ├── BookingConfirmationModal.jsx
│       ├── CustomerNotificationsModal.jsx
│       ├── NotificationBadge.jsx
│       ├── AnalyticsView.jsx & AnalyticsCharts.jsx
│       └── ConfirmDialog.jsx
└── tests/
    ├── tableAllocation.test.js        # 9 tests (allocation + 8 double-booking scenarios)
    ├── notificationSystem.test.js     # 6 tests (confirm, reminders, retry, ENABLE_SMS=false)
    └── analyticsSystem.test.js        # 4 tests (SQL metrics, isolation, exports, 5k rows)
```

---

## 3. Iterative Prompts Used to Build SmartSeat

### Prompt 1 — Core SmartSeat Application
```text
Build a complete, functional restaurant reservation and seating management web application (SmartSeat) using React + Vite, JavaScript, Tailwind CSS, Lucide React icons, and localStorage.

Include:
1. Dashboard: total tables, available tables, reserved tables, occupied tables, today's reservations, occupancy statistics.
2. Table Management: visual restaurant floor layout with table number, capacity, current status (AVAILABLE, RESERVED, OCCUPIED, CLEANING), current reservation info, and status updates.
3. Reservation Management: create, edit, cancel (with confirmation), search customer, filter by date and status, check-in, check-out, waitlist support.
4. Intelligent Table Allocation: select tables with sufficient capacity, check time conflicts, prevent double booking, prefer smallest suitable table, suggest alternatives if full, and option to join waitlist.
```

### Prompt 2 — Double-Booking & Race-Condition Fix
```text
Inspect the existing SmartSeat code and fix any double-booking issues:
1. Validate table availability using table ID, date, start time, end time, and active reservation status.
2. Use strict overlap condition: newStart < existingEnd && newEnd > existingStart.
3. Block active statuses (CONFIRMED, RESERVED, SEATED, CHECKED_IN) and ignore COMPLETED, CANCELLED, REJECTED.
4. Prevent same customer (mobile number) from booking overlapping active reservations ("This customer already has an active reservation for this time slot.").
5. Exclude current reservation ID when editing.
6. Centralize validation before saving to localStorage and prevent race conditions from rapid double-clicks.
7. Verify all 8 test scenarios.
```

### Prompt 3 — Customer Notification System (No Separate Admin Module)
```text
Implement a complete Customer Notification System in the existing SmartSeat application without creating an Admin module or Admin dashboard:
1. Automatic booking confirmations (Email, SMS, WhatsApp) with reservation ID, restaurant details, date, time, guests, and table details.
2. Automated 24-hour and 2-hour reminders for active confirmed bookings only, with timezone handling and duplicate prevention.
3. Cancellation notifications with cancellation reason and history.
4. Modification notifications triggered only when date, time, guests, or table change.
5. Customer notification preferences, contact verification, consent management, and notification history.
6. Staff visibility of Sent, Delivered, Pending, and Failed statuses with retry support and failure reasons.
7. Backend NotificationService with env-based provider credentials, async processing, retries, idempotency, SQLite logs, and honest failure handling (never mark delivered without provider confirmation).
```

### Prompt 4 — Restaurant Analytics Dashboard (No Separate Admin Module)
```text
Implement a Restaurant Analytics Dashboard integrated as an "Analytics" tab inside the existing SmartSeat dashboard (no Admin login or separate Admin dashboard):
1. Overview KPI cards from actual SQLite records.
2. Revenue analytics from successful payment transactions only (show unavailable when payment integration is not present; restrict financial data by role).
3. Reservation analytics (trends, average guests, online vs staff bookings).
4. Table occupancy analytics & table-wise utilization.
5. Peak hours & weekday/time-slot heatmap.
6. Cancellation & no-show analytics excluding future bookings from no-show denominators.
7. Date filters (Today, Yesterday, Last 7 Days, Last 30 Days, This Month, Last Month, This Year, Custom Range).
8. Downloadable PDF and Excel reports with permission checks, multi-restaurant isolation, and large-dataset performance testing.
```

### Prompt 5 — SMS Feature Flag (`ENABLE_SMS=false`)
```text
Temporarily disable and hide SMS notification functionality using an environment feature flag (ENABLE_SMS=false) because Twilio credentials are not configured:
1. Hide SMS options and verification controls from customer preferences and booking modals.
2. Hide SMS badges and "SMS provider not configured" errors from the staff dashboard.
3. Disable SMS dispatch in the backend without calling Twilio APIs or marking SMS as sent.
4. Keep Email, WhatsApp, booking confirmation, reminders, and cancellation workflows working.
5. Preserve all existing SMS code so setting ENABLE_SMS=true reactivates it cleanly.
```

---

## 4. Running & Verifying

```powershell
# 1. Start the Node.js API, Notification & Analytics Server (http://localhost:3001)
cd C:\Users\Admin\.gemini\antigravity\scratch\smartseat
npm run server

# 2. Start the React + Vite Frontend (http://localhost:5174)
cd C:\Users\Admin\.gemini\antigravity\scratch\smartseat
npm run dev

# 3. Run all 19 automated tests, linter, and production build
node --test tests/tableAllocation.test.js tests/notificationSystem.test.js tests/analyticsSystem.test.js
npm run lint
npm run build
```

### Verification Summary
- **Automated Tests:** `19/19` passing across `tests/tableAllocation.test.js`, `tests/notificationSystem.test.js`, and `tests/analyticsSystem.test.js` (including 5,000-reservation / 2,000-payment SQL aggregation benchmark).
- **Linter (`oxlint`):** `0` warnings, `0` errors across 33 files.
- **Production Build (`vite build`):** Passed cleanly.
- **Browser Verification:** End-to-end UI workflows verified at `http://localhost:5174/` with `0` console/page errors.
