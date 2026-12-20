require('dotenv').config();

const express = require('express');
const path = require('path');
const cors = require('cors');
const crypto = require('crypto');
const admin = require('firebase-admin');

const app = express();
const PORT = process.env.PORT || 10000;
const PUBLIC_DIR = path.join(__dirname, 'backend', 'public');

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ==========================================
// FIREBASE INITIALIZATION
// ==========================================
let firebaseDb = null;
let firebaseAuth = null;

function initializeFirebase() {
  if (admin.apps.length) {
    const existing = admin.app();
    firebaseDb = existing.firestore();
    firebaseAuth = existing.auth();
    return existing;
  }
  const credentials = process.env.FIREBASE_CREDENTIALS;
  if (!credentials) {
    console.error('FIREBASE_CREDENTIALS is missing.');
    return null;
  }
  try {
    const serviceAccount = JSON.parse(credentials);
    const instance = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    firebaseDb = admin.firestore();
    firebaseAuth = admin.auth();
    console.log('Firebase Admin initialized.');
    return instance;
  } catch (error) {
    console.error('Firebase initialization failed:', error.message);
    return null;
  }
}
initializeFirebase();

function getDb() {
  if (!firebaseDb) throw new Error('Firebase is not initialized.');
  return firebaseDb;
}
function getAuth() {
  if (!firebaseAuth) throw new Error('Firebase Auth is not initialized.');
  return firebaseAuth;
}

// ==========================================
// ENVIRONMENT SETTINGS
// ==========================================
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
// Browser Admin-এর session token সাইন করার গোপন key। Render Environment-এ দীর্ঘ random value দিন।
const ADMIN_SESSION_SECRET = String(process.env.ADMIN_SESSION_SECRET || '');
const ADMIN_ID = String(process.env.ADMIN_TELEGRAM_ID || '');

const WEB_ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const WEB_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const MIN_WITHDRAW = Number(process.env.MIN_WITHDRAW || 100);
const REFERRAL_BONUS = Number(process.env.REFERRAL_BONUS || 0);
const REQUIRED_REFERRAL_ADS = 20;

const TELEGRAM_BOT_USERNAME = String(process.env.TELEGRAM_BOT_USERNAME || 'EarnWalle_tBot').replace(/^@/, '');
const PUBLIC_APP_URL = String(process.env.RENDER_EXTERNAL_URL || 'https://earn-wallet-z0ea.onrender.com').replace(/\/$/, '');

const WEBHOOK_SECRET = BOT_TOKEN ? crypto.createHmac('sha256', BOT_TOKEN).update('EarnWalletBotWebhook2026').digest('hex').slice(0, 48) : '';
const WEBHOOK_PATH = WEBHOOK_SECRET ? `/telegram/webhook/${WEBHOOK_SECRET}` : '';

const DEFAULT_APP_SETTINGS = {
  appName: 'EarnWallet', 
  maintenance: false, 
  maintenanceMessage: 'We are currently updating EarnWallet.', 
  supportUrl: [], 
  channels: ['https://t.me/EarnWallet_Official'], 
  minWithdraw: MIN_WITHDRAW, 
  requiredReferrals: 10
};

const DEFAULT_PAYMENT_SETTINGS = {
  bKash: { enabled: true, label: 'bKash' }, 
  Nagad: { enabled: true, label: 'Nagad' },
  USDT: { enabled: true, label: 'Binance USDT (TRC20)' }, 
  LTC: { enabled: true, label: 'Litecoin (LTC)' }, 
  ETH: { enabled: true, label: 'Ethereum (ETH)' }
};

const DEFAULT_FEES = {
  default: 2, bKash: 2, Nagad: 2, USDT: 1, LTC: 1, ETH: 1
};

const AD_PLACEMENT_SLOTS = new Set(['top', 'middle', 'bottom', 'gate']);

// ==========================================
// COMMON HELPERS
// ==========================================
function sendError(res, error, fallback = 'Server error') {
  console.error(error);
  return res.status(500).json({ success: false, error: fallback });
}
function userRef(db, uid) { return db.collection('users').doc(String(uid)); }
async function requireActiveUser(db, uid) {
  const snap = await userRef(db, uid).get();
  if (!snap.exists) throw new Error('USER_NOT_FOUND');
  if (snap.data().status === 'banned') throw new Error('ACCOUNT_SUSPENDED');
  return snap;
}
function todayKey() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()); }
function parseReferralPayload(value) {
  const match = String(value || '').trim().match(/^(?:ref_)?(\d{1,20})$/);
  return match ? match[1] : null;
}
function newUserRecord(tg, now) {
  return {
    telegramId: String(tg.id), username: tg.username || null, firstName: tg.firstName || null, lastName: tg.lastName || null,
    photoUrl: tg.photoUrl || null, balance: 0, bonusBalance: 0, pendingBalance: 0, totalEarnings: 0, todayEarnings: 0, earningsDate: todayKey(),
    referralsCount: 0, completedTasks: 0, pendingTasks: 0, withdrawnAmount: 0, status: 'active', createdAt: now, lastLogin: now
  };
}

// ==========================================
// TELEGRAM MINI APP AUTHENTICATION
// ==========================================
function verifyInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;
    params.delete('hash');
    const checkString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const calculated = crypto.createHmac('sha256', secretKey).update(checkString).digest('hex');
    const a = Buffer.from(calculated, 'hex');
    const b = Buffer.from(hash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const authDate = Number(params.get('auth_date') || 0);
    const now = Math.floor(Date.now() / 1000);
    if (!authDate || now - authDate > 3600 || authDate > now + 60) return null;
    const user = params.get('user');
    if (!user) return null;
    const parsed = JSON.parse(user);
    parsed._startParam = params.get('start_param') || '';
    return parsed;
  } catch (error) { return null; }
}
function readInitData(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('tma ') ? header.slice(4) : '';
}
async function telegramAuth(req, res, next) {
  const user = verifyInitData(readInitData(req), BOT_TOKEN);
  if (!user?.id) return res.status(401).json({ success: false, error: 'Telegram authentication failed.' });
  req.telegramUser = {
    id: String(user.id), username: user.username || null, firstName: user.first_name || null,
    lastName: user.last_name || null, photoUrl: user.photo_url || null, startParam: user._startParam || ''
  };
  try {
    if (req.path !== '/api/app-config') {
      const snap = await getDb().collection('appConfig').doc('settings').get();
      if (snap.exists && snap.data().maintenance === true) {
        return res.status(503).json({ success: false, maintenance: true, error: String(snap.data().maintenanceMessage || DEFAULT_APP_SETTINGS.maintenanceMessage) });
      }
    }
  } catch (error) { return sendError(res, error, 'Could not verify app status.'); }
  next();
}

