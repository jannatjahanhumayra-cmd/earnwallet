/**
 * EarnWallet server
 * - Worker Mini App API   : /api/*
 * - Publisher Mini App API: /api/publisher/*
 * - Admin panel API       : /api/admin/*  (Bearer session token)
 * Configuration comes from environment variables (see RENDER_SETUP_BN.md).
 */
require('dotenv').config();

const express = require('express');
const path = require('path');
const cors = require('cors');
const crypto = require('crypto');
const admin = require('firebase-admin');

const app = express();
const PORT = process.env.PORT || 10000;
const PUBLIC_DIR = path.join(__dirname, 'backend', 'public');

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(cors());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  if (req.path === '/admin' || req.path.startsWith('/api/admin')) {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});
// In-memory rate limiter (per IP, per bucket)
const rateBuckets = new Map();
function rateLimit(name, max, windowMs) {
  return (req, res, next) => {
    const key = `${name}:${req.ip}`, now = Date.now();
    let b = rateBuckets.get(key);
    if (!b || b.resetAt < now) { b = { count: 0, resetAt: now + windowMs }; rateBuckets.set(key, b); }
    if (++b.count > max) { res.setHeader('Retry-After', Math.ceil((b.resetAt - now) / 1000)); return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' }); }
    next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, b] of rateBuckets) if (b.resetAt < now) rateBuckets.delete(k); }, 60 * 1000).unref();
app.use('/api/admin', rateLimit('admin', 240, 60 * 1000));
app.use('/api', rateLimit('api', 600, 60 * 1000));
app.use(express.json({ limit: '2mb', verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); } }));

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
const PUBLISHER_BOT_TOKEN = process.env.PUBLISHER_BOT_TOKEN || '';
const PUBLISHER_BOT_USERNAME = String(process.env.PUBLISHER_BOT_USERNAME || '').replace(/^@/, '');
const ADMIN_SESSION_SECRET = String(process.env.ADMIN_SESSION_SECRET || '');
const ADMIN_ID = String(process.env.ADMIN_TELEGRAM_ID || '');

const WEB_ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const WEB_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const MIN_WITHDRAW = Number(process.env.MIN_WITHDRAW || 100);
const REFERRAL_BONUS = Number(process.env.REFERRAL_BONUS || 0);
const REQUIRED_REFERRAL_ADS = 20;

const TELEGRAM_BOT_USERNAME = String(process.env.TELEGRAM_BOT_USERNAME || 'EarnWalle_tBot').replace(/^@/, '');
const PUBLIC_APP_URL = String(process.env.RENDER_EXTERNAL_URL || 'https://earnwallet.onrender.com').replace(/\/$/, '');

const WEBHOOK_SECRET = BOT_TOKEN ? crypto.createHmac('sha256', BOT_TOKEN).update('EarnWalletBotWebhook2026').digest('hex').slice(0, 48) : '';
const WEBHOOK_PATH = WEBHOOK_SECRET ? `/telegram/webhook/${WEBHOOK_SECRET}` : '';
const PUBLISHER_WEBHOOK_SECRET = PUBLISHER_BOT_TOKEN ? crypto.createHmac('sha256', PUBLISHER_BOT_TOKEN).update('EarnWalletPublisherWebhook2026').digest('hex').slice(0, 48) : '';
const PUBLISHER_WEBHOOK_PATH = PUBLISHER_WEBHOOK_SECRET ? `/telegram/publisher-webhook/${PUBLISHER_WEBHOOK_SECRET}` : '';

const DEFAULT_APP_SETTINGS = {
  appName: 'EarnWallet',
  maintenance: false,
  maintenanceMessage: 'We are currently updating EarnWallet.',
  supportUrl: [],
  channels: ['https://t.me/EarnWallet_Official'],
  minWithdraw: MIN_WITHDRAW,
  requiredReferrals: 20
};

const DEFAULT_PAYMENT_SETTINGS = {
  PayPal: { enabled: true, label: 'PayPal' },
  USDT: { enabled: true, label: 'USDT (Crypto)' }
};

const DEFAULT_FEES = { default: 1, PayPal: 1, USDT: 1 };

const DEFAULT_HOME_CONFIG = {
  staticBannerUrl: '',
  staticBannerLink: '',
  staticBannerTitle: '',
  liveWithdrawalsEnabled: true,
  publisherButtonUrl: '',
  publisherButtonLabel: 'Become Publisher'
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
// PUBLISHER MINI APP AUTHENTICATION
// ==========================================
async function publisherAuth(req, res, next) {
  const user = verifyInitData(readInitData(req), PUBLISHER_BOT_TOKEN);
  if (!user?.id) return res.status(401).json({ success: false, error: 'Publisher Telegram authentication failed.' });
  req.publisherUser = { id: String(user.id), username: user.username || null, firstName: user.first_name || null, lastName: user.last_name || null };
  try {
    const snap = await getDb().collection('publisherAccounts').doc(req.publisherUser.id).get();
    if (snap.exists && snap.data().status === 'blocked') return res.status(403).json({ success: false, error: 'Publisher account is blocked.' });
  } catch (error) { return sendError(res, error, 'Could not verify publisher account.'); }
  next();
}

// ==========================================
// BROWSER ADMIN SESSION AUTHENTICATION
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
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
async function adminAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return res.status(401).json({ success: false, error: 'Authentication required' });
  const session = verifyAdminSession(authHeader.slice(7).trim());
  if (!session || session.email !== WEB_ADMIN_EMAIL) return res.status(401).json({ success: false, error: 'Admin session is invalid or expired. Please log in again.' });
  req.adminUser = { type: 'browser', email: session.email };
  if (req.method !== 'GET') {
    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      getDb().collection('adminAuditLog').add({ email: session.email, method: req.method, path: req.originalUrl.split('?')[0], ip: String(req.ip || ''), createdAt: new Date().toISOString() }).catch(() => {});
    });
  }
  return next();
}

