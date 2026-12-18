(function () {
  const STORAGE_KEY = 'hmw_cookie_consent_v1';
  const MAX_AGE_DAYS = 180;

  function readConsent() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.savedAt || !parsed.choice) return null;
      const elapsedDays = (Date.now() - Number(parsed.savedAt)) / (1000 * 60 * 60 * 24);
      if (elapsedDays > MAX_AGE_DAYS) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function saveConsent(choice) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        choice,
        savedAt: Date.now()
      }));
    } catch (e) {}
    window.dispatchEvent(new CustomEvent('hmw:cookieConsentChanged', { detail: { choice } }));
  }

  function initCookieBanner() {
    const banner = document.getElementById('aion2-cookie-banner');
    if (!banner) return;

    const existing = readConsent();
    if (!existing) {
      banner.hidden = false;
    }

    const btnAll = document.getElementById('cookie-accept-all');
    const btnEssential = document.getElementById('cookie-essential-only');

    if (btnAll) {
      btnAll.addEventListener('click', () => {
        saveConsent('all');
        banner.hidden = true;
      });
    }

    if (btnEssential) {
      btnEssential.addEventListener('click', () => {
        saveConsent('essential');
        banner.hidden = true;
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCookieBanner);
  } else {
    initCookieBanner();
  }
})();