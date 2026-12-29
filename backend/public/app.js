/* =========================================================
   EarnWallet - User App Logic v1.4.2 (AURORA GLASS PREMIUM)
   Features: 1-4, 13-30 + Premium Effects Integration + Fullscreen (debug + fallback)
   ========================================================= */

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
try { tg?.setHeaderColor?.('#0b0c10'); } catch (_) {}
try { tg?.setBackgroundColor?.('#0b0c10'); } catch (_) {}

const INIT = tg?.initData || '';

/* ---------- Global State ---------- */
const state = {
  user: {},
  config: {},
  ads: [],
  tasks: [],
  banners: [],
  channels: [],
  wallet: { main: 0, bonus: 0, pending: 0, activeTab: 'main' },
  currentAd: null,
  currentTask: null,
  uploadedImageBase64: null,
  filterType: 'all',
  adsFilterType: 'all',
  historyFilter: 'all',
  historyCache: [],
  adInterval: null,
  bannerIndex: 0,
  bannerTimer: null,
  notifCount: 0,
  booted: false,
  lastAnnouncementShown: null
};

/* =========================================================
   FULLSCREEN (Telegram Bot API 8.0+)
   ========================================================= */
function fsInfo() {
  return {
    version: tg?.version,
    platform: tg?.platform,
    hasRequestFullscreen: typeof tg?.requestFullscreen,
    hasExitFullscreen: typeof tg?.exitFullscreen,
    isVersionAtLeast8: (() => { try { return tg?.isVersionAtLeast?.('8.0'); } catch (_) { return 'error'; } })(),
    isFullscreen: tg?.isFullscreen
  };
}

function canUseFullscreen() {
  try {
    return !!(tg && typeof tg.requestFullscreen === 'function' &&
              typeof tg.isVersionAtLeast === 'function' &&
              tg.isVersionAtLeast('8.0'));
  } catch (_) {
    return false;
  }
}

function enableFullscreen() {
  if (!tg) { toast('Telegram ar khuje paoa jachhe na', 'error'); return false; }
  if (!canUseFullscreen()) {
    toast('Ei Telegram version e fullscreen support nei. Telegram update korun.', 'error');
    return false;
  }
  try {
    tg.requestFullscreen();
    return true;
  } catch (e) {
    toast('Fullscreen failed: ' + String(e?.message || e).slice(0, 120), 'error');
    return false;
  }
}

function exitFullscreen() {
  try {
    if (tg && typeof tg.exitFullscreen === 'function') tg.exitFullscreen();
  } catch (_) {}
}

function toggleFullscreen() {
  haptic('light');
  if (tg?.isFullscreen) exitFullscreen();
  else enableFullscreen();
  setTimeout(updateFullscreenMenuLabel, 400);
}

// Telegram fullscreen user action (tap) chaye, tai first tap-e ekbar try korbe
function initFullscreenOnFirstTap() {
  if (!canUseFullscreen()) return;
  const once = () => {
    enableFullscreen();
    document.removeEventListener('click', once, true);
    setTimeout(updateFullscreenMenuLabel, 400);
  };
  document.addEventListener('click', once, true);
}

// Profile menu-te automatic "Full Screen" button add korbe (index.html change lagbe na)
function injectFullscreenMenuItem() {
  const menu = document.querySelector('#page-profile .menu-card');
  if (!menu || el('fsMenuItem')) return;

  const item = document.createElement('div');
  item.className = 'menu-item';
  item.id = 'fsMenuItem';
  item.onclick = toggleFullscreen;
  item.innerHTML = `
    <div class="menu-left">
      <span class="menu-icon"><svg class="i"><use href="#i-info"/></svg></span>
      <span id="fsMenuLabel">Full Screen</span>
    </div>
    <svg class="i menu-arrow"><use href="#i-chev"/></svg>
  `;
  menu.appendChild(item);
  updateFullscreenMenuLabel();
}

function updateFullscreenMenuLabel() {
  const label = el('fsMenuLabel');
  if (label) label.textContent = tg?.isFullscreen ? 'Exit Full Screen' : 'Full Screen';
}

// Debug: Telegram er info dekhabe (kaj hole pore remove korben)
function showFullscreenDebug() {
  const info = fsInfo();
  console.log('TG DEBUG', info);
  alert(JSON.stringify(info, null, 2));
}

/* =========================================================
   SAFE HELPERS
   ========================================================= */
const el = (id) => document.getElementById(id);

