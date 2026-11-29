// ==========================================
// CONFIG (আপনার value বসান)
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSy...",                            // ← Firebase Console থেকে বসান
  authDomain: "your-project.firebaseapp.com",     // ← বসান
  projectId: "your-project",                      // ← বসান
  storageBucket: "your-project.appspot.com",      // ← বসান
  messagingSenderId: "123456789",                 // ← বসান
  appId: "1:123456789:web:abcdef"                 // ← বসান
};

const API_BASE = "https://earn-wallet-z0ea.onrender.com";  // ← আপনার backend URL

// ==========================================
// INIT FIREBASE
// ==========================================
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();

// ==========================================
// DOM REFS
// ==========================================
const $ = (id) => document.getElementById(id);
const loginScreen = $('loginScreen');
const dashScreen  = $('dashScreen');
const loginForm   = $('loginForm');
const loginBtn    = $('loginBtn');
const loginError  = $('loginError');
const userEmail   = $('userEmail');
const userEmailBody = $('userEmailBody');
const logoutBtn   = $('logoutBtn');

// ==========================================
// HELPERS
// ==========================================
function showLoader() {
  if (document.querySelector('.loader-screen')) return;
  const el = document.createElement('div');
  el.className = 'loader-screen';
  el.innerHTML = '<div class="loader-spinner"></div>';
  document.body.appendChild(el);
}
function hideLoader() {
  const el = document.querySelector('.loader-screen');
  if (el) el.remove();
}
function showError(msg) {
  loginError.textContent = msg;
  loginError.style.display = 'block';
}
function clearError() {
  loginError.textContent = '';
  loginError.style.display = 'none';
}
function showScreen(name) {
  loginScreen.style.display = name === 'login' ? 'flex' : 'none';
  dashScreen.style.display  = name === 'dash'  ? 'block' : 'none';
}

// ==========================================
// LOGIN
// ==========================================
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();

  const email = $('email').value.trim();
  const password = $('password').value;

  if (!email || !password) {
    showError('Email and password required.');
    return;
  }

  loginBtn.disabled = true;
  loginBtn.textContent = 'Signing in...';

  try {
    await auth.signInWithEmailAndPassword(email, password);
    // onAuthStateChanged এখান থেকে handle করবে
  } catch (err) {
    const code = err.code || '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      showError('Invalid email or password.');
    } else if (code === 'auth/too-many-requests') {
      showError('Too many failed attempts. Try again later.');
    } else if (code === 'auth/invalid-email') {
      showError('Please enter a valid email address.');
    } else if (code === 'auth/network-request-failed') {
      showError('Network error. Check your internet connection.');
    } else {
      showError('Login failed. ' + (err.message || 'Try again.'));
    }
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = 'Sign In';
  }
});

// ==========================================
// AUTH STATE (source of truth)
// ==========================================
auth.onAuthStateChanged(async (user) => {
  if (!user) {
    showScreen('login');
    return;
  }

  // লগইন হয়েছে — backend admin allowlist verify করি
  showLoader();
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${API_BASE}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.status === 401) {
      await auth.signOut();
      showScreen('login');
      showError('Session expired. Please sign in again.');
      return;
    }
    if (res.status === 403) {
      await auth.signOut();
      showScreen('login');
      showError('This account is not authorized as admin.');
      return;
    }
    if (!res.ok) {
      // backend down বা অন্য error — তবুও dashboard দেখাই (stats পরে retry হবে)
      console.warn('Admin verify returned', res.status);
    }

    // Success — dashboard দেখাই
    userEmail.textContent = user.email;
    userEmailBody.textContent = user.email;
    showScreen('dash');
  } catch (err) {
    console.error('Verify error:', err);
    showScreen('login');
    showError('Could not verify admin access. Check your connection.');
    auth.signOut();
  } finally {
    hideLoader();
  }
});

// ==========================================
// LOGOUT
// ==========================================
logoutBtn.addEventListener('click', async () => {
  showLoader();
  try {
    await auth.signOut();
    clearError();
    $('email').value = '';
    $('password').value = '';
  } finally {
    hideLoader();
  }
});

// ==========================================
// GLOBAL API HELPER (Phase 2-এ ব্যবহার হবে)
// ==========================================
async function adminApi(path, options = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not logged in');
  const token = await user.getIdToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// Phase 2-এর জন্য expose
window.adminApi = adminApi;