// ==========================================
// BROWSER ADMIN SESSION AUTHENTICATION
// ADMIN_BOT_TOKEN ছাড়াই Browser থেকে Admin Panel চালানো যায়।
// Password যাচাইয়ের পর server-signed, মেয়াদযুক্ত token দেওয়া হয়।
// ==========================================
function createAdminSession(email) {
  if (!ADMIN_SESSION_SECRET || ADMIN_SESSION_SECRET.length < 32) {
    throw new Error('ADMIN_SESSION_SECRET must be set to at least 32 characters.');
  }
  const payload = Buffer.from(JSON.stringify({
    type: 'browser-admin', email, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}
function verifyAdminSession(token) {
  if (!ADMIN_SESSION_SECRET || !token || token.length > 2048) return null;
  const [payload, signature, extra] = String(token).split('.');
  if (!payload || !signature || extra) return null;
  const expected = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payload).digest();
  let supplied;
  try { supplied = Buffer.from(signature, 'base64url'); } catch { return null; }
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.type !== 'browser-admin' || !data.email || !Number.isInteger(data.exp) || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch { return null; }
}
async function adminAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return res.status(401).json({ success: false, error: 'Authentication required' });
  const session = verifyAdminSession(authHeader.slice(7).trim());
  if (!session || session.email !== WEB_ADMIN_EMAIL) return res.status(401).json({ success: false, error: 'Admin session is invalid or expired. Please log in again.' });
  req.adminUser = { type: 'browser', email: session.email };
  return next();
}

// ==========================================
// BROWSER ADMIN LOGIN
// Login rate limit is per process; use a persistent edge/WAF limit for multi-instance production.
// ==========================================
const adminLoginAttempts = new Map();
app.post('/api/auth/basic-login', (req, res) => {
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
  const now = Date.now();
  const attempts = adminLoginAttempts.get(ip) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (attempts.resetAt < now) { attempts.count = 0; attempts.resetAt = now + 15 * 60 * 1000; }
  if (attempts.count >= 10) return res.status(429).json({ success: false, error: 'Too many login attempts. Try again later.' });
  const email = String(req.body.email || '').trim();
  const password = String(req.body.password || '');
  if (!WEB_ADMIN_EMAIL || !WEB_ADMIN_PASSWORD || !ADMIN_SESSION_SECRET || ADMIN_SESSION_SECRET.length < 32) {
    return res.status(503).json({ success: false, error: 'Admin credentials or ADMIN_SESSION_SECRET are not configured.' });
  }
  if (email !== WEB_ADMIN_EMAIL || password !== WEB_ADMIN_PASSWORD) {
    attempts.count += 1; adminLoginAttempts.set(ip, attempts);
    return res.status(401).json({ success: false, error: 'Invalid email or password.' });
  }
  adminLoginAttempts.delete(ip);
  try { return res.json({ success: true, token: createAdminSession(email), expiresIn: 43200 }); }
  catch (error) { return sendError(res, error, 'Could not create admin session.'); }
});

// ==========================================
// REGISTER TELEGRAM USER
// ==========================================
async function registerTelegramUser(tg, referralPayload = '') {
  const db = getDb();
  const uid = String(tg.id);
  const ref = userRef(db, uid);
  const inviterId = parseReferralPayload(referralPayload);

  return db.runTransaction(async tx => {
    const existing = await tx.get(ref);
    const now = new Date().toISOString();
    if (existing.exists) {
      const old = existing.data();
      if (old.status === 'banned') throw new Error('ACCOUNT_SUSPENDED');
      tx.update(ref, { username: tg.username || null, firstName: tg.firstName || null, lastName: tg.lastName || null, photoUrl: tg.photoUrl || old.photoUrl || null, lastLogin: now });
      return { ...old, username: tg.username || null, firstName: tg.firstName || null, lastName: tg.lastName || null, photoUrl: tg.photoUrl || old.photoUrl || null, lastLogin: now };
    }
    let inviterSnap = null; let referralRef = null;
    if (inviterId && inviterId !== uid) {
      inviterSnap = await tx.get(userRef(db, inviterId));
      referralRef = db.collection('referrals').doc(uid);
    }
    const fresh = newUserRecord(tg, now);
    if (inviterSnap?.exists && inviterSnap.data().status !== 'banned' && referralRef) {
      const oldReferral = await tx.get(referralRef);
      if (!oldReferral.exists) fresh.referredBy = inviterId;
    }
    tx.create(ref, fresh);
    if (fresh.referredBy && inviterSnap?.exists && referralRef) {
      tx.create(referralRef, {
        referrerId: inviterId, referredUserId: uid, firstName: tg.firstName || null, lastName: tg.lastName || null,
        username: tg.username || null, completedAds: 0, requiredAds: REQUIRED_REFERRAL_ADS, status: 'in_progress', createdAt: now, updatedAt: now
      });
      tx.update(userRef(db, inviterId), { totalReferrals: admin.firestore.FieldValue.increment(1) });
    }
    return fresh;
  });
}

// ==========================================
// TELEGRAM BOT API & WEBHOOK
// ==========================================
async function telegramApi(method, payload = {}) {
  if (!BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is missing.');
  const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.description || 'Telegram API request failed.');
  return result.result;
}
async function configureTelegramWebhook() {
  if (!BOT_TOKEN || !WEBHOOK_PATH) return;
  try {
    const info = await telegramApi('getMe');
    if (String(info.username || '').toLowerCase() !== TELEGRAM_BOT_USERNAME.toLowerCase()) { console.error('Username mismatch!'); return; }
    await telegramApi('setWebhook', {
      url: `${PUBLIC_APP_URL}${WEBHOOK_PATH}`, secret_token: WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false
    });
    console.log('User Bot webhook configured successfully.');
  } catch (error) { console.error('Webhook setup failed:', error.message); }
}

// ==========================================
// HEALTH CHECK & WEBHOOK
// ==========================================
app.get('/api/health', (req, res) => res.json({ success: true, status: 'running' }));

if (WEBHOOK_PATH) {
  app.post(WEBHOOK_PATH, async (req, res) => {
    if (req.get('X-Telegram-Bot-Api-Secret-Token') !== WEBHOOK_SECRET) return res.sendStatus(401);
    res.sendStatus(200);
    try {
      const callback = req.body?.callback_query;
      if (callback?.data === 'how_to_work') {
        await telegramApi('answerCallbackQuery', { callback_query_id: callback.id });
        const callbackChatId = callback.message?.chat?.id;
        if (callbackChatId) await telegramApi('sendMessage', { chat_id: callbackChatId, text: `📚 HOW TO WORK...` });
        return;
      }
      const message = req.body?.message;
      const text = String(message?.text || '');
      const from = message?.from;
      const chatId = message?.chat?.id;
      if (!from?.id || from.is_bot || !chatId || !/^\/start(?:@\w+)?(?:\s|$)/i.test(text)) return;
      const payload = text.trim().split(/\s+/, 2)[1] || '';
      await registerTelegramUser({ id: String(from.id), username: from.username || null, firstName: from.first_name || null, lastName: from.last_name || null }, payload);
      await telegramApi('sendMessage', {
        chat_id: chatId, text: `Welcome to EarnWallet, ${from.first_name || 'friend'}!`,
        reply_markup: { inline_keyboard: [[{ text: 'Open EarnWallet', web_app: { url: PUBLIC_APP_URL } }]] }
      });
    } catch (error) { console.error('/start failed:', error.message); }
  });
}

// ==========================================
// USER ROUTES
// ==========================================
app.post('/api/auth', telegramAuth, async (req, res) => {
  try { res.json({ success: true, data: await registerTelegramUser(req.telegramUser, req.telegramUser.startParam) }); }
  catch (error) { if (error.message === 'ACCOUNT_SUSPENDED') return res.status(403).json({ success: false, error: 'Your account is suspended.' }); sendError(res, error, 'Could not sign in.'); }
});

app.get('/api/me', telegramAuth, async (req, res) => {
  try { 
    const snap = await requireActiveUser(getDb(), req.telegramUser.id);
    const data = snap.data();
    data.bonusBalance = data.bonusBalance || 0;
    data.pendingBalance = data.pendingBalance || 0;
    res.json({ success: true, data }); 
  }
  catch (error) { sendError(res, error, 'Could not load profile.'); }
});

app.get('/api/app-config', telegramAuth, async (req, res) => {
  try {
    await requireActiveUser(getDb(), req.telegramUser.id);
    const db = getDb();
    const [settingsSnap, paymentSnap, feeSnap, annSnap] = await Promise.all([
      db.collection('appConfig').doc('settings').get(), 
      db.collection('appConfig').doc('payments').get(),
      db.collection('appConfig').doc('withdrawFees').get(),
      db.collection('appConfig').doc('announcement').get()
    ]);
    
    const settings = { ...DEFAULT_APP_SETTINGS, ...(settingsSnap.exists ? settingsSnap.data() : {}) };
    const payments = { ...DEFAULT_PAYMENT_SETTINGS, ...(paymentSnap.exists ? paymentSnap.data() : {}) };
    const withdrawFees = feeSnap.exists ? feeSnap.data() : DEFAULT_FEES;
    const announcement = annSnap.exists ? annSnap.data() : { active: false };

    res.json({ success: true, data: { 
      appName: settings.appName, maintenance: settings.maintenance === true, maintenanceMessage: settings.maintenanceMessage, 
      supportUrl: settings.supportUrl || [], channels: settings.channels || [], minWithdraw: settings.minWithdraw, 
      requiredReferrals: settings.requiredReferrals !== undefined ? settings.requiredReferrals : 10, 
      payments, withdrawFees, announcement 
    }});
  } catch (error) { sendError(res, error, 'Could not load app configuration.'); }
});

app.post('/api/verify-channel', telegramAuth, async (req, res) => {
  try {
    const uid = req.telegramUser.id;
    const db = getDb();
    const settingsSnap = await db.collection('appConfig').doc('settings').get();
    let channels = ['https://t.me/EarnWallet_Official', 'https://t.me/All_Official_Channal'];
    if (settingsSnap.exists && Array.isArray(settingsSnap.data().channels)) channels = settingsSnap.data().channels;
    
    const uniqueChannels = [...new Set(channels)];
    const missingChannels = [];
    const checkedChannels = [];

    for (const ch of uniqueChannels) {
      if (!ch) continue;
      let username = String(ch).trim();
      const isYoutube = username.includes('youtube.com') || username.includes('youtu.be');
      
      if (username.includes('t.me/')) username = username.split('t.me/')[1].split('?')[0];
      username = username.replace(/[^a-zA-Z0-9_]/g, '');
      
      if (!username && !isYoutube) continue;

      const channelName = isYoutube ? 'YouTube Channel' : `@${username}`;
      const channelUrl = isYoutube ? ch : `https://t.me/${username}`;

      if (isYoutube) {
        checkedChannels.push({ name: channelName, url: channelUrl, joined: true });
        continue;
      }

      try {
        const result = await telegramApi('getChatMember', { chat_id: `@${username}`, user_id: Number(uid) });
        const isJoined = ['creator', 'administrator', 'member'].includes(result.status);
        checkedChannels.push({ name: channelName, url: channelUrl, joined: isJoined });
        if (!isJoined) missingChannels.push(channelName);
      } catch (err) {
        checkedChannels.push({ name: channelName, url: channelUrl, joined: false });
        missingChannels.push(channelName);
      }
    }

    if (missingChannels.length > 0) {
      return res.json({ success: false, joined: false, channels: checkedChannels, missing: missingChannels, error: `Please join: ${missingChannels.join(', ')}` });
    }
    res.json({ success: true, joined: true, channels: checkedChannels, message: 'Verified successfully' });
  } catch (error) { sendError(res, error, 'Could not verify channel.'); }
});

// --- FEATURE BANNERS ---
app.get('/api/banners', telegramAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('banners').orderBy('createdAt', 'desc').limit(10).get();
    res.json({ success: true, data: snap.docs.map(d => d.data()) });
  } catch (error) { sendError(res, error, 'Could not load banners.'); }
});

