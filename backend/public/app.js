/* ============================================================
   EARNWALLET — FULL STYLE.CSS (MATCHED WITH app.js v1.2.0)
   ============================================================ */

*{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent}

:root{
  --bg:#0a0a0f;
  --bg-2:#101018;
  --bg-3:#181824;
  --card:#14141f;
  --card2:#1a1a28;
  --border:#252536;
  --text:#e8edf7;
  --text-muted:#7d8aa3;
  --accent:#7c5cff;
  --accent-light:#9d84ff;
  --accent2:#ff6b35;
  --success:#2ecc71;
  --danger:#e74c3c;
  --warning:#f1c40f;
  --radius:14px;
  --shadow:0 8px 24px rgba(0,0,0,.4);
}

[data-theme="light"]{
  --bg:#f4f6fb;
  --bg-2:#ffffff;
  --bg-3:#eef2f9;
  --card:#ffffff;
  --card2:#f0f3f9;
  --border:#e2e8f0;
  --text:#111827;
  --text-muted:#64748b;
  --shadow:0 8px 24px rgba(0,0,0,.08);
}

html,body{height:100%}

body{
  font-family:'Hind Siliguri',system-ui,-apple-system,sans-serif;
  background:var(--bg);
  color:var(--text);
  overflow-x:hidden;
  padding-bottom:84px;
  transition:background .3s,color .3s;
}

img{max-width:100%;display:block}
button,input,select{font-family:inherit;outline:none;border:none}

input,select{
  width:100%;
  padding:12px 14px;
  border-radius:10px;
  background:var(--bg-3);
  color:var(--text);
  border:1px solid var(--border);
  font-size:14px;
}
input::placeholder{color:var(--text-muted)}
label{display:block;font-size:12px;color:var(--text-muted);margin:12px 0 6px;font-weight:600}

.muted{color:var(--text-muted)}

