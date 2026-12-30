/**
 * One-time migration: legacy Worker wallet monetary fields were stored as cents.
 * New code stores all monetary values as decimal USD (e.g. 2.50).
 * Run a dry-run first: node scripts/migrate-wallet-cents-to-usd.js
 * Apply once only:   node scripts/migrate-wallet-cents-to-usd.js --apply
 * Requires FIREBASE_CREDENTIALS in the environment (same JSON service account as server.js).
 */
require('dotenv').config();
const admin = require('firebase-admin');
if (!admin.apps.length) {
  if (!process.env.FIREBASE_CREDENTIALS) throw new Error('FIREBASE_CREDENTIALS is missing');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_CREDENTIALS)) });
}
const db = admin.firestore();
const APPLY = process.argv.includes('--apply');
const MONEY_FIELDS = ['balance', 'bonusBalance', 'pendingBalance', 'totalEarnings', 'todayEarnings'];
(async () => {
  const snap = await db.collection('users').get();
  console.log(`${APPLY ? 'APPLYING' : 'DRY RUN'}: ${snap.size} users`);
  let changed = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    if (data.walletCurrencyVersion === 2) continue;
    const update = { walletCurrencyVersion: 2, walletCurrency: 'USD' };
    let hasMoney = false;
    for (const field of MONEY_FIELDS) {
      if (typeof data[field] === 'number' && Number.isFinite(data[field])) {
        update[field] = Number((data[field] / 100).toFixed(2));
        hasMoney = true;
      }
    }
    if (hasMoney) {
      changed++;
      console.log(`${doc.id}: balance ${data.balance ?? 0} -> ${update.balance ?? data.balance ?? 0} USD`);
      if (APPLY) await doc.ref.update(update);
    } else if (APPLY) {
      await doc.ref.set(update, { merge: true });
    }
  }
  if (APPLY) {
    const settingsRef = db.collection('appConfig').doc('settings');
    const settings = await settingsRef.get();
    if (settings.exists && settings.data().walletCurrencyVersion !== 2) {
      const d = settings.data();
      const patch = { walletCurrencyVersion: 2, currency: 'USD' };
      for (const f of ['minWithdraw', 'maxWithdraw']) if (typeof d[f] === 'number') patch[f] = Number((d[f] / 100).toFixed(2));
      await settingsRef.set(patch, { merge: true });
    }
  }
  console.log(`${changed} user records ${APPLY ? 'converted' : 'would be converted'}.`);
  if (!APPLY) console.log('No data changed. Back up Firestore, then rerun with --apply exactly once.');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