function h(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function fmt(n) {
  return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function toUSD(coins, digits = 2) {
  return (Number(coins) / 100).toFixed(digits);
}

function safeSet(id, text) {
  const node = el(id);
  if (!node) return false;
  node.textContent = text;
  return true;
}

function safeHtml(id, html) {
  const node = el(id);
  if (!node) return false;
  node.innerHTML = html;
  return true;
}

function safeShow(id, display = 'block') {
  const node = el(id);
  if (!node) return false;
  node.style.display = display;
  return true;
}

function safeOnclickId(s) {
  return String(s ?? '').replace(/[^a-zA-Z0-9_\-]/g, '');
}

/* =========================================================
   TOAST
   ========================================================= */
function toast(msg, type = 'info') {
  if (window.showToast) {
    const map = { success: 'success', error: 'error', warning: 'warning', info: 'info' };
    window.showToast(String(msg), map[type] || 'info');
    return;
  }
  const div = document.createElement('div');
  div.textContent = String(msg).slice(0, 200);
  const bg = type === 'error' ? '#fb7185'
           : type === 'success' ? '#34d399'
           : '#121a2a';
  div.style.cssText = `
    position:fixed;bottom:80px;left:50%;transform:translateX(-50%);
    background:${bg};color:#fff;padding:10px 18px;border-radius:10px;
    font-size:12px;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,0.45);
    border:1px solid rgba(255,255,255,0.15);max-width:90%;
    word-break:break-word;pointer-events:none;text-align:center;
  `;
  document.body.appendChild(div);
  setTimeout(() => {
    div.style.transition = 'opacity 0.3s';
    div.style.opacity = '0';
    setTimeout(() => div.remove(), 300);
  }, 2500);
}

/* ========== HAPTIC FEEDBACK ========== */
function haptic(type = 'light') {
  try {
    if (!tg?.HapticFeedback) return;
    if (type === 'success' || type === 'error' || type === 'warning') {
      tg.HapticFeedback.notificationOccurred(type);
    } else {
      tg.HapticFeedback.impactOccurred(type);
    }
  } catch (_) {}
}

/* =========================================================
   API HELPER
   ========================================================= */
async function api(path, opts = {}) {
  if (!INIT) throw new Error('Open from Telegram bot');

  const res = await fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `tma ${INIT}`,
      ...(opts.headers || {})
    },
    cache: 'no-store'
  });

  let data = {};
  try { data = await res.json(); } catch (_) {}

  if (!res.ok || data.success === false) {
    const err = new Error(data.error || `API Error (${res.status})`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

/* =========================================================
   THEME (Dark/Light)
   ========================================================= */
function initTheme() {
  const saved = localStorage.getItem('ew_theme') || 'dark';
  applyTheme(saved);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
  try { tg?.setHeaderColor?.(theme === 'light' ? '#f5f3ee' : '#0b0c10'); } catch (_) {}
  try { tg?.setBackgroundColor?.(theme === 'light' ? '#f5f3ee' : '#0b0c10'); } catch (_) {}

  document.querySelectorAll('.theme-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.theme === theme);
  });
}

function setTheme(theme) {
  haptic('light');
  localStorage.setItem('ew_theme', theme);
  localStorage.setItem('theme_manual', '1');
  applyTheme(theme);
}

/* =========================================================
   LANGUAGE SWITCHER
   ========================================================= */
const LANG_STRINGS = {
  en: { welcome: 'Welcome', balance: 'Balance', home: 'Home', tasks: 'Tasks', rank: 'Rank', ads: 'Ads', refer: 'Refer', profile: 'Profile', withdraw: 'Withdraw', support: 'Support', notifications: 'Notifications' },
  bn: { welcome: 'স্বাগতম', balance: 'ব্যালেন্স', home: 'হোম', tasks: 'টাস্ক', rank: 'র‍্যাংক', ads: 'বিজ্ঞাপন', refer: 'রেফার', profile: 'প্রোফাইল', withdraw: 'উত্তোলন', support: 'সাপোর্ট', notifications: 'নোটিফিকেশন' },
  hi: { welcome: 'स्वागत है', balance: 'बैलेंस', home: 'होम', tasks: 'टास्क', rank: 'रैंक', ads: 'विज्ञापन', refer: 'रेफर', profile: 'प्रोफ़ाइल', withdraw: 'निकासी', support: 'सहायता', notifications: 'सूचनाएं' }
};

function t(key) {
  const lang = localStorage.getItem('ew_lang') || 'en';
  return (LANG_STRINGS[lang] || LANG_STRINGS.en)[key] || key;
}

function initLanguage() {
  const saved = localStorage.getItem('ew_lang') || 'en';
  const select = el('langSelect');
  if (select) select.value = saved;
}

function setLanguage(lang) {
  haptic('light');
  localStorage.setItem('ew_lang', lang);
  toast(`Language set to ${lang === 'bn' ? 'বাংলা' : lang === 'hi' ? 'हिन्दी' : 'English'}`);
}

/* =========================================================
   ACCENT COLOR
   ========================================================= */
function initAccentColor() {
  const saved = localStorage.getItem('ew_accent') || '#e6b653';
  applyAccentColor(saved);
}

function applyAccentColor(color) {
  const hex = color.replace('#', '');
  const r = parseInt(hex.substr(0, 2), 16);
  const g = parseInt(hex.substr(2, 2), 16);
  const b = parseInt(hex.substr(4, 2), 16);
  const lighter = `#${Math.min(255, r + 30).toString(16).padStart(2, '0')}${Math.min(255, g + 30).toString(16).padStart(2, '0')}${Math.min(255, b + 30).toString(16).padStart(2, '0')}`;

  document.documentElement.style.setProperty('--accent', color);
  document.documentElement.style.setProperty('--accent-light', lighter);
  document.documentElement.style.setProperty('--accent-glow', `rgba(${r},${g},${b},0.25)`);
  document.documentElement.style.setProperty('--accent-glow-strong', `rgba(${r},${g},${b},0.45)`);

  document.querySelectorAll('.color-dot').forEach(dot => {
    dot.classList.toggle('active', dot.style.background && dot.style.background.includes(color));
  });
}

function setAccentColor(color, btn) {
  haptic('light');
  localStorage.setItem('ew_accent', color);
  applyAccentColor(color);
  document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('active'));
  if (btn) btn.classList.add('active');
}

/* =========================================================
   MODAL OPEN/CLOSE
   ========================================================= */
function openModal(id) {
  haptic('light');
  const node = el(id);
  if (!node) return;
  node.classList.add('active');
}

function closeModal(id) {
  const node = el(id);
  if (!node) return;
  node.classList.remove('active');

  if (id === 'adModal' && state.adInterval) {
    clearInterval(state.adInterval);
    state.adInterval = null;
  }
}

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal')) {
    e.target.classList.remove('active');
    if (e.target.id === 'adModal' && state.adInterval) {
      clearInterval(state.adInterval);
      state.adInterval = null;
    }
  }
});

/* =========================================================
   PULL TO REFRESH
   ========================================================= */
let pullStartY = 0;
let pullActive = false;
let pullTriggered = false;

function initPullToRefresh() {
  const indicator = el('pullRefreshIndicator');
  if (!indicator) return;

  document.addEventListener('touchstart', (e) => {
    if (window.scrollY === 0 && e.touches.length === 1) {
      pullStartY = e.touches[0].clientY;
      pullActive = true;
      pullTriggered = false;
    }
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!pullActive) return;
    const dy = e.touches[0].clientY - pullStartY;
    if (dy > 0 && window.scrollY === 0) {
      const pull = Math.min(dy * 0.5, 100);
      indicator.style.transform = `translate(-50%, ${pull - 100}px)`;
      if (pull > 60 && !pullTriggered) {
        indicator.classList.add('active');
      }
    }
  }, { passive: true });

  document.addEventListener('touchend', () => {
    if (!pullActive) return;
    pullActive = false;

    const transform = indicator.style.transform;
    if (transform && indicator.classList.contains('active')) {
      pullTriggered = true;
      haptic('medium');
      refreshAppData();
      setTimeout(() => {
        indicator.classList.remove('active');
        indicator.style.transform = 'translate(-50%, -100px)';
      }, 800);
    } else {
      indicator.style.transform = 'translate(-50%, -100px)';
    }
  }, { passive: true });
}

async function refreshAppData() {
  try {
    await loadProfile();
    await Promise.allSettled([
      loadLiveFeed(), loadBanners(), loadNotifications(),
      loadAdsForPage(), loadTasks(), loadLeaderboard(), loadReferrals()
    ]);
    toast('Refreshed!', 'success');
  } catch (_) {
    toast('Refresh failed', 'error');
  }
}

/* =========================================================
   SKELETON HELPERS
   ========================================================= */
function showSkeleton(containerId, count = 2) {
  const container = el(containerId);
  if (!container) return;
  container.innerHTML = Array(count).fill('<div class="skeleton-card"></div>').join('');
}

function showSkeletonRows(containerId, count = 3) {
  const container = el(containerId);
  if (!container) return;
  container.innerHTML = Array(count).fill('<div class="skeleton-row"></div>').join('');
}

/* =========================================================
   CHANNEL GATE
   ========================================================= */
async function checkChannelGate() {
  try {
    const res = await api('/api/verify-channel', { method: 'POST', body: '{}' });
    return {
      joined: res.joined === true,
      channels: Array.isArray(res.channels) ? res.channels : [],
      missing: Array.isArray(res.missing) ? res.missing : []
    };
  } catch (e) {
    return { joined: false, channels: [], missing: [], error: e.message };
  }
}

