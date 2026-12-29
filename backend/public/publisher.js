const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
tg?.requestFullscreen?.();          // Telegram Bot API 8.0+: full screen mode
tg?.disableVerticalSwipes?.();      // stops accidental close while scrolling
tg?.setHeaderColor?.('#07130e');
tg?.setBackgroundColor?.('#07130e');

const initData = tg?.initData || '';
let publisher = null;
let depositInfo = { methods: [] };

const $ = id => document.getElementById(id);
const money = n => '$' + Number(n || 0).toFixed(2);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

async function api(url, options = {}) {
  const r = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'Authorization': `tma ${initData}`, ...(options.headers || {}) }
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2600);
}

// Telegram native confirm popup (falls back to browser confirm)
function ask(message) {
  return new Promise(resolve => {
    if (tg?.showConfirm) tg.showConfirm(message, resolve);
    else resolve(confirm(message));
  });
}

/* ---------- Create modal ---------- */
function openCreate() {
  $('createModal').classList.add('open');
  $('createModal').setAttribute('aria-hidden', 'false');
  previewBudget();
}
function closeCreate() {
  $('createModal').classList.remove('open');
  $('createModal').setAttribute('aria-hidden', 'true');
}
function previewBudget() {
  const reward = Number($('taskReward').value || 0);
  const slots = Number($('taskSlots').value || 0);
  $('budgetPreview').textContent = money(reward * slots);
}
$('taskReward').addEventListener('input', previewBudget);
$('taskSlots').addEventListener('input', previewBudget);
$('createModal').addEventListener('click', e => { if (e.target.id === 'createModal') closeCreate(); });

/* ---------- Boot ---------- */
async function boot() {
  if (!initData) {
    document.body.innerHTML = '<main style="padding:30px;font:16px sans-serif">Open this page from the Earn Wallet Publisher Telegram bot to sign in.</main>';
    return;
  }
  try {
    const a = await api('/api/publisher/auth', { method: 'POST', body: JSON.stringify({}) });
    publisher = a.data;
    setProfile();
    await loadAll();
  } catch (e) {
    document.body.innerHTML = `<main style="padding:30px;font:16px sans-serif">${esc(e.message)}</main>`;
  }
}

function setProfile() {
  const name = publisher.firstName || publisher.username || 'Publisher';
  $('publisherName').textContent = name;
  $('publisherAvatar').textContent = name.slice(0, 1).toUpperCase();
}

