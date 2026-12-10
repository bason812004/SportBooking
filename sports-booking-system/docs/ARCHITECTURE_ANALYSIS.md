# Sports Booking System: Architecture Analysis (AS-IS and TO-BE)

| | |
| --- | --- |
| Date | 10 December 2026 |
| Code analysed | branch `feature/admin`, commit `b9eae43b`. Module, router, handler, line and table counts rechecked at commit `e32bfaa7` (8 December 2026), after the `slot-holds` module and its table were added |
| Parts covered | `backend/`, `frontend/`, `ml/`, `database/`, `docs/`, configuration files |
| Out of scope | `mobile/`, an early Expo prototype for customers. It is not being developed for now, so the diagrams and the target design leave it out |
| Diagrams | seven C4 diagrams in `docs/diagrams/c4/`, each as PlantUML source, SVG and PNG |

## How to read this report

Every finding carries one of three tags.

- **[F] Fact.** Seen in source code or configuration. The evidence follows as `path:line`.
- **[A] Assumption.** An inference the repository cannot confirm, such as production traffic or the contents of the live database.
- **[R] Recommendation.** A proposed change.

Paths are relative to `sports-booking-system/`. To save space, backend paths that start with `modules/`, `config/`, `middlewares/` or `shared/` are under `backend/src/`.

Counts (modules, imports, tables, writers, SQL calls, handlers) come from scans of the source tree described in Appendix A. They are exact for `b9eae43b`, except the module, router, handler, code-line and table counts and the table writers in section 7.2, which were rechecked at `e32bfaa7`. Other figures, such as test files, SQL files and commits, are still those of `b9eae43b`. Test files are excluded from code counts unless stated.

---

## 1. Executive summary

**What the system is.** [F] A marketplace for booking sports courts, with four roles: customer (`USER`), court owner (`PARTNER`), court staff (`RECIPIENT`) and administrator (`ADMIN`). It ships as one Express/TypeScript API over a Supabase PostgreSQL database, a React web app for all four roles (used from computers and from phone browsers), and an optional Python demand model.

**How it is built today.** [F] The API is a layered monolith: 42 module folders, 45 mounted routers and 385 route handlers over 74 tables. The same process also runs five interval jobs, the Socket.IO server and schema changes at start-up. Inside each module the code follows `routes → controller → service → repository`, but the modules themselves are cut two ways: by business capability (`bookings`, `payments`, `wallets`) and by user role (`admin`, `partner`, `recipient`). The role-named modules carry most of the logic that crosses capabilities.

**What works well.** [F] Zod validation on every route; one error mapper; SERIALIZABLE booking transactions with an overlap check; idempotent payment webhooks; a transactional outbox fed by database triggers; append-only finance and audit tables enforced by triggers; a hash-chained audit log; a guard that refuses to start production with development settings; a chatbot that never books without the customer's confirmation; a demand model that always falls back to rules. The backend type-checks cleanly and has 101 test files.

**The eight problems that matter most** (detail in section 12):

| # | Problem | Key evidence |
| --- | --- | --- |
| P1 | No single owner of the booking lifecycle | 8 modules write `bookings`; settlement is finished from 10 call sites in 7 modules |
| P2 | Role-shaped modules hold rules of every context | `admin`, `partner` and `recipient` hold 29% of backend module code and 44% of route handlers; 11 pairs of modules import each other |
| P3 | A stateful single process | timers, caches, rate limits and Socket.IO rooms live in memory; the deployment notes require exactly one instance |
| P4 | Schema managed by hand | 100 SQL files and no record of which ran; tables altered at start-up and from request paths, including a foreign key dropped on every start |
| P5 | Money and slot rules partly outside the database | wallet balances updated in place and once rebuilt by a repair script; overlapping bookings prevented only in code; money statuses stored as free text |
| P6 | Latency and polling costs | database in Sydney, about 0.6 s per query from Vietnam per the deployment notes; a payment poller that makes one HTTP call per pending payment every 25 s, with no timeout |
| P7 | Security gaps | tokens in `localStorage` valid for 7 days; a refresh token passes as an access token when separate secrets are not set; the chatbot limit counts per IP instead of per user |
| P8 | Thin delivery and operations tooling | 175 `console.*` calls and no structured logs; no CI; build output tracked in git; Swagger covers 18 of 385 handlers |

**Proposed direction.** [R] Keep one codebase and one database, but cut the code by business context instead of by role: a modular monolith. Each table gets exactly one context that writes it. Money moves inside the business transaction; notifications, realtime pushes and e-mail go out after commit through the outbox the system already has. The runtime splits into stateless API replicas and one worker for scheduled jobs. Schema changes go through versioned migrations, and the database enforces the rules that matter: no overlapping bookings, valid statuses, an append-only wallet ledger. Compute and database move into the same region. Microservices are not recommended: the money flows need single-database transactions, and the git history shows two contributors.

**First three steps.** [R] (1) Close the security gaps TD-01 to TD-06, a few days of work. (2) Put the schema under a migration ledger and remove schema changes from runtime code. (3) Make `bookings` the only writer of booking status and send every completion through one entry point. Section 15 gives the full order with exit criteria.

---

## 2. Method and evidence

**Read directly.** Entry points and configuration (`backend/src/server.ts`, `backend/src/app.ts`, `config/*`, `middlewares/*`), the Prisma schema (`backend/prisma/schema.prisma`), the migration folder (`database/`), the web client (`frontend/src/lib/*`, `frontend/vercel.json`), the model service (`ml/serve.py`) and the deployment notes (`docs/DEPLOYMENT.md`). The workflows in section 6 were traced file by file through routes, controllers, services and repositories.

**Measured with scripts.** Scripts kept outside the repository counted imports between module folders, files that import the Prisma client, raw SQL calls, which module writes which table (Prisma calls plus raw `INSERT`, `UPDATE` and `DELETE`), lines per module and route handlers. Appendix A lists the method and the numbers.

**Run.** [F] `npx tsc --noEmit` in `backend/` passes with no errors. The backend tests were not run: 66 of the 101 test files mock the database, and [A] the others could reach the shared Supabase database named in `DATABASE_URL`.

**Out of reach.** The live database (its actual schema, data and row-level security), production hosting and environment values, traffic volumes and the payment providers' dashboards. Every statement that depends on them is tagged [A].

---

## 3. System inventory

### 3.1 Deployable units

| Unit | Technology | Evidence | Notes |
| --- | --- | --- | --- |
| Web app | React 19, Vite, TanStack Query, axios, socket.io-client | `frontend/package.json`, `frontend/src/lib/axios.ts` | [F] All four roles; about 52,000 lines; 123 routes, 80 of them lazy-loaded; static hosting with an SPA rewrite (`frontend/vercel.json`) |
| API server | Node.js, Express 4, TypeScript (ESM), Prisma 6, Socket.IO 4, Zod | `backend/src/app.ts`, `backend/src/server.ts` | [F] Also runs five interval jobs and schema changes at start-up (`backend/src/server.ts:18-35`) |
| Database | PostgreSQL on Supabase | `config/db.ts`, `docs/DEPLOYMENT.md:27-28` | [F] Region ap-southeast-2 (Sydney) according to the deployment notes |
| Demand model service | Python, FastAPI, scikit-learn | `ml/serve.py:103-115` | [F] Optional (`ML_SERVICE_URL`); endpoints `/health`, `/predict`, `/predict/batch`; no authentication |
| Model training | Python scripts and notebooks | `ml/scripts/`, `ml/notebooks/` | [F] Run by hand; read the database directly |

[F] The repository also holds `mobile/`, an Expo prototype with customer screens only. It is outside this report's scope because it is not being developed for now; customers use the web app, including from phone browsers.

### 3.2 Backend modules grouped by business context

The grouping is this report's reading of the code. The code itself has no level above module folders.

| Context | Module folders | Lines | Route handlers |
| --- | --- | ---: | ---: |
| Back office (role-shaped) | `admin`, `partner`, `business-report`, `analytics` | 8,648 | 157 |
| Counter and POS | `recipient`, `cashier`, `checkout`, `services`, `inventory` | 6,864 | 72 |
| Booking | `bookings`, `weekly-schedule`, `booking-overdue`, `booking-reminders`, `slot-holds` | 4,258 | 15 |
| Engagement | `reviews`, `reports`, `blogs`, `team-posts`, `tournaments`, `chatbot` | 4,251 | 52 |
| Finance | `commission`, `settlements`, `wallets`, `withdrawals`, `payouts` | 2,382 | 21 |
| Promotions | `vouchers` | 2,084 | 18 |
| Pricing | `pricing`, `dynamic-pricing`, `demand-prediction` | 1,339 | 13 |
| Identity | `auth`, `users` | 1,311 | 20 |
| Payments | `payments` | 1,000 | 4 |
| Catalog | `courts`, `categories`, `sport-types`, `court-images`, `holidays` | 812 | 6 |
| Notifications | `notifications`, `realtime`, `email` | 647 | 3 |
| Other | `uploads`, `statistics` | 136 | 4 |
| **Total** | **42 folders** | **33,732** | **385** |

[F] The largest files are `modules/admin/admin.repository.ts` (2,004 lines), `modules/admin/admin.service.ts` (1,720), `modules/recipient/recipient.service.ts` (1,608), `modules/partner/partner.service.ts` (1,069), `modules/bookings/booking.repository.ts` (1,051) and `modules/inventory/inventory.repository.ts` (1,011). The three role-named modules `admin`, `partner` and `recipient` hold 9,684 lines (29%) and 169 route handlers (44%).

[F] `statistics` (six files, not mounted) and six files in `pricing` are one-to-three-line placeholders. The real pricing code is `modules/pricing/bookingPricing.service.ts` and `shared/utils/courtPricing.ts`.

