# Render Setup — Earn Wallet v3

## Render Service

- Root Directory: `earnwallet-main` (repository layout অনুযায়ী)
- Build Command: `npm install`
- Start Command: `npm start`
- Runtime: Node.js 20+

## URL mapping

- Worker: `/`
- Publisher: `/publisher`
- Admin: `/admin`
- Health: `/api/health`
- Binance Pay webhook: `/api/payments/binance/webhook`

## Required Render Environment

Existing values অযথা বদলাবে না:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_BOT_USERNAME`
- `FIREBASE_CREDENTIALS`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_WEB_API_KEY`
- `FIREBASE_WEB_APP_ID`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `ADMIN_SESSION_SECRET` (কমপক্ষে ৩২ অক্ষরের cryptographically random secret)
- `NODE_ENV=production`

Publisher Bot তৈরি করার পর যোগ করবে:

- `PUBLISHER_BOT_TOKEN`
- `PUBLISHER_BOT_USERNAME`

Binance Pay Merchant onboarding ও credentials পাওয়ার পর যোগ করবে:

- `BINANCE_PAY_API_KEY`
- `BINANCE_PAY_SECRET_KEY`
- Optional legacy fallback: `BINANCE_PAY_WEBHOOK_PUBLIC_KEY`

## Telegram setup

1. BotFather-এ নতুন Publisher Bot তৈরি করো।
2. নতুন bot token ও username Render Environment-এ বসাও।
3. Deploy করো। Server Publisher Bot webhook configure করবে।
4. Publisher Bot-এ `/start` পাঠিয়ে Open Publisher App চাপো।
5. Worker Bot আগের মতো root URL Worker App খুলবে।

## Binance Pay setup

1. Binance Pay Merchant account/API access থাকতে হবে।
2. Merchant Portal থেকে API Identity Key ও API Secret Key তৈরি করো।
3. এই দুটো কেবল Render Environment-এ বসাও।
4. Merchant Portal-এর webhook URL হিসেবে `https://earnwallet.onrender.com/api/payments/binance/webhook` সেট করো।
5. Test transaction দিয়ে webhook delivery, signature verification এবং one-time credit পরীক্ষা করো।

API secret GitHub, HTML, browser JavaScript, Telegram message বা screenshot-এ প্রকাশ করবে না।

## Firebase

বর্তমান source Cloud Firestore ব্যবহার করে। Firestore service-account JSON `FIREBASE_CREDENTIALS`-এ থাকবে। `firestore.rules`-এর client-deny policy অপরিবর্তিত রাখো। Realtime Database URL এই codebase-এর database নয়।