// --- FEATURE FAQ ---
app.get('/api/faq', telegramAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('faqs').get();
    res.json({ success: true, data: snap.docs.map(d => d.data()) });
  } catch (error) { sendError(res, error, 'Could not load FAQs.'); }
});

// --- FEATURE CHAT ---
app.get('/api/support/messages', telegramAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('supportMessages').where('userId', '==', req.telegramUser.id).orderBy('createdAt', 'asc').get();
    res.json({ success: true, data: snap.docs.map(d => d.data()) });
  } catch (error) { sendError(res, error, 'Could not load messages.'); }
});

app.post('/api/support/messages', telegramAuth, async (req, res) => {
  try {
    const ref = getDb().collection('supportMessages').doc();
    await ref.set({
      userId: req.telegramUser.id, firstName: req.telegramUser.firstName,
      message: String(req.body.message || '').slice(0, 500), sender: 'user', createdAt: new Date().toISOString()
    });
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not send message.'); }
});

// --- NOTIFICATIONS ---
app.get('/api/notifications', telegramAuth, async (req, res) => {
  try {
    const db = getDb(); const uid = req.telegramUser.id;
    const [snapAll, snapUser] = await Promise.all([db.collection('notifications').where('target', '==', 'all').get(), db.collection('notifications').where('target', '==', uid).get()]);
    let notifications = [];
    snapAll.forEach(d => notifications.push({ id: d.id, ...d.data() }));
    snapUser.forEach(d => notifications.push({ id: d.id, ...d.data() }));
    notifications.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.json({ success: true, data: notifications });
  } catch (error) { sendError(res, error, 'Could not load notifications.'); }
});

app.get('/api/leaderboard', telegramAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('users').orderBy('withdrawnAmount', 'desc').limit(10).get();
    res.json({ success: true, data: snap.docs.map((doc, index) => { const d = doc.data(); return { rank: index + 1, name: d.firstName || 'Anonymous', photoUrl: d.photoUrl || null, amount: d.withdrawnAmount || 0 }; }) });
  } catch (error) { sendError(res, error, 'Could not load leaderboard.'); }
});

app.get('/api/ads', telegramAuth, async (req, res) => {
  try {
    const db = getDb(); const uid = req.telegramUser.id;
    await requireActiveUser(db, uid);
    const [adsSnap, claimsSnap] = await Promise.all([db.collection('advertisements').where('status', '==', 'active').get(), db.collection('adClaims').where('userId', '==', uid).get()]);
    const claimed = new Set(claimsSnap.docs.map(d => d.data().adId));
    res.json({ success: true, data: adsSnap.docs.filter(d => !claimed.has(d.id)).map(d => { const x = d.data(); return { id: d.id, title: String(x.title || 'Sponsored task'), url: String(x.url || ''), bannerUrl: String(x.bannerUrl || ''), reward: Number(x.reward || 0), duration: Math.max(20, Math.min(300, Math.floor(Number(x.duration) || 20))) }; }) });
  } catch (error) { sendError(res, error, 'Could not load advertisements.'); }
});