[F] Shared infrastructure: `config/env.ts` validates environment variables with Zod; `config/productionEnv.ts` refuses a production start with development settings; `config/db.ts` builds the Prisma client; `middlewares/` holds authentication, role guard, validation and error mapping; `shared/` holds error classes, response helpers and the pricing and date utilities.

### 3.3 External integrations

| Integration | Purpose | Code | Notes |
| --- | --- | --- | --- |
| payOS | QR payment links, signed webhooks, status polling | `modules/payments/providers/qrPayment.provider.ts`, `modules/payments/payment.poller.ts:69` | [F] Webhook signature checked with HMAC and `timingSafeEqual`. The poller's `fetch` has no timeout |
| SePay | Match incoming bank transfers | same files; `payment.poller.ts:119` | [F] Webhook bearer token compared with `===`. The poller reads the last 20 account transactions for each pending payment |
| VietQR image service | QR image for `LOCAL_QR` mode, and for balances paid to the court owner's own account | `qrPayment.provider.ts:97`, `modules/checkout/checkout.service.ts:20` | [F] URL built on the server; no key needed |
| Banks | Customer transfers in; payouts to court owners | `modules/withdrawals`, `modules/payouts` | [F] `PAYOUT_PROVIDER` is `manual` or `fake` (`config/env.ts:44`), so an administrator pays by hand. No provider refund API is called (nothing under `modules/payments/providers/` mentions refunds); an administrator records refunds (`modules/admin/admin.service.ts:335-380`) |
| Google Identity | Google sign-in | `modules/auth` | [F] ID token checked with `OAuth2Client.verifyIdToken` |
| SMTP (Gmail) | Sign-up codes and notices | `modules/email/email.service.ts` | [F] nodemailer |
| Cloudinary | Image storage | `config/cloudinary.ts`, `modules/court-images`, `modules/uploads` | [F] Uploads held in memory, then sent to Cloudinary |
| LLM API | Chatbot | `modules/chatbot/providers/` | [F] Gemini by default, Anthropic optional; up to 6 tool rounds and 45 s per request (`config/env.ts:57-60`) |
| Demand model service | Demand score per slot | `modules/demand-prediction/demandPrediction.service.ts:26-63` | [F] 2 s timeout (`config/env.ts:51`); used only when a court has at least 50 bookings (`ML_MIN_HISTORY`, `config/env.ts:52`); falls back to rules on any error |

### 3.4 Background jobs

[F] All five start inside the API process (`backend/src/server.ts:18-35`).

| Job | Interval | Guard against overlapping runs | What it does | Evidence |
| --- | --- | --- | --- | --- |
| Payment poller | 25 s | none | payOS or SePay only. Loads every `PENDING` payment with its booking, then calls the provider once per unexpired payment, one after another | `modules/payments/payment.poller.ts:162-196` |
| Payment expiry sweep | 60 s | none | Cancels bookings whose QR deadline passed and frees their slots | `payment.poller.ts:20-40` |
| Admin notification outbox | 3 s | in-process flag | Delivers rows that database triggers queued; `FOR UPDATE SKIP LOCKED`; retries with backoff up to 1 h | `modules/notifications/notificationOutbox.service.ts:22-30` |
| Overdue bookings | 15 min | in-process flag | Reminds 2 h after a booking's end if it is still open; finishes it after 48 h | `modules/booking-overdue/bookingOverdue.scheduler.ts:4-26`, `config/env.ts:69-71` |
| Repeat-customer reminders | 6 h | none | Off by default. Reminds repeat customers, based on their last 8 weeks of bookings, optionally with a voucher | `modules/booking-reminders/bookingReminder.scheduler.ts:16-18`, `config/env.ts:61-66` |

---

## 4. Business capabilities and bounded contexts

### 4.1 Actors and capabilities

| Actor | Capabilities (from routes and pages) | API surface |
| --- | --- | --- |
| Customer (`USER`) | Find courts; quote and book single slots, multi-slot orders and weekly series; pay by QR; cancel; review completed bookings; collect vouchers; team-up posts; tournaments; chatbot; notifications | `/api/courts`, `/api/bookings`, `/api/payments`, `/api/vouchers`, `/api/reviews`, `/api/team-posts`, `/api/tournaments`, `/api/chatbot`; web |
| Court owner (`PARTNER`) | Courts and sub-courts; prices, holiday prices and dynamic pricing; availability blocks; service catalogue and stock; staff accounts; bookings and completion; revenue and reports; wallet and withdrawals; replies to reviews | `/api/partner` (56 handlers) and nine `/api/partner/*` sub-routers |
| Court staff (`RECIPIENT`) | Bookings for walk-in customers; check-in; selling services; taking payment; closing the bill; blocking slots | `/api/recipient` (31 handlers), `/api/cashier`, `/api/checkouts` |
| Administrator (`ADMIN`) | Approve courts and images; manage users; edit bookings and record refunds; commission, settlements and withdrawals; vouchers; reports and moderation; audit log | `/api/admin` (82 handlers) and five `/api/admin/*` sub-routers |

### 4.2 Candidate bounded contexts

[A] The contexts below are inferred from the code's vocabulary, its tables and the rules in each module; the code does not declare them. Each row lists the tables the context should own. The last column shows how far today's code is from that.

| Context | Kind | Responsibility | Tables it should own | Writers today |
| --- | --- | --- | --- | --- |
| Booking | core | Hold and sell time on a court: availability, booking lifecycle, series, blocks, no-shows | `bookings`, `booking_slots`, `booking_series`, `booking_orders`, `court_availability_blocks`, `booking_admin_actions`, `booking_reminders`, `slot_selection_holds` | `bookings`: 8 modules. `booking_series`, `booking_orders`, `court_availability_blocks`: 2 each |
| Payments | core | Collect money through QR providers; webhooks; expiry | `payments`, `payment_transactions` | `payments`: 3 modules |
| Finance | core | Who is owed what: settlements, commission, wallets, withdrawals, payouts | `settlements`, `partner_wallets`, `commission_transactions`, `partner_commission_debt_payments`, `withdrawal_requests`, `partner_payouts` | Wallet writes stay inside Finance (`settlements`, `withdrawals`, `wallets`) |
| Counter and POS | core | On-site sales: services, stock, rentals, bills, money the court collects itself | `booking_services`, `services`, `service_categories`, `service_price_history`, `service_inventories`, `inventory_transactions`, `suppliers`, `purchase_orders`, `purchase_order_items`, `rental_items`, `checkouts`, `checkout_payments`, `court_services` (legacy) | `booking_services` and `inventory_transactions`: 3 modules each |
| Pricing | core | The price of an hour: price rows, holidays, dynamic rules, demand | `court_prices`, `court_base_prices`, `dynamic_pricing_rules`, `system_holidays`, `demand_predictions`, `demand_features` | `system_holidays` has no writer in code |
| Promotions | supporting | Vouchers, eligibility, redemption | `vouchers`, `user_vouchers`, `booking_vouchers` | 3, 3 and 2 modules |
| Catalog | supporting | Courts, sub-courts, images, categories, approval | `courts`, `court_surfaces`, `court_images`, `court_image_requests`, `court_categories`, `court_amenities` | `courts`: `admin` and `partner` |
| Identity and access | generic | Accounts, sessions, roles, staff accounts, court-owner profiles | `users`, `refresh_tokens`, `email_verification_codes`, `partner_profiles` | `users`: 5 modules. `partner_profiles`: 4 |
| Engagement | supporting | Reviews, violation reports, moderation, blog, team-up posts, tournaments, favourites | `reviews`, `review_replies`, `reports`, `report_messages`, `moderation_history`, four `blog_*`, three `team_*`, `tournaments`, `tournament_registrations`, `favorites` | Mostly the owning module plus `admin` |
| Assistant | supporting | Chatbot conversations and proposed bookings | `chat_conversations`, `chat_messages`, `pending_bookings` | `chatbot` only |
| Notifications | generic | In-app notices, campaigns, admin outbox, e-mail, realtime push | `notifications`, `notification_campaigns`, `admin_notification_outbox` | `notifications`, `admin` and database triggers |
| Platform | generic | Audit chain, settings, analytics events | `audit_logs`, `audit_chain_head`, `blockchain_logs`, `system_settings`, `analytics_events` | `modules/admin/admin.audit.ts`, used by `admin` and five other modules |

The twelve rows cover all 74 tables. "Back office" does not appear: it is a role surface, not a context. It owns no rules of its own; it combines the rules of the contexts above for one kind of user.

### 4.3 How the contexts relate today

- [F] Catalog and Pricing are upstream of Booking: a quote needs the court, its hours and the price of each hour (`modules/pricing/bookingPricing.service.ts`, `shared/utils/courtPricing.ts`).
- [F] Promotions is upstream of Pricing and Booking: the voucher discount is part of the quote, and redemption happens inside the booking transaction.
- [F] Payments sits between Booking and Finance: a paid payment confirms the booking and creates a settlement in the same transaction (`modules/payments/payment.repository.ts:78-227`).
- [F] Finance is downstream of Booking and Counter: finishing a booking records commission and moves wallet money (`modules/settlements/settlement.service.ts:233-242`).
- [F] Counter should sit downstream of Booking, since it checks bookings in and finishes them, but the two import each other in both directions (section 5.3).
- [F] Notifications is downstream of everything: 57 imports point into it.

---

## 5. Module dependency analysis

### 5.1 Hubs