/* ============ LOADER ============ */
#loader{
  position:fixed;inset:0;z-index:9999;background:var(--bg);
  display:flex;align-items:center;justify-content:center;
}
.loader-wrap{text-align:center}
.loader-ring{position:relative;width:70px;height:70px;margin:0 auto 18px}
.loader-ring div{
  position:absolute;inset:0;border-radius:50%;
  border:4px solid transparent;border-top-color:var(--accent);
  animation:spin 1.2s linear infinite;
}
.loader-ring div:nth-child(2){inset:8px;border-top-color:#2ecc71;animation-delay:.15s}
.loader-ring div:nth-child(3){inset:16px;border-top-color:#3498db;animation-delay:.3s}
.loader-ring div:nth-child(4){inset:24px;border-top-color:#9b59b6;animation-delay:.45s}
@keyframes spin{to{transform:rotate(360deg)}}
.loader-text{font-size:24px;font-weight:700;letter-spacing:1px}
.loader-sub{font-size:12px;color:var(--text-muted);margin-top:4px}
.loader-bar{width:160px;height:4px;background:var(--bg-3);border-radius:4px;margin:18px auto 0;overflow:hidden}
.loader-progress{height:100%;width:0;background:linear-gradient(90deg,var(--accent),var(--accent2));transition:width .3s}

/* ============ CHANNEL GATE ============ */
#channelGate{
  position:fixed;inset:0;z-index:9000;background:var(--bg);
  display:flex;flex-direction:column;align-items:center;justify-content:center;
  padding:24px;text-align:center;gap:10px;
}
.gate-icon{font-size:56px}
.gate-title{font-size:22px;font-weight:700}
.gate-desc{font-size:14px;color:var(--text-muted);max-width:300px}
.gate-channel-list{width:100%;max-width:340px;display:flex;flex-direction:column;gap:10px;margin:14px 0}
.gate-channel-item{
  display:flex;align-items:center;gap:10px;
  background:var(--card);border:1px solid var(--border);
  padding:12px 14px;border-radius:12px;text-decoration:none;color:var(--text);
}
.gate-ch-icon{font-size:18px}
.gate-ch-name{flex:1;font-size:14px;font-weight:600;text-align:left}
.gate-ch-arrow{color:var(--text-muted);font-size:18px}
.verify-btn{width:100%;max-width:340px;margin-top:6px}
.verify-msg{font-size:13px;color:var(--success);min-height:18px}

/* ============ BUTTONS ============ */
.btn{
  width:100%;padding:14px;border-radius:12px;cursor:pointer;
  font-size:15px;font-weight:700;color:#fff;
  background:linear-gradient(135deg,var(--accent),var(--accent-light));
  transition:transform .15s,opacity .2s;
}
.btn:active{transform:scale(.97)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn.ghost{background:transparent;border:1px solid var(--border);color:var(--text)}
.btn.sm{padding:8px 14px;font-size:12px;width:auto;border-radius:9px}
.withdraw-btn{margin-top:16px}
.copy-btn{background:var(--bg-3);color:var(--text);border:1px solid var(--border)}
.share-btn{margin-top:10px;background:linear-gradient(135deg,#229ed9,#1c8fc4)}

/* ============ HEADER ============ */
#app-header{
  position:sticky;top:0;z-index:100;
  display:flex;align-items:center;justify-content:space-between;
  padding:12px 16px;background:var(--bg-2);
  border-bottom:1px solid var(--border);
}
.header-left{display:flex;align-items:center;gap:10px}
#userPic{width:40px;height:40px;border-radius:50%;object-fit:cover;border:2px solid var(--accent)}
.header-info .name{font-size:14px;font-weight:700}
.header-info .id{font-size:11px;color:var(--text-muted)}
.header-right{display:flex;align-items:center;gap:10px}
.notif-icon-btn{
  position:relative;background:var(--card);border:1px solid var(--border);
  width:38px;height:38px;border-radius:10px;font-size:16px;cursor:pointer;color:var(--text);
}
.notif-badge{
  position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;
  background:var(--danger);color:#fff;font-size:10px;font-weight:700;
  border-radius:9px;display:flex;align-items:center;justify-content:center;padding:0 4px;
}
.balance-badge{
  background:linear-gradient(135deg,var(--accent),var(--accent-light));
  color:#fff;font-size:13px;font-weight:700;
  padding:9px 14px;border-radius:10px;
}

/* ============ MAIN / PAGES ============ */
main{max-width:480px;margin:0 auto;padding:16px}
.page{display:none;animation:fadeIn .25s ease}
.page.active{display:block}
@keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.page-title{font-size:20px;font-weight:700;margin-bottom:4px}
.page-subtitle{font-size:13px;color:var(--text-muted);margin-bottom:16px}
.section-title{font-size:15px;font-weight:700;margin:18px 0 10px}
.card{
  background:var(--card);border:1px solid var(--border);
  border-radius:var(--radius);padding:16px;margin-bottom:14px;
}
.card-subtitle{font-size:14px;font-weight:700;margin-bottom:10px}

/* ============ BANNER SLIDER ============ */
.banner-slider{position:relative;border-radius:var(--radius);overflow:hidden;margin-bottom:14px;background:var(--card);border:1px solid var(--border)}
.banner-track{display:flex;transition:transform .4s ease}
.banner-slide{min-width:100%;height:140px;position:relative;background:linear-gradient(135deg,var(--card2),var(--card));overflow:hidden}
.banner-slide img{width:100%;height:100%;object-fit:cover}
.banner-content{position:absolute;inset:0;padding:14px;display:flex;flex-direction:column;justify-content:flex-end;background:linear-gradient(transparent,rgba(0,0,0,.7))}
.banner-content h4{font-size:15px;font-weight:700;color:#fff}
.banner-content p{font-size:12px;color:rgba(255,255,255,.8)}
.skeleton-banner{
  background:linear-gradient(90deg,var(--card2) 25%,var(--card) 50%,var(--card2) 75%);
  background-size:200% 100%;animation:shimmer 1.4s infinite;
}
@keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
.banner-dots{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);display:flex;gap:6px}
.banner-dot{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.4);cursor:pointer}
.banner-dot.active{background:var(--accent);width:18px;border-radius:4px}

/* ============ BALANCE CARD ============ */
.balance-card{
  background:linear-gradient(135deg,var(--accent),var(--accent-light));
  border-radius:var(--radius);padding:18px;margin-bottom:14px;box-shadow:var(--shadow);
}
.balance-label{font-size:12px;color:rgba(255,255,255,.85)}
.wallet-balance{font-size:30px;font-weight:700;color:#fff;margin:4px 0 14px}
.balance-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.balance-box{background:rgba(0,0,0,.2);border-radius:10px;padding:10px 12px}
.balance-box-label{font-size:11px;color:rgba(255,255,255,.8)}
.balance-box-value{font-size:16px;font-weight:700;color:#fff;margin-top:2px}
.balance-box-value.ok{color:#b8ffcf}

/* ============ LIVE FEED ============ */
.live-feed-wrapper{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:10px 14px;margin-bottom:14px;overflow:hidden}
.live-feed{display:flex;flex-direction:column;gap:8px}
.live-item{font-size:12px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* ============ DAILY TASK CARD ============ */
.daily-task-card{padding:14px}
.daily-task-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
.daily-task-left{display:flex;align-items:center;gap:10px}
.daily-task-icon{
  width:38px;height:38px;border-radius:10px;background:var(--bg-3);
  display:flex;align-items:center;justify-content:center;font-size:18px;
}
.daily-task-title{font-size:14px;font-weight:700}
.daily-task-subtitle{font-size:11px;color:var(--text-muted)}
.daily-task-right{display:flex;align-items:center;gap:8px}
.daily-task-coin{font-size:12px;font-weight:700;color:var(--accent-light)}
.daily-task-check{
  width:22px;height:22px;border-radius:50%;background:var(--bg-3);
  color:var(--text-muted);font-size:12px;display:flex;align-items:center;justify-content:center;
}
.daily-task-progress-bar{height:6px;background:var(--bg-3);border-radius:6px;overflow:hidden}
.daily-task-progress-fill{height:100%;background:linear-gradient(90deg,var(--accent),var(--accent-light));transition:width .3s}

/* ============ TABS ============ */
.tabs-scroll{display:flex;gap:8px;overflow-x:auto;margin-bottom:14px;padding-bottom:4px;scrollbar-width:none}
.tabs-scroll::-webkit-scrollbar{display:none}
.tab-btn{
  flex-shrink:0;padding:8px 16px;border-radius:20px;background:var(--card);
  border:1px solid var(--border);color:var(--text-muted);font-size:13px;font-weight:600;
  cursor:pointer;white-space:nowrap;transition:all .2s;
}
.tab-btn.active{background:linear-gradient(135deg,var(--accent),var(--accent-light));color:#fff;border-color:transparent}

/* ============ STATS ============ */
.stats-card{padding:14px}
.earn-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center}
.earn-stat-num{font-size:16px;font-weight:700}
.earn-stat-label{font-size:11px;color:var(--text-muted);margin-top:2px}

/* ============ SKELETONS ============ */
#adsListPage,#tasksList,#leaderboardList,#refList,#historyList{display:flex;flex-direction:column;gap:10px}
.skeleton-card{
  height:84px;border-radius:var(--radius);
  background:linear-gradient(90deg,var(--card2) 25%,var(--card) 50%,var(--card2) 75%);
  background-size:200% 100%;animation:shimmer 1.4s infinite;
}
.skeleton-row{
  height:56px;border-radius:12px;
  background:linear-gradient(90deg,var(--card2) 25%,var(--card) 50%,var(--card2) 75%);
  background-size:200% 100%;animation:shimmer 1.4s infinite;
}

/* ============================================================
   ✅ TASK / ADS / REF / HISTORY LIST ITEM FIX
   (app.js uses .list-item, .ad-list-item, .left, .right etc.)
   ============================================================ */
.list-item,
.ad-list-item{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  background:var(--card);
  border:1px solid var(--border);
  border-radius:14px;
  padding:12px;
}

.list-item .left,
.ad-list-item .left{
  display:flex;
  align-items:center;
  gap:12px;
  flex:1;
  min-width:0;
}

.list-item .left img,
.ad-list-item .left img{
  width:44px;
  height:44px;
  min-width:44px;
  border-radius:10px;
  object-fit:cover;
  background:var(--bg-3);
  border:1px solid var(--border);
}

.list-item .left > div,
.ad-list-item .left > div{
  min-width:0;
  flex:1;
}

.list-item .title,
.ad-list-item .title{
  font-size:14px;
  font-weight:700;
  color:var(--text);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}

.list-item .subtitle,
.ad-list-item .subtitle{
  font-size:12px;
  color:var(--text-muted);
  margin-top:2px;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}

.list-item .right,
.ad-list-item .right{
  display:flex;
  flex-direction:column;
  align-items:flex-end;
  gap:4px;
  flex-shrink:0;
}

.list-item .right .reward{
  font-size:13px;
  font-weight:700;
  color:var(--success);
  white-space:nowrap;
}

/* Reward row in ads */
.ad-list-item .reward-row{
  display:flex;
  align-items:center;
  gap:8px;
  margin-top:3px;
  font-size:11px;
  font-weight:700;
  white-space:nowrap;
}
.ad-list-item .reward-usdt{color:var(--success)}
.ad-list-item .reward-coin{color:var(--warning)}

/* Watch button in ads */
.watch-btn{
  padding:8px 14px;
  border-radius:9px;
  font-size:12px;
  font-weight:700;
  color:#fff;
  background:linear-gradient(135deg,var(--accent),var(--accent-light));
  border:none;
  cursor:pointer;
  white-space:nowrap;
  transition:transform .15s;
}
.watch-btn:active{transform:scale(.95)}
.watch-btn:disabled{opacity:.5;cursor:not-allowed;background:var(--border)}

/* ============================================================
   ✅ LEADERBOARD FIX (matches app.js rank-item / rank-left)
   ============================================================ */
.rank-item{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  background:var(--card);
  border:1px solid var(--border);
  border-radius:14px;
  padding:12px 14px;
}

.rank-item .rank-left{
  display:flex;
  align-items:center;
  gap:12px;
  min-width:0;
  flex:1;
}

.rank-item .rank-num{
  width:36px;
  height:36px;
  min-width:36px;
  border-radius:50%;
  background:var(--bg-3);
  border:1px solid var(--border);
  display:flex;
  align-items:center;
  justify-content:center;
  font-size:12px;
  font-weight:700;
  color:var(--text-muted);
}

.rank-item .rank-num.top1{
  background:linear-gradient(135deg,#ffd700,#ffb300);
  color:#111;
  border:none;
}
.rank-item .rank-num.top2{
  background:linear-gradient(135deg,#c0c0c0,#9e9e9e);
  color:#111;
  border:none;
}
.rank-item .rank-num.top3{
  background:linear-gradient(135deg,#cd7f32,#a05a2c);
  color:#fff;
  border:none;
}

.rank-item .rank-name{
  font-size:14px;
  font-weight:700;
  color:var(--text);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}

.rank-item .rank-amount{
  font-size:14px;
  font-weight:700;
  color:var(--success);
  white-space:nowrap;
}

/* ============ SEARCH ============ */
.search-bar{display:flex;gap:8px;margin-bottom:14px}
.search-bar input{flex:1}
.search-btn{
  width:48px;border-radius:10px;background:var(--card);border:1px solid var(--border);
  color:var(--text);font-size:16px;cursor:pointer;
}

/* ============ REFER / RANK ============ */
.refer-card{
  background:var(--card);border:1px solid var(--border);
  border-radius:var(--radius);padding:16px;margin-bottom:14px;
}
.refer-card-title{font-size:14px;font-weight:700;margin-bottom:12px}
.refer-stats-row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px}
.refer-stat{text-align:center}
.refer-stat-label{font-size:11px;color:var(--text-muted)}
.refer-stat-value{font-size:15px;font-weight:700;margin-top:2px}
.refer-link-box{
  display:flex;align-items:center;gap:8px;background:var(--bg-3);
  border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin-bottom:10px;
}
.refer-link-text{flex:1;font-size:12px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* ============ PROFILE ============ */
.profile-card{
  background:var(--card);border:1px solid var(--border);
  border-radius:var(--radius);padding:16px;margin-bottom:14px;
}
.profile-top{display:flex;align-items:center;gap:12px}
#profPic{width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid var(--accent)}
.profile-info{flex:1}
.profile-name{font-size:16px;font-weight:700}
.profile-level{font-size:12px;color:var(--text-muted);margin-top:2px}
.trust-badge{
  font-size:12px;color:var(--text-muted);background:var(--bg-3);
  border:1px solid var(--border);padding:6px 10px;border-radius:8px;
}
.trust-badge span{color:var(--accent-light);font-weight:700}
.profile-progress{margin-top:14px}
.progress-bar{height:6px;background:var(--bg-3);border-radius:6px;overflow:hidden}
.progress-fill{height:100%;background:linear-gradient(90deg,var(--accent),var(--accent-light));transition:width .3s}
.progress-text{font-size:11px;color:var(--text-muted);margin-top:6px;text-align:right}

/* ============ WALLET ============ */
.wallet-summary{padding:16px}
.wallet-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px}
.wallet-tab{
  background:var(--bg-3);border:1px solid var(--border);border-radius:10px;
  padding:10px 8px;color:var(--text-muted);cursor:pointer;text-align:center;transition:all .2s;
}
.wallet-tab.active{background:linear-gradient(135deg,var(--accent),var(--accent-light));color:#fff;border-color:transparent}
.wallet-tab-label{display:block;font-size:11px;opacity:.85}
.wallet-tab-value{display:block;font-size:14px;font-weight:700;margin-top:2px}
.wallet-amount-row{display:flex;align-items:baseline;justify-content:center;gap:2px;padding:10px 0}
.wallet-currency{font-size:20px;font-weight:700;color:var(--text-muted)}
.wallet-amount{font-size:34px;font-weight:700}
.wallet-unit{font-size:12px;color:var(--text-muted)}

/* ============ MENU ============ */
.menu-card{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;margin-bottom:14px}
.menu-item{
  display:flex;align-items:center;justify-content:space-between;
  padding:14px 16px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .2s;
}
.menu-item:last-child{border-bottom:none}
.menu-item:active{background:var(--bg-3)}
.menu-left{display:flex;align-items:center;gap:12px;font-size:14px}
.menu-icon{font-size:18px}
.menu-arrow{color:var(--text-muted);font-size:18px}

/* ============ WITHDRAW ============ */
.withdraw-card{padding:16px}
.wd-rule{
  font-size:12px;color:var(--text-muted);background:var(--bg-3);
  border-radius:8px;padding:10px;margin-bottom:6px;line-height:1.5;
}
.wd-fee-display{
  background:var(--bg-3);border-radius:10px;padding:12px;margin-top:12px;
  display:none;
}
.wd-fee-display.active{display:block}
.wd-fee-row{display:flex;justify-content:space-between;font-size:13px;color:var(--text-muted);padding:3px 0}
.wd-fee-total{color:var(--text);font-weight:700;border-top:1px dashed var(--border);margin-top:6px;padding-top:8px}

/* ============ TX FILTER ============ */
.tx-filter-tabs{display:flex;gap:6px;overflow-x:auto;margin-bottom:12px;scrollbar-width:none}
.tx-filter-tabs::-webkit-scrollbar{display:none}
.tx-filter-btn{
  flex-shrink:0;padding:7px 14px;border-radius:16px;background:var(--card);
  border:1px solid var(--border);color:var(--text-muted);font-size:12px;font-weight:600;
  cursor:pointer;white-space:nowrap;
}
.tx-filter-btn.active{background:linear-gradient(135deg,var(--accent),var(--accent-light));color:#fff;border-color:transparent}

/* ============ BOTTOM NAV ============ */
.bottom-nav{
  position:fixed;bottom:0;left:0;right:0;z-index:200;display:flex;
  background:var(--bg-2);border-top:1px solid var(--border);padding:6px 4px;
  padding-bottom:calc(6px + env(safe-area-inset-bottom));
}
.nav-item{
  flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;
  padding:6px 0;font-size:10px;color:var(--text-muted);cursor:pointer;transition:color .2s;
}
.nav-item svg{width:22px;height:22px;fill:currentColor}
.nav-item.active{color:var(--accent-light)}

/* ============ FLOATING BUTTONS ============ */
.floating-buttons{position:fixed;right:14px;bottom:90px;z-index:150;display:flex;flex-direction:column;gap:10px}
.float-btn{
  position:relative;width:46px;height:46px;border-radius:50%;background:var(--card);
  border:1px solid var(--border);color:var(--text);font-size:18px;cursor:pointer;
  box-shadow:var(--shadow);display:flex;align-items:center;justify-content:center;
}
.float-support{background:linear-gradient(135deg,var(--accent),var(--accent-light));border:none}
.float-channel{background:linear-gradient(135deg,#229ed9,#1c8fc4);border:none}
.float-tooltip{
  position:absolute;right:56px;top:50%;transform:translateY(-50%);
  background:var(--card);border:1px solid var(--border);color:var(--text);
  font-size:11px;padding:5px 9px;border-radius:6px;white-space:nowrap;
  opacity:0;pointer-events:none;transition:opacity .2s;
}
.float-btn:hover .float-tooltip{opacity:1}

/* ============ PULL TO REFRESH ============ */
.pull-refresh-indicator{
  position:fixed;top:0;left:50%;z-index:300;display:flex;
  align-items:center;justify-content:center;gap:8px;padding:10px 16px;
  background:var(--bg-2);border:1px solid var(--border);border-radius:12px;
  transform:translate(-50%, -100px);transition:transform .25s;
}
.pull-refresh-indicator.active{transform:translate(-50%, 12px)}
.pull-refresh-spinner{
  width:16px;height:16px;border:2px solid var(--border);border-top-color:var(--accent);
  border-radius:50%;animation:spin .8s linear infinite;
}
.pull-refresh-text{font-size:12px;color:var(--text-muted)}

/* ============ MODALS ============ */
.modal{
  position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.7);
  display:none;align-items:center;justify-content:center;padding:20px;
}
.modal.active{display:flex}
.modal-content{
  width:100%;max-width:400px;background:var(--card);border:1px solid var(--border);
  border-radius:var(--radius);padding:20px;box-shadow:var(--shadow);
  animation:modalIn .25s ease;max-height:85vh;overflow-y:auto;
}
@keyframes modalIn{from{opacity:0;transform:scale(.95) translateY(10px)}to{opacity:1;transform:none}}
.modal-title{
  font-size:17px;font-weight:700;display:flex;align-items:center;
  justify-content:space-between;margin-bottom:14px;
}
.modal-title-sm{font-size:16px;font-weight:700;margin-bottom:10px}
.modal-close{font-size:24px;color:var(--text-muted);cursor:pointer;line-height:1}
.modal-list{display:flex;flex-direction:column;gap:8px}

/* ============ ANNOUNCEMENT ============ */
.announcement-modal{text-align:center}
.announcement-icon{font-size:44px;margin-bottom:8px}
.announcement-text{font-size:14px;color:var(--text-muted);line-height:1.6;margin-bottom:16px}

/* ============ TASK MODAL ============ */
.task-inst{font-size:13px;color:var(--text-muted);line-height:1.6;margin-bottom:12px}
.task-link-wrap{margin-bottom:12px}
.task-proof-wrap{margin-bottom:14px}
.upload-box{
  border:1px dashed var(--border);border-radius:10px;padding:18px;
  text-align:center;cursor:pointer;margin-bottom:10px;background:var(--bg-3);
}
.upload-preview{font-size:13px;color:var(--text-muted)}
.upload-preview img{max-height:100px;margin:0 auto;border-radius:8px}

/* ============ AD MODAL ============ */
.ad-timer{font-size:42px;font-weight:700;color:var(--accent-light);margin:14px 0}
.ad-url-text{font-size:12px;color:var(--text-muted);margin-bottom:16px}
.ad-url-text a{color:var(--accent-light);text-decoration:underline}

/* ============ BOTTOM SHEETS ============ */
.bottom-sheet-modal{align-items:flex-end;padding:0}
.bottom-sheet{
  width:100%;max-width:480px;background:var(--card);border-radius:20px 20px 0 0;
  padding:10px 18px 24px;max-height:85vh;overflow-y:auto;animation:sheetUp .3s ease;
}
@keyframes sheetUp{from{transform:translateY(100%)}to{transform:none}}
.bottom-sheet-handle{width:40px;height:4px;background:var(--border);border-radius:4px;margin:0 auto 14px}
.bottom-sheet-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.bottom-sheet-title{font-size:16px;font-weight:700}

/* ============ SUPPORT CHAT ============ */
.chat-container{display:flex;flex-direction:column;gap:10px}
.chat-messages{
  min-height:180px;max-height:320px;overflow-y:auto;
  display:flex;flex-direction:column;gap:8px;padding:4px 0;
}
.chat-empty{text-align:center;padding:30px 10px;color:var(--text-muted)}
.chat-empty-icon{font-size:34px;margin-bottom:8px}
.chat-empty p{font-size:14px}
.chat-empty-sub{font-size:12px;margin-top:4px;opacity:.8}
.chat-bubble{
  max-width:80%;padding:10px 12px;border-radius:12px;font-size:13px;
  line-height:1.5;position:relative;word-break:break-word;
}
.chat-bubble.user{
  background:linear-gradient(135deg,var(--accent),var(--accent-light));
  color:#fff;align-self:flex-end;border-bottom-right-radius:4px;
}
.chat-bubble.admin{
  background:var(--bg-3);border:1px solid var(--border);
  color:var(--text);align-self:flex-start;border-bottom-left-radius:4px;
}
.chat-time{display:block;font-size:10px;opacity:.7;margin-top:4px;text-align:right}
.chat-input-row{display:flex;gap:8px}
.chat-input-row input{flex:1}
.chat-send-btn{
  width:48px;border-radius:10px;background:linear-gradient(135deg,var(--accent),var(--accent-light));
  color:#fff;font-size:16px;cursor:pointer;
}
.chat-telegram-btn{margin-top:4px}

/* ============ FAQ ============ */
.faq-list{display:flex;flex-direction:column;gap:8px}
.faq-item{background:var(--bg-3);border:1px solid var(--border);border-radius:10px;padding:12px 14px;cursor:pointer}
.faq-question{font-size:14px;font-weight:600;display:flex;justify-content:space-between;gap:8px}
.faq-q-icon{font-size:11px;color:var(--text-muted);transition:transform .2s}
.faq-item.open .faq-q-icon{transform:rotate(180deg)}
.faq-answer{font-size:13px;color:var(--text-muted);line-height:1.6;margin-top:8px;display:none}
.faq-item.open .faq-answer{display:block}

/* ============ SETTINGS ============ */
.settings-list{display:flex;flex-direction:column;gap:10px}
.settings-item{
  display:flex;align-items:center;justify-content:space-between;
  background:var(--bg-3);border:1px solid var(--border);border-radius:10px;
  padding:12px 14px;gap:10px;
}
.settings-item-left{display:flex;align-items:center;gap:10px;font-size:14px}
.settings-item-icon{font-size:18px}
.theme-toggle{display:flex;background:var(--card);border:1px solid var(--border);border-radius:8px;overflow:hidden}
.theme-btn{padding:7px 10px;background:transparent;color:var(--text-muted);font-size:12px;font-weight:600;cursor:pointer}
.theme-btn.active{background:linear-gradient(135deg,var(--accent),var(--accent-light));color:#fff}
.settings-select{width:auto;padding:7px 10px;font-size:12px;border-radius:8px}
.color-picker-row{display:flex;gap:8px}
.color-dot{width:24px;height:24px;border-radius:50%;cursor:pointer;border:2px solid transparent;transition:transform .15s}
.color-dot.active{border-color:#fff;transform:scale(1.15)}

/* ============ CHANNELS ============ */
.channels-list{display:flex;flex-direction:column;gap:10px}
.channel-item{
  display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--text);
  background:var(--bg-3);border:1px solid var(--border);border-radius:10px;padding:12px 14px;
}
.channel-item-icon{font-size:18px}
.channel-item-info{flex:1}
.channel-item-name{font-size:14px;font-weight:600}
.channel-item-sub{font-size:11px;color:var(--text-muted)}
.channel-item-arrow{color:var(--text-muted);font-size:18px}

/* ============ TOAST ============ */
.toast-container{
  position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:2000;
  display:flex;flex-direction:column;gap:8px;width:90%;max-width:360px;pointer-events:none;
}
.toast{
  background:var(--card);border:1px solid var(--border);border-radius:10px;
  padding:12px 14px;font-size:13px;box-shadow:var(--shadow);animation:toastIn .25s ease;
}
.toast.ok{border-left:3px solid var(--success)}
.toast.err{border-left:3px solid var(--danger)}
@keyframes toastIn{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}

/* ============ CONFETTI ============ */
.confetti-container{position:fixed;inset:0;z-index:2500;pointer-events:none;overflow:hidden}
.confetti-piece{position:absolute;width:8px;height:8px;border-radius:2px;animation:confettiFall 2.2s linear forwards}
@keyframes confettiFall{0%{transform:translateY(-10vh) rotate(0);opacity:1}100%{transform:translateY(110vh) rotate(720deg);opacity:0}}

/* ============ OFFLINE BANNER ============ */
.offline-banner{
  position:fixed;top:0;left:0;right:0;z-index:3000;display:none;
  align-items:center;justify-content:center;gap:8px;padding:8px;
  background:var(--danger);color:#fff;font-size:12px;font-weight:600;
}
.offline-banner.show{display:flex}
.offline-dot{width:8px;height:8px;border-radius:50%;background:#fff;animation:pulse 1s infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}

/* ============ BACK TO TOP ============ */
.back-to-top{
  position:fixed;right:14px;bottom:150px;z-index:140;width:40px;height:40px;border-radius:50%;
  background:var(--card);border:1px solid var(--border);color:var(--text);font-size:18px;
  cursor:pointer;box-shadow:var(--shadow);display:none;align-items:center;justify-content:center;
}
.back-to-top.show{display:flex}

/* ============ RESPONSIVE ============ */
@media(max-width:360px){
  .wallet-balance{font-size:26px}
  .wallet-amount{font-size:28px}
  .earn-stats,.refer-stats-row{grid-template-columns:1fr 1fr 1fr;gap:4px}
  .earn-stat-num{font-size:14px}
}

::-webkit-scrollbar{width:4px;height:4px}
::-webkit-scrollbar-thumb{background:var(--border);border-radius:4px}
::-webkit-scrollbar-track{background:transparent}