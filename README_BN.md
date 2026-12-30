# Earn Wallet — Worker + Publisher + Admin (বাংলা গাইড)

এই প্রজেক্টে তিনটি আলাদা Interface আছে, কিন্তু একই Express Backend ও Firebase Firestore Marketplace ব্যবহার করে।

## তিনটি আলাদা URL

- Worker Mini App: `https://earnwallet.onrender.com/`
- Publisher Mini App: `https://earnwallet.onrender.com/publisher`
- Browser Admin Panel: `https://earnwallet.onrender.com/admin`
- Health Check: `https://earnwallet.onrender.com/api/health`

Publisher App এবং Worker App একই URL root ব্যবহার করে না। Publisher-এর জন্য `/publisher` route আলাদা HTML, CSS ও JavaScript serve করে।

## ZIP-এর ফাইল কাঠামো

```text
earnwallet-main/
  server.js
  package.json
  firestore.rules
  .env.example
  README_BN.md
  RENDER_SETUP_BN.md
  AUDIT_STATUS_BN.md
  scripts/check-admin.js
  backend/public/
    index.html             # Worker App
    app.js                 # Worker App logic
    style.css              # নতুন Worker design
    admin.html             # Browser Admin Panel
    publisher.html         # আলাদা Publisher App
    publisher.css          # Publisher design
    publisher.js           # Publisher logic
```

## Render-এ আপলোড করার ধাপ

1. ZIP extract করো। `earnwallet-main` ফোল্ডারের সব ফাইল GitHub repository-তে upload করো।
2. Render Web Service-এর Root Directory হবে `earnwallet-main` (যদি repository-তে এই ফোল্ডার থাকে)। যদি ফোল্ডারের ভিতরের সব ফাইল সরাসরি repository root-এ রাখো, Root Directory ফাঁকা রাখবে।
3. Build Command: `npm install`
4. Start Command: `npm start`
5. Node runtime 20 বা তার পরের compatible version রাখো।
6. Render Environment-এ নিচের Environment Variables বসাও। Secret values কাউকে পাঠাবে না এবং GitHub-এ commit করবে না।

## Render Environment Variables

### আগে থেকে থাকা Worker / Firebase / Admin variables