| Module | Modules it imports | Modules importing it | Reading |
| --- | ---: | ---: | --- |
| `partner` | 18 | 4 | Orchestrator for the court-owner role |
| `admin` | 16 | 7 | Orchestrator for the admin role; also hosts `admin.audit.ts`, which five other modules import |
| `bookings` | 14 | 9 | Core, but reaches into `cashier`, `checkout`, `inventory`, `services`, `vouchers` and `settlements` |
| `recipient` | 13 | 4 | Orchestrator for staff; also hosts `recipient.counter.ts`, used by `cashier` |
| `notifications` | 1 | 17 | Leaf service, called directly |
| `realtime` | 2 | 17 | Leaf service, called directly |
| `settlements` | 6 | 9 | Finance entry point, called from many places |
| `checkout` | 3 | 8 | Its bill calculations are imported widely |
| `vouchers` | 4 | 8 | Eligibility and redemption imported by booking, pricing and back office |

### 5.2 Cycles

[F] Eleven pairs of modules import each other. Seven can be broken cheaply, by moving a pure helper to its owner or to `shared/`, or by replacing a direct call with an event. The other four carry behaviour in both directions and need a design decision.

| Cycle | A imports B | B imports A | Kind |
| --- | --- | --- | --- |
| `admin` ↔ `settlements` | `admin.repository.ts` → `settlement.service.ts` | `settlement.service.ts` → `admin.audit.ts` | helper in the wrong place (audit) |
| `admin` ↔ `booking-overdue` | `admin.service.ts` → `bookingOverdue.service.ts` | `bookingOverdue.service.ts` → `admin.audit.ts` | helper in the wrong place (audit) |
| `checkout` ↔ `settlements` | `checkout.repository.ts` → `settlement.service.ts` | `settlement.service.ts` → `checkout.calculations.ts` | helper in the wrong place (bill maths) |
| `bookings` ↔ `courts` | `booking.service.ts` → `court.repository.ts` | `court.service.ts` → `booking.calculations.ts` | helper in the wrong place |
| `bookings` ↔ `payments` | `booking.service.ts` → `payments/index.ts` | `payment.repository.ts` → `booking.calculations.ts` | helper in the wrong place |
| `partner` ↔ `recipient` | `partner.service.ts` → `recipient.calculations.ts` | `recipient.service.ts` → `partner.repository.ts`; `recipient.routes.ts` → `partner.validation.ts` | helper and data access |
| `auth` ↔ `realtime` | `auth.service.ts` → `realtime.service.ts` | `realtime.server.ts` → `auth.security.ts`, `accountStatus.ts` | side effect that should be an event |
| `business-report` ↔ `recipient` | `report.service.ts` → `recipient.service.ts` | `recipient.service.ts` → `report.repository.ts` | behaviour both ways |
| `cashier` ↔ `recipient` | `cashier.service.ts` → `recipient.counter.ts` | `recipient.service.ts` → `cashier.repository.ts` | behaviour both ways |
| `courts` ↔ `reviews` | `court.routes.ts` → `review.controller.ts`; `court.service.ts` → `review.repository.ts` | `review.service.ts` → `court.repository.ts` | routing and data access both ways |
| `payouts` ↔ `withdrawals` | `payout.controller.ts` → `withdrawal.service.ts` | `withdrawal.service.ts` → `payouts/index.ts` | behaviour both ways |

### 5.3 Imports between contexts

[F] Imports between the context groups of section 3.2 (non-test files), largest first. Figure 3 in section 8 draws the same data.

| From → to | Imports |
| --- | ---: |
| Back office → Counter | 11 |
| Back office → Engagement | 10 |
| Back office → Notifications | 10 |
| Booking → Notifications | 9 |
| Counter → Notifications | 9 |
| Finance → Notifications | 9 |
| Back office → Catalog | 8 |
| Booking → Counter | 8 |
| Payments → Notifications | 8 |
| Back office → Promotions | 7 |
| Back office → Booking | 7 |
| Back office → Identity | 6 |
| Engagement → Notifications | 6 |
| Back office → Finance | 5 |
| Counter → Booking | 5 |
| Booking → Promotions | 4 |
| Counter → Payments | 4 |
| Finance → Back office | 4 |
| Booking → Pricing | 3 |
| Counter → Finance | 3 |
| Counter → Back office | 3 |
| Engagement → Catalog | 3 |

[F] Three context pairs import each other: Booking and Counter (8 and 5), Back office and Counter (11 and 3), Back office and Finance (5 and 4).

### 5.4 Layering

[F] The intended flow is `routes → controller → service → repository → Prisma`. Exceptions found:

- A controller queries Prisma directly: `modules/inventory/inventory.controller.ts:9`, `:15`.
- Repositories call other modules' services, so money rules run inside data-access code: `booking.repository.ts`, `checkout.repository.ts` and `admin.repository.ts` all call `settlement.service.ts`; `admin.repository.ts` also calls voucher code.
- A router uses repositories directly: `modules/uploads/upload.routes.ts` imports `user.repository.ts` and `teamPost.repository.ts`.
- 14 services and 8 helper files import the Prisma client, for example `booking.service.ts`, `recipient.service.ts`, `partner.service.ts`, `settlement.service.ts`, `admin.audit.ts`, `checkout.balance.ts`, `payment.poller.ts` and `recipient.counter.ts`.
- 310 raw SQL calls in modules and `shared/`, plus 71 in scripts; 106 use the `Unsafe` variants. `admin` alone has 70. The scan found no request data concatenated into SQL text: values go in as parameters, and `team-posts` reuses one constant SQL fragment.

---

## 6. Critical workflows

### 6.1 Online booking with QR prepayment

Figure 4 in section 8 shows this flow step by step.

1. **Quote.** [F] The server prices each hour with `shared/utils/courtPricing.ts` (the narrowest price row wins; `HOLIDAY` rows apply on `system_holidays` dates), applies dynamic rules and the voucher through `modules/pricing/bookingPricing.service.ts`, and returns a quote valid for 15 minutes (`modules/bookings/booking.service.ts:248`, `:324`).
2. **Checkout.** [F] `bookingService.checkout` (`booking.service.ts:330-589`) prices again on the server and accepts pay-at-court, deposit or full payment. A weekly series requires prepayment.
3. **Payment link first.** [F] For QR payment the order code is `Date.now().toString()` (`booking.service.ts:420`, `:530`), and the provider is called (`:423`, `:533`) before the database transaction starts (`:433`, `:543`).
4. **One transaction.** [F] `bookingRepository.createCheckout` and `createOrderCheckout` run SERIALIZABLE with a 10 s wait and 20 s timeout (`modules/bookings/booking.repository.ts:661`, `:756`, `:915`, `:1046`). Inside: the overlap check against bookings in blocking statuses (`:19`, `:485-523`), voucher redemption, stock deduction for pre-ordered services (`modules/inventory/inventory.stock.ts`), and a `PENDING` payment with an expiry time.
5. **After commit.** [F] New availability is pushed over Socket.IO and low-stock alerts are sent. Stock changes go to every connected socket (`booking.service.ts:54`).
6. **Payment.** See 6.2.

Weak points:

- [F] If the transaction fails (slot taken, or a serialization conflict mapped to `409 TRANSACTION_CONFLICT`), the provider already holds a payment link that nothing in the database refers to. [A] The customer never sees that link, because the API returns the error, so the cost is orphan links at the provider rather than lost money.
- [F] Two checkouts in the same millisecond get the same order code. [A] payOS refuses a duplicate order code, so the second customer gets an error. This is rare at today's traffic.
- [F] Serialization failures are not retried on the server; the client gets 409 and must try again.
- [F] Booking codes are a timestamp plus three random digits (`booking.service.ts:38-41`).

### 6.2 Payment confirmation, expiry and late money

1. **Webhook.** [F] `applyWebhook` (`modules/payments/payment.repository.ts:78`) runs in one transaction with a 15 s timeout (`:227`). It finds the payment by order id, falling back to a prefix match (`startsWith`, `:103`). It returns early when the provider's transaction id was already applied (`:114`); a unique key on provider and transaction id backs this up. It then marks the payment paid, confirms the booking and creates the platform-collected settlement, all in the same transaction.
2. **Late or wrong money.** [F] If the booking was already cancelled or expired, it stays cancelled; an admin event goes to the outbox and the customer is told a refund is owed. If the amount is wrong, the payment is marked failed and a refund notice is raised.
3. **Poller.** [F] Every 25 s for payOS and SePay (section 3.4), calling the same `applyWebhook`.
4. **Expiry.** [F] Every 60 s the sweep cancels unpaid holds and frees their slots. Reading a payment's status also expires an overdue hold through `modules/payments/payment.expiry.ts`; this is the one write allowed on a read path.

Weak points:

- [F] `applyWebhook` uses the default isolation level and takes no row lock on the payment. [A] A webhook and a poller run for the same payment can race; the unique key stops a double credit, and the losing call ends as a logged error.
- [F] The prefix match accepts any stored order id that starts with the incoming one. [A] A short id parsed from a transfer note could match the wrong payment. An exact match is safer.
- [F] The SePay token comparison is not constant-time.
- [F] `getPaymentStatus` in the provider class is a stub that returns `PENDING` (`qrPayment.provider.ts:225-227`); the poller calls the provider APIs itself.

### 6.3 At the counter: walk-in, check-in, services, bill, completion

[F] Staff create bookings for walk-in customers through `recipient` and `cashier`. Check-in has one rule for both screens (`modules/recipient/recipient.counter.ts:140`). Services sold at the counter are written to `booking_services` and deducted from stock in the same transaction (`modules/inventory/inventory.stock.ts`). `checkout` computes the bill. Money the court collects itself can be paid into the court owner's own account through a VietQR image (`modules/checkout/checkout.service.ts:20`). A booking can be finished by hand only when nothing is owed (`modules/checkout/checkout.balance.ts`, `409 BOOKING_BALANCE_DUE`); finishing it calls the Finance entry point (6.4).

Weak points: [F] the flow spans five modules (`recipient`, `cashier`, `checkout`, `services`, `inventory`), and `cashier` and `recipient` import each other. [F] `services` and `inventory` create or alter their tables on first use (7.4).

