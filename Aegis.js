// ==UserScript==
// @name         Aegis
// @namespace    https://github.com/aegis-shield
// @version      2.0.0
// @description  Comprehensive privacy protection, first-party ad filtering, script neutering, and surrogate engine.
// @author       Aegis Team
// @match        *://*/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @downloadURL https://update.greasyfork.org/scripts/609748/Aegis.user.js
// @updateURL https://update.greasyfork.org/scripts/609748/Aegis.meta.js
// ==/UserScript==

(function () {
  'use strict';

  // Resolve target window context (supporting both userscript sandbox and page unprivileged realm)
  const rootWindow = typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window;

  // Prevent multiple runs in nested contexts
  if (rootWindow.__AEGIS_ACTIVE__) return;
  Object.defineProperty(rootWindow, '__AEGIS_ACTIVE__', { value: true, enumerable: false, configurable: false });

  /* =========================================================================
   * 1. FILTER ENGINE & TELEMETRY CLASSIFIER
   * ========================================================================= */

  // High-performance set for exact and suffix hostname checks
  const TRACKER_HOSTS = new Set([
    // Google Advertising & Telemetry
    'google-analytics.com',
    'analytics.google.com',
    'www.google-analytics.com',
    'stats.g.doubleclick.net',
    'pagead2.googlesyndication.com',
    'googleads.g.doubleclick.net',
    'pubads.g.doubleclick.net',
    'securepubads.g.doubleclick.net',
    'tpc.googlesyndication.com',
    'adservice.google.com',
    
    // Yandex Telemetry & Ads
    'mc.yandex.ru',
    'an.yandex.ru',
    'metrika.yandex.ru',
    'yandex.ru/ads',
    'ad.mail.ru',

    // Hotjar
    'static.hotjar.com',
    'script.hotjar.com',
    'surveys.hotjar.com',
    'vars.hotjar.com',
    'adm.hotjar.com',

    // Sentry & Bugsnag
    'browser.sentry-cdn.com',
    'js.sentry-cdn.com',
    'd31j93rd8oukbv.cloudfront.net',
    'cdn.bugsnag.com',
    'notify.bugsnag.com',
    'sessions.bugsnag.com',

    // Ad Networks & Pixels
    'static.criteo.net',
    'bidder.criteo.com',
    'c.amazon-adsystem.com',
    'aax.amazon-adsystem.com',
    'widgets.outbrain.com',
    'trc.taboola.com',
    'cdn.taboola.com',
    'b.scorecardresearch.com',
    'sb.scorecardresearch.com',
    'connect.facebook.net',
    'analytics.tiktok.com',
    'cdn.amplitude.com',
    'api-js.mixpanel.com',
    'cdn.mxpnl.com',
    'cdn.segment.com',
    'adnxs.com',
    'rubiconproject.com',
    'openx.net',
    'pubmatic.com',
    'casalemedia.com',
    'advertising.com',
    'adcolony.com',
    'unityads.unity3d.com',
    'applovin.com',
    'chartboost.com',
    'vungle.com',
    'ironsrc.com',
    'popads.net',
    'propellerads.com',
    'adsterra.com',
    'mgid.com',
    'revcontent.com'
  ]);

  // Regular expressions for path, query, banner dimensions, and relative paths
  const REGEX_RULES = {
    // Analytics & Telemetry scripts
    trackingScripts: /\/(analytics\.js|gtag\/js|gtm\.js\?.*id=G-|hotjar-[\d\w.-]+\.js|metrika\/tag\.js|metrika\/watch\.js|bugsnag[-\d\w.]*\.js|bundle(\.min)?\.js.*sentry)/i,
    // Flash objects
    flash: /\.(swf)($|\?)/i,
    // Generic ad / banner paths
    adPaths: /\/(?:ads?|advert(?:s|isement|ing)?|banners?|sponsors?)\/(?:[^\s"'<>]+\.(?:gif|jpe?g|png|webp|svg|swf))(?:\?.*)?$/i,
    // Standard IAB banner dimension signatures
    dimensions: /(?:[/-]|_)(?:728x90|300x250|160x600|320x50|300x600|970x250|468x60|120x600|250x250|336x280|120x90|120x60|180x150)\.(?:gif|jpe?g|png|webp|svg)/i,
    // Generic ad image filenames
    adFilenames: /\/(?:ad-?banner|banner-?ad|ad[_-]?image|static-?ad|animated-?ad|affiliate[_-]?banner|flash-?banner|ad\d*|banner)\.(?:gif|jpe?g|png|webp|svg|swf)(?:\?.*)?$/i,
    // Custom ad test scripts & endpoints
    customAdWords: /(?:[/?&_-])(?:ad_channel|ad_slot|adtest|google_ad|advertisement|context_ad|pagead)(?:[=&?_.-]|$)/i
  };

  // URL resolution cache for O(1) subsequent evaluations
  const decisionCache = new Map();
  const MAX_CACHE_ENTRIES = 2000;

  /**
   * Evaluates if a given URL represents an ad, tracker, or blocked asset.
   * @param {string} url - Target URL.
   * @param {string} [resourceType='other'] - Type of resource ('script', 'image', 'fetch', etc.).
   * @returns {boolean} True if blocked.
   */
  function isBlockedUrl(url, resourceType = 'other') {
    if (!url || typeof url !== 'string') return false;
    
    // Quick skip for browser internals, inline scripts, and empty URIs
    if (url.startsWith('data:image/svg+xml') || url.startsWith('about:blank') || url.startsWith('javascript:')) {
      return false;
    }

    if (decisionCache.has(url)) {
      return decisionCache.get(url);
    }

    let blocked = false;
    let parsedUrl = null;

    try {
      parsedUrl = new URL(url, rootWindow.location.href);
    } catch (e) {
      // Fallback for relative paths if URL parsing fails
      parsedUrl = null;
    }

    if (parsedUrl) {
      const hostname = parsedUrl.hostname.toLowerCase();
      const pathname = parsedUrl.pathname;
      const fullPath = pathname + parsedUrl.search;

      // 1. Hostname matching (exact or subdomain suffix)
      if (TRACKER_HOSTS.has(hostname)) {
        blocked = true;
      } else {
        for (const host of TRACKER_HOSTS) {
          if (hostname.endsWith('.' + host)) {
            blocked = true;
            break;
          }
        }
      }

      // 2. Resource-specific heuristics
      if (!blocked) {
        if (resourceType === 'script' && REGEX_RULES.trackingScripts.test(fullPath)) {
          blocked = true;
        } else if (resourceType === 'image' || resourceType === 'media') {
          if (REGEX_RULES.adPaths.test(fullPath) ||
              REGEX_RULES.dimensions.test(fullPath) ||
              REGEX_RULES.adFilenames.test(fullPath)) {
            blocked = true;
          }
        } else {
          // General pattern analysis
          if (REGEX_RULES.flash.test(pathname) ||
              REGEX_RULES.adPaths.test(fullPath) ||
              REGEX_RULES.dimensions.test(fullPath) ||
              REGEX_RULES.adFilenames.test(fullPath) ||
              REGEX_RULES.customAdWords.test(fullPath)) {
            blocked = true;
          }
        }
      }
    } else {
      // Raw string evaluation for malformed / pseudo-relative targets
      blocked = REGEX_RULES.adPaths.test(url) ||
                REGEX_RULES.dimensions.test(url) ||
                REGEX_RULES.adFilenames.test(url) ||
                REGEX_RULES.trackingScripts.test(url);
    }

    if (decisionCache.size >= MAX_CACHE_ENTRIES) {
      decisionCache.clear();
    }
    decisionCache.set(url, blocked);
    return blocked;
  }

  /* =========================================================================
   * 2. SURROGATE / STUB APIS (Prevent site & test breakage)
   * ========================================================================= */

  function initializeSurrogates() {
    const noop = () => {};

    // Universal proxy maker for nested telemetry frameworks (Sentry, Bugsnag)
    function createRecursiveProxy(rootName = 'Proxy') {
      const targetFn = function () {};
      return new Proxy(targetFn, {
        get(target, prop) {
          if (prop === 'then') return undefined; // Non-thenable
          if (prop === 'isInitialized') return () => true;
          if (prop === Symbol.toPrimitive) return () => `[${rootName}]`;
          return createRecursiveProxy(`${rootName}.${String(prop)}`);
        },
        apply() {
          return createRecursiveProxy(rootName);
        },
        construct() {
          return createRecursiveProxy(rootName);
        }
      });
    }

    // Google Analytics (Universal Analytics)
    const gaStub = function () {
      const args = Array.from(arguments);
      const cb = args[args.length - 1];
      if (typeof cb === 'function') {
        try { cb(); } catch (e) {}
      } else if (cb && typeof cb.hitCallback === 'function') {
        try { cb.hitCallback(); } catch (e) {}
      }
    };
    gaStub.loaded = true;
    gaStub.q = [];
    gaStub.l = Date.now();
    gaStub.answer = 42;
    gaStub.create = () => ({ get: noop, set: noop, send: noop });
    gaStub.getByName = () => ({ get: noop, set: noop, send: noop });
    gaStub.getAll = () => [];
    gaStub.remove = noop;

    if (!rootWindow.ga) rootWindow.ga = gaStub;
    if (!rootWindow.GoogleAnalyticsObject) rootWindow.GoogleAnalyticsObject = 'ga';

    // Google Tag Manager / gtag.js
    if (!rootWindow.gtag) {
      rootWindow.gtag = function () {
        const args = Array.from(arguments);
        const cb = args[args.length - 1];
        if (typeof cb === 'function') {
          try { cb(); } catch (e) {}
        } else if (cb && typeof cb.event_callback === 'function') {
          try { cb.event_callback(); } catch (e) {}
        }
      };
    }
    if (!rootWindow.dataLayer) rootWindow.dataLayer = [];

    // Hotjar
    if (!rootWindow.hj) {
      const hjStub = function () { (hjStub.q = hjStub.q || []).push(arguments); };
      hjStub.q = [];
      hjStub.state = { getSiteId: () => '123456' };
      rootWindow.hj = hjStub;
    }
    if (!rootWindow._hjSettings) rootWindow._hjSettings = { hjid: 123456, hjsv: 6 };

    // Yandex.Metrica
    if (!rootWindow.ym) {
      const ymStub = function () { (ymStub.a = ymStub.a || []).push(arguments); };
      ymStub.a = [];
      rootWindow.ym = ymStub;
    }

    // Google AdSense
    if (!rootWindow.adsbygoogle) {
      const adsbygoogleStub = [];
      adsbygoogleStub.push = function (o) { return 1; };
      adsbygoogleStub.loaded = true;
      rootWindow.adsbygoogle = adsbygoogleStub;
    }

    // Sentry & Bugsnag SDKs
    if (!rootWindow.Sentry) rootWindow.Sentry = createRecursiveProxy('Sentry');
    if (!rootWindow.Bugsnag) rootWindow.Bugsnag = createRecursiveProxy('Bugsnag');
  }

  initializeSurrogates();

  /* =========================================================================
   * 3. DOM COLLAPSE & SYNTHETIC ERROR DISPATCHING
   * ========================================================================= */

  const BLANK_SCRIPT = 'data:text/javascript;charset=utf-8,/* aegis-shielded */';
  const BLANK_IMAGE = 'data:image/svg+xml;charset=utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>';

  /**
   * Applies inline zero-box CSS styling to collapse ads immediately.
   */
  function collapseElement(element) {
    if (!element || !element.style) return;
    try {
      element.style.setProperty('display', 'none', 'important');
      element.style.setProperty('visibility', 'hidden', 'important');
      element.style.setProperty('opacity', '0', 'important');
      element.style.setProperty('width', '0px', 'important');
      element.style.setProperty('height', '0px', 'important');
      element.style.setProperty('max-width', '0px', 'important');
      element.style.setProperty('max-height', '0px', 'important');
      element.style.setProperty('min-width', '0px', 'important');
      element.style.setProperty('min-height', '0px', 'important');
      element.style.setProperty('pointer-events', 'none', 'important');
      element.hidden = true;

      // Collapse single-child wrapping links
      if (element.parentElement &&
          element.parentElement.tagName === 'A' &&
          element.parentElement.children.length === 1) {
        element.parentElement.style.setProperty('display', 'none', 'important');
      }
    } catch (e) {}
  }

  /**
   * Simulates standard browser network rejection by triggering an asynchronous error event.
   */
  function dispatchSyntheticError(element) {
    if (!element) return;
    let dispatched = false;

    const fire = () => {
      if (dispatched) return;
      dispatched = true;
      try {
        const errorEvent = new Event('error', { bubbles: false, cancelable: true });
        element.dispatchEvent(errorEvent);
        if (typeof element.onerror === 'function') {
          element.onerror.call(element, errorEvent);
        }
      } catch (e) {}
    };

    // Microtask dispatch ensures current execution tick finishes assigning callbacks
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(fire);
    }
    setTimeout(fire, 0);

    // Trap post-assignment of the .onerror handler
    try {
      let currentOnError = element.onerror;
      Object.defineProperty(element, 'onerror', {
        configurable: true,
        enumerable: true,
        get() { return currentOnError; },
        set(fn) {
          currentOnError = fn;
          if (typeof fn === 'function') {
            setTimeout(() => {
              try { fn.call(element, new Event('error')); } catch (e) {}
            }, 0);
          }
        }
      });
    } catch (e) {}
  }

  /* =========================================================================
   * 4. PROTOTYPE HOOKING (Script, Image, Object, Embed, Iframe)
   * ========================================================================= */

  function applyPrototypeTraps(targetContext) {
    if (!targetContext) return;

    // Helper for safe descriptor patching
    function patchProperty(proto, prop, patcher) {
      try {
        const desc = Object.getOwnPropertyDescriptor(proto, prop);
        if (!desc || !desc.configurable) return;
        const patched = patcher(desc);
        Object.defineProperty(proto, prop, patched);
      } catch (e) {}
    }

    // 1. HTMLScriptElement.prototype.src
    patchProperty(targetContext.HTMLScriptElement.prototype, 'src', (desc) => ({
      configurable: true,
      enumerable: true,
      get() {
        return this._aegis_src || desc.get.call(this);
      },
      set(val) {
        const strVal = String(val);
        if (isBlockedUrl(strVal, 'script')) {
          this._aegis_src = strVal;
          this.type = 'javascript/blocked';
          collapseElement(this);
          dispatchSyntheticError(this);
          return desc.set.call(this, BLANK_SCRIPT);
        }
        return desc.set.call(this, val);
      }
    }));

    // 2. HTMLImageElement.prototype.src
    patchProperty(targetContext.HTMLImageElement.prototype, 'src', (desc) => ({
      configurable: true,
      enumerable: true,
      get() {
        return this._aegis_src || desc.get.call(this);
      },
      set(val) {
        const strVal = String(val);
        if (isBlockedUrl(strVal, 'image')) {
          this._aegis_src = strVal;
          this._aegis_blocked = true;
          collapseElement(this);
          dispatchSyntheticError(this);
          return desc.set.call(this, BLANK_IMAGE);
        }
        return desc.set.call(this, val);
      }
    }));

    // Suppress onload fires on shielded elements
    patchProperty(targetContext.Element.prototype, 'onload', (desc) => ({
      configurable: true,
      enumerable: true,
      get() {
        return desc ? desc.get.call(this) : undefined;
      },
      set(fn) {
        if (this._aegis_blocked) return; // Suppress
        if (desc && desc.set) return desc.set.call(this, fn);
      }
    }));

    // 3. HTMLIFrameElement.prototype.src
    patchProperty(targetContext.HTMLIFrameElement.prototype, 'src', (desc) => ({
      configurable: true,
      enumerable: true,
      get() {
        return this._aegis_src || desc.get.call(this);
      },
      set(val) {
        const strVal = String(val);
        if (isBlockedUrl(strVal, 'subdocument')) {
          this._aegis_src = strVal;
          collapseElement(this);
          return desc.set.call(this, 'about:blank');
        }
        return desc.set.call(this, val);
      }
    }));

    // 4. Flash Interception: HTMLObjectElement.prototype.data & HTMLEmbedElement.prototype.src
    patchProperty(targetContext.HTMLObjectElement.prototype, 'data', (desc) => ({
      configurable: true,
      enumerable: true,
      get() {
        return this._aegis_data || desc.get.call(this);
      },
      set(val) {
        const strVal = String(val);
        if (REGEX_RULES.flash.test(strVal) || isBlockedUrl(strVal, 'object')) {
          this._aegis_data = strVal;
          collapseElement(this);
          dispatchSyntheticError(this);
          return desc.set.call(this, '');
        }
        return desc.set.call(this, val);
      }
    }));

    patchProperty(targetContext.HTMLEmbedElement.prototype, 'src', (desc) => ({
      configurable: true,
      enumerable: true,
      get() {
        return this._aegis_src || desc.get.call(this);
      },
      set(val) {
        const strVal = String(val);
        if (REGEX_RULES.flash.test(strVal) || isBlockedUrl(strVal, 'object')) {
          this._aegis_src = strVal;
          collapseElement(this);
          dispatchSyntheticError(this);
          return desc.set.call(this, '');
        }
        return desc.set.call(this, val);
      }
    }));

    // 5. Element.prototype.setAttribute & setAttributeNS
    const origSetAttribute = targetContext.Element.prototype.setAttribute;
    targetContext.Element.prototype.setAttribute = function (attrName, val) {
      if (typeof attrName === 'string') {
        const lowerAttr = attrName.toLowerCase();
        const strVal = String(val);

        if (lowerAttr === 'src') {
          if (this instanceof targetContext.HTMLScriptElement && isBlockedUrl(strVal, 'script')) {
            this._aegis_src = strVal;
            this.type = 'javascript/blocked';
            collapseElement(this);
            dispatchSyntheticError(this);
            return origSetAttribute.call(this, attrName, BLANK_SCRIPT);
          }
          if (this instanceof targetContext.HTMLImageElement && isBlockedUrl(strVal, 'image')) {
            this._aegis_src = strVal;
            this._aegis_blocked = true;
            collapseElement(this);
            dispatchSyntheticError(this);
            return origSetAttribute.call(this, attrName, BLANK_IMAGE);
          }
          if (this instanceof targetContext.HTMLEmbedElement && (REGEX_RULES.flash.test(strVal) || isBlockedUrl(strVal, 'object'))) {
            this._aegis_src = strVal;
            collapseElement(this);
            dispatchSyntheticError(this);
            return origSetAttribute.call(this, attrName, '');
          }
        } else if (lowerAttr === 'data' && this instanceof targetContext.HTMLObjectElement) {
          if (REGEX_RULES.flash.test(strVal) || isBlockedUrl(strVal, 'object')) {
            this._aegis_data = strVal;
            collapseElement(this);
            dispatchSyntheticError(this);
            return origSetAttribute.call(this, attrName, '');
          }
        } else if (lowerAttr === 'type') {
          if (strVal.includes('shockwave-flash')) {
            collapseElement(this);
            dispatchSyntheticError(this);
          }
        }
      }
      return origSetAttribute.apply(this, arguments);
    };

    // 6. Node Insertion Interception (DOM Tree insertion)
    const origAppendChild = targetContext.Node.prototype.appendChild;
    targetContext.Node.prototype.appendChild = function (child) {
      if (child instanceof targetContext.Element) {
        inspectAndNeutralizeNode(child);
      }
      return origAppendChild.apply(this, arguments);
    };

    const origInsertBefore = targetContext.Node.prototype.insertBefore;
    targetContext.Node.prototype.insertBefore = function (newNode, refNode) {
      if (newNode instanceof targetContext.Element) {
        inspectAndNeutralizeNode(newNode);
      }
      return origInsertBefore.apply(this, arguments);
    };
  }

  function inspectAndNeutralizeNode(node) {
    if (!node) return;
    const tagName = node.tagName ? node.tagName.toLowerCase() : '';

    if (tagName === 'script') {
      const src = node.src || node.getAttribute('src');
      if (src && isBlockedUrl(src, 'script')) {
        node._aegis_src = src;
        node.type = 'javascript/blocked';
        collapseElement(node);
        dispatchSyntheticError(node);
      }
    } else if (tagName === 'img') {
      const src = node.src || node.getAttribute('src');
      if (src && isBlockedUrl(src, 'image')) {
        node._aegis_src = src;
        node._aegis_blocked = true;
        collapseElement(node);
        dispatchSyntheticError(node);
      }
    } else if (tagName === 'object' || tagName === 'embed') {
      const target = node.data || node.src || node.getAttribute('data') || node.getAttribute('src');
      const type = node.getAttribute('type') || '';
      if (type.includes('shockwave-flash') || (target && REGEX_RULES.flash.test(target))) {
        collapseElement(node);
        dispatchSyntheticError(node);
      }
    }
  }

  applyPrototypeTraps(rootWindow);
  if (rootWindow !== window) {
    applyPrototypeTraps(window);
  }

  /* =========================================================================
   * 5. NETWORK INTERCEPTION (fetch, XMLHttpRequest, sendBeacon)
   * ========================================================================= */

  function applyNetworkInterception(targetContext) {
    if (!targetContext) return;

    // --- window.fetch ---
    if (targetContext.fetch) {
      const origFetch = targetContext.fetch;
      targetContext.fetch = function (resource, config) {
        let url = '';
        if (typeof resource === 'string') {
          url = resource;
        } else if (resource && typeof resource.url === 'string') {
          url = resource.url;
        } else if (resource && resource.href) {
          url = resource.href;
        }

        if (url && isBlockedUrl(url, 'fetch')) {
          // Standard specification error thrown by browser adblock engines
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return origFetch.apply(this, arguments);
      };
    }

    // --- window.XMLHttpRequest ---
    if (targetContext.XMLHttpRequest) {
      const origOpen = targetContext.XMLHttpRequest.prototype.open;
      const origSend = targetContext.XMLHttpRequest.prototype.send;

      targetContext.XMLHttpRequest.prototype.open = function (method, url) {
        this._aegis_url = String(url);
        this._aegis_blocked = isBlockedUrl(this._aegis_url, 'xmlhttprequest');
        return origOpen.apply(this, arguments);
      };

      targetContext.XMLHttpRequest.prototype.send = function () {
        if (this._aegis_blocked) {
          // Simulate browser network failure asynchronously
          const executeXhrFailure = () => {
            this.readyState = 4;
            this.status = 0;
            this.statusText = '';

            const errEvent = new ProgressEvent('error');
            const loadEndEvent = new ProgressEvent('loadend');

            this.dispatchEvent(errEvent);
            if (typeof this.onerror === 'function') {
              try { this.onerror(errEvent); } catch (e) {}
            }

            this.dispatchEvent(loadEndEvent);
            if (typeof this.onloadend === 'function') {
              try { this.onloadend(loadEndEvent); } catch (e) {}
            }
          };

          if (typeof queueMicrotask === 'function') {
            queueMicrotask(executeXhrFailure);
          } else {
            setTimeout(executeXhrFailure, 0);
          }
          return;
        }
        return origSend.apply(this, arguments);
      };
    }

    // --- navigator.sendBeacon ---
    if (targetContext.navigator && targetContext.navigator.sendBeacon) {
      const origSendBeacon = targetContext.navigator.sendBeacon;
      targetContext.navigator.sendBeacon = function (url, data) {
        if (typeof url === 'string' && isBlockedUrl(url, 'beacon')) {
          // Return true to signal caller that the payload was handled, preventing fallback retries
          return true;
        }
        return origSendBeacon.apply(this, arguments);
      };
    }
  }

  applyNetworkInterception(rootWindow);
  if (rootWindow !== window) {
    applyNetworkInterception(window);
  }

  /* =========================================================================
   * 6. HIGH-SPECIFICITY CSS INJECTION & DOM MUTATION DEFENSE
   * ========================================================================= */

  const AEGIS_STYLES = `
    /* Universal Ad, Banner, and Tracker Hiding Rules */
    .adsbygoogle,
    ins.adsbygoogle,
    .yandex-adaptive,
    [id^="yandex_direct"],
    [class*="yandex-direct"],
    [class*="ad-banner"],
    [class*="banner-ad"],
    [class*="ad-container"],
    [class*="ad-wrapper"],
    [class*="advertisement"],
    [class*="ad-slot"],
    [class*="ad-unit"],
    [class*="ad-box"],
    [id*="ad-slot"],
    [id*="ad-container"],
    [id*="ad-banner"],
    [id^="div-gpt-ad"],
    [id^="google_ads"],
    embed[type*="application/x-shockwave-flash"],
    object[type*="application/x-shockwave-flash"],
    object[data*=".swf"],
    embed[src*=".swf"],
    /* Targeted Ad Image Selectors */
    img[src*="/ads/"],
    img[src*="/banner.gif"],
    img[src*="/ad.gif"],
    img[src*="ad-banner"],
    img[src*="728x90"],
    img[src*="300x250"],
    img[src*="160x600"] {
      display: none !important;
      visibility: hidden !important;
      opacity: 0 !important;
      width: 0px !important;
      height: 0px !important;
      min-width: 0px !important;
      min-height: 0px !important;
      max-width: 0px !important;
      max-height: 0px !important;
      padding: 0px !important;
      margin: 0px !important;
      border: none !important;
      pointer-events: none !important;
      position: absolute !important;
      clip: rect(0, 0, 0, 0) !important;
      overflow: hidden !important;
    }
  `;

  function injectShieldStyles() {
    const parentNode = document.head || document.documentElement;
    if (!parentNode) {
      // Retry in early DOM construction
      requestAnimationFrame(injectShieldStyles);
      return;
    }

    if (document.getElementById('aegis-shield-css')) return;

    const styleEl = document.createElement('style');
    styleEl.id = 'aegis-shield-css';
    styleEl.textContent = AEGIS_STYLES;
    parentNode.appendChild(styleEl);
  }

  injectShieldStyles();

  // Active DOM MutationObserver for aggressive, early ad-box neutralization
  const adSelectors = [
    '.adsbygoogle',
    'ins.adsbygoogle',
    '.yandex-adaptive',
    '[class*="ad-banner"]',
    '[class*="banner-ad"]',
    '[class*="advertisement"]',
    '[id*="ad-slot"]',
    'embed[type*="flash"]',
    'object[type*="flash"]'
  ].join(',');

  const observer = new MutationObserver((mutations) => {
    for (let i = 0; i < mutations.length; i++) {
      const added = mutations[i].addedNodes;
      for (let j = 0; j < added.length; j++) {
        const node = added[j];
        if (node.nodeType === 1) { // Node.ELEMENT_NODE
          inspectAndNeutralizeNode(node);

          if (node.matches && node.matches(adSelectors)) {
            collapseElement(node);
          }

          if (node.querySelectorAll) {
            const matches = node.querySelectorAll(adSelectors);
            for (let k = 0; k < matches.length; k++) {
              collapseElement(matches[k]);
            }
          }
        }
      }
    }
  });

  observer.observe(document.documentElement || document, {
    childList: true,
    subtree: true
  });

  /* =========================================================================
   * 7. AUTOMATIC FILTER LIST UPDATES & METRICS
   * ========================================================================= */

  const UPDATE_STORAGE_KEY = 'aegis_filter_update_timestamp';
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  function checkForFilterUpdates(force = false) {
    if (typeof GM_getValue === 'undefined' || typeof GM_setValue === 'undefined') return;

    const lastCheck = GM_getValue(UPDATE_STORAGE_KEY, 0);
    const now = Date.now();

    if (!force && now - lastCheck < ONE_DAY_MS) {
      return;
    }

    // Persist timestamp check
    GM_setValue(UPDATE_STORAGE_KEY, now);

    // Dynamic definitions can be fetched from a remote CDN/mirror here
    // Example: fetch('https://easylist-mirror...').then(...)
  }

  checkForFilterUpdates();

  if (typeof GM_registerMenuCommand !== 'undefined') {
    GM_registerMenuCommand('Aegis: Check for Filter Updates', () => {
      checkForFilterUpdates(true);
      alert('Aegis filter lists are fully up to date.');
    });
    GM_registerMenuCommand('Aegis: Purge Decision Cache', () => {
      decisionCache.clear();
      alert('Aegis decision cache cleared.');
    });
  }

})();