async function loadAll() {
  try {
    const [me, tasks, subs, tx] = await Promise.all([
      api('/api/publisher/me'),
      api('/api/publisher/tasks'),
      api('/api/publisher/submissions'),
      api('/api/publisher/transactions')
    ]);
    publisher = me.data;
    setProfile();
    $('balanceValue').textContent = money(publisher.balance);
    $('depositedValue').textContent = money(publisher.totalDeposited);
    $('spentValue').textContent = money(publisher.totalSpent);
    $('campaignCount').textContent = tasks.data.length;
    renderTasks(tasks.data);
    renderSubmissions(subs.data);
    renderTransactions(tx.data);
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- Renderers ---------- */
function renderTasks(items) {
  $('campaignList').innerHTML = items.length
    ? items.map(t => `
      <article class="campaign-card">
        <div>
          <h3>${esc(t.title)}</h3>
          <div class="meta">
            <span>${esc(t.category || 'other')}</span>
            <span>${Number(t.completedSlots || 0)}/${Number(t.slots || 0)} done</span>
            <span>${Number(t.reservedSlots || 0)} reserved</span>
          </div>
        </div>
        <div class="card-right">
          <span class="pill ${esc(t.status)}">${esc(t.status)}</span>
          <strong>${money(t.reward)} / worker</strong>
          <small>Budget ${money(t.totalBudget)}</small>
          ${['active','paused'].includes(t.status)
            ? `<div class="review-actions"><button class="reject" onclick="cancelCampaign('${esc(t.id)}')">Cancel</button></div>`
            : ''}
        </div>
      </article>`).join('')
    : '<div class="empty-state">No campaigns yet. Create your first campaign to get started.</div>';
}

function renderSubmissions(items) {
  const pending = items.filter(x => x.status === 'pending');
  $('pendingCount').textContent = `${pending.length} pending`;
  $('submissionList').innerHTML = items.length
    ? items.map(s => `
      <article class="submission-card">
        <div>
          <h3>${esc(s.taskId)} · Worker ${esc(s.userId)}</h3>
          <div class="meta">
            <span>${new Date(s.createdAt || Date.now()).toLocaleString()}</span>
            <span>${money(s.reward)}</span>
          </div>
          <p class="hint" style="margin-top:8px;white-space:pre-wrap;word-break:break-word">${esc(s.proof || 'No proof text provided')}</p>
        </div>
        <div class="card-right">
          <span class="pill ${esc(s.status)}">${esc(s.status)}</span>
          ${s.status === 'pending'
            ? `<div class="review-actions">
                 <button class="approve" onclick="reviewSubmission('${esc(s.id)}','approved')">Approve</button>
                 <button class="reject" onclick="reviewSubmission('${esc(s.id)}','rejected')">Reject</button>
               </div>`
            : ''}
        </div>
      </article>`).join('')
    : '<div class="empty-state">No worker submissions yet.</div>';
}

function renderTransactions(items) {
  $('transactionList').innerHTML = items.length
    ? items.slice(0, 12).map(t => `
      <div class="transaction-row">
        <div>
          <strong>${esc(t.type || 'Transaction').replaceAll('_', ' ')}</strong>
          <small>${esc(t.status || '')} · ${new Date(t.createdAt || Date.now()).toLocaleString()}</small>
        </div>
        <b>${money(t.amount)}</b>
      </div>`).join('')
    : '<div class="empty-state">No transactions yet.</div>';
}

/* ---------- Actions ---------- */
$('createForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('createError').textContent = '';
  $('publishBtn').disabled = true;
  try {
    const body = {
      title: $('taskTitle').value,
      category: $('taskCategory').value,
      url: $('taskUrl').value,
      instruction: $('taskInstruction').value,
      reward: Number($('taskReward').value),
      slots: Number($('taskSlots').value),
      requiresProof: $('requiresProof').checked
    };
    const r = await api('/api/publisher/tasks', { method: 'POST', body: JSON.stringify(body) });
    toast(`Campaign published. Reserved ${money(r.data.totalBudget)}.`);
    closeCreate();
    $('createForm').reset();
    previewBudget();
    await loadAll();
  } catch (err) {
    $('createError').textContent = err.message;
  } finally {
    $('publishBtn').disabled = false;
  }
});

async function reviewSubmission(id, status) {
  if (!await ask(`Are you sure you want to ${status} this submission?`)) return;
  try {
    await api(`/api/publisher/submissions/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ status }) });
    toast(`Submission ${status}.`);
    await loadAll();
  } catch (e) {
    toast(e.message);
  }
}

async function cancelCampaign(id) {
  if (!await ask('Cancel this campaign? Only unused, unreserved slots will be refunded.')) return;
  try {
    const r = await api(`/api/publisher/tasks/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({}) });
    toast(`Campaign cancelled. Refund ${money(r.data.refund)}.`);
    await loadAll();
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- Deposits ---------- */
async function loadDeposits() {
  try {
    const [info, list] = await Promise.all([
      api('/api/publisher/deposit-info'),
      api('/api/publisher/deposits')
    ]);
    depositInfo = info.data;
    $('depositMethod').innerHTML = depositInfo.methods.length
      ? depositInfo.methods.map(m => `<option value="${esc(m.id)}">${esc(m.label)}${m.network ? ' (' + esc(m.network) + ')' : ''}</option>`).join('')
      : '<option value="">No payment method available</option>';
    $('depositAmount').min = depositInfo.minDeposit;
    renderMethod();
    $('depositList').innerHTML = list.data.length
      ? list.data.map(d => `
        <div class="transaction-row">
          <div>
            <strong>${esc(d.methodLabel || 'Deposit')} · ${esc(d.status)}</strong>
            <small>${esc((d.txid || '').slice(0, 24))} · ${new Date(d.createdAt || Date.now()).toLocaleString()}${d.rejectReason ? ' · ' + esc(d.rejectReason) : ''}</small>
          </div>
          <b>${money(d.amount)}</b>
        </div>`).join('')
      : '';
  } catch (e) {
    toast(e.message);
  }
}

function renderMethod() {
  const m = depositInfo.methods.find(x => x.id === $('depositMethod').value);
  $('methodBox').innerHTML = m
    ? `<strong>Send to:</strong> <span style="word-break:break-all">${esc(m.address)}</span>
       <button type="button" class="ghost-btn" onclick="copyAddress()">Copy</button>
       ${m.instructions ? '<br>' + esc(m.instructions) : ''}`
    : 'The admin has not added a payment method yet.';
}

function copyAddress() {
  const m = depositInfo.methods.find(x => x.id === $('depositMethod').value);
  if (!m) return;
  (navigator.clipboard?.writeText(m.address) || Promise.reject())
    .then(() => toast('Address copied.'))
    .catch(() => toast('Copy failed. Select and copy manually.'));
}

async function requestDeposit() {
  const amount = Number($('depositAmount').value);
  const txid = $('depositTxid').value.trim();
  if (!$('depositMethod').value) return toast('Select a payment method.');
  if (!Number.isFinite(amount) || amount <= 0) return toast('Enter a valid amount.');
  if (txid.length < 6) return toast('Enter your transaction ID.');
  try {
    await api('/api/publisher/deposits', {
      method: 'POST',
      body: JSON.stringify({ amount, txid, methodId: $('depositMethod').value, note: $('depositNote').value.trim() })
    });
    toast('Deposit request submitted.');
    $('depositAmount').value = '';
    $('depositTxid').value = '';
    $('depositNote').value = '';
    await Promise.all([loadAll(), loadDeposits()]);
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- Globals for inline onclick ---------- */
Object.assign(window, {
  openCreate, closeCreate, loadAll, reviewSubmission,
  requestDeposit, renderMethod, copyAddress, cancelCampaign
});

boot();
loadDeposits();