### 6.4 Money: settlement, commission, wallet, withdrawal

[F] Each booking that takes money gets settlement rows, unique per booking and collector: `PLATFORM` when the customer paid the platform by QR, `PARTNER` when the court collected cash or a transfer itself. When a booking finishes, `settlementService.finishBooking` (`modules/settlements/settlement.service.ts:233-242`) records the commission earned, moves the court owner's pending wallet balance to available, and charges commission on partner-collected money from the wallet. Commission rows are append-only, enforced by a trigger. Wallet balances are updated in place with conditional SQL (`modules/wallets/wallet.repository.ts`: credit pending, settle, roll back, hold, release, charge commission, pay debt). Only Finance modules call those writes: `settlements`, `withdrawals`, and `wallets` itself for commission-debt payments. A court owner withdraws to the bank account in their profile; an administrator approves and transfers by hand.

[F] Settlement is finished from 10 call sites in 7 modules:

| Caller | Call |
| --- | --- |
| `modules/admin/admin.repository.ts:642` | `finishBooking` |
| `modules/booking-overdue/bookingOverdue.service.ts:34`, `:49` | `finishBooking` |
| `modules/cashier/cashier.service.ts:58` | `finishBooking` |
| `modules/partner/partner.service.ts:613` | `finishBooking` |
| `modules/recipient/recipient.service.ts:777`, `:1572` | `finishBooking` |
| `modules/checkout/checkout.repository.ts:173-174` | `settleForBooking`, `chargePartnerCollected` |
| `modules/bookings/booking.repository.ts:308` | `keepAsCancellationFee` |

[F] Wallet balances have drifted from their history at least once and were rebuilt by `database/repair_partner_wallets_reconcile.sql`.

### 6.5 Cancellation and refund

[F] A customer can cancel up to 2 h before the start. At least 24 h before the start, the money is refunded in full; between 2 h and 24 h it becomes the court's cancellation fee (`modules/bookings/booking.calculations.ts:170-173`; commission event `CANCELLATION`, `database/41_cancellation_fee_commission.sql`; settlement call `booking.repository.ts:308`). No refund goes through a provider: an administrator transfers the money and records the refund (`modules/admin/admin.service.ts:335-380`).

### 6.6 Overdue bookings and no-shows

[F] Every 15 minutes the overdue job reminds about open bookings 2 h after their end and finishes them after 48 h. A checked-in booking, or one fully paid online, finishes as completed; anything else finishes as a no-show, so no commission is charged on money that was never collected (`modules/booking-overdue/bookingOverdue.calculations.ts:9-20`). A court owner can turn an automatic no-show into a completed booking for 7 days (`:7`, `:22-25`).

### 6.7 Notifications and realtime

[F] There are two paths. Services call `notificationService` directly, which writes a row and pushes it over Socket.IO. Separately, database triggers on business tables queue admin events in `admin_notification_outbox`, and a 3 s worker delivers them (section 3.4). Socket.IO checks the access token on connect and uses rooms per user, court and booking (`modules/realtime/`). Court availability changes go to every connected socket (`modules/realtime/courtAvailability.ts:17-18`).

Weak points: [F] the Socket.IO server has no adapter (`modules/realtime/realtime.server.ts:12`), so its rooms exist only inside one process. [F] The allowed origins for HTTP and for sockets are kept in two separate lists.

### 6.8 Booking through the chatbot

[F] `POST /api/chatbot/messages` (sign-in optional) runs a tool loop with the LLM, up to 6 rounds and 45 s. Tools search courts, check availability and quote prices. `propose_booking` stores a proposal in `pending_bookings`, and a signed-in customer must confirm it through `POST /api/chatbot/bookings/confirm` (`modules/chatbot/chatbot.routes.ts:11`, `:21-27`). Confirmation prices again and calls the same `bookingService.checkout` as 6.1, then sends the customer to the payment page.

[F] The rate limit (15 requests a minute, `backend/src/app.ts:119-127`) is meant to count per user: its key is `req.user?.id`, falling back to the IP. But it is mounted at app level, before the chatbot routes run their authentication middleware, so `req.user` is never set when the limiter runs and every request is counted by IP. Customers behind one shared IP share one budget, and one user can spread requests over several IPs.

### 6.9 Demand prediction and dynamic pricing

[F] Court owners define dynamic pricing rules, which `modules/pricing/bookingPricing.service.ts` applies when quoting. Demand prediction is rule-based by default. When `ML_SERVICE_URL` is set and the court has at least 50 bookings, slots are scored by the model service (`/predict/batch`, 2 s timeout), with a fallback to rules on any error (`modules/demand-prediction/demandPrediction.service.ts:26-63`). Predictions are computed per request; the tables `demand_predictions` and `demand_features` exist, but no code uses them. The weekly schedule caches results in memory for 30 s and clears the whole cache on any change (`modules/weekly-schedule/weeklySchedule.service.ts:38-61`).

---

## 7. Data architecture and ownership

### 7.1 Overview

- [F] 74 tables and 35 enums in a 1,924-line schema (`backend/prisma/schema.prisma`).
- [F] Two modelling styles. Most models are PascalCase with `@map` to snake_case tables. Others (`blog_*`, `team_*`, `booking_admin_actions`) were pulled from the database as snake_case models and carry row-level-security comments.
- [F] Three ID schemes: random UUIDs (20 tables); prefixed sequence ids built by the database, such as `'u' || lpad(nextval('seq_users'), …)`; and ids generated in code, such as `generateShortId("bk")` (`modules/bookings/booking.repository.ts:12-16`). Two prefixes are each used by two tables: `cc` (court categories, chat conversations) and `bs` (booking series, booking services).
- [F] Most statuses are enums, but money tables use `VARCHAR(20)`: `settlements.status`, `withdrawal_requests.status`, `booking_orders.status`, `partner_payouts`, commission event and transaction types, and `court_image_requests`. The schema defines `SettlementStatus` and `WithdrawalStatus` enums (`schema.prisma:289`, `:299`), but those columns do not use them.

### 7.2 Who writes which table

[F] 41 tables have exactly one module that writes them. The others:

| Table | Modules that write it | Proposed owner |
| --- | --- | --- |
| `bookings` | `admin`, `booking-overdue`, `bookings`, `cashier`, `checkout`, `partner`, `payments`, `recipient` | Booking |
| `users` | `admin`, `auth`, `partner`, `recipient`, `users` | Identity |
| `partner_profiles` | `admin`, `auth`, `commission`, `partner` | Identity; the commission rate moves to Finance |
| `booking_services` | `bookings`, `cashier`, `inventory` | Counter |
| `vouchers` | `admin`, `bookings`, `vouchers` | Promotions |
| `payments` | `bookings`, `payments`, `recipient` | Payments |
| `inventory_transactions` | `cashier`, `inventory`, `services` | Counter |
| `user_vouchers` | `booking-reminders`, `bookings`, `vouchers` | Promotions |
| `courts` | `admin`, `partner` | Catalog |
| `services`, `service_inventories` | `inventory`, `services` | Counter |
| `court_availability_blocks` | `partner`, `recipient` | Booking |
| `court_images` | `court-images`, `partner` | Catalog |
| `rental_items` | `cashier`, `inventory` | Counter |
| `booking_series`, `booking_orders` | `bookings`, `recipient` | Booking |
| `booking_vouchers` | `bookings`, `vouchers` | Promotions |
| `reviews`, `reports`, `report_messages`, `blog_posts`, `blog_comments`, `tournaments`, `notifications` | `admin` plus the owning module | the owning module |

[F] No code writes `blog_categories` or `system_holidays`; holidays are maintained in SQL. `modules/holidays/holiday.repository.ts` returns an empty list when the table is missing, which turns holiday prices off without any error.

[F] No code refers to `favorites`, `demand_predictions`, `demand_features`, `partner_payouts` or `blog_likes`. `court_amenities` and `court_base_prices` are read only through relation includes.

[F] The legacy `court_services` catalogue has no writer but is still read in 29 places, next to the per-court `services` table.

### 7.3 Integrity mechanisms

In the database [F]:

- Append-only triggers on `commission_transactions`, `audit_logs`, `report_messages` and `service_price_history`.
- Triggers that queue admin events in `admin_notification_outbox`, and `updated_at` triggers.
- Unique keys on the provider transaction id and on settlement per booking and collector; a CHECK constraint on commission event types (`database/41_cancellation_fee_commission.sql`).
- A hash chain over `audit_logs` with one head row (`audit_chain_head`). `blockchain_logs` rows are written as `PENDING` or `NOT_CONFIGURED` and never anchored anywhere.

In application code [F]: SERIALIZABLE transactions with overlap checks for online bookings; conditional updates for wallet balances (the `WHERE` clause requires enough balance); row locks on voucher redemption.

Missing from the database [F]: no constraint stops two bookings overlapping on the same court; money statuses are free text; the foreign key `booking_services.service_id` is dropped at every start (7.4).

### 7.4 Schema management

- [F] `database/` holds 100 SQL files: numbered files `00` to `42` (two of them share the number `14`), plus about 57 `migrate_`, `repair_` and `post_migrate_` files. `database/README.md` gives the order, and the order has conditions ("apply later migrations only when missing").
- [F] No migration ledger: nothing records which files have run against a given database. `backend/migrate_db.cjs` and `backend/run_migrate.cjs` run files ad hoc.
- [F] Schema changes at start-up: `backend/src/server.ts:18-35` calls `ensureTeamChatTables`, `ensureReviewTables`, `ensureBookingTables` and `ensureServiceTables`. `ensureBookingTables` alters `courts` (`modules/bookings/booking.repository.ts:21-35`). `runServiceTableInit` (`modules/services/service.repository.ts:58-190`) creates an extension, creates and alters tables, changes column types when they differ, installs triggers, and always runs `ALTER TABLE booking_services DROP CONSTRAINT IF EXISTS booking_services_service_id_fkey` (`:131`). It runs once per process, but 33 call sites in 5 repositories can trigger it, so the first request in a new process may pay for it.
- [F] `npm run prisma:pull` is part of the workflow, so the Prisma schema follows the database instead of driving it.
- [F] Repair scripts record past data incidents: `database/repair_partner_wallets_reconcile.sql` (wallet balances drifted) and `database/repair_moved_staff_bookings.sql` (a fix-up that ran when the staff list loaded and moved 42 bookings to another court, a write on a read path).

