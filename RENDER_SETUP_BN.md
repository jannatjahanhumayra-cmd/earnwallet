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

## Telegram setup

1. BotFather-এ নতুন Publisher Bot তৈরি করো।
2. নতুন bot token ও username Render Environment-এ বসাও।
3. Deploy করো। Server Publisher Bot webhook configure করবে।
4. Publisher Bot-এ `/start` পাঠিয়ে Open Publisher App চাপো।
5. Worker Bot আগের মতো root URL Worker App খুলবে।

## Publisher deposit setup

Binance API লাগে না। Deploy করার পর Admin Panel → **Publisher Deposits** পেজে payment method ও address যোগ করো। সেগুলো সব Publisher account-এ দেখাবে। Publisher Transaction ID জমা দিলে সেখান থেকেই Approve/Reject করবে।


## Firebase

বর্তমান source Cloud Firestore ব্যবহার করে। Firestore service-account JSON `FIREBASE_CREDENTIALS`-এ থাকবে। `firestore.rules`-এর client-deny policy অপরিবর্তিত রাখো। Realtime Database URL এই codebase-এর database নয়।