- `TELEGRAM_BOT_TOKEN` — তোমার বর্তমান Worker Bot token
- `TELEGRAM_BOT_USERNAME` — Worker Bot username, `@` ছাড়া
- `FIREBASE_CREDENTIALS` — Firebase service-account JSON এক লাইনের JSON হিসেবে
- `ADMIN_EMAIL` — Admin login email
- `ADMIN_PASSWORD` — শক্তিশালী Admin password
- `ADMIN_SESSION_SECRET` — কমপক্ষে ৩২ অক্ষরের নতুন random secret
- `FIREBASE_PROJECT_ID`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_APP_ID` — তোমার বর্তমান project-এর values
- `NODE_ENV=production`

### Publisher Bot variables

BotFather-এ আলাদা Publisher Bot তৈরি করার পর:

- `PUBLISHER_BOT_TOKEN` — নতুন Publisher Bot token
- `PUBLISHER_BOT_USERNAME` — নতুন Publisher Bot username, `@` ছাড়া

Publisher Bot-এ `/start` পাঠালে `Open Publisher App` বাটন আসবে। বাটনটি `/publisher` খুলবে। Publisher Mini App-এর login `PUBLISHER_BOT_TOKEN` দিয়ে Telegram initData যাচাই করে। Worker Bot token এখানে ব্যবহার করবে না।


## Publisher Manual Deposit

Publisher deposit এখন Binance API ছাড়া, manual verification-এ চলে:

1. Admin Panel → **Publisher Deposits** পেজে এক বা একাধিক payment method (যেমন USDT TRC20, USDT BEP20, Binance Pay ID) ও address যোগ করো। Enabled method সব Publisher account-এ নিজে থেকেই দেখায়।
2. Publisher method বেছে address-এ টাকা পাঠায় এবং Transaction ID জমা দেয়।
3. Admin একই পেজ থেকে **Approve** বা **Reject** করে। Approve করলে balance যোগ হয় ও Publisher-কে Telegram-এ জানানো হয়।
4. একই Transaction ID দুইবার জমা নেওয়া হয় না। একজন Publisher-এর সর্বোচ্চ ৫টি pending request থাকতে পারে।

## ভাষা পরিবর্তন (Worker ও Publisher)

উপরের ডান কোণে 🌐 বাটন থেকে English, বাংলা, العربية, فارسی, اردو ও हिन्दी বেছে নেওয়া যায়। এটি Google Website Translator ব্যবহার করে; Admin Panel শুধু ইংরেজিতে থাকে।

## Firebase / Database

বর্তমান project-এর source code **Cloud Firestore** ব্যবহার করে, Realtime Database নয়। তাই পুরোনো ডেটা অক্ষত রাখতে Firestore-ই রাখা হয়েছে। Firebase service account শুধু Render backend-এ থাকবে। `firestore.rules`-এ browser/client-এর direct read/write বন্ধ আছে; backend Firebase Admin SDK দিয়ে কাজ করে।

নতুন collection গুলো:

- `publisherAccounts`
- `publisherDeposits`
- `publisherTransactions`
- `platformTransactions`
- `appConfig/taskEconomics` document
- `appConfig/depositSettings` document

পুরোনো `users`, `tasks`, `taskSubmissions`, `transactions`, `withdrawals`, `advertisements`, `referrals`, `notifications`, `banners`, `faqs`, `supportMessages`, `watchSessions` ইত্যাদি collection অক্ষত রাখা হয়েছে।

## Admin Panel-এ নতুন নিয়ন্ত্রণ

Admin Panel → Publishers & Economics:

- Publisher account list এবং block/unblock
- Publisher campaign list এবং Cancel + Refund
- Publisher deposit requests এবং status
- Deposit minimum, maximum ও fee percentage
- Task minimum/maximum reward ও total budget
- Fixed বা percentage platform profit
- Per-category override JSON

Admin Panel → App Settings:

- Minimum / maximum withdrawal
- Required successful referrals
- Maintenance, channels, support links

Worker withdrawal payout এখনো Admin-এর manual approval workflow; Publisher deposit-এর জন্য Binance Pay Merchant API ব্যবহৃত হয়।

## Task Budget ও Refund Logic

- Task publish করার সময় worker reward + platform profit × slots পরিমাণ Publisher balance থেকে transaction-এর মাধ্যমে reserve হয়।
- Worker submission duplicate করা যায় না।
- Publisher অথবা Admin pending submission approve/reject করতে পারে।
- Approve হলে worker reward ledger-এ credit হয় এবং platform profit আলাদা `platformTransactions` ledger-এ লেখা হয়।
- Reject হলে slot পুনরায় available হয়।
- Campaign cancel হলে শুধু unreserved / unused slots refund হয়। Pending submissions পরে reject হলে সেই reserved slot-এর budget refund হয়।
- Publisher campaign delete করা হয় না; financial audit-এর জন্য retained থাকে।

## Deploy-এর পর পরীক্ষা

1. `/api/health` খুলে `running` status দেখো।
2. Worker Bot থেকে Worker App খুলে আগের account features পরীক্ষা করো।
3. Publisher Bot থেকে `/start` পাঠিয়ে Publisher App খুলে login পরীক্ষা করো।
4. Admin Panel-এ login করে Publishers & Economics page দেখো।
5. Admin Panel → Publisher Deposits থেকে অন্তত একটি payment method যোগ করে একটি test deposit approve করে দেখো।

## Local syntax checks

```bash
npm test
```

এই command Node.js source files-এর syntax check চালায়। এটি live Firebase, Telegram বা real payment end-to-end test করে না।


## Multi-API Hub (নতুন)

Admin Panel-এ লগইন করার পর **System → Multi-API Hub** অথবা `/api-management` খুলুন।

### External Provider
- HTTPS Base URL, provider API secret, auth header, task path ও commission share সংরক্ষণ করা যায়।
- API secret AES-256-GCM দিয়ে encrypt করে Firestore-এ রাখা হয় (key: `ADMIN_SESSION_SECRET`)।
- Test বোতাম configured tasks endpoint-এ GET request করে response status দেখায়।
- সতর্কতা: provider-ভেদে API schema আলাদা। এই release provider credentials/configuration ও connection test দেয়; provider-এর task import, completion callback এবং settlement চালাতে আলাদা provider-specific adapter দরকার। কমিশন শতাংশ সংরক্ষিত হলেও স্বয়ংক্রিয় payout/ledger credit হয় না।

### Your Public Partner API
Admin Panel থেকে একাধিক API key তৈরি, revoke/reactivate এবং delete করা যায়। Key তৈরি হলে সম্পূর্ণ key একবারই দেখানো হয়। এটি নিরাপদে সংরক্ষণ করুন।

Base URL: `https://YOUR-DOMAIN`

- `GET /api/v1/health`
- `GET /api/v1/campaigns`
- `GET /api/v1/campaigns/:id`
- `POST /api/v1/task-completions`

Authentication header: `X-API-Key: ew_live_...` (অথবা `Authorization: Bearer ew_live_...`).

Completion POST body:
```json
{"taskId":"campaign_document_id","externalUserId":"partner-user-123","reference":"unique-reference"}
```
Completion `pending_review` হিসেবে সংরক্ষিত হয়; API caller সরাসরি wallet credit করতে পারে না। `reference` দিয়ে duplicate submission আটকানো হয়। Admin review/verification ছাড়া কোনো reward payout হয় না।

### Deployment
আগের মতোই `npm start` এবং আগের environment variables ব্যবহার করুন। নতুন environment variable নেই। Node.js 20+ আবশ্যক (built-in fetch/AbortSignal.timeout ব্যবহৃত)।
