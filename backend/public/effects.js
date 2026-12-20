/* Earn Wallet UI micro-interactions. Kept separate so core earning logic is unaffected. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const offline = $('offlineBanner');
  const backTop = $('backToTop');
  const updateNetwork = () => {
    if (offline) offline.classList.toggle('show', !navigator.onLine);
  };
  window.addEventListener('online', updateNetwork);
  window.addEventListener('offline', updateNetwork);
  updateNetwork();

  if (backTop) {
    const updateScroll = () => { backTop.style.display = window.scrollY > 420 ? 'block' : 'none'; };
    window.addEventListener('scroll', updateScroll, { passive: true });
    backTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    updateScroll();
  }

  // Add a restrained entrance animation to cards added by the existing app renderer.
  if ('MutationObserver' in window) {
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.matches('.task-card,.ad-card,.list-card,.transaction-item,.history-item')) node.classList.add('ew-enter');
          node.querySelectorAll?.('.task-card,.ad-card,.list-card,.transaction-item,.history-item').forEach((item) => item.classList.add('ew-enter'));
        }
      }
    });
    const root = $('app-main');
    if (root) observer.observe(root, { childList: true, subtree: true });
  }
})();
