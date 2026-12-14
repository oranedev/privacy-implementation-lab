/**
 * Deterministic Fail-Closed Consent Controller
 *
 * Enforces:
 * 1. Zero non-essential script loading, pixel firing, or cookie creation prior to explicit opt-in.
 * 2. Automatic Global Privacy Control (navigator.globalPrivacyControl / Sec-GPC: 1) enforcement.
 * 3. Fides-compatible window.Fides.consent state exposure.
 * 4. Full script teardown and non-essential cookie clearing upon rejection or revocation.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'fides_consent_preference';
  const NON_ESSENTIAL_COOKIES = ['mtc_id', 'cw_conversation', '_lab_analytics'];

  const TRACKER_ENDPOINTS = {
    mautic: '/stub/mautic/mtc.js',
    chatwoot: '/stub/chatwoot/sdk.js',
    analytics: '/stub/analytics/pixel',
  };

  function detectGpcSignal() {
    const jsGpc = navigator.globalPrivacyControl === true;
    const metaTag = document.querySelector('meta[name="lab-sec-gpc"]');
    const httpGpc = metaTag ? metaTag.getAttribute('content') === '1' : false;
    return jsGpc || httpGpc;
  }

  function clearNonEssentialCookies() {
    const allNames = new Set(NON_ESSENTIAL_COOKIES);
    if (document.cookie) {
      document.cookie.split(';').forEach((entry) => {
        const eqIdx = entry.indexOf('=');
        const name = (eqIdx > -1 ? entry.slice(0, eqIdx) : entry).trim();
        if (name) {
          allNames.add(name);
        }
      });
    }
    allNames.forEach((name) => {
      document.cookie = `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; SameSite=Lax`;
    });
  }

  function removeInjectedTrackers() {
    document.querySelectorAll('[data-consent-gated="true"]').forEach((node) => {
      node.remove();
    });
    window.__mauticLoaded = false;
    window.__chatwootLoaded = false;
    window.__analyticsPixelFired = false;
  }

  function injectTrackers() {
    if (window.Fides.gpc) {
      return;
    }
    if (!window.Fides.consent.analytics || !window.Fides.consent.marketing) {
      return;
    }

    if (!document.querySelector('script[data-tracker="mautic"]')) {
      const mauticScript = document.createElement('script');
      mauticScript.src = TRACKER_ENDPOINTS.mautic;
      mauticScript.async = true;
      mauticScript.dataset.consentGated = 'true';
      mauticScript.dataset.tracker = 'mautic';
      document.head.appendChild(mauticScript);
    }

    if (!document.querySelector('script[data-tracker="chatwoot"]')) {
      const chatwootScript = document.createElement('script');
      chatwootScript.src = TRACKER_ENDPOINTS.chatwoot;
      chatwootScript.async = true;
      chatwootScript.dataset.consentGated = 'true';
      chatwootScript.dataset.tracker = 'chatwoot';
      document.head.appendChild(chatwootScript);
    }

    if (!document.querySelector('img[data-tracker="analytics"]')) {
      const pixel = document.createElement('img');
      pixel.src = TRACKER_ENDPOINTS.analytics;
      pixel.alt = '';
      pixel.width = 1;
      pixel.height = 1;
      pixel.style.display = 'none';
      pixel.dataset.consentGated = 'true';
      pixel.dataset.tracker = 'analytics';
      pixel.addEventListener('load', () => {
        window.__analyticsPixelFired = true;
        renderState();
      });
      document.body.appendChild(pixel);
    }
  }

  function readSavedPreference() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function writeSavedPreference(pref) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pref));
    } catch (_) {
      // Storage may be unavailable in restricted contexts; fail closed.
    }
  }

  const gpcActive = detectGpcSignal();

  // Expose Fides-compatible global consent state object (fail-closed by default).
  window.Fides = {
    initialized: true,
    gpc: gpcActive,
    consent: {
      analytics: false,
      marketing: false,
      support_widget: false,
    },
    setConsent(granted) {
      if (this.gpc) {
        this.consent = { analytics: false, marketing: false, support_widget: false };
        removeInjectedTrackers();
        clearNonEssentialCookies();
        renderState();
        return;
      }

      const allow = Boolean(granted);
      this.consent = {
        analytics: allow,
        marketing: allow,
        support_widget: allow,
      };
      writeSavedPreference({
        decision: allow ? 'accepted' : 'rejected',
        updatedAt: new Date().toISOString(),
      });

      if (allow) {
        injectTrackers();
      } else {
        removeInjectedTrackers();
        clearNonEssentialCookies();
      }
      renderState();
    },
    revokeConsent() {
      this.setConsent(false);
    },
  };

  function renderState() {
    const gpcEl = document.getElementById('gpc-status');
    const gpcDetailEl = document.getElementById('gpc-detail');
    const consentEl = document.getElementById('consent-status');
    const consentDetailEl = document.getElementById('consent-detail');
    const trackerStatusEl = document.getElementById('tracker-status');
    const trackerListEl = document.getElementById('tracker-list');
    const acceptBtn = document.getElementById('btn-accept');
    const revokeBtn = document.getElementById('btn-revoke');

    if (window.Fides.gpc) {
      gpcEl.textContent = 'GPC Signal Honored (Active)';
      gpcEl.className = 'status-pill status-gpc';
      gpcDetailEl.textContent =
        'Browser Global Privacy Control detected. All non-essential scripts and cookies are locked off.';
      acceptBtn.disabled = true;
    } else {
      gpcEl.textContent = 'Not Detected';
      gpcEl.className = 'status-pill status-granted';
      gpcDetailEl.textContent = 'No Sec-GPC / navigator.globalPrivacyControl signal present.';
      acceptBtn.disabled = false;
    }

    const granted =
      !window.Fides.gpc &&
      window.Fides.consent.analytics &&
      window.Fides.consent.marketing &&
      window.Fides.consent.support_widget;

    if (window.Fides.gpc) {
      consentEl.textContent = 'Blocked by GPC';
      consentEl.className = 'status-pill status-gpc';
      consentDetailEl.textContent = 'GPC overrides non-essential marketing and analytics opt-in.';
      revokeBtn.classList.add('hidden');
    } else if (granted) {
      consentEl.textContent = 'Opted In (Analytics & Marketing)';
      consentEl.className = 'status-pill status-granted';
      consentDetailEl.textContent = 'Explicit user opt-in recorded in window.Fides.consent.';
      revokeBtn.classList.remove('hidden');
    } else {
      const saved = readSavedPreference();
      if (saved && saved.decision === 'rejected') {
        consentEl.textContent = 'Rejected (Non-Essential Blocked)';
        consentDetailEl.textContent = 'Explicit rejection persisted; zero non-essential cookies set.';
      } else {
        consentEl.textContent = 'Denied (Fail-Closed Default)';
        consentDetailEl.textContent = 'Awaiting explicit user choice; zero trackers permitted.';
      }
      consentEl.className = 'status-pill status-blocked';
      revokeBtn.classList.add('hidden');
    }

    const loadedCount =
      (window.__mauticLoaded ? 1 : 0) +
      (window.__chatwootLoaded ? 1 : 0) +
      (window.__analyticsPixelFired ? 1 : 0);

    if (loadedCount > 0) {
      trackerStatusEl.textContent = `${loadedCount} / 3 Loaded`;
      trackerStatusEl.className = 'status-pill status-granted';
    } else {
      trackerStatusEl.textContent = '0 Loaded (Blocked)';
      trackerStatusEl.className = 'status-pill status-blocked';
    }

    trackerListEl.innerHTML = [
      `<li>Mautic SDK (<code>/stub/mautic/mtc.js</code>): ${window.__mauticLoaded ? 'Loaded' : 'Blocked'}</li>`,
      `<li>Chatwoot SDK (<code>/stub/chatwoot/sdk.js</code>): ${window.__chatwootLoaded ? 'Loaded' : 'Blocked'}</li>`,
      `<li>Analytics Pixel (<code>/stub/analytics/pixel</code>): ${window.__analyticsPixelFired ? 'Loaded' : 'Blocked'}</li>`,
    ].join('');
  }

  function bootstrap() {
    document.addEventListener('privacy-lab:tracker-loaded', renderState);

    const acceptBtn = document.getElementById('btn-accept');
    const rejectBtn = document.getElementById('btn-reject');
    const revokeBtn = document.getElementById('btn-revoke');

    acceptBtn.addEventListener('click', () => window.Fides.setConsent(true));
    rejectBtn.addEventListener('click', () => window.Fides.setConsent(false));
    revokeBtn.addEventListener('click', () => window.Fides.revokeConsent());

    if (window.Fides.gpc) {
      removeInjectedTrackers();
      clearNonEssentialCookies();
    } else {
      const saved = readSavedPreference();
      if (saved && saved.decision === 'accepted') {
        window.Fides.setConsent(true);
        return;
      }
    }

    renderState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