---

## 8. AS-IS architecture (C4)

### 8.1 System context

![Figure 1. System context](diagrams/c4/c4-1-context.svg)

*Figure 1. Who uses the system and which outside systems it depends on.*

[F] Four kinds of people use one system. It depends on payOS or SePay for QR payments, the VietQR image service, banks (customer transfers in, manual payouts out), Google sign-in, Gmail SMTP, Cloudinary and an LLM API.

### 8.2 Containers

![Figure 2. Containers, AS-IS](diagrams/c4/c4-2-container-as-is.svg)

*Figure 2. Today's deployable units. The API server is marked as a hotspot; dashed arrows are polling on a timer.*

[F] One API process does everything: HTTP, WebSocket, five jobs and schema changes at start-up. The web app calls it directly. The demand model service is optional, and the training scripts run by hand against the database.

### 8.3 Components of the API

![Figure 3. API components, AS-IS](diagrams/c4/c4-3-component-api-as-is.svg)

*Figure 3. The API grouped into the contexts of section 3.2. Red arrows join two contexts that import each other; labels give the number of imports.*

[F] Back office and Counter are the two largest groups, and both sit in import cycles. Notifications is imported directly by every context. Interval timers and start-up schema helpers are components of the same process.

### 8.4 Dynamic view: online booking with QR

![Figure 4. Online booking with QR prepayment](diagrams/c4/c4-4-dynamic-online-booking.svg)

*Figure 4. The flow of sections 6.1 and 6.2, numbered in order. Step 6 (the payment request to payOS) comes before step 7 (the database transaction).*

---

## 9. Patterns and anti-patterns

### 9.1 Patterns worth keeping

| Pattern | Where | Why it matters |
| --- | --- | --- |
| Validation at the edge | Zod schemas with `middlewares/validate.middleware.ts` on body, query and params | Bad input stops before business code |
| One error mapper | `middlewares/error.middleware.ts`: `AppError` classes; Prisma and PostgreSQL codes such as `P2034` and `40001` mapped to `409 TRANSACTION_CONFLICT` | Consistent errors for every client |
| SERIALIZABLE booking transaction with overlap check | `modules/bookings/booking.repository.ts:485-523`, `:661` | No double booking from concurrent online checkouts |
| Idempotent webhooks | `modules/payments/payment.repository.ts:114` plus a unique key | Provider retries cannot pay twice |
| Signed webhooks | payOS HMAC checked with `timingSafeEqual` (`qrPayment.provider.ts`) | Forged confirmations are rejected |
| Transactional outbox | database triggers into `admin_notification_outbox`; worker with `SKIP LOCKED` and backoff | Admin events are never lost and never sent before commit |
| Append-only tables by trigger | `commission_transactions`, `audit_logs`, `report_messages`, `service_price_history` | History cannot be rewritten, even by a bug |
| Hash-chained audit log | `modules/admin/admin.audit.ts` | Tampering with the log is detectable |
| Conditional balance updates | `modules/wallets/wallet.repository.ts:28-56`, `:77-88` | Balances never go below zero; commission the balance cannot cover is recorded as `commission_debt` |
| Refresh-token rotation | `modules/auth/auth.service.ts:283-293`, tokens stored hashed | A stolen refresh token works once |
| Account status checked per request | `middlewares/auth.middleware.ts:33`; cached 30 s (`modules/auth/accountStatus.ts:5`, `:45-48`) | A locked account or revoked session is refused within 30 s, even with an unexpired token |
| Production guard | `config/productionEnv.ts` | Refuses production with localhost URLs, missing bank settings or the fake payout provider |
| One pricing function | `shared/utils/courtPricing.ts` | Quote, counter and chatbot get the same price |
| One check-in rule, one "balance due" rule | `modules/recipient/recipient.counter.ts:140`, `modules/checkout/checkout.balance.ts` | Counter and staff screens behave the same |
| Human confirmation for AI actions | chatbot `propose_booking`, then confirmation through the normal checkout | The model cannot book or charge on its own |
| Optional ML with fallback | `modules/demand-prediction/demandPrediction.service.ts:26-63` | A model outage never breaks the page |

### 9.2 Anti-patterns

| Anti-pattern | Evidence | Consequence |
| --- | --- | --- |
| Role-shaped god modules | `admin.service.ts` 1,720 lines; `admin.repository.ts` 2,004; `admin`, `partner` and `recipient` hold 44% of handlers | Every feature touches them; merge conflicts; rules duplicated per role |
| Shared table with many writers | `bookings` written by 8 modules | Status changes and their side effects are re-implemented in each module |
| Import cycles | 11 module pairs (5.2) | Modules cannot be changed or tested alone |
| Business rules in repositories | repositories calling `settlement.service.ts` (5.4) | Money moves as a hidden side effect of data access |
| Schema changes at runtime | `server.ts:18-35`, `service.repository.ts:58-190`, `:131` | Production schema depends on which code ran; a foreign key is dropped on each start |
| Quiet fallback on schema drift | `holiday.repository.ts` returns `[]` when its table is missing | Holiday prices switch off with no error |
| Writes on read paths | `database/repair_moved_staff_bookings.sql` (42 bookings moved by loading a list); `payment.expiry.ts` (allowed exception) | Reading data can change it |
| External call before the transaction | `booking.service.ts:423` before `:433` | Orphan payment links when the transaction fails |
| Time as identity | `Date.now()` order codes; timestamp booking codes | Collisions under concurrency |
| State in process memory | rate limits (`app.ts:84-86`, `:119-127`), account cache, schedule cache, Socket.IO rooms, timers | Cannot run two instances |
| Strings for money statuses | `VARCHAR(20)` statuses (7.1) | Typos and unknown states reach the database |
| Silent field stripping | `middlewares/validate.middleware.ts:34-48` replaces the body with the parsed output | Fields the schema omits vanish without an error |
| Ad-hoc logging | 175 `console.*` calls against 2 `logger.*` calls | No request ids, levels or structured search |
| Dead or placeholder code | `statistics`, six `pricing` placeholders, unused tables, legacy `court_services` | Readers cannot tell live code from dead |

---

## 10. Technical debt register

Effort: S = up to 2 days, M = up to 2 weeks, L = more. Priority: P0 = now, P1 = next, P2 = planned, P3 = when convenient.

| ID | Item | Evidence | Impact | Effort | Priority |
| --- | --- | --- | --- | --- | --- |
| TD-01 | Both token types fall back to one secret (`JWT_SECRET`), and `verifyAccessToken` does not check `tokenType`, so a refresh token is accepted as an access token, even after logout revokes it. The production guard does not require separate secrets | `modules/auth/auth.security.ts:9-10`, `:46-48`; `config/productionEnv.ts` | Medium | S | P0 |
| TD-02 | Chatbot rate limit counts per IP, not per user | `backend/src/app.ts:119-127` | Medium | S | P0 |
| TD-03 | SePay webhook token compared with `===` | `modules/payments/providers/qrPayment.provider.ts` | Medium | S | P0 |
| TD-04 | Model service has no authentication | `ml/serve.py:103-115` | Medium if reachable | S | P1 |
| TD-05 | Payment lookup by order-id prefix | `modules/payments/payment.repository.ts:103` | Medium | S | P1 |
| TD-06 | Secrets once committed to git; default admin password `123456` in seed data | `docs/DEPLOYMENT.md:8-17` | High | S, owner action | P0 |
| TD-07 | Access and refresh tokens in `localStorage`; access token valid 7 days | `frontend/src/lib/axios.ts`; `config/env.ts:14-16` | High | M | P1 |
| TD-08 | No migration ledger; 100 SQL files applied by hand | `database/`, `database/README.md` | High | M | P1 |
| TD-09 | Schema changes at runtime, including a dropped foreign key | `backend/src/server.ts:18-35`; `modules/services/service.repository.ts:131` | High | M | P1 |
| TD-10 | `bookings` written by 8 modules | section 7.2 | High | L | P1 |
| TD-11 | Settlement finished from 10 call sites | section 6.4 | High | M | P1 |
| TD-12 | Payment poller: no fetch timeout, no overlap guard, loads every pending payment | `modules/payments/payment.poller.ts:162-196` | Medium | S | P1 |
| TD-13 | Database in another region from users and, by default, from the API | `docs/DEPLOYMENT.md:27-28` | High (latency) | M | P1 |
| TD-14 | Logging through `console` | 175 calls, scan | Medium | S | P1 |
| TD-15 | No CI; build output tracked in git (`backend/dist/`, `backend/node_modules/.prisma/`, `frontend/dist/index.html`, `frontend/tsconfig.tsbuildinfo`, `frontend/vite.config.js` and `.d.ts`) | `git ls-files`; no `.github/` folder | Medium | S | P1 |
| TD-16 | Wallet balances updated in place, once rebuilt by a repair script | `modules/wallets/wallet.repository.ts`; `database/repair_partner_wallets_reconcile.sql` | High | M | P2 |
| TD-17 | No database constraint against overlapping bookings | schema | Medium | M | P2 |
| TD-18 | Money statuses as `VARCHAR` | section 7.1 | Medium | S | P2 |
| TD-19 | State in process memory blocks a second instance | section 11 | High when scaling | M | P2 |
| TD-20 | Payment link created before the transaction; `Date.now()` order codes | `modules/bookings/booking.service.ts:420-433` | Low to medium | S | P2 |
| TD-21 | Swagger covers 18 of 385 handlers; frontend types written by hand (`frontend/src/types/api.ts`, 1,480 lines) | `config/swagger.ts` | Medium | M | P2 |
| TD-22 | Unknown request fields dropped silently | `middlewares/validate.middleware.ts:34-48` | Medium | S | P2 |
| TD-23 | No frontend tests | `frontend/package.json` has no test script | Medium | M | P2 |
| TD-24 | One global lock for the audit chain | `modules/admin/admin.audit.ts:37-39` | Medium at scale | M | P3 |
| TD-25 | Three ID schemes, two shared prefixes | section 7.1 | Low | M | P3 |
| TD-26 | Legacy `court_services`, unused tables, placeholder modules | sections 3.2 and 7.2 | Low | S | P3 |
| TD-27 | 37 one-off scripts (8 at the backend root, 15 in `backend/scripts`, 14 in `backend/src/scripts`) | repository tree | Low | S | P3 |
| TD-28 | Whole weekly-schedule cache cleared on any change | `modules/weekly-schedule/weeklySchedule.service.ts:61` | Low | S | P3 |
| TD-29 | `docs/ARCHITECTURE.md` (30 lines) no longer matches the code | `docs/ARCHITECTURE.md` | Low | S | P3 |
| TD-30 | A LAN address hard-coded in the start-up log | `backend/src/server.ts:19` | Low | S | P3 |

