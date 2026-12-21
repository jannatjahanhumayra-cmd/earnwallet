# Earn Wallet v3 — Build Status

## Included in this package

- Existing Worker HTML/JS feature code retained; Worker CSS replaced with a new responsive visual system.
- Separate Publisher Mini App at `/publisher` with its own HTML/CSS/JS and Telegram initData authentication using a separate Publisher Bot token.
- Separate Worker Bot and Publisher Bot webhook setup.
- Shared Firestore marketplace: Publisher-created tasks are listed by the existing Worker task API.
- Publisher wallet and transaction ledger.
- Publisher task budget reservation, worker slots, submission review, worker reward credit, platform-profit ledger, cancellation and unreserved-slot refunds.
- Admin Panel section for publisher accounts, block/unblock, publisher campaigns, campaign cancellation/refunds, deposit requests and task economics.
- Admin controls for deposit min/max/fee, task min/max reward/budget, fixed/percentage platform profit and category overrides.
- Worker withdrawal methods constrained to PayPal and USDT; payout remains manually reviewed by Admin.
- Manual publisher deposits: admin-managed payment methods and addresses, transaction-ID submission, duplicate-TXID protection, admin approve/reject with Telegram notification.
- Language switcher (English, Bengali, Arabic, Persian, Urdu, Hindi) in the Worker and Publisher apps; Admin Panel stays English.
- Professional redesign of Worker (fintech), Publisher (business dashboard) and Admin Panel themes.
- Security: rate limiting, security headers, timing-safe admin login, 2 MB body limit, admin Audit Log.
- Firestore security rules deny direct client access; backend uses Firebase Admin SDK.

## Not automatically configured

- Publisher Bot token and username must be created by the owner in BotFather and entered in Render.
- Admin credentials, Firebase service account and `ADMIN_SESSION_SECRET` must be provided by the owner in Render.

## Verification performed for this package

- `node --check server.js`
- `node --check backend/public/app.js`
- `node --check backend/public/publisher.js`
- `node --check backend/public/effects.js`
- Inline Admin Panel JavaScript syntax check via `scripts/check-admin.js`
- `npm test` script is included for repeatable source syntax checks

Syntax checks do not replace live Telegram, Firestore or Render end-to-end tests. Test one real manual deposit (submit, approve, balance credit) before going live.

## Database note

The supplied source uses Cloud Firestore. This release retains Firestore and existing collections rather than changing to Realtime Database and risking legacy data.