app.post('/api/ads/:id/start', telegramAuth, async (req, res) => {
  try {
    const db = getDb(); const uid = req.telegramUser.id;
    await requireActiveUser(db, uid);
    const adRef = db.collection('advertisements').doc(req.params.id);
    const adSnap = await adRef.get();
    if (!adSnap.exists || adSnap.data().status !== 'active') return res.status(404).json({ success: false, error: 'Ad unavailable.' });
    const ad = adSnap.data();
    const duration = Math.max(20, Math.min(300, Math.floor(Number(ad.duration) || 20)));
    const reward = Number(ad.reward);
    if (!Number.isFinite(reward) || reward <= 0 || reward > 1000) return res.status(400).json({ success: false, error: 'Invalid reward configuration.' });
    const claimRef = db.collection('adClaims').doc(`${uid}_${adSnap.id}`);
    const sessionRef = db.collection('watchSessions').doc();
    await db.runTransaction(async tx => {
      const claim = await tx.get(claimRef);
      if (claim.exists) throw new Error('ALREADY_CLAIMED');
      tx.create(sessionRef, { userId: uid, adId: adSnap.id, startedAt: Date.now(), duration, reward, status: 'started', createdAt: new Date().toISOString() });
    });
    res.json({ success: true, data: { sessionId: sessionRef.id, url: String(ad.url || ''), duration } });
  } catch (error) {
    if (error.message === 'ALREADY_CLAIMED') return res.status(409).json({ success: false, error: 'Already completed this ad.' });
    sendError(res, error, 'Could not start ad.');
  }
});

app.post('/api/ads/complete', telegramAuth, async (req, res) => {
  try {
    const db = getDb(); const uid = req.telegramUser.id;
    const sessionId = String(req.body.sessionId || '');
    if (!sessionId || sessionId.length > 150) return res.status(400).json({ success: false, error: 'Invalid session.' });
    const sessionRef = db.collection('watchSessions').doc(sessionId); const uRef = userRef(db, uid);
    const result = await db.runTransaction(async tx => {
      const [session, user] = await Promise.all([tx.get(sessionRef), tx.get(uRef)]);
      if (!session.exists) throw new Error('SESSION_NOT_FOUND');
      if (!user.exists) throw new Error('USER_NOT_FOUND');
      const s = session.data(); const u = user.data();
      if (s.userId !== uid) throw new Error('SESSION_FORBIDDEN');
      if (s.status !== 'started') throw new Error('SESSION_USED');
      if (u.status === 'banned') throw new Error('ACCOUNT_SUSPENDED');
      const adRef = db.collection('advertisements').doc(s.adId); const claimRef = db.collection('adClaims').doc(`${uid}_${s.adId}`);
      const [ad, claim] = await Promise.all([tx.get(adRef), tx.get(claimRef)]);
      if (!ad.exists || ad.data().status !== 'active') throw new Error('AD_INACTIVE');
      if (claim.exists) throw new Error('ALREADY_CLAIMED');
      if (Date.now() - Number(s.startedAt) < Number(s.duration) * 1000) throw new Error('TOO_EARLY');
      const reward = Number(s.reward);
      if (!Number.isFinite(reward) || reward <= 0) throw new Error('INVALID_REWARD');
      const day = todayKey();
      const today = u.earningsDate === day ? Number(u.todayEarnings || 0) + reward : reward;
      const now = new Date().toISOString();
      tx.update(uRef, { balance: Number(u.balance || 0) + reward, totalEarnings: Number(u.totalEarnings || 0) + reward, todayEarnings: today, earningsDate: day });
      tx.create(claimRef, { userId: uid, adId: s.adId, reward, completedAt: now });
      tx.update(sessionRef, { status: 'completed', completedAt: now });
      const historyRef = db.collection('transactions').doc();
      tx.create(historyRef, { userId: uid, type: 'ad_reward', amount: reward, status: 'completed', note: 'Advertisement reward', createdAt: now });
      return { reward, balance: Number(u.balance || 0) + reward };
    });
    res.json({ success: true, data: result });
  } catch (error) {
    const errors = {
      SESSION_NOT_FOUND: [404, 'Session not found.'], USER_NOT_FOUND: [404, 'User not found.'], SESSION_FORBIDDEN: [403, 'Forbidden.'],
      SESSION_USED: [409, 'Session already used.'], ACCOUNT_SUSPENDED: [403, 'Account suspended.'], AD_INACTIVE: [409, 'Ad inactive.'],
      ALREADY_CLAIMED: [409, 'Already claimed.'], TOO_EARLY: [425, 'Watch timer is not complete.'], INVALID_REWARD: [400, 'Invalid reward.']
    };
    const [status, message] = errors[error.message] || [500, 'Could not complete ad.'];
    res.status(status).json({ success: false, error: message });
  }
});

app.get('/api/tasks', telegramAuth, async (req, res) => {
  try {
    const db = getDb(); const uid = req.telegramUser.id;
    await requireActiveUser(db, uid);
    const [tasks, submissions] = await Promise.all([db.collection('tasks').where('status', '==', 'active').get(), db.collection('taskSubmissions').where('userId', '==', uid).get()]);
    const submitted = new Map(submissions.docs.map(d => [d.data().taskId, d.data().status]));
    res.json({ success: true, data: tasks.docs.map(d => { const x = d.data(); return { id: d.id, ...x, instruction: String(x.instruction || ''), logoUrl: String(x.logoUrl || ''), submissionStatus: submitted.get(d.id) || null }; }) });
  } catch (error) { sendError(res, error, 'Could not load tasks.'); }
});

app.post('/api/tasks/:id/submit', telegramAuth, async (req, res) => {
  try {
    const db = getDb(); const uid = req.telegramUser.id;
    await requireActiveUser(db, uid);
    const task = await db.collection('tasks').doc(req.params.id).get();
    if (!task.exists || task.data().status !== 'active') return res.status(404).json({ success: false, error: 'Task unavailable.' });
    const proof = String(req.body.proof || '').trim().slice(0, 1000000);
    if (task.data().requiresProof && !proof) return res.status(400).json({ success: false, error: 'Please provide task proof.' });
    const ref = db.collection('taskSubmissions').doc(`${uid}_${req.params.id}`);
    await db.runTransaction(async tx => {
      const [old, user] = await Promise.all([tx.get(ref), tx.get(userRef(db, uid))]);
      if (old.exists) throw new Error('ALREADY_SUBMITTED');
      if (!user.exists) throw new Error('USER_NOT_FOUND');
      tx.create(ref, { userId: uid, taskId: req.params.id, proof, status: 'pending', reward: Number(task.data().reward || 0), createdAt: new Date().toISOString() });
      tx.update(userRef(db, uid), { pendingTasks: Number(user.data().pendingTasks || 0) + 1 });
    });
    res.json({ success: true, message: 'Task submitted for review.' });
  } catch (error) {
    if (error.message === 'ALREADY_SUBMITTED') return res.status(409).json({ success: false, error: 'You have already submitted this task.' });
    sendError(res, error, 'Could not submit task.');
  }
});