---

## 11. Scalability and performance bottlenecks

| Bottleneck | Evidence | What happens under load | Remedy |
| --- | --- | --- | --- |
| Database far from users and API | [F] Sydney; about 0.6 s per query from Vietnam (`docs/DEPLOYMENT.md:27-28`); transactions allow a 10 s wait and 20 s run (`booking.repository.ts:661`) | [A] Every query pays the round trip. Long SERIALIZABLE transactions widen the window for conflicts | [R] Put API and database in one region (D7) |
| Connection pool fixed at 30 per process | [F] `config/db.ts:7-12` | [A] Several API instances plus a worker could exceed the Supabase pooler limit | [R] Size per process; use the transaction pooler |
| SERIALIZABLE conflicts without retry | [F] 409 returned to the client | [A] Popular slots at peak see failed checkouts | [R] Database exclusion constraint and READ COMMITTED (D6); retry once on the server |
| Payment poller | [F] Loads every pending payment; one HTTP call each, in sequence, no timeout, runs can overlap (`payment.poller.ts:162-196`) | [A] One slow provider call delays all others; overlapping runs repeat the work | [R] Worker job with a lease, batch size, 5 s timeout, backoff per payment |
| SePay polling | [F] Reads the last 20 transactions once per pending payment (`payment.poller.ts:119`) | [A] N pending payments cause N identical calls | [R] One call per cycle, matched in memory |
| Global audit lock | [F] `select … from audit_chain_head where id = 1 for update` (`admin.audit.ts:37-39`) | [A] All audited writes, money writes included, queue behind one row | [R] Chain per partition or day, or append first and seal in a job |
| Broadcast to every socket | [F] `courtAvailability.ts:17-18`; `booking.service.ts:54` | [A] Each change costs one message per connected client | [R] Court rooms; clients join the courts they view |
| In-memory caches and limits | [F] `app.ts:84-86`, `:119-127`; `accountStatus.ts:3-5`; `weeklySchedule.service.ts:38-61` | [A] With two instances: limits double, caches disagree | [R] Postgres or Redis for shared counters; events for invalidation |
| Long chatbot requests | [F] up to 45 s and 6 LLM rounds per request | [A] Connections and memory held; LLM cost grows with traffic | [R] Per-user limit; stream the answer; cap tokens per user per day |
| Exports in the request | [F] `admin.commissionExport.ts`, `admin.reviewStatsExport.ts`, `business-report` | [A] Large Excel or PDF files block the event loop | [R] Export job, file in storage, notify with a link |
| Demand prediction per request | [F] `demandPrediction.service.ts:26-63` | [A] Up to 2 s extra per page; repeated work | [R] Worker fills `demand_predictions` (D10) |
| Schema changes at start | [F] `service.repository.ts:58-190` | [A] `ALTER TABLE` locks hot tables while traffic arrives | [R] Migrations at deploy time only |

---

## 12. Architectural problems

Each problem lists what was observed, the root cause, the consequence and the TO-BE element that answers it.

**P1. No single owner of the booking lifecycle.**
Observed [F]: 8 modules write `bookings` (7.2); settlement is finished from 10 call sites in 7 modules (6.4); repositories call the settlement service (5.4).
Root cause: each role screen got its own copy of "change this booking", including its side effects.
Consequence: a rule change such as "no completion while money is owed" has to be found and repeated in each place. The project notes show this happened: the balance-due rule was added to staff and owner paths separately, and a bulk fix-up moved 42 bookings.
Answer: the Booking context is the only writer of booking state; finishing raises `BookingCompleted`, and Finance reacts (13.4, D4).

**P2. Role-shaped modules carry every context's rules.**
Observed [F]: `admin`, `partner` and `recipient` hold 29% of the code and 44% of the handlers, `partner` imports 18 modules, and 11 module pairs import each other.
Root cause: the code was organised around screens, so cross-context logic gathered where the screens are.
Consequence: large files, merge conflicts, rules duplicated per role, no module that can be tested alone.
Answer: role surfaces become thin routers over context services (13.4, D1).

**P3. A stateful single process.**
Observed [F]: five timers, in-memory rate limits and caches, a Socket.IO server without an adapter; the deployment notes require one always-on instance (`docs/DEPLOYMENT.md:25-26`).
Root cause: jobs and shared state were placed where it was easiest: in the web process.
Consequence: no horizontal scaling, no zero-downtime deploy, and a crash stops jobs along with the API.
Answer: stateless API replicas plus one worker; shared state in Postgres, and Redis only for Socket.IO when there are two or more API instances (13.3, D3).

**P4. Schema managed by hand.**
Observed [F]: 100 SQL files without a ledger, runtime schema changes, the Prisma schema pulled from the database, repair scripts (7.4).
Root cause: no single source of truth for the schema.
Consequence: environments drift apart without anyone knowing; a fresh database cannot be rebuilt with confidence; a foreign key disappears on every start.
Answer: versioned migrations with a ledger, a baseline taken from the live schema, no DDL at runtime (13.7, D9).

**P5. Money and slot rules partly outside the database.**
Observed [F]: wallet balances updated in place and rebuilt once by script; no overlap constraint; money statuses as `VARCHAR`; three ID schemes (7.1, 7.3).
Root cause: invariants were enforced in whichever code path needed them.
Consequence: one forgotten path can corrupt money or double-book, and the error is found only at reconciliation.
Answer: append-only wallet ledger with balances derived from it; exclusion constraint; enums or CHECK constraints (D5, D6).

**P6. Latency and polling costs.**
Observed [F]: cross-region database, long SERIALIZABLE transactions, a poller with work proportional to pending payments, broadcasts to all sockets (section 11).
Root cause: deployment placement and jobs designed for a small demo load.
Consequence: [A] slow pages and failed checkouts as traffic grows.
Answer: same region, worker jobs with leases and timeouts, court rooms for realtime (13.6, 13.8, D7).

**P7. Security gaps.**
Observed [F]: TD-01 to TD-07.
Root cause: secure defaults were not enforced by configuration checks.
Consequence: a stolen access token works for up to 7 days unless the account's sessions are revoked, and with the default shared secret a refresh token keeps working as an access token after logout revokes it.
Answer: short access tokens in memory, refresh token in an httpOnly cookie, token type checked, separate secrets required in production (13.9, D8).

**P8. Thin delivery and operations tooling.**
Observed [F]: `console` logging, no CI, tracked build output, 18 of 385 handlers documented, no frontend tests.
Root cause: a fast-moving thesis project without a pipeline.
Consequence: regressions found by hand, problems in production hard to trace.
Answer: CI with type-check, tests and build; structured logs with request ids; OpenAPI generated from the Zod schemas (13.11).

---

## 13. TO-BE architecture

### 13.1 Goals and constraints

Goals [R]:

1. Money and slots stay correct whichever screen or job changes them.
2. Two or more API instances can run, and jobs run exactly once.
3. Schema changes are repeatable and reviewable.
4. A change in one context touches only that context.
5. A security baseline that configuration enforces.

Constraints [A]: a small team (git shows two contributors), a student budget, and the current stack (TypeScript, Express, Prisma, Supabase PostgreSQL, React) stays. Change happens step by step inside the running system; nothing is rewritten.

### 13.2 Principles

1. [R] **Modules by business context.** One deployable codebase; each context exposes one public interface (`index.ts`: commands, queries, events). Other contexts may import only that file, and a dependency rule in CI enforces it.
2. [R] **One writer per table.** Each table has exactly one owning context (4.2). Others ask through commands or read through queries.
3. [R] **Money inside the transaction, side effects after it.** Handlers that move money run in the same database transaction as the business change. Notifications, realtime pushes, e-mail and audit anchoring go through the outbox after commit.
4. [R] **Stateless API, one worker.** No timers, caches or counters that matter in API memory.
5. [R] **Invariants in the database.** Overlap, status values, foreign keys and append-only ledgers are database constraints, not only code.
6. [R] **Schema as code.** Versioned migrations with a ledger; no DDL at runtime.
7. [R] **Contract first.** OpenAPI generated from the Zod schemas; the web client generated from it.
8. [R] **Observable by default.** Structured logs with a request id; metrics for jobs, payments and transactions.

### 13.3 Containers