async function renderChannelGate(channels) {
  const container = el('gateChannelList');
  if (!container) return;

  let list = channels;
  if (!list || !list.length) {
    try {
      const cfg = state.config.channels || [];
      list = cfg.map(c => ({ url: c, name: extractChannelName(c), joined: false }));
    } catch (_) { list = []; }
  }

  if (!list.length) {
    container.innerHTML = '<p class="muted" style="font-size:12px;">No channels configured. Please contact support.</p>';
    return;
  }

  container.innerHTML = list.map((ch) => {
    const url = typeof ch === 'string' ? ch : (ch.url || '');
    const name = typeof ch === 'string' ? extractChannelName(ch) : (ch.name || extractChannelName(url));
    const joined = ch.joined === true;
    return `
      <a href="${h(url)}" target="_blank" rel="noopener noreferrer" class="gate-channel-item" onclick="haptic('light')">
        <span class="gate-ch-icon">${joined ? '✅' : '📢'}</span>
        <span class="gate-ch-name">${h(name)}</span>
        <span class="gate-ch-arrow">›</span>
      </a>
    `;
  }).join('');
}

function extractChannelName(url) {
  if (!url) return 'Channel';
  const s = String(url);
  if (s.includes('t.me/')) {
    const name = s.split('t.me/')[1].split('?')[0].replace(/^@/, '');
    return '@' + name;
  }
  if (s.includes('youtube.com/') || s.includes('youtu.be/')) return 'YouTube Channel';
  return 'Channel';
}

async function verifyChannel() {
  const btn = el('verifyBtn');
  const msg = el('verifyMsg');
  if (!btn || !msg) return;

  haptic('medium');
  btn.textContent = 'Verifying...';
  btn.disabled = true;
  msg.textContent = '';
  msg.style.color = 'var(--text-muted)';

  try {
    const res = await api('/api/verify-channel', { method: 'POST', body: '{}' });
    if (res.joined) {
      msg.textContent = '✅ Verified! Loading...';
      msg.style.color = 'var(--success)';
      haptic('success');
      safeShow('channelGate', 'none');
      safeShow('loader', 'flex');
      state.booted = false;
      boot();
    } else {
      const missing = Array.isArray(res.missing) ? res.missing.join(', ') : '';
      throw new Error(missing ? `Please join: ${missing}` : (res.error || 'Join all channels first.'));
    }
  } catch (e) {
    msg.style.color = 'var(--danger)';
    msg.textContent = String(e.message || 'Verification failed').slice(0, 200);
    btn.textContent = 'Try Again';
    btn.disabled = false;
    haptic('error');
  }
}

/* =========================================================
   BOOT
   ========================================================= */
async function boot() {
  if (state.booted) return;
  state.booted = true;

  if (!INIT) {
    safeSet('loader', '❌ Open from Telegram Bot.');
    return;
  }

  try {
    await api('/api/auth', { method: 'POST', body: '{}' });

    const cfg = await api('/api/app-config');
    state.config = cfg.data || {};

    if (state.config.maintenance) {
      safeHtml('loader', `🛠 Maintenance<br><span style="font-size:14px;color:#888;margin-top:10px;display:block;">${h(state.config.maintenanceMessage)}</span>`);
      return;
    }

    state.channels = Array.isArray(state.config.channels) ? state.config.channels : [];

    const gateRes = await checkChannelGate();
    if (!gateRes.joined) {
      await renderChannelGate(gateRes.channels.length ? gateRes.channels : null);
      safeShow('loader', 'none');
      safeShow('channelGate', 'flex');
      return;
    }

    await loadProfile();

    safeShow('loader', 'none');
    safeShow('app-header', 'flex');
    safeShow('app-main', 'block');
    safeShow('app-nav', 'flex');
    safeShow('floatingButtons', 'flex');

    loadStaticBanner();
    setupPublisherButton();
    injectFullscreenMenuItem();

    await Promise.allSettled([
      loadLiveFeed(),
      loadBanners(),
      loadAdsForPage(),
      loadTasks(),
      loadReferrals(),
      loadWallet(),
      loadNotifications(),
      loadLeaderboard(),
      loadFaq(),
      loadChatMessages()
    ]);

    updatePaymentOptions();
    initTheme();
    initLanguage();
    initAccentColor();
    initPullToRefresh();
    setInterval(loadLiveFeed, 60000);

    setTimeout(checkAnnouncementPopup, 1500);

  } catch (e) {
    console.error('Boot failed:', e);
    if (e.status === 503) {
      safeHtml('loader', `🛠 ${h(e.message || 'Maintenance')}`);
    } else if (e.status === 403) {
      safeSet('loader', '❌ ' + String(e.message || 'Access denied').slice(0, 200));
    } else {
      safeSet('loader', '❌ Error: ' + String(e.message || 'Unknown').slice(0, 200));
    }
    state.booted = false;
  }
}

/* =========================================================
   PROFILE
   ========================================================= */
async function loadProfile() {
  const { data } = await api('/api/me');
  state.user = data;

  const picUrl = (typeof data.photoUrl === 'string' && data.photoUrl.startsWith('https://'))
    ? data.photoUrl
    : 'https://ui-avatars.com/api/?name=' + encodeURIComponent(data.firstName || 'U') + '&background=141a29&color=ff7f00';

  const usdBalance = toUSD(data.balance);

  safeSet('userName', data.firstName || 'User');
  safeSet('headerId', 'ID: ' + String(data.telegramId || '0').slice(0, 20));
  const up = el('userPic'); if (up) up.src = picUrl;
  safeHtml('headerBalance', `<span style="font-size:10px">$</span> ${usdBalance}`);

  safeHtml('homeBalance', `$${usdBalance}`);
  safeSet('todayEarn', '$' + toUSD(data.todayEarnings));
  safeSet('totalEarn', '$' + toUSD(data.totalEarnings));

  const pp = el('profPic'); if (pp) pp.src = picUrl;
  safeSet('profName', data.firstName || 'User');

  safeSet('profBalanceTop', toUSD(data.balance || 0));

  updateWalletDisplay({
    main: Number(data.balance || 0),
    bonus: Number(data.bonusBalance || 0),
    pending: Number(data.pendingBalance || 0)
  });

  if (state.config.homeConfig) {
    loadStaticBanner();
    setupPublisherButton();
  }
}

/* =========================================================
   MULTI WALLET
   ========================================================= */
function updateWalletDisplay(wallet) {
  state.wallet.main = wallet.main || 0;
  state.wallet.bonus = wallet.bonus || 0;
  state.wallet.pending = wallet.pending || 0;

  safeSet('wtMain', toUSD(state.wallet.main));
  safeSet('wtBonus', toUSD(state.wallet.bonus));
  safeSet('wtPending', toUSD(state.wallet.pending));

  const current = state.wallet[state.wallet.activeTab] || 0;
  const mainPart = Math.floor(current / 100);
  const subPart = (current % 100).toString().padStart(2, '0').slice(0, 2);
  safeSet('profWalletBalance', String(mainPart));
  const unitEl = document.querySelector('.wallet-unit');
  if (unitEl) unitEl.textContent = `.${subPart} USDT`;
}

function switchWalletTab(tab, btn) {
  haptic('light');
  if (!['main', 'bonus', 'pending'].includes(tab)) return;
  state.wallet.activeTab = tab;
  document.querySelectorAll('.wallet-tab').forEach(t => t.classList.remove('active'));
  if (btn) btn.classList.add('active');
  updateWalletDisplay(state.wallet);
}

/* =========================================================
   NAVIGATION
   ========================================================= */
