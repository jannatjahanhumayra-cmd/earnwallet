# EarnWallet — Render Environment Setup (বাংলা)

## এই ZIP-এ কী পরিবর্তন হয়েছে

- বিদ্যমান Worker Mini App, Admin Panel, Express Backend এবং Firebase structure রাখা হয়েছে।
- Browser Admin login-এর `basic-admin-token` সরিয়ে মেয়াদযুক্ত HMAC-signed session token যোগ করা হয়েছে।
- Browser Admin authentication-এর জন্য `ADMIN_BOT_TOKEN` আর প্রয়োজন হয় না।
- Admin login-এ একই IP থেকে ১৫ মিনিটে ১০টির বেশি ব্যর্থ প্রচেষ্টা সাময়িকভাবে আটকে দেওয়া হয় (এটি process-local; একাধিক instance হলে edge/WAF rate limit-ও ব্যবহার করুন)।
- `ADMIN_SESSION_SECRET` এখন বাধ্যতামূলক এবং কমপক্ষে ৩২ অক্ষরের হতে হবে।

## Render-এ এখন যে নতুন Variable যোগ করতে হবে

KEY: `ADMIN_SESSION_SECRET`
VALUE: অন্তত ৩২ অক্ষরের একটি cryptographically-random secret। উদাহরণ হিসেবে নিচেরটি ব্যবহার করবেন না; নিজের নতুন মান তৈরি করুন।

## আগে থেকেই থাকা Variable

`TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_TELEGRAM_ID`, `FIREBASE_CREDENTIALS`, `FIREBASE_PROJECT_ID`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_APP_ID`, `NODE_ENV` — আপনার Render-এ আগে থেকে থাকলে সেগুলো অযথা পরিবর্তন করবেন না।

## গুরুত্বপূর্ণ: এখনই যোগ করবেন না

`PUBLISHER_BOT_TOKEN`, `PUBLISHER_BOT_USERNAME` এবং Binance Pay API credentials এই audited base release-এ এখনো সক্রিয় integration নয়। এগুলো যোগ করলেই Publisher Bot বা Binance Deposit চালু হবে না। Publisher workflow, escrow ledger, Binance Pay order creation, webhook signature verification এবং Admin financial controls বাস্তবায়ন ও পরীক্ষা করার পরই এগুলো যোগ করতে হবে।

## Binance API সম্পর্কে

Binance Pay Merchant API access/merchant onboarding ছাড়া সাধারণ Binance account API key দিয়ে Merchant Checkout payment flow ধরে নেওয়া যাবে না। API secret কখনো browser JavaScript, HTML, GitHub repository বা client-side config-এ রাখবেন না। কেবল Render Environment-এ server-side secret হিসেবে রাখবেন।

## Deploy

1. ZIP extract করে GitHub repository-তে সম্পূর্ণ project upload করুন।
2. Render Web Service-এ Root Directory `earnwallet-main` রাখুন (যদি repository root-এ এই folder থাকে); অথবা folder-এর ভেতরের files repository root-এ রাখলে Root Directory ফাঁকা রাখুন।
3. Build Command: `npm install`
4. Start Command: `npm start`
5. Render Environment-এ `ADMIN_SESSION_SECRET` যোগ করুন।
6. Deploy শেষে `/api/health` খুলে health response দেখুন।
7. Browser Admin-এ নতুন করে login করুন। আগের `basic-admin-token` session আর গ্রহণ করা হবে না।

## Firebase

Firestore Rules-এ সব client-side direct read/write বন্ধ রাখা হয়েছে। বর্তমান backend Firebase Admin SDK দিয়ে server-side access করে। এই নিয়ম পরিবর্তন করবেন না, যতক্ষণ না আলাদা করে client access design ও security rules পরীক্ষা করা হয়।