![Figure 5. Containers, TO-BE](diagrams/c4/c4-5-container-to-be.svg)

*Figure 5. Target containers. Dashed arrows are asynchronous and happen after commit.*

- [R] **API service, 1 to N replicas.** Stateless HTTP and WebSocket. Writes business data plus outbox rows in one transaction.
- [R] **Worker service, one active.** Runs every job: payment reconciliation, hold expiry, overdue bookings, reminders, outbox delivery, exports, demand predictions. A second worker may stand by; leases (`SKIP LOCKED`) make running two harmless.
- [R] **Outbox and job tables in PostgreSQL.** Extend the existing `admin_notification_outbox` into a general outbox, or adopt pg-boss. No new infrastructure.
- [R] **PostgreSQL** in the same region as the API, with migrations recorded in a ledger and the constraints of 13.7.
- [R] **Redis, later.** Only when there are two or more API instances: the Socket.IO adapter and shared rate-limit counters.
- [R] **Demand model service, private.** Reachable only from the worker, with a shared token.
- [R] **Web app**: access token in memory, refresh token in an httpOnly cookie, API client generated from OpenAPI.

### 13.4 Components and context interfaces

![Figure 6. API components, TO-BE](diagrams/c4/c4-6-component-to-be.svg)

*Figure 6. Target components. Green dashed arrows are domain events.*

| Context | Public commands (examples) | Publishes | Listens to |
| --- | --- | --- | --- |
| Booking | `quote`, `place`, `cancel`, `checkIn`, `complete`, `markNoShow`, `blockSlots` | `BookingPlaced`, `BookingConfirmed`, `BookingCancelled`, `BookingCheckedIn`, `BookingCompleted`, `BookingNoShow` | `PaymentSucceeded`, `PaymentExpired`, `BillPaid` |
| Payments | `createQrPayment`, `applyProviderEvent`, `expire` | `PaymentSucceeded`, `PaymentFailed`, `PaymentExpired`, `LateMoneyReceived` | none |
| Finance | `recordRefund`, `requestWithdrawal`, `approveWithdrawal` | `WithdrawalPaid`, `CommissionCharged` | `PaymentSucceeded`, `BookingCompleted`, `BookingCancelled`, `BookingNoShow`, `LateMoneyReceived` |
| Counter and POS | `addService`, `takePayment`, `closeBill` | `BillPaid`, `StockLow` | `BookingCancelled` (return stock) |
| Pricing | `priceHours` (pure) | none | `CourtHoursChanged` |
| Promotions | `reserve`, `redeem`, `release` | none | `BookingCancelled`, `PaymentExpired` |
| Catalog | `submitCourt`, `approveCourt`, `suspendCourt` | `CourtApproved`, `CourtSuspended`, `CourtHoursChanged` | none |
| Identity | `register`, `login`, `refresh`, `lockAccount` | `AccountLocked` | none |
| Engagement | `review`, `report`, `moderate` | `ReviewPosted`, `ReportClosed` | `BookingCompleted` (allows a review) |
| Assistant | `chat`, `confirmProposal` (calls Booking `place`) | none | none |
| Notifications | none (consumer only) | none | all events above that a person should hear about |
| Reporting | queries only, over read models or views | none | none |

[R] **Role surfaces.** `admin`, `partner` and `recipient` keep their URLs, so the clients do not change. Their routers call context commands and queries, check role and ownership, and shape responses. They hold no business rules and write no tables.

### 13.5 Event delivery

| Event | Consumers in the same transaction | Consumers after commit (outbox) |
| --- | --- | --- |
| `PaymentSucceeded` | Booking confirms; Finance creates the platform-collected settlement | Notifications, realtime |
| `PaymentExpired`, `PaymentFailed` | Booking releases the hold; Promotions releases the voucher; Counter returns stock | realtime |
| `LateMoneyReceived` | Finance records the refund owed | admin and customer notices |
| `BookingCompleted` | Finance: commission, settle, charge partner-collected money | Notifications; Engagement enables the review |
| `BookingCancelled` | Finance: refund owed or cancellation fee; Promotions; Counter | Notifications, realtime |
| `BookingNoShow` | Finance: adjustment | Notifications |
| `BillPaid` | Booking may complete | none |
| `StockLow`, `WithdrawalPaid`, `CourtSuspended`, `AccountLocked` | none | Notifications, realtime, socket disconnect |

[R] In-transaction handlers must be small and idempotent. Outbox consumers must tolerate duplicates: the outbox delivers at least once.

### 13.6 Jobs

| Job | Today | TO-BE |
| --- | --- | --- |
| Payment reconciliation | API process, 25 s, every pending payment, no timeout | Worker job with a lease; only unexpired payments; batch limit; 5 s timeout; backoff per payment; one SePay call per cycle |
| Hold expiry | API process, 60 s, plus the read-path exception | Worker job; availability queries also ignore holds past `expires_at`, so a late sweep is harmless |
| Overdue bookings | API process, 15 min, in-process flag | Worker job, same rules; calls Booking `complete` and `markNoShow` |
| Repeat-customer reminders | API process, 6 h, off by default | Worker cron |
| Outbox delivery | API process, 3 s | Worker, same `SKIP LOCKED` design |
| Demand predictions | per request | Worker, nightly and on demand, writing `demand_predictions` |
| Exports | inside the request | Worker builds the file, stores it, notifies with a link |

### 13.7 Data

- [R] **Migrations.** A SQL-first runner with a ledger table, such as dbmate or node-pg-migrate. Baseline: a dump of today's live schema. After that, every change is a new numbered file reviewed in a pull request. CI runs `prisma db pull` against a fresh database built from migrations and fails on any diff with `schema.prisma`.
- [R] **No runtime DDL.** Move `ensure*Tables` content into migrations; restore the `booking_services.service_id` foreign key after checking for, and fixing, rows that point at missing services.
- [R] **Overlap constraint.** With `btree_gist`: `EXCLUDE USING gist (court_surface_id WITH =, tstzrange(start_at, end_at) WITH &&) WHERE (status IN (…blocking…))`, on the table that stores booked time (`bookings` or `booking_slots`). [A] Existing rows may overlap; find and fix them first.
- [R] **Status types.** Convert `VARCHAR` statuses to enums or CHECK constraints; use the existing `SettlementStatus` and `WithdrawalStatus` enums.
- [R] **Wallet ledger.** An append-only `wallet_entries` table (pending credit, settle, hold, release, commission charge, payout). Balances are the sum of entries, or a balance row updated in the same transaction and checked nightly against the sum; a mismatch raises an alert instead of being repaired silently.
- [R] **IDs.** New tables use UUIDs, or one prefixed scheme with unique prefixes. Order codes come from a database sequence, not the clock.
- [R] **Clean-up.** Retire `court_services`, remove unused tables after their owner confirms, and delete placeholder modules.

### 13.8 Realtime

- [R] Clients join rooms for the courts they view; availability and stock changes go to that court's room only.
- [R] One list of allowed origins, shared by HTTP and sockets.
- [R] With two or more API instances, the Socket.IO Redis adapter; account locks arrive as `AccountLocked` events and disconnect sockets on every instance.

### 13.9 Security