function switchPage(pageId, navEl) {
  haptic('light');
  const allowed = ['home', 'tasks', 'rank', 'ads', 'refer', 'profile', 'wallet'];
  if (!allowed.includes(pageId)) return;

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const target = el('page-' + pageId);
  if (target) target.classList.add('active');
  if (navEl) navEl.classList.add('active');

  if (pageId === 'ads') loadAdsForPage();
  else if (pageId === 'tasks') loadTasks();
  else if (pageId === 'rank') loadLeaderboard();
  else if (pageId === 'refer') loadReferrals();
  else if (pageId === 'wallet') loadWallet();

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* =========================================================
   BANNER SLIDER
   ========================================================= */
async function loadBanners() {
  const track = el('bannerTrack');
  const dots = el('bannerDots');
  if (!track) return;

  try {
    const { data } = await api('/api/banners');
    const banners = Array.isArray(data) ? data : [];
    state.banners = banners;

    if (!banners.length) {
      track.innerHTML = `<div class="banner-slide"><div class="banner-content"><h4>Welcome to EarnWallet!</h4><p>Start earning now</p></div></div>`;
      if (dots) dots.innerHTML = '';
      return;
    }

    track.innerHTML = banners.map(b => {
      const img = (typeof b.imageUrl === 'string' && b.imageUrl.startsWith('http')) ? b.imageUrl : '';
      const link = (typeof b.linkUrl === 'string' && b.linkUrl.startsWith('http')) ? b.linkUrl : '';
      const safeLink = link ? h(link) : 'javascript:void(0)';
      return `
        <div class="banner-slide" ${link ? `onclick="openBannerLink('${safeLink}')"` : ''}>
          ${img ? `<img src="${h(img)}" alt="${h(b.title || '')}" onerror="this.style.display='none'" />` : ''}
          <div class="banner-content">
            ${b.title ? `<h4>${h(b.title)}</h4>` : ''}
            ${b.description ? `<p>${h(b.description)}</p>` : ''}
          </div>
        </div>
      `;
    }).join('');

    if (dots) {
      dots.innerHTML = banners.map((_, i) =>
        `<span class="banner-dot ${i === 0 ? 'active' : ''}" onclick="goToBanner(${i})"></span>`
      ).join('');
    }

    state.bannerIndex = 0;
    updateBannerPosition();
    startBannerAutoSlide();

  } catch (_) {
    track.innerHTML = `<div class="banner-slide"><div class="banner-content"><h4>Welcome to EarnWallet!</h4></div></div>`;
  }
}

function updateBannerPosition() {
  const track = el('bannerTrack');
  if (!track || !state.banners.length) return;
  track.style.transform = `translateX(-${state.bannerIndex * 100}%)`;
  document.querySelectorAll('.banner-dot').forEach((d, i) => {
    d.classList.toggle('active', i === state.bannerIndex);
  });
}

function goToBanner(i) {
  state.bannerIndex = i;
  updateBannerPosition();
  startBannerAutoSlide();
}

function startBannerAutoSlide() {
  if (state.bannerTimer) clearInterval(state.bannerTimer);
  if (state.banners.length <= 1) return;
  state.bannerTimer = setInterval(() => {
    state.bannerIndex = (state.bannerIndex + 1) % state.banners.length;
    updateBannerPosition();
  }, 4000);
}

function openBannerLink(url) {
  haptic('light');
  if (!url || url === 'javascript:void(0)') return;
  try {
    if (tg?.openLink) tg.openLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (_) {}
}

/* =========================================================
   STATIC BANNER + PUBLISHER BUTTON
   ========================================================= */
function loadStaticBanner() {
  const wrap = el('staticBannerWrap');
  if (!wrap) return;
  const hc = state.config.homeConfig || {};
  if (!hc.staticBannerUrl) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = 'block';
  const title = hc.staticBannerTitle || '';
  const link = hc.staticBannerLink || '';
  wrap.innerHTML = `
    <div class="static-banner" onclick="openStaticBanner('${h(link)}')">
      <img src="${h(hc.staticBannerUrl)}" alt="Promo" onerror="this.parentElement.style.display='none'" />
      ${title ? `<div class="static-banner-title">${h(title)}</div>` : ''}
    </div>
  `;
}

function openStaticBanner(url) {
  haptic('light');
  if (!url || url === 'javascript:void(0)') return;
  try {
    if (tg?.openLink) tg.openLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (_) {}
}

function setupPublisherButton() {
  const btn = el('publisherBtn');
  const hc = state.config.homeConfig || {};
  if (!btn) return;
  if (!hc.publisherButtonUrl) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = 'flex';
  const labelEl = el('publisherBtnLabel');
  if (labelEl) labelEl.textContent = hc.publisherButtonLabel || 'Become Publisher';
}

function openPublisherApp() {
  haptic('light');
  const hc = state.config.homeConfig || {};
  const url = hc.publisherButtonUrl || '';
  if (!url) return;
  try {
    if (tg?.openLink) tg.openLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (_) {}
}

/* =========================================================
   NOTIFICATIONS
   ========================================================= */
async function loadNotifications() {
  try {
    const { data } = await api('/api/notifications');
    const items = Array.isArray(data) ? data : [];

    const badge = el('notifBadge');
    state.notifCount = items.length;
    if (badge) {
      if (items.length > 0) {
        badge.textContent = items.length > 99 ? '99+' : String(items.length);
        badge.style.display = 'flex';
      } else {
        badge.style.display = 'none';
      }
    }

    if (!items.length) {
      safeHtml('modalNotifyList', '<p class="muted" style="text-align:center;font-size:12px;">No notifications.</p>');
      return;
    }

    safeHtml('modalNotifyList', items.map(n => {
      const dt = n.createdAt ? new Date(n.createdAt).toLocaleString() : '';
      return `
        <div style="background:rgba(255,255,255,0.04);padding:10px;border-radius:10px;border-left:3px solid var(--accent);">
          <div style="font-weight:700;color:var(--accent-light);margin-bottom:4px;font-size:12px;">${h(n.title)}</div>
          <div style="font-size:11px;margin-bottom:6px;">${h(n.message)}</div>
          <div style="font-size:10px;color:var(--muted);">${h(dt)}</div>
        </div>
      `;
    }).join(''));
  } catch (_) {}
}

function openNotificationsModal() {
  haptic('light');
  openModal('notifyModal');
}

/* =========================================================
   ANNOUNCEMENT POPUP
   ========================================================= */
function checkAnnouncementPopup() {
  try {
    const ann = state.config.announcement;
    if (!ann || !ann.active || !ann.message) return;

    const key = 'ew_last_ann_' + (ann.id || ann.message.slice(0, 20));
    if (localStorage.getItem(key) === '1') return;

    safeSet('annTitle', ann.title || '📣 Announcement');
    safeSet('annMessage', ann.message);
    openModal('announcementModal');
    localStorage.setItem(key, '1');
  } catch (_) {}
}

/* =========================================================
   FLOATING BUTTONS
   ========================================================= */
function openSupportChat() {
  haptic('light');
  openModal('supportModal');
  loadChatMessages();
}

function openChannelsModal() {
  haptic('light');
  const container = el('channelsList');
  if (!container) return;

  const channels = state.config.channels || [];
  if (!channels.length) {
    container.innerHTML = '<p class="muted" style="text-align:center;font-size:12px;">No channels configured.</p>';
  } else {
    container.innerHTML = channels.map(ch => {
      const url = typeof ch === 'string' ? ch : ch.url;
      if (!url) return '';
      const name = extractChannelName(url);
      return `
        <a href="${h(url)}" target="_blank" rel="noopener noreferrer" class="channel-item" onclick="haptic('light')">
          <span class="channel-item-icon">📢</span>
          <div class="channel-item-info">
            <div class="channel-item-name">${h(name)}</div>
            <div class="channel-item-sub">Tap to join</div>
          </div>
          <span class="channel-item-arrow">›</span>
        </a>
      `;
    }).join('');
  }

  openModal('channelsModal');
}

/* =========================================================
   SUPPORT CHAT
   ========================================================= */
async function loadChatMessages() {
  const container = el('chatMessages');
  if (!container) return;

  try {
    const { data } = await api('/api/support/messages');
    const messages = Array.isArray(data) ? data : [];

    if (!messages.length) {
      container.innerHTML = `
        <div class="chat-empty">
          <div class="chat-empty-icon">💬</div>
          <p>No messages yet</p>
          <p class="chat-empty-sub">Send us a message and we'll reply soon.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = messages.map(m => {
      const isUser = m.sender === 'user';
      const time = m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      return `
        <div class="chat-bubble ${isUser ? 'user' : 'admin'}">
          ${h(m.message)}
          <span class="chat-time">${h(time)}</span>
        </div>
      `;
    }).join('');

    container.scrollTop = container.scrollHeight;
  } catch (_) {}
}

async function sendSupportMessage() {
  const input = el('chatInput');
  if (!input) return;
  const message = (input.value || '').trim();

  if (!message) return;
  if (message.length > 500) {
    toast('Message too long (max 500)', 'error');
    return;
  }

  haptic('medium');
  input.value = '';
  input.disabled = true;

  try {
    await api('/api/support/messages', {
      method: 'POST',
      body: JSON.stringify({ message })
    });
    await loadChatMessages();
    toast('Message sent!', 'success');
  } catch (e) {
    toast(String(e.message || 'Send failed').slice(0, 150), 'error');
    input.value = message;
  } finally {
    input.disabled = false;
    input.focus();
  }
}

function openTelegramSupport() {
  haptic('light');
  const support = state.config.supportUrl || [];
  const url = Array.isArray(support) && support.length ? support[0] : 'https://t.me';
  try {
    if (tg?.openLink) tg.openLink(url);
    else window.open(url, '_blank');
  } catch (_) {}
}

/* =========================================================
   FAQ
   ========================================================= */
async function loadFaq() {
  const container = el('faqList');
  if (!container) return;

  try {
    const { data } = await api('/api/faq');
    const items = Array.isArray(data) ? data : [];

    if (!items.length) {
      container.innerHTML = '<p class="muted" style="text-align:center;font-size:12px;">No FAQ available.</p>';
      return;
    }

    container.innerHTML = items.map((f, i) => `
      <div class="faq-item" id="faq_${i}">
        <div class="faq-question" onclick="toggleFaq(${i})">
          <span>${h(f.question)}</span>
          <span class="faq-q-icon">▼</span>
        </div>
        <div class="faq-answer">${h(f.answer)}</div>
      </div>
    `).join('');
  } catch (_) {}
}

function toggleFaq(i) {
  haptic('light');
  const item = el('faq_' + i);
  if (!item) return;
  item.classList.toggle('open');
}

function openFaqModal() {
  haptic('light');
  openModal('faqModal');
}

function openSettingsModal() {
  haptic('light');
  openModal('settingsModal');
}

/* =========================================================
   LEADERBOARD
   ========================================================= */
async function loadLeaderboard() {
  const container = el('leaderboardList');
  if (!container) return;
  showSkeletonRows('leaderboardList', 3);

  try {
    const { data } = await api('/api/leaderboard');
    const items = Array.isArray(data) ? data : [];
    if (!items.length) {
      if (window.showEmptyState) {
        window.showEmptyState(container, 'No leaderboard data', 'Be the first to top the chart!');
      } else {
        safeHtml('leaderboardList', '<p class="muted" style="text-align:center;">No data.</p>');
      }
      return;
    }
    safeHtml('leaderboardList', items.map(u => {
      const rank = Number(u.rank) || 0;
      const cls = rank === 1 ? 'top1' : rank === 2 ? 'top2' : rank === 3 ? 'top3' : '';
      return `
        <div class="rank-item">
          <div class="rank-left">
            <div class="rank-num ${cls}">#${rank}</div>
            <div class="rank-name">${h(u.name || 'Anonymous')}</div>
          </div>
          <div class="rank-amount">$${toUSD(u.amount)}</div>
        </div>
      `;
    }).join(''));
  } catch (_) {
    safeHtml('leaderboardList', '<p class="muted" style="text-align:center;">Could not load.</p>');
  }
}

/* =========================================================
   TASKS
   ========================================================= */
function switchTaskTab(type, elm) {
  haptic('light');
  const allowed = ['all', 'telegram', 'twitter', 'youtube'];
  if (!allowed.includes(type)) return;
  document.querySelectorAll('#page-tasks .tab-btn').forEach(t => t.classList.remove('active'));
  if (elm) elm.classList.add('active');
  state.filterType = type;
  loadTasks();
}

async function loadTasks() {
  const container = el('tasksList');
  if (!container) return;
  showSkeleton('tasksList', 2);

  try {
    const { data } = await api('/api/tasks');
    state.tasks = Array.isArray(data) ? data : [];

    const q = (el('taskSearch')?.value || '').toLowerCase().trim();
    let filtered = state.tasks;

    if (state.filterType !== 'all') {
      filtered = filtered.filter(t =>
        String(t.title || '').toLowerCase().includes(state.filterType) ||
        String(t.instruction || '').toLowerCase().includes(state.filterType) ||
        String(t.url || '').toLowerCase().includes(state.filterType)
      );
    }
    if (q) {
      filtered = filtered.filter(t =>
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.instruction || '').toLowerCase().includes(q)
      );
    }

    if (!filtered.length) {
      if (window.showEmptyState) {
        window.showEmptyState(container, 'No tasks found', 'Check back later for new tasks!');
      } else {
        safeHtml('tasksList', '<p class="muted" style="text-align:center;">No tasks found.</p>');
      }
      return;
    }

    safeHtml('tasksList', filtered.map(t => {
      const isDone = t.submissionStatus === 'pending' || t.submissionStatus === 'approved';
      const statusStr = t.submissionStatus === 'pending' ? 'Under Review'
                     : t.submissionStatus === 'approved' ? 'Completed'
                     : 'Available';
      const idSafe = safeOnclickId(t.id);
      const logo = (typeof t.logoUrl === 'string' && t.logoUrl.startsWith('http')) ? t.logoUrl : '';
      const defaultLogo = 'https://ui-avatars.com/api/?name=' + encodeURIComponent(t.title || 'T') + '&background=141a29&color=7c5cff';

      return `
        <div class="list-item">
          <div class="left">
            <img src="${h(logo || defaultLogo)}" onerror="this.onerror=null;this.src='${h(defaultLogo)}'" alt="task" />
            <div>
              <div class="title">${h(t.title || 'Task')}</div>
              <div class="subtitle">${h(statusStr)}</div>
            </div>
          </div>
          <div class="right">
            <div class="reward">+${h(t.reward)}</div>
            ${isDone
              ? `<button class="btn sm ghost" disabled style="margin-top:4px;">Done</button>`
              : `<button class="btn sm" style="margin-top:4px;" onclick="openTask('${idSafe}')">Start</button>`}
          </div>
        </div>
      `;
    }).join(''));
  } catch (_) {
    safeHtml('tasksList', '<p class="muted" style="text-align:center;">Could not load tasks.</p>');
  }
}

function openTask(id) {
  haptic('light');
  const cleanId = safeOnclickId(id);
  const t = state.tasks.find(x => safeOnclickId(x.id) === cleanId);
  if (!t) return;

  state.currentTask = t;
  state.uploadedImageBase64 = null;

  safeSet('tmTitle', t.title || 'Task');
  safeSet('tmInst', t.instruction || 'Complete the task to earn reward.');

  const linkWrap = el('tmLinkWrap');
  if (linkWrap) {
    linkWrap.innerHTML = (typeof t.url === 'string' && /^https?:\/\//i.test(t.url))
      ? `<a href="${h(t.url)}" target="_blank" rel="noopener noreferrer" class="btn ghost" style="text-decoration:none;font-size:12px;padding:8px 14px;">Go to Link 🔗</a>`
      : '';
  }

  const proofWrap = el('tmProofWrap');
  if (proofWrap) proofWrap.style.display = t.requiresProof ? 'block' : 'none';

  if (el('tmProof')) el('tmProof').value = '';
  if (el('uploadPreview')) el('uploadPreview').innerHTML = '📸 Click to upload screenshot';
  if (el('tmImage')) el('tmImage').value = '';

  openModal('taskModal');
}

function handleImageUpload(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;

  const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!validTypes.includes(file.type)) {
    toast('Only JPG/PNG/WEBP/GIF allowed', 'error');
    event.target.value = '';
    return;
  }
  if (file.size > 3 * 1024 * 1024) {
    toast('Image too large (max 3MB)', 'error');
    event.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const result = e.target?.result;
    if (typeof result !== 'string') return;
    state.uploadedImageBase64 = result;

    const preview = el('uploadPreview');
    if (preview) {
      const img = document.createElement('img');
      img.src = result;
      img.alt = 'preview';
      preview.innerHTML = '';
      preview.appendChild(img);
    }
  };
  reader.onerror = () => toast('Failed to read image', 'error');
  reader.readAsDataURL(file);
}

async function submitTask() {
  const task = state.currentTask;
  if (!task) return;

  const textProof = (el('tmProof')?.value || '').trim().slice(0, 1000);
  const hasImage = state.uploadedImageBase64 !== null;

  if (task.requiresProof && !textProof && !hasImage) {
    toast('Please provide screenshot or code as proof', 'error');
    haptic('error');
    return;
  }

  const finalProof = hasImage ? state.uploadedImageBase64 : textProof;
  if (hasImage && finalProof.length > 800000) {
    toast('Image too large. Pick smaller screenshot.', 'error');
    return;
  }

  const btn = document.querySelector('#taskModal .btn:not(.ghost)');
  if (btn?.disabled) return;

  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Submitting...'; }
    haptic('medium');

    await api(`/api/tasks/${encodeURIComponent(safeOnclickId(task.id))}/submit`, {
      method: 'POST',
      body: JSON.stringify({ proof: finalProof })
    });

    toast('Task submitted! Wait for admin approval.', 'success');
    haptic('success');
    if (window.burstConfetti) window.burstConfetti(30);
    if (window.playDing) window.playDing();

    closeModal('taskModal');
    state.currentTask = null;
    state.uploadedImageBase64 = null;
    loadTasks();
  } catch (e) {
    toast(String(e.message || 'Submit failed').slice(0, 150), 'error');
    haptic('error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Submit Task'; }
  }
}

/* =========================================================
   ADS
   ========================================================= */
function switchAdsTab(type, elm) {
  haptic('light');
  const allowed = ['all', 'video', 'banner', 'offer'];
  if (!allowed.includes(type)) return;
  document.querySelectorAll('#page-ads .tab-btn').forEach(t => t.classList.remove('active'));
  if (elm) elm.classList.add('active');
  state.adsFilterType = type;
  loadAdsForPage();
}

async function loadAdsForPage() {
  const container = el('adsListPage');
  if (!container) return;
  showSkeleton('adsListPage', 2);

  try {
    const { data } = await api('/api/ads');
    state.ads = Array.isArray(data) ? data : [];

    let filtered = state.ads;
    if (state.adsFilterType !== 'all') {
      filtered = filtered.filter(a =>
        String(a.type || '').toLowerCase() === state.adsFilterType ||
        String(a.title || '').toLowerCase().includes(state.adsFilterType) ||
        String(a.category || '').toLowerCase() === state.adsFilterType
      );
    }

    if (!filtered.length) {
      if (window.showEmptyState) {
        window.showEmptyState(container, 'No ads available', 'New ads will appear soon. Stay tuned!');
      } else {
        safeHtml('adsListPage', '<p class="muted" style="text-align:center;padding:20px;">No ads available.</p>');
      }
      return;
    }

    safeHtml('adsListPage', filtered.map(a => {
      const idSafe = safeOnclickId(a.id);
      const banner = (typeof a.bannerUrl === 'string' && a.bannerUrl.startsWith('http')) ? a.bannerUrl : '';
      const duration = Math.max(20, Math.min(300, Number(a.duration) || 20));
      const isWatched = a.watched === true || a.status === 'completed';

      return `
        <div class="ad-list-item">
          <div class="left">
            ${banner
              ? `<img src="${h(banner)}" onerror="this.style.display='none'" alt="" />`
              : `<div style="width:44px;height:44px;background:rgba(124,92,255,0.15);border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:20px;">🎬</div>`}
            <div>
              <div class="title">${h(a.title || 'Ad')}</div>
              <div class="subtitle">${duration}s • ${h(a.category || 'Video')}</div>
              <div class="reward-row">
                <span class="reward-usdt">💲 +${h(a.usdtReward || '0.04')}</span>
                <span class="reward-coin">🪙 +${h(a.reward || '0.32')}</span>
              </div>
            </div>
          </div>
          <div class="right">
            ${isWatched
              ? `<button class="watch-btn" disabled>✓ Done</button>`
              : `<button class="watch-btn" onclick="startAd('${idSafe}')">Watch</button>`}
          </div>
        </div>
      `;
    }).join(''));

    const watchedCount = state.ads.filter(a => a.watched === true || a.status === 'completed').length;
    safeSet('adsWatched', `${watchedCount}/${state.ads.length || 20}`);

    const totalUsdt = state.ads.reduce((sum, a) => sum + (parseFloat(a.usdtReward) || 0), 0);
    const totalFg = state.ads.reduce((sum, a) => sum + (parseFloat(a.reward) || 0), 0);
    safeSet('adsEarnedUSDT', totalUsdt.toFixed(2));
    safeSet('adsEarnedFG', totalFg.toFixed(2));

  } catch (_) {
    safeHtml('adsListPage', '<p class="muted" style="text-align:center;">Could not load ads.</p>');
  }
}

async function startAd(id) {
  const cleanId = safeOnclickId(id);
  if (!cleanId) return;

  haptic('medium');

  try {
    if (state.adInterval) { clearInterval(state.adInterval); state.adInterval = null; }

    const { data } = await api(`/api/ads/${encodeURIComponent(cleanId)}/start`, {
      method: 'POST', body: '{}'
    });

    if (!data?.sessionId) throw new Error('Invalid ad session');
    state.currentAd = data;

    if (typeof data.url === 'string' && /^https?:\/\//i.test(data.url)) {
      try {
        if (tg?.openLink) tg.openLink(data.url);
        else window.open(data.url, '_blank', 'noopener,noreferrer');
      } catch (_) { window.open(data.url, '_blank', 'noopener,noreferrer'); }
    }

    openModal('adModal');

    const urlText = el('adUrlText');
    if (urlText) {
      urlText.innerHTML = `Opening link...<br><a href="${h(data.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-light)">Click here if not opened</a>`;
    }

    let timeLeft = Math.max(1, Math.floor(Number(data.duration) || 20));
    safeSet('adTimer', timeLeft + 's');
    safeShow('adClaimBtn', 'none');
    const claimBtn = el('adClaimBtn');
    if (claimBtn) claimBtn.disabled = true;

    state.adInterval = setInterval(() => {
      timeLeft--;
      safeSet('adTimer', timeLeft > 0 ? timeLeft + 's' : 'Done!');
      if (timeLeft <= 0) {
        clearInterval(state.adInterval);
        state.adInterval = null;
        safeShow('adClaimBtn', 'flex');
        if (claimBtn) claimBtn.disabled = false;
        haptic('success');
      }
    }, 1000);

  } catch (e) {
    toast(String(e.message || 'Could not start ad').slice(0, 150), 'error');
    haptic('error');
  }
}

async function claimAd() {
  if (!state.currentAd?.sessionId) {
    toast('No active session', 'error');
    return;
  }

  const btn = el('adClaimBtn');
  if (btn?.disabled) return;

  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Claiming...'; }
    haptic('medium');

    const { data } = await api('/api/ads/complete', {
      method: 'POST',
      body: JSON.stringify({ sessionId: state.currentAd.sessionId })
    });

    toast(`Success! Earned ${data.reward} coins.`, 'success');
    haptic('success');
    if (window.burstConfetti) window.burstConfetti(50);
    if (window.playDing) window.playDing();

    closeModal('adModal');
    state.currentAd = null;

    await loadProfile();
    loadAdsForPage();
  } catch (e) {
    toast(String(e.message || 'Claim failed').slice(0, 150), 'error');
    haptic('error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Claim Reward'; }
  }
}

/* =========================================================
   LIVE FEED (with time-ago)
   ========================================================= */
function timeAgo(dateStr) {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.floor(hr / 24);
  return `${day} day ago`;
}

let liveItems = [], liveIdx = 0, liveTimer = null;
function showLiveItem() {
  const slot = el('liveFeed');
  if (!slot || !liveItems.length) return;
  const x = liveItems[liveIdx % liveItems.length]; liveIdx++;
  const old = slot.querySelector('.live-item');
  if (old) { old.classList.add('out'); setTimeout(() => old.remove(), 380); }
  const d = document.createElement('div');
  d.className = 'live-item';
  d.innerHTML = `<div style="min-width:0"><div class="live-name">${h(x.name || 'User')}</div><div class="live-meta">withdrew via ${h(x.method || 'USDT')} · ${h(timeAgo(x.createdAt))}</div></div><div class="live-amt">$${h(x.amount)}</div>`;
  slot.appendChild(d);
}
async function loadLiveFeed() {
  const container = el('liveFeed');
  if (!container) return;
  try {
    const { data } = await api('/api/live-withdrawals');
    liveItems = Array.isArray(data) ? data : [];
    if (!liveItems.length) {
      container.innerHTML = '<div class="live-item"><div class="live-meta">No recent withdrawals.</div></div>';
      return;
    }
    liveIdx = 0; container.innerHTML = '';
    showLiveItem();
    if (liveTimer) clearInterval(liveTimer);
    liveTimer = setInterval(showLiveItem, 3000);
  } catch (_) {}
}

/* =========================================================
   REFERRALS
   ========================================================= */
async function loadReferrals() {
  try {
    const { data } = await api('/api/referrals');
    const link = (typeof data.link === 'string' && data.link.startsWith('https://')) ? data.link : '...';

    safeSet('refLink', link);
    safeSet('refLinkTop', link);
    safeSet('refTotalTop', String(Math.max(0, Number(data.totalCount) || 0)));
    safeSet('refCount', `${Math.max(0, Number(data.totalCount) || 0)}/20`);

    const refList = el('refList');
    if (!refList) return;

    if (!Array.isArray(data.referrals) || !data.referrals.length) {
      if (window.showEmptyState) {
        window.showEmptyState(refList, 'No referrals yet', 'Invite friends to start earning!');
      } else {
        safeHtml('refList', '<p class="muted" style="text-align:center;font-size:12px;">No referrals yet.</p>');
      }
      return;
    }

    safeHtml('refList', data.referrals.map(r => {
      const success = r.status === 'successful';
      return `
        <div class="list-item" style="padding:10px;">
          <div class="left">
            <div>
              <div class="title" style="font-size:12px;">${h(r.firstName)} ${h(r.lastName || '')}</div>
              <div class="subtitle" style="font-size:10px;">ID: ${h(r.telegramId)} • ${Number(r.completedAds) || 0}/${Number(r.requiredAds) || 20} ads</div>
            </div>
          </div>
          <div class="right">
            <div style="font-size:11px;font-weight:bold;color:${success ? 'var(--ok)' : 'var(--warning)'}">
              ${h(r.status)}
            </div>
          </div>
        </div>
      `;
    }).join(''));
  } catch (_) {}
}

async function copyRef() {
  haptic('light');
  const link = el('refLink')?.textContent || el('refLinkTop')?.textContent || '';
  if (!link || !link.startsWith('https://')) {
    toast('Referral link not ready', 'error');
    return;
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link);
    } else {
      const ta = document.createElement('textarea');
      ta.value = link;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast('Referral link copied!', 'success');
    haptic('success');
  } catch (_) {
    toast('Copy failed', 'error');
  }
}

function shareRef() {
  haptic('light');
  const link = el('refLink')?.textContent || el('refLinkTop')?.textContent || '';
  if (!link || !link.startsWith('https://')) {
    toast('Referral link not ready', 'error');
    return;
  }
  const text = encodeURIComponent('Join EarnWallet and start earning! 🚀');
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${text}`;
  try {
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank');
  } catch (_) { window.open(url, '_blank'); }
}

/* =========================================================
   WALLET
   ========================================================= */
function updatePaymentOptions() {
  const select = el('wdMethod');
  if (!select) return;

  const payments = state.config.payments || {};
  select.innerHTML = '';

  let hasMethod = false;
  Object.keys(payments).forEach(key => {
    const item = payments[key];
    if (item && item.enabled === true) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = item.label || key;
      select.appendChild(opt);
      hasMethod = true;
    }
  });

  if (!hasMethod) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No payment methods available';
    select.appendChild(opt);
  }

  updateWithdrawFee();
}

/* =========================================================
   WITHDRAW FEE
   ========================================================= */
function updateWithdrawFee() {
  const amountInput = el('wdAmount');
  const display = el('wdFeeDisplay');
  if (!amountInput || !display) return;

  const amount = Number(amountInput.value) || 0;
  if (amount <= 0) {
    display.classList.remove('active');
    return;
  }

  display.classList.add('active');

  const fees = state.config.withdrawFees || {};
  const method = el('wdMethod')?.value || '';
  const feePercent = Number(fees[method] || fees.default || 2);
  const feeAmount = (amount * feePercent) / 100;
  const receive = amount - feeAmount;

  safeSet('wdFeeAmount', '$' + amount.toFixed(2));
  safeSet('wdFeePercent', String(feePercent));
  safeSet('wdFeeCharge', '$' + feeAmount.toFixed(2));
  safeSet('wdFeeReceive', '$' + receive.toFixed(2));
}

document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'wdAmount') updateWithdrawFee();
});

async function loadWallet() {
  safeSet('minW', '$' + toUSD(state.config.minWithdraw || 100));
  const reqRef = state.config.requiredReferrals !== undefined ? Number(state.config.requiredReferrals) : 10;
  safeSet('wdRuleText', `You need at least ${reqRef} successful referral(s) to enable withdrawal.`);

  updateWithdrawFee();
  await loadHistory();
}

async function loadHistory() {
  const container = el('historyList');
  if (!container) return;
  showSkeletonRows('historyList', 2);

  try {
    const { data } = await api('/api/history');
    state.historyCache = Array.isArray(data) ? data : [];
    renderHistory();
  } catch (_) {
    safeHtml('historyList', '<p class="muted" style="text-align:center;">Could not load history.</p>');
  }
}

/* =========================================================
   TRANSACTION FILTER
   ========================================================= */
function filterHistory(type, btn) {
  haptic('light');
  state.historyFilter = type;
  document.querySelectorAll('.tx-filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderHistory();
}

function renderHistory() {
  const container = el('historyList');
  if (!container) return;

  let items = state.historyCache;
  if (state.historyFilter !== 'all') {
    items = items.filter(x => String(x.type || '').toLowerCase() === state.historyFilter);
  }

  if (!items.length) {
    if (window.showEmptyState) {
      window.showEmptyState(container, 'No transactions', 'Your transaction history will appear here.');
    } else {
      safeHtml('historyList', '<p class="muted" style="text-align:center;">No transactions.</p>');
    }
    return;
  }

  safeHtml('historyList', items.map(x => {
    const typeName = String(x.type || '').toUpperCase().replace(/_/g, ' ');
    const amt = Number(x.amount) || 0;
    const isPos = amt >= 0;
    const dt = x.createdAt ? new Date(x.createdAt).toLocaleString() : '';
    return `
      <div class="list-item" style="padding:10px;">
        <div class="left">
          <div>
            <div class="title" style="font-size:12px;">${h(typeName)}</div>
            <div class="subtitle" style="font-size:10px;">${h(dt)}</div>
          </div>
        </div>
        <div class="right">
          <div style="font-size:13px;font-weight:bold;color:${isPos ? 'var(--ok)' : 'var(--danger)'}">
            ${isPos ? '+' : ''}${amt}
          </div>
          <div style="font-size:10px;color:var(--muted);">${h(x.status || '')}</div>
        </div>
      </div>
    `;
  }).join(''));
}

async function requestWithdraw() {
  const amount = Number(el('wdAmount')?.value);
  const method = el('wdMethod')?.value || '';
  const account = (el('wdAccount')?.value || '').trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    toast('Enter a valid amount', 'error');
    haptic('error');
    return;
  }
  if (!account || account.length < 5) {
    toast('Enter a valid account', 'error');
    haptic('error');
    return;
  }
  if (!method) {
    toast('Select a payment method', 'error');
    haptic('error');
    return;
  }

  const btn = document.querySelector('#page-wallet .btn');
  if (btn?.disabled) return;

  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Submitting...'; }
    haptic('medium');

    await api('/api/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amount, method, account })
    });

    toast('Withdrawal requested! Wait for admin approval.', 'success');
    haptic('success');
    if (window.burstConfetti) window.burstConfetti(60);
    if (window.playDing) window.playDing();

    if (el('wdAmount')) el('wdAmount').value = '';
    if (el('wdAccount')) el('wdAccount').value = '';
    if (el('wdFeeDisplay')) el('wdFeeDisplay').classList.remove('active');

    await loadProfile();
    await loadWallet();
  } catch (e) {
    toast(String(e.message || 'Withdraw failed').slice(0, 150), 'error');
    haptic('error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Request Withdraw'; }
  }
}