app.get('/api/referrals', telegramAuth, async (req, res) => {
  try {
    const uid = req.telegramUser.id; const db = getDb();
    await requireActiveUser(db, uid);
    const snap = await db.collection('referrals').where('referrerId', '==', uid).get();
    const referrals = snap.docs.map(doc => {
      const item = doc.data();
      return { telegramId: item.referredUserId || doc.id, firstName: item.firstName || 'Telegram User', lastName: item.lastName || '', username: item.username || null, completedAds: Number(item.completedAds || 0), requiredAds: REQUIRED_REFERRAL_ADS, status: item.status || 'in_progress', createdAt: item.createdAt || null };
    }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const successfulCount = referrals.filter(x => x.status === 'successful').length;
    res.json({ success: true, data: { count: successfulCount, successfulCount, totalCount: referrals.length, inProgressCount: referrals.length - successfulCount, requiredAdsPerReferral: REQUIRED_REFERRAL_ADS, link: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=ref_${uid}`, bonus: REFERRAL_BONUS, referrals } });
  } catch (error) { sendError(res, error, 'Could not load referrals.'); }
});

app.get('/api/history', telegramAuth, async (req, res) => {
  try {
    const uid = req.telegramUser.id; const db = getDb();
    await requireActiveUser(db, uid);
    const snap = await db.collection('transactions').where('userId', '==', uid).get();
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 100);
    res.json({ success: true, data: items });
  } catch (error) { sendError(res, error, 'Could not load history.'); }
});

app.post('/api/withdraw', telegramAuth, async (req, res) => {
  try {
    const db = getDb(); const uid = req.telegramUser.id;
    const amount = Number(req.body.amount); const method = String(req.body.method || '').trim(); const account = String(req.body.account || '').trim();
    const [settingsSnap, paymentSnap] = await Promise.all([db.collection('appConfig').doc('settings').get(), db.collection('appConfig').doc('payments').get()]);
    const currentMin = settingsSnap.exists ? Number(settingsSnap.data().minWithdraw || MIN_WITHDRAW) : MIN_WITHDRAW;
    const reqRef = settingsSnap.exists && settingsSnap.data().requiredReferrals !== undefined ? Number(settingsSnap.data().requiredReferrals) : 10;
    const payments = { ...DEFAULT_PAYMENT_SETTINGS, ...(paymentSnap.exists ? paymentSnap.data() : {}) };
    const paymentKey = method === 'bKash' ? 'bKash' : method === 'Nagad' ? 'Nagad' : method === 'USDT' ? 'USDT' : method === 'LTC' ? 'LTC' : method === 'ETH' ? 'ETH' : null;
    if (!paymentKey || payments[paymentKey]?.enabled !== true) return res.status(400).json({ success: false, error: 'This payment method is currently unavailable.' });
    if (!Number.isFinite(amount) || amount < currentMin) return res.status(400).json({ success: false, error: `Minimum withdrawal is ${currentMin}.` });
    if (amount > 10000000) return res.status(400).json({ success: false, error: 'Withdrawal amount is too high.' });
    if (account.length < 5 || account.length > 120) return res.status(400).json({ success: false, error: 'Enter a valid payment account.' });
    const referralDocs = await db.collection('referrals').where('referrerId', '==', uid).get();
    const successful = referralDocs.docs.filter(d => d.data().status === 'successful').length;
    if (successful < reqRef) return res.status(403).json({ success: false, error: `Withdrawal locked. You need ${reqRef} successful referrals. Current: ${successful}.` });
    const uRef = userRef(db, uid); const wRef = db.collection('withdrawals').doc(); const tRef = db.collection('transactions').doc();
    await db.runTransaction(async tx => {
      const user = await tx.get(uRef);
      if (!user.exists) throw new Error('USER_NOT_FOUND');
      const data = user.data();
      if (data.status === 'banned') throw new Error('ACCOUNT_SUSPENDED');
      if (Number(data.balance || 0) < amount) throw new Error('INSUFFICIENT_BALANCE');
      const now = new Date().toISOString();
      tx.update(uRef, { balance: Number(data.balance || 0) - amount });
      tx.create(wRef, { id: wRef.id, userId: uid, telegramId: uid, amount, method, account, status: 'pending', createdAt: now });
      tx.create(tRef, { userId: uid, type: 'withdrawal', amount: -amount, status: 'pending', note: `Withdrawal request (${method})`, createdAt: now, referenceId: wRef.id });
    });
    res.json({ success: true, message: 'Withdrawal request submitted.' });
  } catch (error) {
    const map = { USER_NOT_FOUND: [404, 'User not found.'], ACCOUNT_SUSPENDED: [403, 'Account suspended.'], INSUFFICIENT_BALANCE: [400, 'Insufficient balance.'] };
    const [status, message] = map[error.message] || [500, 'Could not submit withdrawal.'];
    res.status(status).json({ success: false, error: message });
  }
});

app.get('/api/ad-placements', telegramAuth, async (req, res) => {
  try {
    await requireActiveUser(getDb(), req.telegramUser.id);
    const snap = await getDb().collection('adPlacements').get();
    const placements = {};
    snap.forEach(doc => { const item = doc.data(); if (AD_PLACEMENT_SLOTS.has(doc.id) && item.enabled === true) placements[doc.id] = { slot: doc.id, label: String(item.label || 'Advertisement').slice(0, 60), html: String(item.html || '').slice(0, 50000) }; });
    res.json({ success: true, data: placements });
  } catch (error) { sendError(res, error, 'Could not load ad placements.'); }
});

app.get('/api/live-withdrawals', telegramAuth, async (req, res) => {
  try {
    await requireActiveUser(getDb(), req.telegramUser.id);
    const snap = await getDb().collection('liveWithdrawals').orderBy('createdAt', 'desc').limit(20).get();
    res.json({ success: true, data: snap.docs.map(d => d.data()) });
  } catch (error) { sendError(res, error, 'Could not load live withdrawals.'); }
});

// ==========================================
// ADMIN ENDPOINTS
// ==========================================
app.get('/api/admin/stats', adminAuth, async (req, res) => {
  try {
    const db = getDb();
    const [users, pending] = await Promise.all([db.collection('users').get(), db.collection('withdrawals').where('status', '==', 'pending').get()]);
    let totalBalance = 0, activeUsers = 0, bannedUsers = 0;
    users.forEach(doc => { const data = doc.data(); totalBalance += Number(data.balance || 0); if (data.status === 'active') activeUsers++; if (data.status === 'banned') bannedUsers++; });
    res.json({ success: true, data: { totalUsers: users.size, activeUsers, bannedUsers, totalBalance, pendingWithdraws: pending.size } });
  } catch (error) { sendError(res, error, 'Could not load dashboard stats.'); }
});

app.get('/api/admin/users', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('users').get();
    res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data(), telegramId: d.data().telegramId || d.id })) });
  } catch (error) { sendError(res, error, 'Could not load users.'); }
});

app.post('/api/admin/ban', adminAuth, async (req, res) => {
  try {
    const telegramId = String(req.body.telegramId || ''); const status = req.body.status;
    if (!/^\d{1,20}$/.test(telegramId) || !['active', 'banned'].includes(status)) return res.status(400).json({ success: false, error: 'Invalid user or status.' });
    const ref = userRef(getDb(), telegramId); const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ success: false, error: 'User not found.' });
    await ref.update({ status }); res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not update user status.'); }
});

app.post('/api/admin/update-balance', adminAuth, async (req, res) => {
  try {
    const telegramId = String(req.body.telegramId || ''); const amount = Number(req.body.amount);
    if (!/^\d{1,20}$/.test(telegramId) || !Number.isFinite(amount) || amount === 0) return res.status(400).json({ success: false, error: 'Invalid user or amount.' });
    const db = getDb(); const uRef = userRef(db, telegramId);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(uRef);
      if (!snap.exists) throw new Error('USER_NOT_FOUND');
      const currentBal = Number(snap.data().balance || 0);
      if (currentBal + amount < 0) throw new Error('INSUFFICIENT_BALANCE');
      tx.update(uRef, { balance: currentBal + amount, ...(amount > 0 ? { totalEarnings: Number(snap.data().totalEarnings || 0) + amount } : {}) });
    });
    res.json({ success: true, message: 'Balance updated successfully.' });
  } catch (error) {
    if (error.message === 'INSUFFICIENT_BALANCE') return res.status(400).json({ success: false, error: 'User balance cannot be negative.' });
    sendError(res, error, 'Could not update balance.');
  }
});

app.get('/api/admin/tasks', adminAuth, async (req, res) => {
  try { const snap = await getDb().collection('tasks').get(); res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) }); }
  catch (error) { sendError(res, error, 'Could not load tasks.'); }
});

app.post('/api/admin/tasks', adminAuth, async (req, res) => {
  try {
    const title = String(req.body.title || '').trim(); const instruction = String(req.body.instruction || '').trim();
    const url = String(req.body.url || '').trim(); const logoUrl = String(req.body.logoUrl || '').trim();
    const reward = Number(req.body.reward); const requiresProof = req.body.requiresProof === true;
    if (!title || !Number.isFinite(reward) || reward < 0 || reward > 100000) return res.status(400).json({ success: false, error: 'Invalid task fields.' });
    if (url) { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) return res.status(400).json({ success: false, error: 'Invalid task URL.' }); }
    const ref = getDb().collection('tasks').doc();
    await ref.set({ id: ref.id, title, instruction, url, logoUrl, reward, requiresProof, status: 'active', createdAt: new Date().toISOString() });
    res.json({ success: true, data: { id: ref.id } });
  } catch (error) { sendError(res, error, 'Could not create task.'); }
});

app.delete('/api/admin/tasks/:id', adminAuth, async (req, res) => {
  try { await getDb().collection('tasks').doc(req.params.id).delete(); res.json({ success: true }); }
  catch (error) { sendError(res, error, 'Could not delete task.'); }
});

app.patch('/api/admin/tasks/:id', adminAuth, async (req, res) => {
  try {
    const db = getDb(); const ref = db.collection('tasks').doc(req.params.id); const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ success: false, error: 'Task not found' });
    const updates = {};
    if (req.body.title !== undefined) updates.title = String(req.body.title).trim();
    if (req.body.instruction !== undefined) updates.instruction = String(req.body.instruction).trim();
    if (req.body.url !== undefined) updates.url = String(req.body.url).trim();
    if (req.body.logoUrl !== undefined) updates.logoUrl = String(req.body.logoUrl).trim();
    if (req.body.reward !== undefined) updates.reward = Number(req.body.reward);
    if (req.body.requiresProof !== undefined) updates.requiresProof = req.body.requiresProof === true;
    if (req.body.status !== undefined) updates.status = String(req.body.status);
    updates.updatedAt = new Date().toISOString();
    await ref.update(updates); res.json({ success: true, message: 'Task updated successfully' });
  } catch (error) { sendError(res, error, 'Could not update task.'); }
});

app.get('/api/admin/task-submissions', adminAuth, async (req, res) => {
  try {
    const db = getDb(); let query = db.collection('taskSubmissions');
    if (req.query.status) query = query.where('status', '==', req.query.status);
    const snap = await query.get();
    const submissions = await Promise.all(snap.docs.map(async (doc) => {
      const data = doc.data();
      const userSnap = await userRef(db, data.userId).get();
      const userData = userSnap.exists ? userSnap.data() : {};
      const taskSnap = await db.collection('tasks').doc(data.taskId).get();
      const taskData = taskSnap.exists ? taskSnap.data() : {};
      return {
        id: doc.id, ...data,
        userName: userData.firstName ? `${userData.firstName} ${userData.lastName || ''}`.trim() : (userData.username || 'Unknown User'),
        userTelegramId: data.userId, userPhotoUrl: userData.photoUrl || null,
        userProfile: {
          telegramId: data.userId, username: userData.username || null, firstName: userData.firstName || null,
          lastName: userData.lastName || null, photoUrl: userData.photoUrl || null, status: userData.status || 'unknown',
          balance: Number(userData.balance || 0), totalEarnings: Number(userData.totalEarnings || 0),
          completedTasks: Number(userData.completedTasks || 0), pendingTasks: Number(userData.pendingTasks || 0),
          createdAt: userData.createdAt || null, lastLogin: userData.lastLogin || null
        },
        taskTitle: taskData.title || 'Deleted Task', taskReward: taskData.reward || data.reward || 0
      };
    }));
    submissions.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.json({ success: true, data: submissions });
  } catch (error) { sendError(res, error, 'Could not load task submissions.'); }
});

app.post('/api/admin/task-submissions/:id', adminAuth, async (req, res) => {
  try {
    const status = req.body.status;
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ success: false, error: 'Invalid status.' });
    const db = getDb(); const subRef = db.collection('taskSubmissions').doc(req.params.id);
    await db.runTransaction(async (tx) => {
      const subSnap = await tx.get(subRef); if (!subSnap.exists) throw new Error('NOT_FOUND');
      const sub = subSnap.data(); if (sub.status !== 'pending') throw new Error('ALREADY_PROCESSED');
      const uRef = userRef(db, sub.userId); const userSnap = await tx.get(uRef);
      if (!userSnap.exists) throw new Error('USER_NOT_FOUND');
      const uData = userSnap.data(); const now = new Date().toISOString(); const reward = Number(sub.reward || 0);
      tx.update(subRef, { status, updatedAt: now });
      if (status === 'approved') {
        tx.update(uRef, { balance: Number(uData.balance || 0) + reward, totalEarnings: Number(uData.totalEarnings || 0) + reward, completedTasks: Number(uData.completedTasks || 0) + 1, pendingTasks: Math.max(0, Number(uData.pendingTasks || 0) - 1) });
        const tRef = db.collection('transactions').doc();
        tx.create(tRef, { userId: sub.userId, type: 'task_reward', amount: reward, status: 'completed', note: `Task reward: ${sub.taskId}`, createdAt: now });
      } else {
        tx.update(uRef, { pendingTasks: Math.max(0, Number(uData.pendingTasks || 0) - 1) });
      }
    });
    res.json({ success: true, message: `Task ${status}.` });
  } catch (error) {
    const map = { NOT_FOUND: [404, 'Submission not found.'], ALREADY_PROCESSED: [409, 'Already processed.'], USER_NOT_FOUND: [404, 'User not found.'] };
    const [code, msg] = map[error.message] || [500, 'Could not process submission.'];
    res.status(code).json({ success: false, error: msg });
  }
});

app.get('/api/admin/withdrawals', adminAuth, async (req, res) => {
  try { const snap = await getDb().collection('withdrawals').orderBy('createdAt', 'desc').get(); res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) }); }
  catch (error) { sendError(res, error, 'Could not load withdrawals.'); }
});

app.post('/api/admin/withdrawals/:id', adminAuth, async (req, res) => {
  try {
    const status = req.body.status;
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ success: false, error: 'Invalid status.' });
    const db = getDb(); const wRef = db.collection('withdrawals').doc(req.params.id);
    await db.runTransaction(async tx => {
      const withdrawal = await tx.get(wRef); if (!withdrawal.exists) throw new Error('NOT_FOUND');
      const data = withdrawal.data(); if (data.status !== 'pending') throw new Error('ALREADY_PROCESSED');
      const uRef = userRef(db, data.userId); const user = await tx.get(uRef);
      if (!user.exists) throw new Error('USER_NOT_FOUND');
      const now = new Date().toISOString();
      tx.update(wRef, { status, updatedAt: now });
      if (status === 'rejected') tx.update(uRef, { balance: Number(user.data().balance || 0) + Number(data.amount || 0) });
      else tx.update(uRef, { withdrawnAmount: Number(user.data().withdrawnAmount || 0) + Number(data.amount || 0) });
      const transaction = db.collection('transactions').doc();
      tx.create(transaction, { userId: data.userId, type: 'withdrawal', amount: status === 'rejected' ? Number(data.amount) : -Number(data.amount), status, note: `Withdrawal ${status}`, referenceId: wRef.id, createdAt: now });
    });
    res.json({ success: true });
  } catch (error) {
    const map = { NOT_FOUND: [404, 'Withdrawal not found.'], ALREADY_PROCESSED: [409, 'Already processed.'], USER_NOT_FOUND: [404, 'Withdrawal user not found.'] };
    const [status, message] = map[error.message] || [500, 'Could not process withdrawal.'];
    res.status(status).json({ success: false, error: message });
  }
});

app.get('/api/admin/ads', adminAuth, async (req, res) => {
  try { const snap = await getDb().collection('advertisements').get(); res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) }); }
  catch (error) { sendError(res, error, 'Could not load ads.'); }
});

app.post('/api/admin/ads', adminAuth, async (req, res) => {
  try {
    const title = String(req.body.title || '').trim(); const url = new URL(String(req.body.url || ''));
    const bannerUrl = String(req.body.bannerUrl || '').trim(); const reward = Number(req.body.reward); const duration = Number(req.body.duration);
    if (!title || !['http:', 'https:'].includes(url.protocol) || !Number.isFinite(reward) || reward <= 0 || reward > 1000 || !Number.isInteger(duration) || duration < 20 || duration > 300) return res.status(400).json({ success: false, error: 'Invalid ad fields.' });
    const ref = getDb().collection('advertisements').doc();
    await ref.set({ id: ref.id, title, url: url.toString(), bannerUrl, reward, duration, status: 'active', createdAt: new Date().toISOString() });
    res.json({ success: true, data: { id: ref.id } });
  } catch (error) { sendError(res, error, 'Could not create ad.'); }
});

app.delete('/api/admin/ads/:id', adminAuth, async (req, res) => {
  try { await getDb().collection('advertisements').doc(req.params.id).delete(); res.json({ success: true }); }
  catch (error) { sendError(res, error, 'Could not delete ad.'); }
});

app.get('/api/admin/live-withdrawals', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('liveWithdrawals').orderBy('createdAt', 'desc').limit(50).get();
    res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
  } catch (error) { sendError(res, error, 'Could not load live withdrawals.'); }
});

app.post('/api/admin/live-withdrawals', adminAuth, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim(); const amount = Number(req.body.amount);
    if (!name || !Number.isFinite(amount) || amount <= 0) return res.status(400).json({ success: false, error: 'Invalid name or amount' });
    const ref = getDb().collection('liveWithdrawals').doc();
    await ref.set({ id: ref.id, name, amount, method: req.body.method || 'bKash', createdAt: new Date().toISOString() });
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not add live withdrawal.'); }
});

app.delete('/api/admin/live-withdrawals/:id', adminAuth, async (req, res) => {
  try { await getDb().collection('liveWithdrawals').doc(req.params.id).delete(); res.json({ success: true }); }
  catch (error) { sendError(res, error, 'Could not delete live withdrawal.'); }
});

app.post('/api/admin/notifications', adminAuth, async (req, res) => {
  try {
    const title = String(req.body.title || '').trim(); const message = String(req.body.message || '').trim(); const target = String(req.body.target || 'all');
    if (!title || !message) return res.status(400).json({ success: false, error: 'Title and message required' });
    const ref = getDb().collection('notifications').doc();
    await ref.set({ id: ref.id, title, message, target, createdAt: new Date().toISOString(), status: 'active' });
    res.json({ success: true, message: 'Notification sent' });
  } catch (error) { sendError(res, error, 'Could not send notification.'); }
});

app.get('/api/admin/notifications', adminAuth, async (req, res) => {
  try { const snap = await getDb().collection('notifications').orderBy('createdAt', 'desc').limit(50).get(); res.json({ success: true, data: snap.docs.map(d => d.data()) }); }
  catch (error) { sendError(res, error, 'Could not load notifications.'); }
});

app.delete('/api/admin/notifications/:id', adminAuth, async (req, res) => {
  try { await getDb().collection('notifications').doc(req.params.id).delete(); res.json({ success: true }); }
  catch (error) { sendError(res, error, 'Could not delete notification.'); }
});

app.get('/api/admin/ad-placements', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('adPlacements').get(); const data = {};
    snap.forEach(doc => { if (AD_PLACEMENT_SLOTS.has(doc.id)) data[doc.id] = { slot: doc.id, ...doc.data() }; });
    res.json({ success: true, data });
  } catch (error) { sendError(res, error, 'Could not load ad placements.'); }
});

app.put('/api/admin/ad-placements/:slot', adminAuth, async (req, res) => {
  try {
    const slot = String(req.params.slot || ''); if (!AD_PLACEMENT_SLOTS.has(slot)) return res.status(400).json({ success: false, error: 'Unknown ad placement slot.' });
    const label = String(req.body.label || 'Advertisement').trim().slice(0, 60); const html = String(req.body.html || ''); const enabled = req.body.enabled === true;
    if (html.length > 50000) return res.status(400).json({ success: false, error: 'Ad HTML must be 50 KB or less.' });
    await getDb().collection('adPlacements').doc(slot).set({ slot, label, html, enabled, updatedAt: new Date().toISOString() }, { merge: true });
    res.json({ success: true, message: `Ad placement "${slot}" saved.` });
  } catch (error) { sendError(res, error, 'Could not save ad placement.'); }
});

app.delete('/api/admin/ad-placements/:slot', adminAuth, async (req, res) => {
  try {
    const slot = String(req.params.slot || ''); if (!AD_PLACEMENT_SLOTS.has(slot)) return res.status(400).json({ success: false, error: 'Unknown ad placement slot.' });
    await getDb().collection('adPlacements').doc(slot).delete(); res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not remove ad placement.'); }
});

// --- NEW ADMIN ENDPOINTS ---
app.get('/api/admin/banners', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('banners').orderBy('createdAt', 'desc').get();
    res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
  } catch (error) { sendError(res, error, 'Could not load banners.'); }
});

app.post('/api/admin/banners', adminAuth, async (req, res) => {
  try {
    const { title, description, imageUrl, linkUrl } = req.body;
    const ref = getDb().collection('banners').doc();
    await ref.set({
      title: String(title || ''), description: String(description || ''),
      imageUrl: String(imageUrl || ''), linkUrl: String(linkUrl || ''),
      createdAt: new Date().toISOString()
    });
    res.json({ success: true, id: ref.id });
  } catch (error) { sendError(res, error, 'Could not create banner.'); }
});

app.delete('/api/admin/banners/:id', adminAuth, async (req, res) => {
  try {
    await getDb().collection('banners').doc(req.params.id).delete();
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not delete banner.'); }
});

app.get('/api/admin/faq', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('faqs').get();
    res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
  } catch (error) { sendError(res, error, 'Could not load FAQs.'); }
});

app.post('/api/admin/faq', adminAuth, async (req, res) => {
  try {
    const { question, answer } = req.body;
    const ref = getDb().collection('faqs').doc();
    await ref.set({ question: String(question || ''), answer: String(answer || ''), createdAt: new Date().toISOString() });
    res.json({ success: true, id: ref.id });
  } catch (error) { sendError(res, error, 'Could not add FAQ.'); }
});

app.delete('/api/admin/faq/:id', adminAuth, async (req, res) => {
  try {
    await getDb().collection('faqs').doc(req.params.id).delete();
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not delete FAQ.'); }
});

app.get('/api/admin/support/chats', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('supportMessages').orderBy('createdAt', 'desc').get();
    const usersMap = new Map();
    snap.forEach(doc => {
      const data = doc.data();
      if (!usersMap.has(data.userId)) {
        usersMap.set(data.userId, { userId: data.userId, firstName: data.firstName || 'User', lastMessage: data.message, lastTime: data.createdAt });
      }
    });
    res.json({ success: true, data: Array.from(usersMap.values()) });
  } catch (error) { sendError(res, error, 'Could not load chats.'); }
});

app.get('/api/admin/support/messages/:userId', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('supportMessages')
      .where('userId', '==', req.params.userId)
      .orderBy('createdAt', 'asc').get();
    res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
  } catch (error) { sendError(res, error, 'Could not load messages.'); }
});

app.post('/api/admin/support/reply', adminAuth, async (req, res) => {
  try {
    const { userId, message } = req.body;
    if (!userId || !message) return res.status(400).json({ success: false, error: 'Missing fields' });
    const ref = getDb().collection('supportMessages').doc();
    await ref.set({
      userId, message: String(message), sender: 'admin', createdAt: new Date().toISOString()
    });
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not send reply.'); }
});

app.get('/api/admin/announcement', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('appConfig').doc('announcement').get();
    res.json({ success: true, data: snap.exists ? snap.data() : {} });
  } catch (error) { sendError(res, error, 'Could not load announcement.'); }
});

app.post('/api/admin/announcement', adminAuth, async (req, res) => {
  try {
    const { title, message, active } = req.body;
    await getDb().collection('appConfig').doc('announcement').set({
      title: String(title || ''), message: String(message || ''), active: active === true,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not save announcement.'); }
});

app.get('/api/admin/withdraw-fees', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('appConfig').doc('withdrawFees').get();
    res.json({ success: true, data: snap.exists ? snap.data() : DEFAULT_FEES });
  } catch (error) { sendError(res, error, 'Could not load fees.'); }
});

app.put('/api/admin/withdraw-fees', adminAuth, async (req, res) => {
  try {
    const { defaultFee, bKash, Nagad, USDT, LTC, ETH } = req.body;
    await getDb().collection('appConfig').doc('withdrawFees').set({
      default: Number(defaultFee), bKash: Number(bKash), Nagad: Number(Nagad),
      USDT: Number(USDT), LTC: Number(LTC), ETH: Number(ETH), updatedAt: new Date().toISOString()
    }, { merge: true });
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not save fees.'); }
});

app.get('/api/admin/channels', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('appConfig').doc('channels').get();
    res.json({ success: true, data: snap.exists ? (snap.data().list || []) : [] });
  } catch (error) { sendError(res, error, 'Could not load channels.'); }
});

app.post('/api/admin/channels', adminAuth, async (req, res) => {
  try {
    const { channels } = req.body;
    if (!Array.isArray(channels)) return res.status(400).json({ success: false, error: 'Invalid channels format' });
    await getDb().collection('appConfig').doc('channels').set({ list: channels }, { merge: true });
    await getDb().collection('appConfig').doc('settings').set({ channels }, { merge: true });
    res.json({ success: true });
  } catch (error) { sendError(res, error, 'Could not save channels.'); }
});

app.get('/api/admin/settings', adminAuth, async (req, res) => {
  try { const snap = await getDb().collection('appConfig').doc('settings').get(); res.json({ success: true, data: { ...DEFAULT_APP_SETTINGS, ...(snap.exists ? snap.data() : {}) } }); }
  catch (error) { sendError(res, error, 'Could not load settings.'); }
});

app.put('/api/admin/settings', adminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const settings = {
      appName: String(body.appName || 'EarnWallet').trim().slice(0, 60),
      maintenance: body.maintenance === true,
      maintenanceMessage: String(body.maintenanceMessage || DEFAULT_APP_SETTINGS.maintenanceMessage).trim().slice(0, 500),
      supportUrl: Array.isArray(body.supportUrl) ? body.supportUrl : (body.supportUrl ? [body.supportUrl] : []),
      channels: Array.isArray(body.channels) ? body.channels.map(c => String(c).trim()) : DEFAULT_APP_SETTINGS.channels,
      minWithdraw: Number(body.minWithdraw),
      requiredReferrals: Number(body.requiredReferrals || 0)
    };
    if (!Number.isFinite(settings.minWithdraw) || settings.minWithdraw < 1) return res.status(400).json({ success: false, error: 'Invalid minimum withdrawal.' });
    if (!Number.isFinite(settings.requiredReferrals) || settings.requiredReferrals < 0) return res.status(400).json({ success: false, error: 'Invalid required referrals.' });
    
    await getDb().collection('appConfig').doc('settings').set({ ...settings, updatedAt: new Date().toISOString() }, { merge: true });
    res.json({ success: true, data: settings });
  } catch (error) { sendError(res, error, 'Could not save settings.'); }
});

app.get('/api/admin/payment-settings', adminAuth, async (req, res) => {
  try { const snap = await getDb().collection('appConfig').doc('payments').get(); res.json({ success: true, data: { ...DEFAULT_PAYMENT_SETTINGS, ...(snap.exists ? snap.data() : {}) } }); }
  catch (error) { sendError(res, error, 'Could not load payment settings.'); }
});

app.put('/api/admin/payment-settings', adminAuth, async (req, res) => {
  try {
    const body = req.body || {}; const methods = {};
    for (const method of ['bKash', 'Nagad', 'USDT', 'LTC', 'ETH']) {
      methods[method] = { enabled: body[method]?.enabled === true, label: body[method]?.label || method };
    }
    await getDb().collection('appConfig').doc('payments').set({ ...methods, updatedAt: new Date().toISOString() }, { merge: true });
    res.json({ success: true, data: methods });
  } catch (error) { sendError(res, error, 'Could not save payment settings.'); }
});

// ==========================================
// FRONTEND SERVING & START
// ==========================================
app.get('/admin', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin.html')));
app.use(express.static(PUBLIC_DIR));
app.get('*', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

app.listen(PORT, () => {
  console.log(`EarnWallet server running on port ${PORT}`);
  configureTelegramWebhook();
});