- [R] `verifyAccessToken` rejects tokens whose `tokenType` is `refresh`; `config/productionEnv.ts` requires distinct `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- [R] Access tokens live 15 minutes, in memory in the web app. The refresh token sits in an httpOnly, Secure, SameSite cookie scoped to the refresh path, with an origin check.
- [R] Mount the chatbot limiter after authentication; add a daily token budget per user.
- [R] Constant-time comparison for the SePay token; exact order-id match for payments.
- [R] Rotate every secret that was ever committed and change the seeded admin password (owner action, needs approval).
- [R] Model service: private network plus a shared token.

### 13.10 Deployment

![Figure 7. Deployment, TO-BE](diagrams/c4/c4-7-deployment-to-be.svg)

*Figure 7. Target deployment: one region for API, worker and database; static web app on a CDN.*

[R] API (two or more instances behind a load balancer, with `/health` checks), worker (one instance, same image) and database in one cloud region. Singapore is drawn as an example; [A] it is likely the closest common region to Vietnam, and the choice should be confirmed by measuring. The web app stays on static hosting. Redis comes only with the second API instance. CI/CD builds one container image for API and worker.

### 13.11 Delivery and observability

- [R] CI on every pull request: backend type-check and tests against a disposable PostgreSQL, frontend build, migration check (13.7), dependency rule (13.2).
- [R] Stop tracking build output (`dist/`, generated Prisma client, `*.tsbuildinfo`).
- [R] A structured logger (pino) with a request id that is also passed to jobs and outbox rows. Metrics: request latency, transaction conflicts, poller lag, outbox age, job failures.
- [R] OpenAPI generated from the Zod schemas; a typed web client replaces `frontend/src/types/api.ts`.
- [R] Frontend tests for the money screens first: checkout, counter bill, wallet.

### 13.12 Problem-to-solution map

| Problem | TO-BE answer | Sections |
| --- | --- | --- |
| P1 lifecycle ownership | Booking is the single writer; events drive Finance | 13.4, 13.5, D4 |
| P2 role modules | Role surfaces become thin routers | 13.4, D1 |
| P3 stateful process | API replicas plus one worker; shared state in Postgres, later Redis | 13.3, 13.6, D3 |
| P4 schema by hand | Migration ledger, baseline, no runtime DDL | 13.7, D9 |
| P5 invariants in code | Exclusion constraint, enums, wallet ledger | 13.7, D5, D6 |
| P6 latency | Same region, leased jobs, court rooms | 13.6, 13.8, 13.10, D7 |
| P7 security | Token type, cookie refresh, limits, secrets | 13.9, D8 |
| P8 tooling | CI, structured logs, OpenAPI clients | 13.11 |

---

## 14. Design decisions and trade-offs

**D1. Modular monolith, not microservices.**
Decision: one deployable codebase and one database, with context boundaries enforced by a public `index.ts` per context and a dependency rule in CI (for example dependency-cruiser).
Alternatives: microservices; keeping today's structure.
Why: the money flows need atomic transactions across payment, booking and settlement (today `applyWebhook` does all three in one transaction). Splitting them would need sagas and reconciliation, and the team is two people. Keeping today's structure leaves P1 and P2 in place.
Cost: contexts cannot scale or deploy separately.
Revisit when: one context needs a different scaling or availability profile (the chatbot is the likeliest), or a separate team takes it over.

**D2. Money moves in the transaction; side effects go through the outbox.**
Alternatives: everything through the outbox (money becomes eventually consistent and needs reconciliation); everything synchronous (today's coupling).
Why: a paid booking must never exist without its settlement, and a notification must never go out for a transaction that rolled back.
Cost: in-transaction handlers lengthen the transaction, so they must stay small and idempotent; outbox consumers must accept duplicates.

**D3. PostgreSQL first for jobs and events; Redis later.**
Alternatives: Redis with BullMQ now; a hosted message broker.
Why: the outbox with `SKIP LOCKED` already works in this codebase; no new infrastructure to run or pay for.
Cost: [A] polling load on the database; acceptable at current scale. Redis arrives with the second API instance, for the Socket.IO adapter and shared counters.
Revisit when: job volume or latency needs exceed what polling gives.

**D4. One writer per aggregate, starting with Booking.**
Alternatives: keep shared writes and add review discipline.
Why: the eight writers of `bookings` are the root of P1; one command per lifecycle change is the only way a rule is written once.
Cost: refactoring eight modules; one more call layer.
How: strangler. First add `bookingLifecycle.complete()` and friends inside `bookings`, then move callers one at a time, then block direct writes with the dependency rule.

**D5. Wallet as an append-only ledger.**
Alternatives: mutable balances plus a repair script (today).
Why: a ledger makes every balance explainable and makes drift detectable at the moment it happens.
Cost: more rows; balance reads need a sum or a checked balance row.

**D6. Exclusion constraint for overlapping bookings.**
Alternatives: SERIALIZABLE only (today).
Why: the database then enforces the rule for every writer, including future ones, and checkout can run at READ COMMITTED with fewer conflicts.
Cost: existing overlaps must be cleaned first; partial constraints depend on the list of blocking statuses; multi-slot bookings need the constraint on the slot table.

**D7. Compute and database in one region.**
Alternatives: move the API next to the Sydney database (fixes API-to-database latency but keeps users far away); move the database to Singapore (fixes both).
Why: both client-to-API and API-to-database round trips shrink.
Cost: a database migration with planned downtime. [A] The latency gain should be measured before committing.

**D8. Short access token in memory, refresh token in an httpOnly cookie.**
Alternatives: tokens in `localStorage` (today).
Why: a script injected into the page can no longer read a long-lived token.
Cost: cookies need CSRF protection on the refresh endpoint (SameSite plus an origin check) and CORS with credentials.

**D9. SQL-first migrations with a ledger.**
Alternatives: Prisma Migrate; keep hand-applied files.
Why: the schema relies on triggers, sequences and raw SQL, which SQL-first tools handle directly; the team already writes SQL. Prisma stays the query client, and its schema is checked against the migrations in CI.
Cost: a one-time baseline from the live schema, and a cut-over rule that no file runs outside the tool.

**D10. Precomputed demand predictions.**
Alternatives: score on every request (today).
Why: pages get faster and the model service can stay private; the `demand_predictions` table already exists.
Cost: [A] predictions may be hours old, which suits planning views.

---

## 15. Migration roadmap

Each phase ships on its own and leaves the system working. Durations are [A] estimates for two people part-time.

| Phase | Goal | Main steps | Exit criteria |
| --- | --- | --- | --- |
| 0. Safety (about 1 week) | Close the cheap risks | TD-01 to TD-06; timeouts and overlap guards in the poller and sweep; stop tracking build output; CI with type-check, tests on a disposable database, frontend build; pino logger | CI green on every PR; leaked secrets rotated; poller runs bounded by a timeout |
| 1. Schema (2 to 4 weeks) | One source of truth for the schema | Baseline the live schema; adopt a migration runner; move `ensure*Tables` into migrations; restore the foreign key; status enums; clean unused tables after the owner confirms | A database built from migrations matches production (empty diff); start-up runs no DDL |
| 2. Ownership (4 to 6 weeks) | Booking and money have one owner each | Booking lifecycle commands; route the 8 writers through them; settlement only through `BookingCompleted` and `BookingCancelled` handlers; wallet ledger; dependency rule in CI with a shrinking allowlist; move helpers that cause cycles | One writing module for `bookings`, `payments` and wallets; no import cycles among core contexts |
| 3. Runtime (2 to 4 weeks) | Scale out safely | `worker.ts` entry point; all jobs moved there with leases; shared rate limits; court rooms; move to one region; two API instances behind health checks | Restart or scale the API with no duplicated jobs; query latency measured before and after |
| 4. Contracts (ongoing) | Faster, safer change | OpenAPI from Zod; a generated web client; exports and predictions as jobs; reporting read models; frontend tests for money screens | `frontend/src/types/api.ts` removed; Swagger covers every handler |

Rules while migrating [R]: no new code writes another context's tables; each moved write path gets a test first; data changes against the real database need the owner's approval (per `CLAUDE.md`).

---

## 16. Assumptions and open questions

| ID | Assumption | Why it matters | How to check |
| --- | --- | --- | --- |
| A1 | Production traffic is small today | Decides how urgent P3 and P6 are | Request logs or hosting metrics |
| A2 | The live database matches `schema.prisma` | The migration baseline must start from the truth | Dump the live schema and diff it |
| A3 | The Sydney region and the 0.6 s figure are still current | Decides D7 | Measure from the planned hosting region |
| A4 | Existing data contains no overlapping active bookings | Required before the exclusion constraint | Query overlapping pairs per court surface |
| A5 | Tests not run could reach the shared database | Why the suite was not run here | Point `DATABASE_URL` at a disposable database |
| A6 | Manual payouts and refunds remain acceptable | Decides whether a payout or refund API is needed | Owner decision |

Open questions for the owner:

1. Where will production run, and which region?
2. Should `blockchain_logs` anchoring be built, or the table retired?
3. Can the legacy `court_services` catalogue and the unused tables be dropped?
4. Is there budget for Redis once two API instances are needed?

---

## Appendix A. Evidence and metrics

| Metric | Value | How measured |
| --- | --- | --- |
| Backend module folders | 42 | `backend/src/modules/*` |
| Mounted routers | 45 | `app.use("/api…", router)` in `backend/src/app.ts`, excluding docs and limiters |
| Route handlers | 385 | `router.get/post/put/patch/delete(` in `*.routes.ts` |
| Backend module code, non-test | 33,732 lines | line count of `modules/**/*.ts` without `*.test.ts` |
| Backend test files | 101 (66 mock the database) | `*.test.ts`; `mock.module` or fake Prisma |
| Frontend code | about 52,000 lines; 123 routes, 80 lazy | `frontend/src`; route definitions |
| Tables / enums / schema lines | 74 / 35 / 1,924 | `backend/prisma/schema.prisma` |
| SQL files in `database/` | 100 | directory listing |
| Raw SQL calls | 310 in modules and `shared/`, 71 in scripts; 106 `Unsafe` | `$queryRaw`, `$executeRaw` and `Unsafe` variants |
| Files importing the Prisma client | 35 repositories, 14 services, 1 controller, 3 type files, 8 module helpers | import scan |
| Import cycles between modules | 11 | module import graph |
| Imports into Notifications | 57 | context import graph |
| Tables with one writing module | 41 | Prisma write calls and raw `INSERT`/`UPDATE`/`DELETE` |
| `console.*` / `logger.*` calls | 175 / 2 | text scan of `backend/src` |
| Paths documented in Swagger | 18 | `config/swagger.ts` output |
| Git history | 87 commits, 8 June to 6 December 2026, 2 authors | `git log` |
| Backend type-check | passes | `npx tsc --noEmit` |

The scan scripts are not part of the repository. They parse TypeScript imports with regular expressions, map each `modules/<folder>` to the context groups of section 3.2, and attribute Prisma model calls and raw SQL table names to the module that contains them. Import counts count one per importing file and imported file.

## Appendix B. Diagram files

| Figure | Source | Rendered |
| --- | --- | --- |
| 1. System context | `docs/diagrams/c4/c4-1-context.puml` | `.svg`, `.png` |
| 2. Containers, AS-IS | `docs/diagrams/c4/c4-2-container-as-is.puml` | `.svg`, `.png` |
| 3. API components, AS-IS | `docs/diagrams/c4/c4-3-component-api-as-is.puml` | `.svg`, `.png` |
| 4. Online booking, dynamic | `docs/diagrams/c4/c4-4-dynamic-online-booking.puml` | `.svg`, `.png` |
| 5. Containers, TO-BE | `docs/diagrams/c4/c4-5-container-to-be.puml` | `.svg`, `.png` |
| 6. Components, TO-BE | `docs/diagrams/c4/c4-6-component-to-be.puml` | `.svg`, `.png` |
| 7. Deployment, TO-BE | `docs/diagrams/c4/c4-7-deployment-to-be.puml` | `.svg`, `.png` |

To re-render after an edit, from `docs/diagrams/c4/` (the sources include C4-PlantUML from its standard library):

```bash
java -Djava.awt.headless=true -jar plantuml.jar -charset UTF-8 -tsvg *.puml
java -Djava.awt.headless=true -jar plantuml.jar -charset UTF-8 -tpng *.puml
```
