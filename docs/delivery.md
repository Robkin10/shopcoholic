# Internal CRM delivery

The application now covers the three phases in [project scope](../PROJECT_SCOPE.md). [Installation](../README.md) includes environment setup, startup commands, first administrator creation and verification. [Database notes](../DATABASE.md) cover migration, historical records and rollback. [Business rules](../BUSINESS_RULES.md) list the ten acceptance cases.

## Decisions for shop operations

- Staff see and export purchases they processed. Administrators have access to all purchases, customer spending, administrative actions, reports and settings.
- Rankings use net spending. The selected dashboard period applies to charts and the top ten. Daily and monthly cards retain their labeled calendar periods.
- Inactive customers remain searchable and retain their history. New purchases require active status. Administrators can correct old transactions and balances with a reason.
- The outstanding report gives the closing balance and signed change during the date range. Corrections and reversals are reported on their own dates.
- Legacy rates reflect the old fixed configuration. Missing historical operators and unavailable snapshots are shown as a dash. Existing customer points are preserved.

## File inventory

Paths below are relative to the project root. The inventory includes the authentication work already in progress in the checkout. New and modified refer to the Git baseline.

| Area | Modified | New |
| --- | --- | --- |
| Project | `AGENTS.md`, `README.md`, `.dockerignore`, `.gitignore`, `Dockerfile`, `docker-compose.yml` | `.env.example`, `PROJECT_SCOPE.md`, `DATABASE.md`, `BUSINESS_RULES.md` |
| `docs/` | `api-schema.md`, `docker.md` | `delivery.md` |
| `client/` | `index.html`, `package.json`, `vite.config.js` | `integration/browser.mjs` |
| `client/src/` | `App.jsx`, `api.js`, `index.css`, `lib/format.js` | |
| `client/src/components/` | `NewCustomerDrawer.jsx` | `BrandMark.jsx`, `Common.jsx` |
| `client/src/pages/` | `CheckoutPage.jsx`, `CustomersPage.jsx`, `LedgerPage.jsx` | `Admin.jsx`, `Dashboard.jsx`, `HistoryPage.jsx`, `LoginPage.jsx`, `Reports.jsx` |
| `server/` | `package.json`, `test/loyaltyEngine.test.js`, `integration/noCarryover.mjs` | `integration/auth.mjs`, `integration/crm.mjs` |
| `server/src/` | `index.js`, `http.js`, `phone.js`, `domain/loyaltyEngine.js`, `db/database.js` | `cli/create-admin.js`, `auth/auth.js`, `auth/sessionStore.js`, `auth/users.js` |
| `server/src/db/migrations/` | | `001_staff_auth.sql`, `002_crm.sql` |
| `server/src/services/` | `checkoutService.js`, `customerService.js` | `admin.js`, `audit.js`, `reporting.js` |