// ==========================================
// BROWSER ADMIN LOGIN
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
  if (!safeEqual(email, WEB_ADMIN_EMAIL) | !safeEqual(password, WEB_ADMIN_PASSWORD)) {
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

async function publisherTelegramApi(method, payload = {}) {
  if (!PUBLISHER_BOT_TOKEN) throw new Error('PUBLISHER_BOT_TOKEN is missing.');
  const response = await fetch(`https://api.telegram.org/bot${PUBLISHER_BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.description || 'Publisher Telegram API request failed.');
  return result.result;
}
async function configurePublisherWebhook() {
  if (!PUBLISHER_BOT_TOKEN || !PUBLISHER_WEBHOOK_PATH) return;
  try {
    const info = await publisherTelegramApi('getMe');
    if (PUBLISHER_BOT_USERNAME && String(info.username || '').toLowerCase() !== PUBLISHER_BOT_USERNAME.toLowerCase()) { console.error('Publisher bot username mismatch.'); return; }
    await publisherTelegramApi('setWebhook', { url: `${PUBLIC_APP_URL}${PUBLISHER_WEBHOOK_PATH}`, secret_token: PUBLISHER_WEBHOOK_SECRET, allowed_updates: ['message'], drop_pending_updates: false });
    console.log('Publisher Bot webhook configured.');
  } catch (error) { console.error('Publisher webhook setup failed:', error.message); }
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

if (PUBLISHER_WEBHOOK_PATH) {
  app.post(PUBLISHER_WEBHOOK_PATH, async (req, res) => {
    if (req.get('X-Telegram-Bot-Api-Secret-Token') !== PUBLISHER_WEBHOOK_SECRET) return res.sendStatus(401);
    res.sendStatus(200);
    try {
      const message = req.body?.message; const from = message?.from; const chatId = message?.chat?.id;
      if (!from?.id || from.is_bot || !chatId || !/^\/start(?:@\w+)?(?:\s|$)/i.test(String(message.text || ''))) return;
      const appUrl = `${PUBLIC_APP_URL}/publisher`;
      await publisherTelegramApi('sendMessage', { chat_id: chatId, text: `Welcome to Earn Wallet Publisher, ${from.first_name || 'Publisher'}!\nCreate campaigns and manage your task budget here.`, reply_markup: { inline_keyboard: [[{ text: 'Open Publisher App', web_app: { url: appUrl } }]] } });
    } catch (error) { console.error('Publisher /start failed:', error.message); }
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
    const [settingsSnap, paymentSnap, feeSnap, annSnap, homeCfgSnap] = await Promise.all([
      db.collection('appConfig').doc('settings').get(),
      db.collection('appConfig').doc('payments').get(),
      db.collection('appConfig').doc('withdrawFees').get(),
      db.collection('appConfig').doc('announcement').get(),
      db.collection('appConfig').doc('homeConfig').get()
    ]);

    const settings = { ...DEFAULT_APP_SETTINGS, ...(settingsSnap.exists ? settingsSnap.data() : {}) };
    const payments = { ...DEFAULT_PAYMENT_SETTINGS, ...(paymentSnap.exists ? paymentSnap.data() : {}) };
    const withdrawFees = feeSnap.exists ? feeSnap.data() : DEFAULT_FEES;
    const announcement = annSnap.exists ? annSnap.data() : { active: false };
    const homeConfig = { ...DEFAULT_HOME_CONFIG, ...(homeCfgSnap.exists ? homeCfgSnap.data() : {}) };

    res.json({ success: true, data: {
      appName: settings.appName, maintenance: settings.maintenance === true, maintenanceMessage: settings.maintenanceMessage,
      supportUrl: settings.supportUrl || [], channels: settings.channels || [], minWithdraw: settings.minWithdraw,
      requiredReferrals: settings.requiredReferrals !== undefined ? settings.requiredReferrals : 20,
      payments, withdrawFees, announcement, homeConfig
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
    // Hide every task this user has submitted, regardless of review status.
    // A rejected submission is also hidden because the user has already submitted it once.
    const submittedTaskIds = new Set(submissions.docs.map(d => String(d.data().taskId || '')));
    res.json({ success: true, data: tasks.docs
      .filter(d => !submittedTaskIds.has(d.id))
      .filter(d => {
        const x = d.data();
        return !(x.publisherId && Number(x.slots || 0) > 0 && Number(x.reservedSlots || 0) >= Number(x.slots));
      })
      .map(d => {
        const x = d.data();
        return { id: d.id, ...x, instruction: String(x.instruction || ''), logoUrl: String(x.logoUrl || '') };
      })
    });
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
      const taskRef = db.collection('tasks').doc(req.params.id);
      const [old, user, freshTask] = await Promise.all([tx.get(ref), tx.get(userRef(db, uid)), tx.get(taskRef)]);
      if (old.exists) throw new Error('ALREADY_SUBMITTED');
      if (!user.exists) throw new Error('USER_NOT_FOUND');
      if (!freshTask.exists || freshTask.data().status !== 'active') throw new Error('TASK_UNAVAILABLE');
      const taskData = freshTask.data();
      if (Number(taskData.slots || 0) > 0 && Number(taskData.reservedSlots || 0) >= Number(taskData.slots)) throw new Error('TASK_FULL');
      tx.create(ref, { userId: uid, taskId: req.params.id, publisherId: taskData.publisherId || null, proof, status: 'pending', reward: Number(taskData.reward || 0), createdAt: new Date().toISOString() });
      tx.update(userRef(db, uid), { pendingTasks: Number(user.data().pendingTasks || 0) + 1 });
      if (taskData.publisherId) tx.update(taskRef, { reservedSlots: Number(taskData.reservedSlots || 0) + 1 });
    });
    res.json({ success: true, message: 'Task submitted for review.' });
  } catch (error) {
    if (error.message === 'ALREADY_SUBMITTED') return res.status(409).json({ success: false, error: 'You have already submitted this task.' });
    if (error.message === 'TASK_FULL') return res.status(409).json({ success: false, error: 'All task slots have been reserved.' });
    if (error.message === 'TASK_UNAVAILABLE') return res.status(404).json({ success: false, error: 'Task unavailable.' });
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
    const currentMax = settingsSnap.exists ? Number(settingsSnap.data().maxWithdraw || 10000000) : 10000000;
    const reqRef = settingsSnap.exists && settingsSnap.data().requiredReferrals !== undefined ? Number(settingsSnap.data().requiredReferrals) : 20;
    const payments = { ...DEFAULT_PAYMENT_SETTINGS, ...(paymentSnap.exists ? paymentSnap.data() : {}) };
    const paymentKey = method === 'PayPal' ? 'PayPal' : method === 'USDT' ? 'USDT' : null;
    if (!paymentKey || payments[paymentKey]?.enabled !== true) return res.status(400).json({ success: false, error: 'This payment method is currently unavailable.' });
    if (!Number.isFinite(amount) || amount < currentMin) return res.status(400).json({ success: false, error: `Minimum withdrawal is ${currentMin}.` });
    if (amount > currentMax) return res.status(400).json({ success: false, error: `Maximum withdrawal is ${currentMax}.` });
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
      tx.create(wRef, { id: wRef.id, userId: uid, telegramId: uid, amount, method, account, status: 'pending', balanceDeducted: true, createdAt: now });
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
    const db = getDb();
    await requireActiveUser(db, req.telegramUser.id);
    const cfgSnap = await db.collection('appConfig').doc('homeConfig').get();
    const homeConfig = { ...DEFAULT_HOME_CONFIG, ...(cfgSnap.exists ? cfgSnap.data() : {}) };
    if (homeConfig.liveWithdrawalsEnabled !== true) {
      return res.json({ success: true, data: [] });
    }
    const snap = await db.collection('liveWithdrawals').orderBy('createdAt', 'desc').limit(20).get();
    res.json({ success: true, data: snap.docs.map(d => d.data()) });
  } catch (error) { sendError(res, error, 'Could not load live withdrawals.'); }
});

// ==========================================
// ADMIN ENDPOINTS
// ==========================================
app.get('/api/admin/audit-log', adminAuth, async (req, res) => {
  try { const snap = await getDb().collection('adminAuditLog').orderBy('createdAt', 'desc').limit(100).get(); res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) }); }
  catch (error) { sendError(res, error, 'Could not load audit log.'); }
});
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
  try { const ref=getDb().collection('tasks').doc(req.params.id); const snap=await ref.get(); if(!snap.exists) return res.status(404).json({success:false,error:'Task not found.'}); if(snap.data().publisherId) return res.status(409).json({success:false,error:'Publisher campaigns are retained for financial audit and cannot be deleted.'}); await ref.delete(); res.json({ success: true }); }
  catch (error) { sendError(res, error, 'Could not delete task.'); }
});

app.patch('/api/admin/tasks/:id', adminAuth, async (req, res) => {
  try {
    const db = getDb(); const ref = db.collection('tasks').doc(req.params.id); const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ success: false, error: 'Task not found' });
    const updates = {};
    if (snap.data().publisherId && (req.body.reward !== undefined || req.body.slots !== undefined)) return res.status(409).json({success:false,error:'Publisher campaign reward and slots are locked after budget reservation.'});
    if (req.body.title !== undefined) updates.title = String(req.body.title).trim();
    if (req.body.instruction !== undefined) updates.instruction = String(req.body.instruction).trim();
    if (req.body.url !== undefined) updates.url = String(req.body.url).trim();
    if (req.body.logoUrl !== undefined) updates.logoUrl = String(req.body.logoUrl).trim();
    if (req.body.reward !== undefined) updates.reward = Number(req.body.reward);
    if (req.body.requiresProof !== undefined) updates.requiresProof = req.body.requiresProof === true;
    if (req.body.status !== undefined) { if (snap.data().publisherId && req.body.status === 'cancelled') return res.status(409).json({success:false,error:'Use the Publisher campaign cancel action to calculate refunds.'}); if(snap.data().publisherId && snap.data().status==='cancelled' && req.body.status==='active') return res.status(409).json({success:false,error:'Cancelled campaigns cannot be reactivated.'}); updates.status = String(req.body.status); }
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
      const taskRef = db.collection('tasks').doc(sub.taskId); const taskSnap = await tx.get(taskRef);
      if (!userSnap.exists) throw new Error('USER_NOT_FOUND');
      const uData = userSnap.data(); const taskData = taskSnap.exists ? taskSnap.data() : {}; const publisherRefDoc = taskData.publisherId ? db.collection('publisherAccounts').doc(String(taskData.publisherId)) : null; const publisherSnap = publisherRefDoc ? await tx.get(publisherRefDoc) : null; const now = new Date().toISOString(); const reward = Number(sub.reward || 0);
      tx.update(subRef, { status, updatedAt: now, reviewedByAdmin: true });
      if (status === 'approved') {
        tx.update(uRef, { balance: Number(uData.balance || 0) + reward, totalEarnings: Number(uData.totalEarnings || 0) + reward, completedTasks: Number(uData.completedTasks || 0) + 1, pendingTasks: Math.max(0, Number(uData.pendingTasks || 0) - 1) });
        const tRef = db.collection('transactions').doc();
        tx.create(tRef, { userId: sub.userId, type: 'task_reward', amount: reward, status: 'completed', note: `Task reward: ${sub.taskId}`, createdAt: now });
        if (taskSnap.exists && taskData.publisherId && Number(taskData.platformProfit || 0) > 0) tx.create(db.collection('platformTransactions').doc(), {type:'task_profit',amount:Number(taskData.platformProfit),taskId:sub.taskId,submissionId:subRef.id,publisherId:taskData.publisherId,createdAt:now});
        if (taskSnap.exists && taskData.publisherId) { const slotCost=Number((Number(taskData.reward||0)+Number(taskData.platformProfit||0)).toFixed(2)); tx.update(taskRef, { completedSlots: Number(taskData.completedSlots || 0) + 1, reservedBudget:Number(Math.max(0,Number(taskData.reservedBudget||0)-slotCost).toFixed(2)), spentBudget:Number((Number(taskData.spentBudget||0)+slotCost).toFixed(2)), updatedAt: now, ...(Number(taskData.completedSlots || 0) + 1 >= Number(taskData.slots || 1) ? {status:'completed'} : {}) }); }
      } else {
        tx.update(uRef, { pendingTasks: Math.max(0, Number(uData.pendingTasks || 0) - 1) });
        if (taskSnap.exists && taskData.publisherId) { tx.update(taskRef, { reservedSlots: Math.max(0, Number(taskData.reservedSlots || 0) - 1), updatedAt: now }); if (taskData.status === 'cancelled' && publisherSnap?.exists) { const refundCents=Math.round((Number(taskData.reward||0)+Number(taskData.platformProfit||0))*100); tx.update(taskRef,{reservedBudget:Number(Math.max(0,Number(taskData.reservedBudget||0)-refundCents/100).toFixed(2))}); const pub=publisherSnap.data(); if(refundCents>0){ tx.update(publisherRefDoc,{balance:Number(((Number(pub.balance||0)*100+refundCents)/100).toFixed(2)),totalSpent:Number(Math.max(0,(Number(pub.totalSpent||0)*100-refundCents)/100).toFixed(2))}); tx.create(db.collection('publisherTransactions').doc(),{publisherId:taskData.publisherId,type:'task_refund_after_review',amount:refundCents/100,taskId:sub.taskId,submissionId:subRef.id,status:'completed',createdAt:now}); } } }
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
      // Detect whether the request-time debit already happened, including legacy requests.
      const ledgerSnap = await tx.get(db.collection('transactions').where('referenceId', '==', wRef.id));
      const wasDeducted = data.balanceDeducted === true || ledgerSnap.docs.some(d => d.data().type === 'withdrawal' && d.data().status === 'pending' && Number(d.data().amount || 0) < 0);
      const amount = Number(data.amount || 0);
      const now = new Date().toISOString();
      tx.update(wRef, { status, balanceDeducted: wasDeducted, updatedAt: now });
      if (status === 'rejected') {
        if (wasDeducted) tx.update(uRef, { balance: Number(user.data().balance || 0) + amount });
      } else {
        // Reconcile legacy requests without charging twice.
        tx.update(uRef, { ...(wasDeducted ? {} : { balance: Number(user.data().balance || 0) - amount }), withdrawnAmount: Number(user.data().withdrawnAmount || 0) + amount });
      }
      const transaction = db.collection('transactions').doc();
      tx.create(transaction, { userId: data.userId, type: 'withdrawal', amount: status === 'rejected' ? (wasDeducted ? amount : 0) : -amount, status, note: `Withdrawal ${status}`, referenceId: wRef.id, createdAt: now });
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
    await ref.set({ id: ref.id, name, amount, method: req.body.method || 'USDT', createdAt: new Date().toISOString() });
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

// --- NEW: HOME CONFIG ADMIN ENDPOINTS ---
app.get('/api/admin/home-config', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('appConfig').doc('homeConfig').get();
    res.json({ success: true, data: { ...DEFAULT_HOME_CONFIG, ...(snap.exists ? snap.data() : {}) } });
  } catch (e) { sendError(res, e, 'Could not load home config.'); }
});

app.put('/api/admin/home-config', adminAuth, async (req, res) => {
  try {
    const b = req.body || {};
    const data = {
      staticBannerUrl: String(b.staticBannerUrl || ''),
      staticBannerLink: String(b.staticBannerLink || ''),
      staticBannerTitle: String(b.staticBannerTitle || ''),
      liveWithdrawalsEnabled: b.liveWithdrawalsEnabled === true,
      publisherButtonUrl: String(b.publisherButtonUrl || ''),
      publisherButtonLabel: String(b.publisherButtonLabel || 'Become Publisher'),
      updatedAt: new Date().toISOString()
    };
    await getDb().collection('appConfig').doc('homeConfig').set(data, { merge: true });
    res.json({ success: true, data });
  } catch (e) { sendError(res, e, 'Could not save home config.'); }
});

app.get('/api/admin/withdraw-fees', adminAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('appConfig').doc('withdrawFees').get();
    res.json({ success: true, data: snap.exists ? snap.data() : DEFAULT_FEES });
  } catch (error) { sendError(res, error, 'Could not load fees.'); }
});

app.put('/api/admin/withdraw-fees', adminAuth, async (req, res) => {
  try {
    const { defaultFee, PayPal, USDT } = req.body;
    const values = [defaultFee, PayPal, USDT].map(Number);
    if (!values.every(v => Number.isFinite(v) && v >= 0 && v <= 100)) return res.status(400).json({success:false,error:'Fee values must be between 0 and 100.'});
    await getDb().collection('appConfig').doc('withdrawFees').set({ default: values[0], PayPal: values[1], USDT: values[2], updatedAt: new Date().toISOString() }, { merge: true });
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
      maxWithdraw: Number(body.maxWithdraw ?? 10000000),
      requiredReferrals: Number(body.requiredReferrals || 0)
    };
    if (!Number.isFinite(settings.minWithdraw) || settings.minWithdraw < 1 || !Number.isFinite(settings.maxWithdraw) || settings.maxWithdraw < settings.minWithdraw) return res.status(400).json({ success: false, error: 'Invalid withdrawal limits.' });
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
    for (const method of ['PayPal', 'USDT']) {
      methods[method] = { enabled: body[method]?.enabled === true, label: body[method]?.label || method };
    }
    await getDb().collection('appConfig').doc('payments').set({ ...methods, updatedAt: new Date().toISOString() }, { merge: true });
    res.json({ success: true, data: methods });
  } catch (error) { sendError(res, error, 'Could not save payment settings.'); }
});

// ==========================================
// PUBLISHER APP API
// ==========================================
app.post('/api/publisher/auth', publisherAuth, async (req, res) => {
  try {
    const db = getDb(), u = req.publisherUser, ref = db.collection('publisherAccounts').doc(u.id);
    const snap = await ref.get(); const now = new Date().toISOString();
    if (!snap.exists) await ref.create({ telegramId: u.id, username: u.username, firstName: u.firstName, lastName: u.lastName, balance: 0, totalDeposited: 0, totalSpent: 0, status: 'active', createdAt: now, lastLogin: now });
    else await ref.update({ username: u.username, firstName: u.firstName, lastName: u.lastName, lastLogin: now });
    const fresh = await ref.get(); res.json({ success: true, data: fresh.data() });
  } catch (error) { sendError(res, error, 'Publisher sign-in failed.'); }
});
app.get('/api/publisher/me', publisherAuth, async (req, res) => {
  try { const snap = await getDb().collection('publisherAccounts').doc(req.publisherUser.id).get(); if (!snap.exists) return res.status(404).json({ success:false,error:'Publisher account not found.' }); res.json({success:true,data:snap.data()}); }
  catch (error) { sendError(res,error,'Could not load publisher profile.'); }
});
app.get('/api/publisher/tasks', publisherAuth, async (req,res) => {
  try { const snap = await getDb().collection('tasks').where('publisherId','==',req.publisherUser.id).get(); const data=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))); res.json({success:true,data}); }
  catch(error){sendError(res,error,'Could not load your campaigns.');}
});
app.post('/api/publisher/tasks', publisherAuth, async (req,res) => {
  try {
    const db=getDb(), uid=req.publisherUser.id, body=req.body||{};
    const title=String(body.title||'').trim().slice(0,100), category=String(body.category||'other').trim().toLowerCase();
    const instruction=String(body.instruction||'').trim().slice(0,5000), url=String(body.url||'').trim().slice(0,1000);
    const slots=Math.floor(Number(body.slots)), reward=Number(body.reward);
    if(!title||!instruction||!Number.isInteger(slots)||slots<1||slots>100000||!Number.isFinite(reward)||reward<=0) return res.status(400).json({success:false,error:'Enter a title, instructions, positive reward and valid slot count.'});
    if(url && !/^https:\/\//i.test(url)) return res.status(400).json({success:false,error:'Task URL must use HTTPS.'});
    const settingsSnap=await db.collection('appConfig').doc('taskEconomics').get();
    const cfg=settingsSnap.exists?settingsSnap.data():{};
    const categoryCfg=(cfg.categories||{})[category]||{};
    const minReward=Number(categoryCfg.minReward ?? cfg.minReward ?? 0.01);
    const minBudget=Number(categoryCfg.minBudget ?? cfg.minBudget ?? 0.01);
    const maxReward=Number(categoryCfg.maxReward ?? cfg.maxReward ?? 1000000);
    const maxBudget=Number(categoryCfg.maxBudget ?? cfg.maxBudget ?? 1000000);
    const profitMode=categoryCfg.profitMode||cfg.profitMode||'fixed';
    const platformProfit=profitMode==='percent' ? reward*Number(categoryCfg.profitPercent ?? cfg.profitPercent ?? 0) / 100 : Number(categoryCfg.platformProfit ?? cfg.platformProfit ?? 0);
    const rewardCents=Math.round(reward*100); const profitCents=Math.round(platformProfit*100); const perSlotCents=rewardCents+profitCents; const totalBudgetCents=perSlotCents*slots; const perSlot=perSlotCents/100; const totalBudget=totalBudgetCents/100;
    if(rewardCents<Math.round(minReward*100) || rewardCents>Math.round(maxReward*100) || totalBudgetCents<Math.round(minBudget*100) || totalBudgetCents>Math.round(maxBudget*100) || !Number.isFinite(platformProfit) || profitCents<0) return res.status(400).json({success:false,error:'Budget or reward is below the current Admin minimum.'});
    const pubRef=db.collection('publisherAccounts').doc(uid), taskRef=db.collection('tasks').doc(); const now=new Date().toISOString();
    await db.runTransaction(async tx=>{
      const pub=await tx.get(pubRef); if(!pub.exists||pub.data().status!=='active') throw new Error('PUBLISHER_NOT_ACTIVE');
      const balanceCents=Math.round(Number(pub.data().balance||0)*100); if(balanceCents<totalBudgetCents) throw new Error('INSUFFICIENT_BALANCE');
      tx.update(pubRef,{balance:(balanceCents-totalBudgetCents)/100,totalSpent:(Math.round(Number(pub.data().totalSpent||0)*100)+totalBudgetCents)/100});
      tx.create(taskRef,{title,category,instruction,url,logoUrl:'',reward:rewardCents/100,platformProfit:profitCents/100,publisherId:uid,publisherName:pub.data().firstName||pub.data().username||`Publisher ${uid}`,slots,totalBudget,reservedBudget:totalBudget,completedSlots:0,status:'active',requiresProof:body.requiresProof!==false,createdAt:now,updatedAt:now});
      tx.create(db.collection('publisherTransactions').doc(),{publisherId:uid,type:'task_reservation',amount:-totalBudgetCents/100,taskId:taskRef.id,status:'completed',createdAt:now});
    });
    res.json({success:true,data:{id:taskRef.id,reward,platformProfit:Number(platformProfit.toFixed(2)),totalBudget}});
  } catch(error){ const map={INSUFFICIENT_BALANCE:[400,'Insufficient publisher balance. Please deposit first.'],PUBLISHER_NOT_ACTIVE:[403,'Publisher account is not active.']}; const [code,msg]=map[error.message]||[500,'Could not publish task.']; res.status(code).json({success:false,error:msg}); }
});
app.get('/api/publisher/submissions', publisherAuth, async (req,res)=>{
  try { const snap=await getDb().collection('taskSubmissions').where('publisherId','==',req.publisherUser.id).get(); const data=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))); res.json({success:true,data}); }
  catch(error){sendError(res,error,'Could not load submissions.');}
});
app.post('/api/publisher/submissions/:id', publisherAuth, async (req,res)=>{
  try {
    const status=String(req.body.status||''); if(!['approved','rejected'].includes(status)) return res.status(400).json({success:false,error:'Invalid decision.'});
    const db=getDb(), subRef=db.collection('taskSubmissions').doc(req.params.id);
    await db.runTransaction(async tx=>{
      const subSnap=await tx.get(subRef); if(!subSnap.exists) throw new Error('NOT_FOUND'); const sub=subSnap.data();
      if(String(sub.publisherId||'')!==req.publisherUser.id) throw new Error('FORBIDDEN'); if(sub.status!=='pending') throw new Error('ALREADY_PROCESSED');
      const taskRef=db.collection('tasks').doc(sub.taskId), userRefDoc=userRef(db,sub.userId); const [taskSnap,userSnap]=await Promise.all([tx.get(taskRef),tx.get(userRefDoc)]);
      if(!taskSnap.exists||!userSnap.exists) throw new Error('MISSING_RECORD'); const task=taskSnap.data(), user=userSnap.data(); const publisherRefDoc=task.publisherId?db.collection('publisherAccounts').doc(String(task.publisherId)):null; const publisherSnap=publisherRefDoc?await tx.get(publisherRefDoc):null; const now=new Date().toISOString();
      tx.update(subRef,{status,updatedAt:now,reviewedByPublisher:req.publisherUser.id});
      tx.update(userRefDoc,{pendingTasks:Math.max(0,Number(user.pendingTasks||0)-1),...(status==='approved'?{balance:Number((Number(user.balance||0)+Number(sub.reward||task.reward||0)).toFixed(2)),totalEarnings:Number((Number(user.totalEarnings||0)+Number(sub.reward||task.reward||0)).toFixed(2)),completedTasks:Number(user.completedTasks||0)+1}:{})});
      if(status==='approved') { const slotCost=Number((Number(task.reward||0)+Number(task.platformProfit||0)).toFixed(2)); tx.update(taskRef,{completedSlots:Number(task.completedSlots||0)+1,reservedBudget:Number(Math.max(0,Number(task.reservedBudget||0)-slotCost).toFixed(2)),spentBudget:Number((Number(task.spentBudget||0)+slotCost).toFixed(2)),updatedAt:now,...(Number(task.completedSlots||0)+1>=Number(task.slots||1)?{status:'completed'}:{})}); tx.create(db.collection('transactions').doc(),{userId:sub.userId,type:'task_reward',amount:Number(sub.reward||task.reward||0),status:'completed',note:`Publisher-approved task: ${sub.taskId}`,referenceId:subRef.id,createdAt:now}); if(Number(task.platformProfit||0)>0) tx.create(db.collection('platformTransactions').doc(),{type:'task_profit',amount:Number(task.platformProfit),taskId:sub.taskId,submissionId:subRef.id,publisherId:req.publisherUser.id,createdAt:now}); } else { tx.update(taskRef,{reservedSlots:Math.max(0,Number(task.reservedSlots||0)-1),updatedAt:now}); if(task.status==='cancelled'&&publisherSnap?.exists){const refundCents=Math.round((Number(task.reward||0)+Number(task.platformProfit||0))*100); tx.update(taskRef,{reservedBudget:Number(Math.max(0,Number(task.reservedBudget||0)-refundCents/100).toFixed(2))});const pub=publisherSnap.data();if(refundCents>0){tx.update(publisherRefDoc,{balance:Number(((Number(pub.balance||0)*100+refundCents)/100).toFixed(2)),totalSpent:Number(Math.max(0,(Number(pub.totalSpent||0)*100-refundCents)/100).toFixed(2))});tx.create(db.collection('publisherTransactions').doc(),{publisherId:task.publisherId,type:'task_refund_after_review',amount:refundCents/100,taskId:sub.taskId,submissionId:subRef.id,status:'completed',createdAt:now});}} }
    }); res.json({success:true,message:`Submission ${status}.`});
  } catch(error){const map={NOT_FOUND:[404,'Submission not found.'],FORBIDDEN:[403,'This submission does not belong to your campaign.'],ALREADY_PROCESSED:[409,'Submission already processed.'],MISSING_RECORD:[404,'Related user or task not found.']};const [code,msg]=map[error.message]||[500,'Could not review submission.'];res.status(code).json({success:false,error:msg});}
});
// ---- Manual deposits (admin-verified) ----
const DEFAULT_DEPOSIT_SETTINGS = { minDeposit: 1, maxDeposit: 1000000, depositFeePercent: 0, methods: [] };
async function loadDepositSettings() {
  const snap = await getDb().collection('appConfig').doc('depositSettings').get();
  return { ...DEFAULT_DEPOSIT_SETTINGS, ...(snap.exists ? snap.data() : {}) };
}
function sanitizeDepositMethods(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 10).map((m, i) => ({
    id: String(m.id || `m${i + 1}`).replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || `m${i + 1}`,
    label: String(m.label || '').trim().slice(0, 40),
    network: String(m.network || '').trim().slice(0, 30),
    address: String(m.address || '').trim().slice(0, 200),
    instructions: String(m.instructions || '').trim().slice(0, 500),
    enabled: m.enabled !== false
  })).filter(m => m.label && m.address);
}
const sortNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

app.get('/api/publisher/deposit-info', publisherAuth, async (req, res) => {
  try {
    const s = await loadDepositSettings();
    res.json({ success: true, data: { minDeposit: s.minDeposit, maxDeposit: s.maxDeposit, depositFeePercent: s.depositFeePercent, methods: (s.methods || []).filter(m => m.enabled) } });
  } catch (error) { sendError(res, error, 'Could not load deposit options.'); }
});

app.get('/api/publisher/deposits', publisherAuth, async (req, res) => {
  try {
    const snap = await getDb().collection('publisherDeposits').where('publisherId', '==', req.publisherUser.id).get();
    res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })).sort(sortNewest).slice(0, 30) });
  } catch (error) { sendError(res, error, 'Could not load deposit requests.'); }
});

app.post('/api/publisher/deposits', publisherAuth, async (req, res) => {
  try {
    const db = getDb(), body = req.body || {}, uid = req.publisherUser.id;
    const amount = Number(body.amount), txid = String(body.txid || '').trim(), note = String(body.note || '').trim().slice(0, 300);
    const settings = await loadDepositSettings();
    const method = (settings.methods || []).find(m => m.enabled && m.id === String(body.methodId || ''));
    if (!method) return res.status(400).json({ success: false, error: 'Select a payment method.' });
    if (!Number.isFinite(amount) || amount < Number(settings.minDeposit) || amount > Number(settings.maxDeposit)) {
      return res.status(400).json({ success: false, error: `Deposit must be between ${settings.minDeposit} and ${settings.maxDeposit} USDT.` });
    }
    if (txid.length < 6 || txid.length > 120) return res.status(400).json({ success: false, error: 'Enter a valid transaction ID.' });
    const pubSnap = await db.collection('publisherAccounts').doc(uid).get();
    if (!pubSnap.exists || pubSnap.data().status !== 'active') return res.status(403).json({ success: false, error: 'Publisher account is not active.' });
    const [dup, open] = await Promise.all([
      db.collection('publisherDeposits').where('txid', '==', txid).limit(1).get(),
      db.collection('publisherDeposits').where('publisherId', '==', uid).where('status', '==', 'pending').get()
    ]);
    if (!dup.empty) return res.status(409).json({ success: false, error: 'This transaction ID has already been submitted.' });
    if (open.size >= 5) return res.status(429).json({ success: false, error: 'You already have 5 pending requests. Please wait for review.' });
    const grossCents = Math.round(amount * 100);
    const feeCents = Math.round(grossCents * Number(settings.depositFeePercent || 0) / 100);
    const ref = db.collection('publisherDeposits').doc();
    await ref.create({
      publisherId: uid, amount: grossCents / 100, feeAmount: feeCents / 100, creditAmount: (grossCents - feeCents) / 100,
      depositFeePercent: Number(settings.depositFeePercent || 0), currency: 'USDT', provider: 'manual',
      methodId: method.id, methodLabel: method.label, network: method.network, txid, note,
      status: 'pending', createdAt: new Date().toISOString()
    });
    res.status(201).json({ success: true, data: { id: ref.id, status: 'pending' } });
  } catch (error) { sendError(res, error, 'Could not submit deposit request.'); }
});

app.post('/api/admin/publisher-deposits/:id', adminAuth, async (req, res) => {
  try {
    const decision = String(req.body.status || ''), reason = String(req.body.reason || '').trim().slice(0, 200);
    if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ success: false, error: 'Invalid decision.' });
    const db = getDb(), depRef = db.collection('publisherDeposits').doc(req.params.id);
    let publisherId = '', credit = 0;
    await db.runTransaction(async tx => {
      const dep = await tx.get(depRef);
      if (!dep.exists) throw new Error('NOT_FOUND');
      const d = dep.data();
      if (d.status !== 'pending') throw new Error('ALREADY_PROCESSED');
      publisherId = d.publisherId; const now = new Date().toISOString();
      if (decision === 'rejected') { tx.update(depRef, { status: 'rejected', rejectReason: reason, reviewedAt: now, updatedAt: now }); return; }
      const pubRef = db.collection('publisherAccounts').doc(d.publisherId), pub = await tx.get(pubRef);
      if (!pub.exists) throw new Error('PUBLISHER_NOT_FOUND');
      const gross = Math.round(Number(d.amount) * 100), creditCents = Math.round(Number(d.creditAmount ?? d.amount) * 100);
      credit = creditCents / 100;
      tx.update(pubRef, {
        balance: Number(((Math.round(Number(pub.data().balance || 0) * 100) + creditCents) / 100).toFixed(2)),
        totalDeposited: Number(((Math.round(Number(pub.data().totalDeposited || 0) * 100) + gross) / 100).toFixed(2))
      });
      tx.update(depRef, { status: 'completed', reviewedAt: now, paidAt: now, updatedAt: now });
      tx.create(db.collection('publisherTransactions').doc(), { publisherId: d.publisherId, type: 'deposit', amount: credit, grossAmount: gross / 100, feeAmount: Number(d.feeAmount || 0), depositId: depRef.id, provider: 'manual', status: 'completed', createdAt: now });
      if (Number(d.feeAmount || 0) > 0) tx.create(db.collection('platformTransactions').doc(), { type: 'deposit_fee', amount: Number(d.feeAmount), depositId: depRef.id, publisherId: d.publisherId, createdAt: now });
    });
    const text = decision === 'approved' ? `Your deposit was approved. $${credit.toFixed(2)} has been added to your balance.` : `Your deposit request was rejected.${reason ? ' Reason: ' + reason : ''}`;
    publisherTelegramApi('sendMessage', { chat_id: publisherId, text }).catch(() => {});
    res.json({ success: true, message: `Deposit ${decision}.` });
  } catch (error) {
    const map = { NOT_FOUND: [404, 'Deposit not found.'], ALREADY_PROCESSED: [409, 'Deposit already processed.'], PUBLISHER_NOT_FOUND: [404, 'Publisher account not found.'] };
    const [code, msg] = map[error.message] || [500, 'Could not review deposit.'];
    res.status(code).json({ success: false, error: msg });
  }
});

app.post('/api/publisher/tasks/:id/cancel', publisherAuth, async (req,res)=>{
  try {
    const db=getDb(), taskRef=db.collection('tasks').doc(req.params.id), pubRef=db.collection('publisherAccounts').doc(req.publisherUser.id);
    let refund=0;
    await db.runTransaction(async tx=>{
      const [taskSnap,pubSnap]=await Promise.all([tx.get(taskRef),tx.get(pubRef)]); if(!taskSnap.exists) throw new Error('TASK_NOT_FOUND'); if(!pubSnap.exists) throw new Error('PUBLISHER_NOT_FOUND');
      const task=taskSnap.data(); if(String(task.publisherId)!==req.publisherUser.id) throw new Error('FORBIDDEN'); if(!['active','paused'].includes(task.status)) throw new Error('TASK_NOT_CANCELLABLE');
      const remaining=Math.max(0,Number(task.slots||0)-Number(task.reservedSlots||0)); const perSlotCents=Math.round((Number(task.reward||0)+Number(task.platformProfit||0))*100); const refundCents=remaining*perSlotCents; refund=refundCents/100; const now=new Date().toISOString();
      if(refundCents>0){const pub=pubSnap.data();tx.update(pubRef,{balance:Number(((Number(pub.balance||0)*100+refundCents)/100).toFixed(2)),totalSpent:Number(Math.max(0,(Number(pub.totalSpent||0)*100-refundCents)/100).toFixed(2))});tx.create(db.collection('publisherTransactions').doc(),{publisherId:req.publisherUser.id,type:'task_refund',amount:refund,taskId:taskRef.id,status:'completed',createdAt:now});}
      tx.update(taskRef,{status:'cancelled',refundAmount:refund,reservedBudget:Number(Math.max(0,Number(task.reservedBudget||0)-refund).toFixed(2)),updatedAt:now});
    }); res.json({success:true,data:{refund}});
  } catch(e){const map={TASK_NOT_FOUND:[404,'Campaign not found.'],PUBLISHER_NOT_FOUND:[404,'Publisher not found.'],FORBIDDEN:[403,'This campaign does not belong to you.'],TASK_NOT_CANCELLABLE:[409,'This campaign cannot be cancelled.']};const [code,msg]=map[e.message]||[500,'Could not cancel campaign.'];res.status(code).json({success:false,error:msg});}
});
app.get('/api/publisher/transactions', publisherAuth, async (req,res)=>{
  try {const snap=await getDb().collection('publisherTransactions').where('publisherId','==',req.publisherUser.id).get();res.json({success:true,data:snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')))});}
  catch(error){sendError(res,error,'Could not load publisher transactions.');}
});

// Admin oversight APIs for publisher accounts and deposits
app.get('/api/admin/deposit-settings', adminAuth, async (req, res) => {
  try { res.json({ success: true, data: await loadDepositSettings() }); }
  catch (e) { sendError(res, e, 'Could not load deposit settings.'); }
});
app.put('/api/admin/deposit-settings', adminAuth, async (req, res) => {
  try {
    const b = req.body || {}, minDeposit = Number(b.minDeposit), maxDeposit = Number(b.maxDeposit), depositFeePercent = Number(b.depositFeePercent);
    if (![minDeposit, maxDeposit, depositFeePercent].every(Number.isFinite) || minDeposit < 0.01 || maxDeposit < minDeposit || depositFeePercent < 0 || depositFeePercent > 100) {
      return res.status(400).json({ success: false, error: 'Invalid deposit settings.' });
    }
    const data = { minDeposit, maxDeposit, depositFeePercent, updatedAt: new Date().toISOString() };
    if (Array.isArray(b.methods)) data.methods = sanitizeDepositMethods(b.methods);
    await getDb().collection('appConfig').doc('depositSettings').set(data, { merge: true });
    res.json({ success: true, data });
  } catch (e) { sendError(res, e, 'Could not save deposit settings.'); }
});
app.post('/api/admin/publishers/:id/status',adminAuth,async(req,res)=>{try{const status=String(req.body.status||'');if(!['active','blocked'].includes(status))return res.status(400).json({success:false,error:'Invalid publisher status.'});const ref=getDb().collection('publisherAccounts').doc(req.params.id);const snap=await ref.get();if(!snap.exists)return res.status(404).json({success:false,error:'Publisher not found.'});await ref.update({status,updatedAt:new Date().toISOString()});res.json({success:true});}catch(e){sendError(res,e,'Could not update publisher status.');}});
app.get('/api/admin/publishers',adminAuth,async(req,res)=>{try{const snap=await getDb().collection('publisherAccounts').get();res.json({success:true,data:snap.docs.map(d=>({id:d.id,...d.data()}))});}catch(e){sendError(res,e,'Could not load publishers.');}});
app.get('/api/admin/financial-summary',adminAuth,async(req,res)=>{try{const db=getDb();const [profits,depSnap]=await Promise.all([db.collection('platformTransactions').get(),db.collection('publisherDeposits').get()]);const platformRevenue=profits.docs.reduce((sum,d)=>sum+Number(d.data().amount||0),0);const pendingDeposits=depSnap.docs.filter(d=>['pending','creating','review'].includes(d.data().status));res.json({success:true,data:{platformRevenue:Number(platformRevenue.toFixed(2)),pendingDeposits:pendingDeposits.length,totalPublisherDeposits:depSnap.docs.filter(d=>d.data().status==='completed').reduce((sum,d)=>sum+Number(d.data().amount||0),0)}});}catch(e){sendError(res,e,'Could not load financial summary.');}});
app.get('/api/admin/publisher-tasks',adminAuth,async(req,res)=>{try{const snap=await getDb().collection('tasks').get();res.json({success:true,data:snap.docs.filter(d=>d.data().publisherId).map(d=>({id:d.id,...d.data()}))});}catch(e){sendError(res,e,'Could not load publisher campaigns.');}});
app.post('/api/admin/publisher-tasks/:id/cancel',adminAuth,async(req,res)=>{try{const db=getDb(),taskRef=db.collection('tasks').doc(req.params.id);let refund=0;await db.runTransaction(async tx=>{const taskSnap=await tx.get(taskRef);if(!taskSnap.exists)throw new Error('TASK_NOT_FOUND');const task=taskSnap.data();if(!task.publisherId)throw new Error('NOT_PUBLISHER_TASK');if(!['active','paused'].includes(task.status))throw new Error('NOT_CANCELLABLE');const pubRef=db.collection('publisherAccounts').doc(String(task.publisherId));const pubSnap=await tx.get(pubRef);if(!pubSnap.exists)throw new Error('PUBLISHER_NOT_FOUND');const remaining=Math.max(0,Number(task.slots||0)-Number(task.reservedSlots||0));const cents=remaining*Math.round((Number(task.reward||0)+Number(task.platformProfit||0))*100);refund=cents/100;const now=new Date().toISOString();if(cents>0){const pub=pubSnap.data();tx.update(pubRef,{balance:Number(((Number(pub.balance||0)*100+cents)/100).toFixed(2)),totalSpent:Number(Math.max(0,(Number(pub.totalSpent||0)*100-cents)/100).toFixed(2))});tx.create(db.collection('publisherTransactions').doc(),{publisherId:task.publisherId,type:'task_refund',amount:refund,taskId:taskRef.id,status:'completed',createdAt:now});}tx.update(taskRef,{status:'cancelled',refundAmount:refund,reservedBudget:Number(Math.max(0,Number(task.reservedBudget||0)-refund).toFixed(2)),cancelledByAdmin:true,updatedAt:now});});res.json({success:true,data:{refund}});}catch(e){const map={TASK_NOT_FOUND:[404,'Campaign not found.'],NOT_PUBLISHER_TASK:[400,'This is not a publisher campaign.'],NOT_CANCELLABLE:[409,'Campaign cannot be cancelled.'],PUBLISHER_NOT_FOUND:[404,'Publisher account not found.']};const [code,msg]=map[e.message]||[500,'Could not cancel campaign.'];res.status(code).json({success:false,error:msg});}});
app.get('/api/admin/publisher-deposits',adminAuth,async(req,res)=>{try{const snap=await getDb().collection('publisherDeposits').get();res.json({success:true,data:snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')))});}catch(e){sendError(res,e,'Could not load publisher deposits.');}});
app.get('/api/admin/task-economics',adminAuth,async(req,res)=>{try{const snap=await getDb().collection('appConfig').doc('taskEconomics').get();res.json({success:true,data:snap.exists?snap.data():{minBudget:0.01,minReward:0.01,profitMode:'fixed',platformProfit:0,categories:{}}});}catch(e){sendError(res,e,'Could not load task economics.');}});
app.put('/api/admin/task-economics',adminAuth,async(req,res)=>{try{const b=req.body||{};const minBudget=Number(b.minBudget),minReward=Number(b.minReward),maxBudget=Number(b.maxBudget??1000000),maxReward=Number(b.maxReward??1000000),platformProfit=Number(b.platformProfit||0),profitPercent=Number(b.profitPercent||0);if(![minBudget,minReward,maxBudget,maxReward,platformProfit,profitPercent].every(Number.isFinite)||minBudget<0||minReward<0||maxBudget<minBudget||maxReward<minReward||platformProfit<0||profitPercent<0||profitPercent>100||!['fixed','percent'].includes(b.profitMode||'fixed'))return res.status(400).json({success:false,error:'Invalid economics settings.'});const data={minBudget,minReward,maxBudget,maxReward,platformProfit,profitPercent,profitMode:b.profitMode||'fixed',categories:(b.categories&&typeof b.categories==='object'?b.categories:{}),updatedAt:new Date().toISOString()};await getDb().collection('appConfig').doc('taskEconomics').set(data,{merge:true});res.json({success:true,data});}catch(e){sendError(res,e,'Could not save task economics.');}});


// ==========================================
// MULTI-API MANAGEMENT + PUBLIC PARTNER API
// ==========================================
const apiKeyHash = value => crypto.createHash('sha256').update(String(value || '')).digest('hex');
const providerSecretKey = crypto.createHash('sha256').update(String(ADMIN_SESSION_SECRET || 'change-this-secret')).digest();
function sealProviderSecret(value) {
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',providerSecretKey,iv);
  const encrypted=Buffer.concat([cipher.update(String(value),'utf8'),cipher.final()]);
  return `${iv.toString('hex')}.${cipher.getAuthTag().toString('hex')}.${encrypted.toString('hex')}`;
}
function openProviderSecret(value) {
  const [ivHex,tagHex,dataHex]=String(value||'').split('.');
  const decipher=crypto.createDecipheriv('aes-256-gcm',providerSecretKey,Buffer.from(ivHex,'hex'));
  decipher.setAuthTag(Buffer.from(tagHex,'hex'));
  return Buffer.concat([decipher.update(Buffer.from(dataHex,'hex')),decipher.final()]).toString('utf8');
}
const safeApiName = value => String(value || '').trim().slice(0, 60);
function requirePartnerKey(req, res, next) {
  const raw = String(req.headers['x-api-key'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || '');
  if (!raw || raw.length > 200) return res.status(401).json({success:false,error:'API key required.'});
  getDb().collection('platformApiKeys').where('keyHash','==',apiKeyHash(raw)).limit(1).get().then(snap => {
    if (snap.empty || snap.docs[0].data().status !== 'active') return res.status(401).json({success:false,error:'Invalid or revoked API key.'});
    req.partnerKey = {id:snap.docs[0].id,...snap.docs[0].data()};
    snap.docs[0].ref.update({lastUsedAt:new Date().toISOString(),requestCount:admin.firestore.FieldValue.increment(1)}).catch(()=>{});
    next();
  }).catch(()=>res.status(503).json({success:false,error:'API authentication unavailable.'}));
}
function validProviderUrl(value) {
  try { const u = new URL(String(value)); return u.protocol === 'https:' && !u.username && !u.password && !['localhost','127.0.0.1','0.0.0.0','::1'].includes(u.hostname); } catch (_) { return false; }
}
app.get('/api/admin/api-hub', adminAuth, async (req,res)=>{
  try {
    const db=getDb();
    const [providers,keys,logs]=await Promise.all([
      db.collection('externalApiProviders').orderBy('createdAt','desc').get(),
      db.collection('platformApiKeys').orderBy('createdAt','desc').get(),
      db.collection('platformApiLogs').orderBy('createdAt','desc').limit(30).get()
    ]);
    res.json({success:true,data:{
      providers:providers.docs.map(d=>{const x=d.data();return{id:d.id,name:x.name,baseUrl:x.baseUrl,enabled:x.enabled===true,authType:x.authType||'bearer',tasksPath:x.tasksPath||'/tasks',completionPath:x.completionPath||'',commissionPercent:Number(x.commissionPercent||0),createdAt:x.createdAt,lastTestAt:x.lastTestAt||null,lastTestStatus:x.lastTestStatus||null,hasSecret:!!x.secretCipher};}),
      keys:keys.docs.map(d=>{const x=d.data();return{id:d.id,name:x.name,prefix:x.prefix,status:x.status,createdAt:x.createdAt,lastUsedAt:x.lastUsedAt||null,requestCount:Number(x.requestCount||0),scopes:x.scopes||['campaigns:read','tasks:write']};}),
      logs:logs.docs.map(d=>({id:d.id,...d.data()}))
    }});
  }catch(e){sendError(res,e,'Could not load API hub.');}
});
app.post('/api/admin/api-hub/providers',adminAuth,async(req,res)=>{
  try {
    const b=req.body||{},name=safeApiName(b.name),baseUrl=String(b.baseUrl||'').trim().replace(/\/$/,'');
    const secret=String(b.secret||'').trim();
    if(!name||!validProviderUrl(baseUrl)||!secret) return res.status(400).json({success:false,error:'Name, HTTPS base URL and API secret are required.'});
    if(!['bearer','x-api-key'].includes(b.authType||'bearer')) return res.status(400).json({success:false,error:'Unsupported authentication type.'});
    const data={name,baseUrl,secretCipher:sealProviderSecret(secret),authType:b.authType||'bearer',tasksPath:String(b.tasksPath||'/tasks').slice(0,180),completionPath:String(b.completionPath||'').slice(0,180),commissionPercent:Math.min(100,Math.max(0,Number(b.commissionPercent||0))),enabled:b.enabled!==false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    if(!Number.isFinite(data.commissionPercent)) return res.status(400).json({success:false,error:'Invalid commission.'});
    const ref=await getDb().collection('externalApiProviders').add(data);
    res.json({success:true,data:{id:ref.id,name,enabled:data.enabled}});
  }catch(e){sendError(res,e,'Could not add provider.');}
});
app.patch('/api/admin/api-hub/providers/:id',adminAuth,async(req,res)=>{
  try {
    const b=req.body||{},ref=getDb().collection('externalApiProviders').doc(String(req.params.id)),snap=await ref.get();
    if(!snap.exists)return res.status(404).json({success:false,error:'Provider not found.'});
    const update={updatedAt:new Date().toISOString()};
    if(b.name!==undefined)update.name=safeApiName(b.name);
    if(b.enabled!==undefined)update.enabled=!!b.enabled;
    if(b.commissionPercent!==undefined){const n=Number(b.commissionPercent);if(!Number.isFinite(n)||n<0||n>100)return res.status(400).json({success:false,error:'Commission must be 0–100.'});update.commissionPercent=n;}
    if(b.secret)update.secretCipher=sealProviderSecret(String(b.secret).slice(0,500));
    await ref.update(update);res.json({success:true});
  }catch(e){sendError(res,e,'Could not update provider.');}
});
app.delete('/api/admin/api-hub/providers/:id',adminAuth,async(req,res)=>{
  try{await getDb().collection('externalApiProviders').doc(String(req.params.id)).delete();res.json({success:true});}catch(e){sendError(res,e,'Could not delete provider.');}
});
app.post('/api/admin/api-hub/providers/:id/test',adminAuth,async(req,res)=>{
  try{
    const ref=getDb().collection('externalApiProviders').doc(String(req.params.id)),snap=await ref.get();
    if(!snap.exists)return res.status(404).json({success:false,error:'Provider not found.'});
    const p=snap.data();if(!validProviderUrl(p.baseUrl))return res.status(400).json({success:false,error:'Provider URL is not allowed.'});
    const headers={'Accept':'application/json'};const providerSecret=openProviderSecret(p.secretCipher);if(p.authType==='x-api-key')headers['X-API-Key']=providerSecret;else headers.Authorization=`Bearer ${providerSecret}`;
    const response=await fetch(p.baseUrl+(p.tasksPath||'/tasks'),{headers,signal:AbortSignal.timeout(10000)});
    const body=(await response.text()).slice(0,1200);
    await ref.update({lastTestAt:new Date().toISOString(),lastTestStatus:response.ok?'connected':`HTTP ${response.status}`});
    await getDb().collection('platformApiLogs').add({kind:'provider_test',providerId:ref.id,status:response.status,ok:response.ok,createdAt:new Date().toISOString()});
    res.json({success:true,data:{ok:response.ok,status:response.status,response:body}});
  }catch(e){res.status(400).json({success:false,error:`Connection failed: ${String(e.message||e).slice(0,180)}`});}
});
app.post('/api/admin/api-hub/keys',adminAuth,async(req,res)=>{
  try{
    const name=safeApiName(req.body&&req.body.name);if(!name)return res.status(400).json({success:false,error:'API key name is required.'});
    const raw='ew_live_'+crypto.randomBytes(30).toString('hex');
    const ref=await getDb().collection('platformApiKeys').add({name,keyHash:apiKeyHash(raw),prefix:raw.slice(0,15)+'…',status:'active',scopes:['campaigns:read','tasks:write'],requestCount:0,createdAt:new Date().toISOString()});
    res.json({success:true,data:{id:ref.id,name,key:raw}});
  }catch(e){sendError(res,e,'Could not create API key.');}
});
app.patch('/api/admin/api-hub/keys/:id',adminAuth,async(req,res)=>{
  try{const status=req.body&&req.body.status;if(!['active','revoked'].includes(status))return res.status(400).json({success:false,error:'Invalid key status.'});await getDb().collection('platformApiKeys').doc(String(req.params.id)).update({status,updatedAt:new Date().toISOString()});res.json({success:true});}catch(e){sendError(res,e,'Could not update API key.');}
});
app.delete('/api/admin/api-hub/keys/:id',adminAuth,async(req,res)=>{
  try{await getDb().collection('platformApiKeys').doc(String(req.params.id)).delete();res.json({success:true});}catch(e){sendError(res,e,'Could not delete API key.');}
});

// Partner API v1. Keys are sent in X-API-Key or Authorization: Bearer.
app.get('/api/v1/campaigns',requirePartnerKey,async(req,res)=>{
  try{
    const snap=await getDb().collection('tasks').where('status','==','active').limit(100).get();
    const data=snap.docs.map(d=>{const x=d.data();return{id:d.id,title:x.title||x.name||'Campaign',description:x.description||'',reward:Number(x.reward||0),currency:x.currency||'BDT',category:x.category||'general',availableSlots:Math.max(0,Number(x.slots||0)-Number(x.completedSlots||0)),status:x.status};});
    await getDb().collection('platformApiLogs').add({kind:'partner_campaign_list',keyId:req.partnerKey.id,count:data.length,createdAt:new Date().toISOString()});
    res.json({success:true,data});
  }catch(e){sendError(res,e,'Could not load campaigns.');}
});
app.get('/api/v1/campaigns/:id',requirePartnerKey,async(req,res)=>{
  try{const s=await getDb().collection('tasks').doc(String(req.params.id)).get();if(!s.exists||s.data().status!=='active')return res.status(404).json({success:false,error:'Campaign not found.'});const x=s.data();res.json({success:true,data:{id:s.id,title:x.title||x.name||'Campaign',description:x.description||'',reward:Number(x.reward||0),currency:x.currency||'BDT',category:x.category||'general',availableSlots:Math.max(0,Number(x.slots||0)-Number(x.completedSlots||0))}});}catch(e){sendError(res,e,'Could not load campaign.');}
});
app.post('/api/v1/task-completions',requirePartnerKey,async(req,res)=>{
  try{
    const b=req.body||{},taskId=String(b.taskId||''),externalUserId=String(b.externalUserId||'').slice(0,100),reference=String(b.reference||'').slice(0,120);
    if(!taskId||!externalUserId||!reference)return res.status(400).json({success:false,error:'taskId, externalUserId and reference are required.'});
    const dedupe=apiKeyHash(`${req.partnerKey.id}:${reference}`),ref=getDb().collection('partnerTaskCompletions').doc(dedupe),existing=await ref.get();
    if(existing.exists)return res.status(409).json({success:false,error:'Duplicate completion.',data:{id:ref.id,status:existing.data().status}});
    const task=await getDb().collection('tasks').doc(taskId).get();if(!task.exists||task.data().status!=='active')return res.status(404).json({success:false,error:'Active campaign not found.'});
    const reward=Math.max(0,Number(task.data().reward||0));
    await ref.create({keyId:req.partnerKey.id,taskId,externalUserId,reference,status:'pending_review',reward,createdAt:new Date().toISOString()});
    await getDb().collection('platformApiLogs').add({kind:'task_completion_received',keyId:req.partnerKey.id,taskId,completionId:ref.id,createdAt:new Date().toISOString()});
    res.status(202).json({success:true,data:{completionId:ref.id,status:'pending_review',reward}});
  }catch(e){sendError(res,e,'Could not submit task completion.');}
});
app.get('/api/v1/health',requirePartnerKey,(req,res)=>res.json({success:true,service:'EarnWallet Partner API',version:'1.0.0'}));


// ==========================================
// FRONTEND SERVING & START
// ==========================================
app.get('/admin', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin.html')));
app.get('/api-management', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'api-management.html')));
app.get('/publisher', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'publisher.html')));
app.use(express.static(PUBLIC_DIR));
app.use('/api', (req, res) => res.status(404).json({ success: false, error: 'Endpoint not found.' }));
app.get('*', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

// Last-resort error handler: never leak stack traces to clients
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.type === 'entity.too.large' ? 413 : (err.status && err.status < 500 ? err.status : 500);
  if (status >= 500) console.error('Unhandled error:', err.message);
  res.status(status).json({ success: false, error: status === 413 ? 'Request body is too large.' : status >= 500 ? 'Internal server error.' : 'Bad request.' });
});

process.on('unhandledRejection', reason => console.error('Unhandled rejection:', reason && reason.message ? reason.message : reason));

const REQUIRED_ENV = ['FIREBASE_CREDENTIALS', 'TELEGRAM_BOT_TOKEN', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'ADMIN_SESSION_SECRET'];
const missingEnv = REQUIRED_ENV.filter(k => !process.env[k]);
if (missingEnv.length) console.warn(`Warning: missing environment variables: ${missingEnv.join(', ')}`);

const server = app.listen(PORT, () => {
  console.log(`EarnWallet server running on port ${PORT}`);
  configureTelegramWebhook();
  configurePublisherWebhook();
});
process.on('SIGTERM', () => { console.log('SIGTERM received, shutting down.'); server.close(() => process.exit(0)); });
