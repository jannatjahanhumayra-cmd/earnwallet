/* EarnWallet language switcher (Google Website Translator, free) */
(function () {
  var LANGS = [
    { code: 'en', label: 'English' }, { code: 'bn', label: 'বাংলা' }, { code: 'ar', label: 'العربية', rtl: true },
    { code: 'fa', label: 'فارسی', rtl: true }, { code: 'ur', label: 'اردو', rtl: true }, { code: 'hi', label: 'हिन्दी' }
  ];
  var KEY = 'ew_lang';
  function saved() { try { return localStorage.getItem(KEY) || 'en'; } catch (_) { return 'en'; } }
  function setCookie(lang) {
    var v = lang === 'en' ? '' : '/auto/' + lang, host = location.hostname;
    var exp = lang === 'en' ? ';expires=Thu, 01 Jan 1970 00:00:00 GMT' : ';max-age=31536000';
    document.cookie = 'googtrans=' + v + ';path=/' + exp;
    document.cookie = 'googtrans=' + v + ';path=/;domain=' + host + exp;
  }
  function applyDir(lang) {
    var l = LANGS.find(function (x) { return x.code === lang; });
    document.documentElement.setAttribute('dir', l && l.rtl ? 'rtl' : 'ltr');
  }
  function choose(lang) {
    try { localStorage.setItem(KEY, lang); } catch (_) {}
    setCookie(lang); location.reload();
  }
  var css = document.createElement('style');
  css.textContent = '.skiptranslate iframe,.goog-te-banner-frame{display:none!important}body{top:0!important}#google_translate_element{display:none}' +
    '#ewLang{position:fixed;top:10px;right:10px;z-index:9999;font-family:system-ui,sans-serif}[dir=rtl] #ewLang{right:auto;left:10px}' +
    '#ewLang button{width:38px;height:38px;border-radius:12px;border:1px solid rgba(128,140,170,.35);background:rgba(20,26,42,.85);color:#fff;font-size:18px;cursor:pointer;backdrop-filter:blur(8px)}' +
    '#ewLangMenu{display:none;position:absolute;top:44px;right:0;min-width:140px;background:#121a2a;border:1px solid rgba(128,140,170,.3);border-radius:12px;padding:6px;box-shadow:0 10px 30px rgba(0,0,0,.4)}[dir=rtl] #ewLangMenu{right:auto;left:0}' +
    '#ewLangMenu.open{display:block}#ewLangMenu div{padding:9px 12px;border-radius:8px;color:#eef2ff;font-size:14px;cursor:pointer}#ewLangMenu div:hover,#ewLangMenu div.on{background:rgba(124,92,255,.25)}';
  document.head.appendChild(css);
  function build() {
    var cur = saved(); applyDir(cur);
    var box = document.createElement('div'); box.id = 'ewLang'; box.className = 'notranslate'; box.setAttribute('translate', 'no');
    box.innerHTML = '<button type="button" aria-label="Language">🌐</button><div id="ewLangMenu">' +
      LANGS.map(function (l) { return '<div data-l="' + l.code + '" class="' + (l.code === cur ? 'on' : '') + '">' + l.label + '</div>'; }).join('') + '</div>';
    document.body.appendChild(box);
    var menu = box.querySelector('#ewLangMenu');
    box.querySelector('button').onclick = function (e) { e.stopPropagation(); menu.classList.toggle('open'); };
    menu.onclick = function (e) { var l = e.target.getAttribute('data-l'); if (l && l !== cur) choose(l); };
    document.addEventListener('click', function () { menu.classList.remove('open'); });
    var holder = document.createElement('div'); holder.id = 'google_translate_element'; document.body.appendChild(holder);
    if (cur !== 'en') {
      window.googleTranslateElementInit = function () {
        new google.translate.TranslateElement({ pageLanguage: 'auto', autoDisplay: false, includedLanguages: LANGS.map(function (l) { return l.code; }).join(',') }, 'google_translate_element');
      };
      var s = document.createElement('script'); s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'; document.body.appendChild(s);
    }
  }
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();