/* =========================================================
   OFFLINE BANNER AUTO-HIDE FIX
   ========================================================= */
(function(){
  const b = document.getElementById('offlineBanner');
  if (!b) return;
  b.classList.remove('show');
  b.style.display = 'none';

  window.addEventListener('online', () => {
    b.classList.remove('show');
    b.style.display = 'none';
  });
  window.addEventListener('offline', () => {
    b.classList.add('show');
    b.style.display = 'flex';
  });

  setTimeout(() => {
    if (navigator.onLine) {
      b.classList.remove('show');
      b.style.display = 'none';
    }
  }, 5000);
})();

/* =========================================================
   STARTUP
   ========================================================= */
window.addEventListener('load', async () => {
  initTheme();
  initLanguage();
  initAccentColor();
  initFullscreenOnFirstTap();

  // DEBUG: 1.5 second por Telegram info alert dekhabe. Kaj hole ei block remove korben.
  setTimeout(showFullscreenDebug, 1500);

  if (!tg) {
    safeSet('loader', '❌ Open this app from Telegram');
    return;
  }
  if (!INIT) {
    safeSet('loader', '❌ Open this app from Telegram bot');
    return;
  }
  boot();
});

/* Global exports for HTML onclick handlers */
window.switchPage = switchPage;
window.verifyChannel = verifyChannel;
window.switchTaskTab = switchTaskTab;
window.switchAdsTab = switchAdsTab;
window.openTask = openTask;
window.startAd = startAd;
window.claimAd = claimAd;
window.handleImageUpload = handleImageUpload;
window.submitTask = submitTask;
window.copyRef = copyRef;
window.shareRef = shareRef;
window.openNotificationsModal = openNotificationsModal;
window.closeModal = closeModal;
window.openSupportChat = openSupportChat;
window.openChannelsModal = openChannelsModal;
window.openFaqModal = openFaqModal;
window.openSettingsModal = openSettingsModal;
window.sendSupportMessage = sendSupportMessage;
window.openTelegramSupport = openTelegramSupport;
window.toggleFaq = toggleFaq;
window.setTheme = setTheme;
window.setLanguage = setLanguage;
window.setAccentColor = setAccentColor;
window.switchWalletTab = switchWalletTab;
window.filterHistory = filterHistory;
window.requestWithdraw = requestWithdraw;
window.updateWithdrawFee = updateWithdrawFee;
window.openBannerLink = openBannerLink;
window.goToBanner = goToBanner;
window.openStaticBanner = openStaticBanner;
window.openPublisherApp = openPublisherApp;
window.toggleFullscreen = toggleFullscreen;
window.enableFullscreen = enableFullscreen;
window.exitFullscreen = exitFullscreen;
window.haptic = haptic;
window.toast = toast;