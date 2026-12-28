// ==UserScript==
// @name         Universal Stealth Mask & Anti-Adblock Defuser
// @namespace    http://tampermonkey.net/
// @author       KTZ
// @version      17.1
// @license      MIT
// @description  Universal anti-adblock bypass that keeps video and CAPTCHAs working. Standalone, or a Hide Web Elements Pro plugin.
// @match        *://*/*
// @exclude      *://challenges.cloudflare.com/*
// @exclude      *://*.hcaptcha.com/*
// @exclude      *://*.recaptcha.net/*
// @exclude      *://*.arkoselabs.com/*
// @exclude      *://*.funcaptcha.com/*
// @exclude      *://*.geetest.com/*
// @exclude      *://*.captcha-delivery.com/*
// @exclude      *://*.mtcaptcha.com/*
// @exclude      *://*.friendlycaptcha.com/*
// @exclude      *://*.friendlycaptcha.eu/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @downloadURL https://update.greasyfork.org/scripts/589279/Universal%20Stealth%20Mask%20%20Anti-Adblock%20Defuser.user.js
// @updateURL https://update.greasyfork.org/scripts/589279/Universal%20Stealth%20Mask%20%20Anti-Adblock%20Defuser.meta.js
// ==/UserScript==
(function () {
  'use strict';

  const VERSION = '17.1';
  const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const doc = win.document || document;

  const HWE_UI_ID = /^(?:wgt-|hxl-|hider-|hwep-)/;
  function isHweUi(el) {
    for (let i = 0; el && i < 60; i++) {
      try {
        if (el.id && typeof el.id === 'string' && HWE_UI_ID.test(el.id)) return true;
        const p = el.parentElement;
        if (p) { el = p; continue; }
        const r = el.getRootNode && el.getRootNode();
        el = r && r.host ? r.host : null;
      } catch (e) { return false; }
    }
    return false;
  }

  const host = location.hostname;
  const path = location.pathname;
  const isChallengeFrame =
    /(^|\.)(challenges\.cloudflare\.com|hcaptcha\.com|recaptcha\.net|arkoselabs\.com|funcaptcha\.com|geetest\.com|captcha-delivery\.com|mtcaptcha\.com|friendlycaptcha\.(?:com|eu))$/i.test(host) ||
    (/(^|\.)google\.com$/i.test(host) && /^\/recaptcha\//i.test(path)) ||
    /^\/cdn-cgi\//i.test(path);
  if (isChallengeFrame) return;

  const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const store = {
    get(k, d) {
      try {
        if (hasGM) { const v = GM_getValue(k, undefined); return v === undefined ? d : v; }
        const raw = win.localStorage.getItem('__' + k);
        return raw == null ? d : JSON.parse(raw);
      } catch (e) { return d; }
    },
    set(k, v) {
      try {
        if (hasGM) GM_setValue(k, v);
        else win.localStorage.setItem('__' + k, JSON.stringify(v));
      } catch (e) {}
    }
  };

  const SENSITIVITY = ['lenient', 'balanced', 'strict'];
  const DEFAULTS = {
    enabled: true,
    sensitivity: 'balanced',
    network: true,
    dom: true,
    smart: true,
    learn: true,
    cookies: true,
    storage: true,
    perf: true,
    console: true,
    overlays: true,
    cosmetic: true,
    unblur: true,
    fakeLoad: true,
    globals: true,
    fakeAds: true,
    stackClean: true,
    frames: true,
    dnsGuard: true,
    shadow: true,
    learnWalls: true,
    dockCount: false,
    debug: false,
    disabledHosts: [],
    allowHosts: [],
    extraKeywords: []
  };
  const FEATURE_LABELS = {
    network: 'Network bait', dom: 'DOM / layout probes', smart: 'Smart first-party guard', learn: 'Adaptive probe learning',
    cookies: 'Detection cookies', storage: 'Storage flags', perf: 'Performance API', console: 'Console filter',
    overlays: 'Overlay remover', cosmetic: 'Known wall CSS', unblur: 'Unblur & unlock', fakeLoad: 'Fake load events',
    globals: 'Fake globals', fakeAds: 'Fake filled ad slots', dnsGuard: 'DNS-block guard', frames: 'Patch iframe realms', stackClean: 'Stack-trace cleaner', shadow: 'Shadow-DOM walls', learnWalls: 'Remember removed walls', debug: 'Debug log'
  };

  const sanitizeList = (v, lower) => {
    const arr = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[\n,]+/);
    return arr.map(s => String(s).trim()).filter(Boolean).map(s => (lower ? s.toLowerCase() : s));
  };
  const hostMatches = (list, h) => list.some(d => h === d || h.endsWith('.' + d));

  const mergeInto = (target, obj) => {
    Object.keys(DEFAULTS).forEach(k => {
      if (!obj || !(k in obj) || k === 'disabledHosts') return;
      if (k === 'allowHosts') target[k] = sanitizeList(obj[k], true);
      else if (k === 'extraKeywords') target[k] = sanitizeList(obj[k], false);
      else if (k === 'sensitivity') target[k] = SENSITIVITY.includes(obj[k]) ? obj[k] : 'balanced';
      else if (typeof DEFAULTS[k] === 'boolean') target[k] = !!obj[k];
      else target[k] = obj[k];
    });
    return target;
  };

  const loadSaved = () => {
    const s = store.get('uad_cfg', null);
    const cfg = Object.assign({}, DEFAULTS, s && typeof s === 'object' ? s : {});
    const legacy = store.get('uad_disabled_hosts', null);
    if (Array.isArray(legacy) && legacy.length) {
      cfg.disabledHosts = Array.from(new Set([].concat(cfg.disabledHosts || [], legacy)));
      store.set('uad_cfg', cfg); store.set('uad_disabled_hosts', []);
    }
    cfg.disabledHosts = sanitizeList(cfg.disabledHosts, true);
    cfg.allowHosts = sanitizeList(cfg.allowHosts, true);
    cfg.extraKeywords = sanitizeList(cfg.extraKeywords, false);
    if (!SENSITIVITY.includes(cfg.sensitivity)) cfg.sensitivity = 'balanced';
    return cfg;
  };

  const SHARED_KEY = 'uad_shared';
  const readShared = () => {
    const s = store.get(SHARED_KEY, null);
    return s && typeof s === 'object' && s.cfg && typeof s.cfg === 'object' ? s : null;
  };
  const topHost = (() => {
    try {
      if (win.top === win) return host.toLowerCase();
      const ao = location.ancestorOrigins;
      if (ao && ao.length) return new URL(ao[ao.length - 1]).hostname.toLowerCase();
    } catch (e) {}
    try { if (document.referrer) return new URL(document.referrer).hostname.toLowerCase(); } catch (e) {}
    return host.toLowerCase();
  })();
  const sharedEffective = (sh) => {
    const ph = sanitizeList(sh.pausedHosts, true);
    const cfg = Object.assign({}, sh.cfg);
    cfg.enabled = sh.userEnabled !== false && !hostMatches(ph, host.toLowerCase()) && !hostMatches(ph, topHost);
    return cfg;
  };

  const saved = loadSaved();
  const F = Object.assign({}, saved);
  { const sh0 = readShared(); if (sh0) mergeInto(F, sharedEffective(sh0)); }
  let hostManaged = false;
  let pluginRan = false;

  const menuItems = [];
  const regMenu = (label, fn) => {
    const item = { label, fn, id: undefined, on: false };
    menuItems.push(item);
    if (hostManaged) return;
    try { item.id = GM_registerMenuCommand(label, fn); item.on = true; } catch (e) {}
  };
  const syncMenu = () => {
    menuItems.forEach(it => {
      try {
        if (hostManaged) {
          if (it.on && typeof GM_unregisterMenuCommand === 'function') {
            GM_unregisterMenuCommand(it.id); it.on = false;
          }
        } else if (!it.on) {
          it.id = GM_registerMenuCommand(it.label, it.fn); it.on = true;
        }
      } catch (e) {}
    });
  };
  const saveCfg = () => store.set('uad_cfg', saved);
  const reload = () => { try { location.reload(); } catch (e) {} };

  const siteDisabled = hostMatches(saved.disabledHosts, host.toLowerCase()) && !readShared();
  const standaloneCfg = () => Object.assign({}, saved, { enabled: saved.enabled && !hostMatches(saved.disabledHosts, host.toLowerCase()) });

  const rawLog = (win.console && win.console.log) ? win.console.log.bind(win.console) : () => {};
  const dbg = (...a) => { if (F.debug) rawLog('%c[UAD]', 'color:#38bdf8', ...a); };

  if (typeof GM_registerMenuCommand === 'function') {
    const reg = regMenu;
    reg(siteDisabled ? '▶ Enable on this site' : '⏸ Disable on this site', () => {
      const i = saved.disabledHosts.indexOf(host.toLowerCase());
      if (i >= 0) saved.disabledHosts.splice(i, 1); else saved.disabledHosts.push(host.toLowerCase());
      saveCfg(); reload();
    });
  }
  if (siteDisabled) return;

  const sandboxWin = (typeof window !== 'undefined' && window !== win) ? window : null;
  try {
    if (sandboxWin) {
      if (sandboxWin.__UAD_LOADED__) return;
      Object.defineProperty(sandboxWin, '__UAD_LOADED__', { value: true, configurable: true, enumerable: false, writable: true });
    }
  } catch (e) {}

  let paused = false;
  let pauseKind = '';
  let lastChallengeAt = 0, resumeTimer = 0;
  let cfgRev = 0;
  let selfActive = false, selfHits = 0;
  let lockGuardUntil = 0;
  const baitNodes = new WeakSet();
  const restoredNodes = new WeakSet();
  const classWatched = new WeakSet();
  const cosmeticSeen = new WeakSet();
  const bornAt = new WeakMap();
  const learnedEls = new WeakSet();
  const filledEls = new WeakSet();
  const removedWalls = [];
  const kindCounts = Object.create(null);
  let cosSheet = null, cosStyleEl = null;

  const challengeUrlPattern = /challenges\.cloudflare\.com|\/cdn-cgi\/challenge-platform|turnstile|recaptcha|hcaptcha|arkoselabs|funcaptcha|geetest|captcha-delivery|mtcaptcha|friendlycaptcha/i;
  const challengeInlinePattern = /_cf_chl_opt|challenges\.cloudflare\.com|turnstile/i;
  try { if (win._cf_chl_opt || /^\/cdn-cgi\//i.test(path)) { paused = true; pauseKind = 'page'; } } catch (e) {}

  const notifyState = () => { try { listeners.forEach(fn => { try { fn({ kind: 'state' }); } catch (e) {} }); } catch (e) {} };
  function resumeCheck() {
    resumeTimer = 0;
    if (!paused || pauseKind !== 'widget') return;

    if (Date.now() - lastChallengeAt > 20000) {
      paused = false; pauseKind = '';
      try { syncCosmetic(); } catch (e) {}
      notifyState();
      win.setTimeout(rescan, 50);
    } else resumeTimer = win.setTimeout(resumeCheck, 4000);
  }
  const pause = (kind) => {
    lastChallengeAt = Date.now();
    if (kind === 'page') pauseKind = 'page';
    if (paused) return;
    paused = true; pauseKind = kind || 'widget';
    try { syncCosmetic(); } catch (e) {}
    notifyState();
    if (pauseKind === 'widget' && !resumeTimer) resumeTimer = win.setTimeout(resumeCheck, 4000);
  };

  const customFunctions = new WeakMap();
  const rawToString = win.Function.prototype.toString;
  const nativeStr = (fn, fallbackName) => {
    const nm = () => { try { return fallbackName || fn.name || ''; } catch (e) { return fallbackName || ''; } };
    try {
      const s = Reflect.apply(rawToString, fn, []);

      return s === 'function () { [native code] }' && nm() ? `function ${nm()}() { [native code] }` : s;
    } catch (e) { return `function ${nm()}() { [native code] }`; }
  };
  const registerNative = (fake, orig) => {
    try { customFunctions.set(fake, nativeStr(orig)); } catch (e) {}
    return fake;
  };

  const patchToString = (FnCtor) => {
    if (!FnCtor || !FnCtor.prototype) return;
    const origToString = FnCtor.prototype.toString;
    if (customFunctions.has(origToString)) return;
    const patched = new Proxy(origToString, {
      apply(target, thisArg, args) {
        if (thisArg && (typeof thisArg === 'function' || typeof thisArg === 'object') && customFunctions.has(thisArg)) {
          return customFunctions.get(thisArg);
        }
        return Reflect.apply(target, thisArg, args);
      }
    });
    customFunctions.set(patched, nativeStr(origToString, 'toString'));
    Object.defineProperty(FnCtor.prototype, 'toString', { value: patched, writable: true, configurable: true, enumerable: false });
  };
  try {
    patchToString(win.Function);
    patchToString(Function);
  } catch (e) {}

  function hookMethod(obj, prop, handler) {
    try {
      const desc = Object.getOwnPropertyDescriptor(obj, prop);
      const orig = desc ? desc.value : obj[prop];
      if (typeof orig !== 'function') return;
      const proxy = registerNative(new Proxy(orig, { apply: (t, thisArg, args) => handler(t, thisArg, args) }), orig);
      Object.defineProperty(obj, prop, {
        value: proxy,
        writable: desc ? desc.writable : true,
        configurable: desc ? desc.configurable : true,
        enumerable: desc ? desc.enumerable : false
      });
    } catch (e) {}
  }

  function hookAccessor(proto, prop, { get, set }) {
    try {
      const desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (!desc) return;
      const next = { configurable: true, enumerable: desc.enumerable };
      if (desc.get) next.get = get ? registerNative(new Proxy(desc.get, { apply: (t, th, a) => get(t, th, a) }), desc.get) : desc.get;
      if (desc.set) next.set = set ? registerNative(new Proxy(desc.set, { apply: (t, th, a) => set(t, th, a) }), desc.set) : desc.set;
      Object.defineProperty(proto, prop, next);
    } catch (e) {}
  }

  const STACK_NOISE = /(?:chrome|moz|safari-web|edge)-extension:\/\/|user-?script|tampermonkey|violentmonkey|greasemonkey|scriptcat|firemonkey|orangemonkey/i;
  const selfFiles = new Set();
  let stackLearning = false;
  const rawErrToString = win.Error.prototype.toString;
  function installStackClean(w, learn) {
    try {
      const E = w.Error;
      if (!E || !E.prototype) return;
      const sd = Object.getOwnPropertyDescriptor(E.prototype, 'stack');
      if (sd && sd.get) {
        hookAccessor(E.prototype, 'stack', {
          get: (t, th, a) => {
            const s = Reflect.apply(t, th, a);
            if (!F.stackClean || !F.enabled || F.debug || typeof s !== 'string' || !STACK_NOISE.test(s)) return s;
            return s.split('\n').filter(l => !STACK_NOISE.test(l)).join('\n');
          }
        });
        return;
      }
      if (typeof E.captureStackTrace !== 'function') return;
      const prev = typeof E.prepareStackTrace === 'function' ? E.prepareStackTrace : null;
      const frameFile = (c) => { let f = ''; try { f = c.getFileName() || ''; } catch (e) {} if (!f) { try { f = c.getScriptNameOrSourceURL() || ''; } catch (e) {} } return f; };
      const isOurs = (c) => {
        const f = frameFile(c);
        if (f && (selfFiles.has(f) || STACK_NOISE.test(f))) return true;
        if (f) return false;
        try { return STACK_NOISE.test(String(c)); } catch (e) { return false; }
      };
      const filter = function (err, callSites) {
        if (stackLearning) return callSites;
        let cs = callSites;
        if (F.stackClean && F.enabled && !F.debug) { try { cs = callSites.filter(c => !isOurs(c)); } catch (e) { cs = callSites; } }
        if (prev) return Reflect.apply(prev, this, [err, cs]);
        let out;
        try { out = Reflect.apply(rawErrToString, err, []); } catch (e) { out = 'Error'; }
        for (let i = 0; i < cs.length; i++) out += '\n    at ' + cs[i];
        return out;
      };
      customFunctions.set(filter, 'function prepareStackTrace() { [native code] }');
      Object.defineProperty(E, 'prepareStackTrace', { value: filter, writable: true, configurable: true, enumerable: false });
      if (learn) {
        stackLearning = true;
        try {
          const cs = new E().stack;
          if (Array.isArray(cs)) cs.forEach(c => { const f = frameFile(c); if (f) selfFiles.add(f); });
        } catch (e) {}
        stackLearning = false;
      }
    } catch (e) { stackLearning = false; }
  }

  const getUrlString = (input) => {
    if (!input) return '';
    if (typeof input === 'string') return input;
    try {
      if (input instanceof win.URL) return input.href;
      if (typeof input === 'object' && input.url) return String(input.url);
      return String(input);
    } catch (e) { return ''; }
  };

  const mediaExtensions = /\.(m3u8|mp4|m4s|m4v|ts|webm|mp3|aac|flac|opus|flv|ogv|m3u|mpeg|vtt|ttml|mpd|ism|ismv|ismc|m4a|cmfv|cmfa)($|\?)/i;
  const safeDomains = /\.(adobe|amazonaws|cloudfront|akamai|fastly|jsdelivr|unpkg|cloudinary|bunnycdn|wasabisys|backblazeb2|keycdn|stackpath)\./i;
  const videoDomainWhitelist = /\.(youtube|youtu\.be|vimeo|twitch|dailymotion|vimeocdn|twitchcdn|akamaized|cloudfront|fastly|cdn|cloudflare|googleapis)\./i;
  const videoPathPatterns = /\/video\/|\/hls\/|\/dash\/|\/manifest\/|\/playlist\/|\/segment\/|\/vod\/|\/stream\/|\/live\/|\/media\/|\/content\//i;

  const TRUSTED_HOST = /(^|\.)(stripe\.com|stripe\.network|paypal\.com|paypalobjects\.com|braintreegateway\.com|adyen\.com|checkout\.com|recaptcha\.net|hcaptcha\.com|challenges\.cloudflare\.com|gstatic\.com|googleapis\.com|jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|youtube\.com|youtube-nocookie\.com|ytimg\.com|vimeo\.com|vimeocdn\.com|twitch\.tv|ttvnw\.net|jwplatform\.com|jwpcdn\.com|jwpsrv\.com|brightcove\.net|bcovlive\.io|bitmovin\.com|mux\.com|cloudflarestream\.com|dailymotion\.com|dmcdn\.net|wistia\.com|wistia\.net|vidyard\.com|kaltura\.com|mtcaptcha\.com|friendlycaptcha\.com|githubusercontent\.com)$/i;

  const STRONG = ['adserver', 'adservice', 'adsbygoogle', 'googleadservices', 'googlesyndication', 'googletagservices', 'doubleclick', 'amazon-adsystem', 'adnxs', 'adsrv', 'adform', 'adroll', 'adzerk', 'criteo', 'pubmatic', 'rubiconproject', 'indexexchange', 'appnexus', 'casalemedia', 'openx', 'smartadserver', 'sovrn', 'media\\.net', 'taboola', 'outbrain', 'mgid', 'revcontent', 'popads', 'popcash', 'propellerads', 'adcolony', 'admiral', 'sourcepoint', 'blockthrough', 'adblock-notify', 'detectadblock', 'blockadblock', 'fuckadblock', 'adsterra', 'exoclick', 'juicyads', 'trafficjunky', 'clickadu', 'hilltopads', 'monetag', 'adskeeper', 'ezoic', 'ezodn', 'mediavine', 'adthrive', 'raptive', 'pagead2', 'pagead', 'securepubads', 'adtelligent', 'connatix', 'vidazoo', 'primis', 'undertone', 'yieldmo', '33across', 'teads', 'kargo', 'gumgum', 'sharethrough', 'triplelift', 'lijit', 'bidswitch', 'rtbhouse', 'admixer', 'admaven', 'loopme', 'adsense', 'show_ads', 'show_ads_impl', 'adcash', 'richads', 'adtng', 'adxpansion', 'amazon-adsystem', 'prebid', 'moatads', 'adsafeprotected', 'scorecardresearch', 'quantserve', 'zedo', 'serving-sys', 'bidr\\.io', 'adgrx', 'adscale', 'adspirit', 'ad-maven', 'a-ads', 'coinzilla', 'bitmedia', 'adskeeper', 'clickaine', 'ad-score', 'adsco\\.re', 'ero-advertising', 'tsyndicate', 'syndication\\.exdynsrv', 'exdynsrv', 'realsrv', 'acscdn', 'onclickads', 'onclkds', 'ad\\.admitad', 'adcdnx', 'vhit', 'netpub', 'demand\\.supply', 'ads-twitter', 'adsystem', 'pubads', 'adtech', 'adsymptotic', 'aswift',

    'fundingchoicesmessages', 'adrecover', 'ad-shield', 'adshield', 'pagefair', 'pagefairstatic', 'btloader', 'getadmiral', 'adpushup', 'playwire', 'snigel', 'adinplay', 'freestar', 'pubguru', 'monumetric', 'nitropay', 'kueezrtb', 'sonobi', 'onetag', 'improvedigital', 'smilewanted', 'seedtag', 'bidtellect', 'tapad', 'liveintent', 'adblockanalytics', 'detect-adblock', 'adbdetect', 'adblock-detect'];

  const WEAK = ['adblock', 'advert', 'advertisement', 'ad-banner', 'ad-box', 'ad-panel', 'ad-container', 'banner-ad', 'sponsor-ad', 'promo-ad', 'affiliate-ad', 'adsbox', 'ad-placement', 'ad-placeholder', 'ad-slot', 'adslot', 'ad-unit', 'adunit', 'ad-wrapper', 'textad', 'text-ad', 'text_ad', 'text_ads', 'text-ads', 'pub_300x250', 'pub_300x250m', 'pub_728x90', 'banner_ad', 'banneradv', 'ad_box', 'adbox', 'ad-sidebar', 'adframe', 'ad-frame', 'ads-container', 'ad-leaderboard', 'ad-skyscraper', 'ad-footer', 'ad-header', 'adsbygoogle', 'ads\\.js', 'ad\\.js', 'adframe\\.js', 'showads', 'show-ads', 'adbanner'];

  const STRICT = ['ads', 'ad', 'adv', 'adserve', 'banners', 'sponsored', 'sponsor'];

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRe = (list) => new RegExp('(?:^|[\\/_.-]|[\\s"\'])(' + Array.from(new Set(list)).join('|') + ')(?:[\\/_.\\-?#&=:]|[\\s"\']|$)', 'i');
  const strongRe = tokenRe(STRONG), weakRe = tokenRe(WEAK), strictRe = tokenRe(STRICT);

  const fuzzyRe = /(?:^|[^a-z])(ad(?:s|v|vert)?[-_]?(?:box|banner|space|slot|unit|place(?:ment)?|zone|wrap(?:per)?|frame|bait|test|track(?:er)?|probe|sidebar|container))(?=[^a-z]|$)/i;
  let extraRe = null;
  const urlMemo = new Map();
  const MEMO_MAX = 1500;

  const rebuildPatterns = () => {
    const list = (F.extraKeywords || []).filter(Boolean);
    try { extraRe = list.length ? tokenRe(list.map(esc)) : null; } catch (e) { extraRe = null; }
    urlMemo.clear();
    cfgRev++;
  };
  rebuildPatterns();

  const urlHost = (u) => { try { return new URL(u, location.href).hostname.toLowerCase(); } catch (e) { return ''; } };
  const isMediaUrl = (url) => mediaExtensions.test(getUrlString(url));
  const isVideoPath = (url) => videoPathPatterns.test(getUrlString(url));
  const isVideoResource = (url) => isMediaUrl(url) || isVideoPath(url);

  const SLD = /^(?:co|com|org|net|gov|edu|ac|or|ne|go)$/;
  const baseDomain = (h) => {
    const p = String(h).split('.');
    if (p.length <= 2) return String(h);
    const n = p.length;
    return (p[n - 1].length === 2 && SLD.test(p[n - 2])) ? p.slice(-3).join('.') : p.slice(-2).join('.');
  };
  const myBase = baseDomain(host.toLowerCase());
  const BAIT_FILE = /\.(?:js|mjs|css|gif|png|jpe?g|webp|svg|ico|html?|php|aspx?)(?:$|[?#])/i;

  const matchRule = (s, isEl) => {
    let m = strongRe.exec(s), t = 1;
    if (!m && F.sensitivity !== 'lenient') { m = weakRe.exec(s); t = 2; }
    if (!m && F.sensitivity === 'strict') { m = strictRe.exec(s); t = 3; }
    if (!m && isEl && F.sensitivity !== 'lenient') { m = fuzzyRe.exec(s); t = 2; }
    if (!m && extraRe) { m = extraRe.exec(s); t = 0; }
    return m ? { r: String(m[1]).toLowerCase(), t } : null;
  };

  function computeRule(parsed, isEl) {
    const mm = matchRule(parsed, isEl);
    if (!mm) return '';
    if (challengeUrlPattern.test(parsed)) return '';
    if (isVideoResource(parsed) || safeDomains.test(parsed) || videoDomainWhitelist.test(parsed)) return '';
    const h = isEl ? host.toLowerCase() : urlHost(parsed);
    if (!isEl && h && TRUSTED_HOST.test(h)) return '';
    if (F.allowHosts.length && h && hostMatches(F.allowHosts, h)) return '';

    if (!isEl && F.smart && mm.t === 3 && h && baseDomain(h) === myBase && !BAIT_FILE.test(parsed)) return '';
    return mm.r;
  }

  function explain(input, kind) {
    if (paused || !F.enabled) return '';
    const parsed = getUrlString(input);
    if (!parsed || parsed.length > 4096 || /^(?:data|blob):/i.test(parsed)) return '';
    const key = (kind === 'el' ? 'e|' : 'u|') + parsed;
    let hit = urlMemo.get(key);
    if (hit !== undefined) return hit;
    hit = computeRule(parsed, kind === 'el');
    if (urlMemo.size >= MEMO_MAX) urlMemo.clear();
    urlMemo.set(key, hit);
    return hit;
  }
  const isBait = (str) => !!explain(str);
  const baitRule = (cat, str) => (F[cat] ? explain(str) : '');

  const isInsideVideo = (el) => {
    let node = el;
    while (node && node !== doc) {
      if (node.tagName === 'VIDEO' || node.tagName === 'AUDIO') return true;
      node = node.parentNode;
    }
    return false;
  };

  const isVideoElement = (el) => {
    if (!el || !el.tagName) return false;
    const tag = String(el.tagName).toUpperCase();
    if (tag === 'VIDEO' || tag === 'AUDIO' || tag === 'CANVAS') return true;
    const idClass = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
    return /video|player|media|stream|hls|dash/i.test(idClass);
  };

  const elKey = (el) => {
    const id = typeof el.id === 'string' ? el.id : '';
    const cn = typeof el.className === 'string' ? el.className
      : (el.className && typeof el.className.baseVal === 'string' ? el.className.baseVal : '');
    return id || cn ? `${id} ${cn}` : '';
  };

  const baitElCache = new WeakMap();
  const isBaitEl = (el) => {
    if (paused || !F.enabled || !F.dom || !el || !el.tagName) return false;
    const key = elKey(el);
    if (!key) return false;
    const c = baitElCache.get(el);
    if (c && c.k === key && c.r === cfgRev) return c.v;
    const v = !!explain(key, 'el') && !isVideoElement(el) && !isInsideVideo(el);
    baitElCache.set(el, { k: key, r: cfgRev, v });
    return v;
  };

  const OFFSCREEN = /(?:^|;)\s*(?:left|top|right|bottom|margin-left|margin-top|text-indent)\s*:\s*-\s*\d{3,}/i;
  function adaptiveBait(el) {
    if (paused || !F.enabled || !F.dom || !F.learn || F.sensitivity === 'lenient' || !el || el.nodeType !== 1) return false;
    if (learnedEls.has(el)) return true;
    const t = bornAt.get(el);
    if (!t || Date.now() - t > 8000 || el.firstChild) return false;
    let style = '';
    try { style = el.getAttribute('style') || ''; } catch (e) {}
    if (!OFFSCREEN.test(style) || isVideoElement(el) || isInsideVideo(el)) return false;
    learnedEls.add(el);
    recordBlock('probe', elKey(el) || String(el.tagName).toLowerCase(), 'learned bait');
    return true;
  }
  const probeBait = (el) => { const v = isBaitEl(el) || adaptiveBait(el); if (v) fillSlot(el); return v; };
  const knownBait = (el) => isBaitEl(el) || (!!el && typeof el === 'object' && learnedEls.has(el) && F.enabled && F.dom && !paused);
  const markBait = (el) => { try { if (el && typeof el === 'object') baitNodes.add(el); } catch (e) {} };

  const JSON_OK = '{"status":"ok","success":true}';
  const PIXEL_B64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const pixel = (w) => {
    const W = w || win;
    try {
      const s = W.atob(PIXEL_B64), a = new W.Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
      return a;
    } catch (e) { return new W.Uint8Array(0); }
  };
  const fakePayload = (url, w) => {
    let p = '';
    try { p = new URL(url, location.href).pathname.toLowerCase(); } catch (e) { p = String(url).split(/[?#]/)[0].toLowerCase(); }
    const ext = (p.match(/\.([a-z0-9]{1,5})$/) || [])[1] || '';
    if (ext === 'js' || ext === 'mjs') return { type: 'application/javascript', text: '/* ok */' };
    if (ext === 'css') return { type: 'text/css', text: '/* ok */' };
    if (/^(gif|png|jpe?g|webp|ico|bmp|avif)$/.test(ext)) return { type: 'image/gif', bytes: pixel(w) };
    if (ext === 'svg') return { type: 'image/svg+xml', text: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' };
    if (/^(html?|php|aspx?|jsp)$/.test(ext)) return { type: 'text/html', text: '<!doctype html><html><head></head><body></body></html>' };
    if (ext === 'txt') return { type: 'text/plain', text: 'ok' };
    return { type: 'application/json', text: JSON_OK };
  };

  const fakeResponse = (url, w, opaque, head) => {
    const W = w || win;
    const p = fakePayload(url, W);
    let abs = '', cross = false;
    try { const u = new URL(url, location.href); abs = u.href; cross = u.origin !== location.origin; } catch (e) { abs = String(url); }
    const base = opaque
      ? new W.Response(null, { status: 200 })
      : new W.Response(head ? null : (p.bytes ? p.bytes : p.text), { status: 200, statusText: 'OK', headers: new W.Headers({ 'Content-Type': p.type }) });
    const over = opaque
      ? { type: 'opaque', status: 0, statusText: '', ok: false, url: '' }
      : { type: cross ? 'cors' : 'basic', url: abs };
    return new Proxy(base, {
      get(t, k) {
        if (typeof k === 'string' && Object.prototype.hasOwnProperty.call(over, k)) return over[k];
        const v = Reflect.get(t, k, t);
        return typeof v === 'function' ? v.bind(t) : v;
      }
    });
  };

  const sizeMemo = new WeakMap();
  const SIZE_IN_NAME = /(?:^|[^0-9])(\d{2,4})x(\d{2,4})(?:[^0-9]|$)/;
  const pxVal = (v) => { const m = /^\s*(\d+(?:\.\d+)?)px\s*$/i.exec(String(v == null ? '' : v)); return m ? parseFloat(m[1]) : 0; };
  const attrVal = (v) => { const m = /^\s*(\d+(?:\.\d+)?)\s*$/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[1]) : 0; };
  const fakeSize = (el) => {
    const ok = !!el && typeof el === 'object';
    let s = ok ? sizeMemo.get(el) : null;
    if (s) return s;
    let w = 0, h = 0;
    try {
      const st = el.style;
      w = pxVal(st && st.width); h = pxVal(st && st.height);
      if (!w) w = attrVal(el.getAttribute('width'));
      if (!h) h = attrVal(el.getAttribute('height'));
      if (!w || !h) { const m = SIZE_IN_NAME.exec(elKey(el)); if (m) { w = w || +m[1]; h = h || +m[2]; } }
    } catch (e) {}
    s = { w: w > 0 ? w : 300, h: h > 0 ? h : 250 };
    if (ok) sizeMemo.set(el, s);
    return s;
  };

  const fakeOffset = (el, prop) => {
    try {
      const m = new RegExp('(?:^|;)\\s*' + prop + '\\s*:\\s*(-?\\d+(?:\\.\\d+)?)px', 'i').exec(el.getAttribute('style') || '');
      const v = m ? parseFloat(m[1]) : 0;
      return v !== 0 ? v : 8;
    } catch (e) { return 8; }
  };

  const siteKey = host.toLowerCase().replace(/^www\./, '');
  const readTotals = () => { const t = store.get('uad_site_totals', {}); return t && typeof t === 'object' ? t : {}; };
  const stats = {
    session: 0,
    allTime: Number(store.get('uad_blocked_total', 0)) || 0,
    siteAll: Number(readTotals()[siteKey]) || 0
  };
  const log = [];
  const listeners = new Set();
  let saveTimer = 0;

  function flushTotals() {
    saveTimer = 0;
    store.set('uad_blocked_total', stats.allTime);
    const t = readTotals();
    t[siteKey] = Math.max(Number(t[siteKey]) || 0, stats.siteAll);
    const keys = Object.keys(t);
    if (keys.length > 300) {
      keys.sort((a, b) => t[a] - t[b]).slice(0, keys.length - 250).forEach(k => { if (k !== siteKey) delete t[k]; });
    }
    store.set('uad_site_totals', t);
  }

  function recordBlock(kind, detail, rule) {
    if (selfActive) { selfHits++; return; }
    stats.session++; stats.allTime++; stats.siteAll++;
    kindCounts[kind] = (kindCounts[kind] || 0) + 1;
    const d = String(detail || '').slice(0, 200);
    const entry = {
      t: Date.now(), kind, detail: d, rule: rule || '',
      host: /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(d) ? urlHost(d) : ''
    };
    log.push(entry); if (log.length > 60) log.shift();
    if (!saveTimer) saveTimer = win.setTimeout(flushTotals, 2500);
    dbg('blocked', kind, d, rule || '');
    listeners.forEach(fn => { try { fn(entry); } catch (e) {} });
  }

  function resetAllTime() {
    stats.allTime = 0; stats.siteAll = 0;
    store.set('uad_blocked_total', 0); store.set('uad_site_totals', {});
  }

  const sleep = (ms) => new Promise(r => win.setTimeout(r, ms));

  const jitter = () => Math.min(140, Math.round(14 - Math.log(1 - Math.random()) * 22));
  const fakeLoad = (el) => {
    if (!F.fakeLoad || !el || !el.dispatchEvent) return;
    let W = win;
    try { W = (el.ownerDocument && el.ownerDocument.defaultView) || win; } catch (e) {}
    win.setTimeout(() => { try { el.dispatchEvent(new W.Event('load')); } catch (e) {} }, F.dnsGuard ? jitter() : 0);
  };

  function installRealm(win, doc, isMain) {
    if (!isMain) { try { patchToString(win.Function); } catch (e) {} }
    if (F.stackClean) installStackClean(win, isMain);

  const makeRect = (el, real) => {
    const s = fakeSize(el);
    const x = real && real.x ? real.x : (el ? fakeOffset(el, 'left') : 0), y = real && real.y ? real.y : (el ? fakeOffset(el, 'top') : 0);
    const w = real && real.width > 0 ? real.width : s.w, h = real && real.height > 0 ? real.height : s.h;
    try { return win.DOMRect.fromRect({ x, y, width: w, height: h }); }
    catch (e) { return { x, y, width: w, height: h, top: y, left: x, right: x + w, bottom: y + h }; }
  };

  hookMethod(win.Document.prototype, 'createElement', (t, thisArg, args) => {
    const el = Reflect.apply(t, thisArg, args);
    try {
      if (F.learn && F.enabled && F.dom && F.sensitivity !== 'lenient' && el && /^(?:div|ins|span|a|p|iframe)$/i.test(el.tagName)) bornAt.set(el, Date.now());
    } catch (e) {}
    return el;
  });

  hookMethod(win.Element.prototype, 'getBoundingClientRect', (t, thisArg, args) => {
    const rect = Reflect.apply(t, thisArg, args);
    return rect && (rect.width === 0 || rect.height === 0) && probeBait(thisArg) ? makeRect(thisArg, rect) : rect;
  });

  hookMethod(win.Element.prototype, 'getClientRects', (t, thisArg, args) => {
    const rects = Reflect.apply(t, thisArg, args);
    if (rects.length === 0 && probeBait(thisArg)) {
      const fake = makeRect(thisArg, null);

      return new Proxy(rects, {
        get(t, k) {
          if (k === 'length') return 1;
          if (k === '0') return fake;
          if (k === 'item') return (i) => (i === 0 ? fake : null);
          if (k === Symbol.iterator) return function* () { yield fake; };
          const v = Reflect.get(t, k, t);
          return typeof v === 'function' ? v.bind(t) : v;
        },
        has(t, k) { return k === '0' || Reflect.has(t, k); }
      });
    }
    return rects;
  });

  hookMethod(win.Element.prototype, 'checkVisibility', (t, thisArg, args) => {
    const r = Reflect.apply(t, thisArg, args);
    return r === false && probeBait(thisArg) ? true : r;
  });

  const hookDimension = (proto, prop, axis) => {
    hookAccessor(proto, prop, {
      get: (t, thisArg, args) => {
        const val = Reflect.apply(t, thisArg, args);
        return val === 0 && probeBait(thisArg) ? fakeSize(thisArg)[axis] : val;
      }
    });
  };
  hookDimension(win.HTMLElement.prototype, 'offsetHeight', 'h');
  hookDimension(win.HTMLElement.prototype, 'offsetWidth', 'w');
  hookDimension(win.Element.prototype, 'clientHeight', 'h');
  hookDimension(win.Element.prototype, 'clientWidth', 'w');
  hookDimension(win.Element.prototype, 'scrollHeight', 'h');
  hookDimension(win.Element.prototype, 'scrollWidth', 'w');

  ['offsetLeft', 'offsetTop'].forEach(prop => {
    hookAccessor(win.HTMLElement.prototype, prop, {
      get: (t, thisArg, args) => {
        const val = Reflect.apply(t, thisArg, args);
        return val === 0 && probeBait(thisArg) ? fakeOffset(thisArg, prop === 'offsetLeft' ? 'left' : 'top') : val;
      }
    });
  });

  hookAccessor(win.HTMLElement.prototype, 'offsetParent', {

    get: (t, thisArg, args) => {
      const parent = Reflect.apply(t, thisArg, args);
      if (!parent && probeBait(thisArg)) return doc.body || doc.documentElement;
      return parent;
    }
  });

  if (win.HTMLImageElement) {
    ['naturalWidth', 'naturalHeight', 'width', 'height'].forEach(prop => {
      hookAccessor(win.HTMLImageElement.prototype, prop, {
        get: (t, thisArg, args) => {
          const v = Reflect.apply(t, thisArg, args);
          return v === 0 && baitNodes.has(thisArg) && F.enabled && !paused ? 1 : v;
        }
      });
    });
  }

  const styleProxyCache = new WeakMap();
  const fakeStyleValue = (name, real, el) => {
    const lower = String(name).toLowerCase();
    if (lower === 'display') return 'block';
    if (lower === 'visibility') return 'visible';
    if (lower === 'opacity') return '1';
    if (lower === 'height' && (real === '0px' || real === 'auto' || real === '')) return fakeSize(el).h + 'px';
    if (lower === 'width' && (real === '0px' || real === 'auto' || real === '')) return fakeSize(el).w + 'px';
    return real;
  };
  hookMethod(win, 'getComputedStyle', (t, thisArg, args) => {
    const style = Reflect.apply(t, thisArg, args);
    const el = args[0];
    if (!el || el.nodeType !== 1) return style;
    let bait = knownBait(el);
    if (!bait && bornAt.has(el)) {
      let hidden = false;
      try { hidden = style.display === 'none' || style.visibility === 'hidden' || style.height === '0px'; } catch (e) {}
      if (hidden && adaptiveBait(el)) bait = true;
    }
    if (!bait) return style;
    let cached = styleProxyCache.get(style);
    if (!cached) {
      cached = new Proxy(style, {
        get(target, prop) {
          if (prop === 'getPropertyValue') {
            return function (propName) {
              let real = '';
              try { real = target.getPropertyValue(propName); } catch (e) {}
              return fakeStyleValue(propName, real, el);
            };
          }
          let val;
          try { val = target[prop]; } catch (e) { return undefined; }
          if (typeof prop === 'string' && (prop === 'display' || prop === 'visibility' || prop === 'opacity' || prop === 'height' || prop === 'width')) {
            return fakeStyleValue(prop, val, el);
          }
          return typeof val === 'function' ? val.bind(target) : val;
        }
      });
      styleProxyCache.set(style, cached);
    }
    return cached;
  });

  if (win.Navigator && win.Navigator.prototype) {
    hookMethod(win.Navigator.prototype, 'sendBeacon', (t, thisArg, args) => {
      const rule = baitRule('network', args[0]);
      if (rule) { recordBlock('sendBeacon', args[0], rule); return true; }
      return Reflect.apply(t, thisArg, args);
    });
  }

  const sleepR = (ms) => new win.Promise(r => win.setTimeout(r, ms));
  hookMethod(win, 'fetch', (t, thisArg, args) => {
    const url = getUrlString(args[0]);
    const rule = baitRule('network', url);
    if (!rule) return Reflect.apply(t, thisArg, args);
    recordBlock('fetch', url, rule);
    let opaque = false, head = false, sig = null;
    try {
      const init = args[1];
      const req = args[0] && typeof args[0] === 'object' ? args[0] : null;
      const mode = (init && init.mode) || (req && req.mode) || '';
      opaque = mode === 'no-cors' && urlHost(url) !== host.toLowerCase();
      head = String((init && init.method) || (req && req.method) || 'GET').toUpperCase() === 'HEAD';
      sig = (init && init.signal) || (req && req.signal) || null;
    } catch (e) {}

    const abortErr = () => {
      try { if (sig && sig.aborted) return sig.reason !== undefined ? sig.reason : new win.DOMException('The user aborted a request.', 'AbortError'); } catch (e) {}
      return null;
    };
    const early = abortErr();
    if (early) return win.Promise.reject(early);
    const resp = fakeResponse(url, win, opaque, head);
    return F.dnsGuard ? sleepR(jitter()).then(() => { const e2 = abortErr(); if (e2) throw e2; return resp; }) : win.Promise.resolve(resp);
  });

  try {
    const XP = win.XMLHttpRequest.prototype;
    const xhrUrls = new WeakMap();
    const xhrSync = new WeakSet();
    const xhrFake = new WeakMap();
    hookMethod(XP, 'open', (t, thisArg, args) => {
      try { xhrUrls.set(thisArg, getUrlString(args[1])); xhrFake.delete(thisArg); if (args[2] === false) xhrSync.add(thisArg); else xhrSync.delete(thisArg); } catch (e) {}
      return Reflect.apply(t, thisArg, args);
    });
    const fk = (x) => { const f = xhrFake.get(x); return f && f.done ? f : null; };
    hookAccessor(XP, 'readyState', { get: (t, th, a) => (fk(th) ? 4 : Reflect.apply(t, th, a)) });
    hookAccessor(XP, 'status', { get: (t, th, a) => (fk(th) ? 200 : Reflect.apply(t, th, a)) });
    hookAccessor(XP, 'statusText', { get: (t, th, a) => (fk(th) ? 'OK' : Reflect.apply(t, th, a)) });
    hookAccessor(XP, 'responseURL', { get: (t, th, a) => { const f = fk(th); return f ? f.abs : Reflect.apply(t, th, a); } });
    hookAccessor(XP, 'responseText', {
      get: (t, th, a) => {
        const f = fk(th);
        if (!f) return Reflect.apply(t, th, a);
        const rt = th.responseType;
        if (rt && rt !== 'text') throw new win.DOMException("Failed to read the 'responseText' property from 'XMLHttpRequest': The value is only accessible if the object's 'responseType' is '' or 'text' (was '" + rt + "').", 'InvalidStateError');
        return f.text;
      }
    });
    hookAccessor(XP, 'response', {
      get: (t, th, a) => {
        const f = fk(th);
        if (!f) return Reflect.apply(t, th, a);
        if (f.resp !== undefined) return f.resp;
        const rt = th.responseType;
        let r = null;
        if (!rt || rt === 'text') r = f.text;
        else if (rt === 'json') { try { r = JSON.parse(f.text); } catch (e) { r = null; } }
        else if (rt === 'arraybuffer') { try { r = (f.pl.bytes || new win.TextEncoder().encode(f.text)).slice().buffer; } catch (e) { r = new win.ArrayBuffer(0); } }
        else if (rt === 'blob') { try { r = new win.Blob([f.pl.bytes || f.text], { type: f.pl.type }); } catch (e) { r = null; } }
        f.resp = r;
        return r;
      }
    });
    hookMethod(XP, 'getResponseHeader', (t, th, a) => { const f = fk(th); return f ? (String(a[0]).toLowerCase() === 'content-type' ? f.pl.type : null) : Reflect.apply(t, th, a); });
    hookMethod(XP, 'getAllResponseHeaders', (t, th, a) => { const f = fk(th); return f ? 'content-type: ' + f.pl.type + '\r\n' : Reflect.apply(t, th, a); });
    hookMethod(XP, 'send', (t, thisArg, args) => {
      const url = xhrUrls.get(thisArg);
      const rule = url ? baitRule('network', url) : '';
      if (!rule) return Reflect.apply(t, thisArg, args);
      recordBlock('xhr', url, rule);
      const xhr = thisArg;
      const pl = fakePayload(url, win);
      let abs = url; try { abs = new URL(url, location.href).href; } catch (e) {}
      const f = { pl, abs, text: pl.text !== undefined ? pl.text : '', done: false, resp: undefined };
      xhrFake.set(xhr, f);
      const fire = () => {
        f.done = true;

        try { xhr.dispatchEvent(new win.Event('readystatechange')); } catch (e) {}
        try { xhr.dispatchEvent(new win.ProgressEvent('load')); } catch (e) { try { xhr.dispatchEvent(new win.Event('load')); } catch (e2) {} }
        try { xhr.dispatchEvent(new win.Event('loadend')); } catch (e) {}
      };
      if (xhrSync.has(xhr)) fire(); else win.setTimeout(fire, F.dnsGuard ? jitter() : 0);
    });
  } catch (e) {}

  [['HTMLImageElement', 'src', 'img-src'], ['HTMLScriptElement', 'src', 'script-src'],
   ['HTMLIFrameElement', 'src', 'iframe-src'], ['HTMLLinkElement', 'href', 'link-href'],
   ['HTMLSourceElement', 'src', 'source-src'], ['HTMLImageElement', 'srcset', 'img-srcset']].forEach(([ctor, prop, kind]) => {
    if (!win[ctor]) return;
    hookAccessor(win[ctor].prototype, prop, {
      set: (t, thisArg, args) => {
        const rule = baitRule('network', args[0]);
        if (rule) { recordBlock(kind, args[0], rule); markBait(thisArg); fakeLoad(thisArg); return; }
        return Reflect.apply(t, thisArg, args);
      }
    });
  });

  hookMethod(win.Element.prototype, 'setAttribute', (t, thisArg, args) => {
    try {
      const name = String(args[0]).toLowerCase();
      if ((name === 'src' || name === 'href') && F.network) {
        const tag = thisArg && thisArg.tagName;
        if (tag === 'SCRIPT' || tag === 'IMG' || tag === 'IFRAME' || tag === 'LINK') {
          const rule = explain(args[1]);
          if (rule) { recordBlock('attr-' + name, args[1], rule); markBait(thisArg); fakeLoad(thisArg); return; }
        }
      }
    } catch (e) {}
    return Reflect.apply(t, thisArg, args);
  });

  if (win.HTMLAnchorElement) {
    hookAccessor(win.HTMLAnchorElement.prototype, 'ping', {
      set: (t, thisArg, args) => { if (F.enabled && F.dom && !paused) return; return Reflect.apply(t, thisArg, args); }
    });
  }

  try {
    if (win.PerformanceObserver) {
      const OrigPO = win.PerformanceObserver;
      const poProxy = new Proxy(OrigPO, {
        construct(target, args, newTarget) {
          const cb = args[0];
          if (typeof cb !== 'function') return Reflect.construct(target, args, newTarget);
          const wrapped = function (list, observer) {
            const filtered = new Proxy(list, {
              get(l, prop) {
                if (prop === 'getEntries') return () => l.getEntries().filter(e => !baitRule('perf', e.name));
                if (prop === 'getEntriesByType') return (type) => l.getEntriesByType(type).filter(e => !baitRule('perf', e.name));
                if (prop === 'getEntriesByName') return (name, type) => l.getEntriesByName(name, type).filter(e => !baitRule('perf', e.name));
                const v = l[prop];
                return typeof v === 'function' ? v.bind(l) : v;
              }
            });
            return cb.call(this, filtered, observer);
          };
          return Reflect.construct(target, [wrapped, ...args.slice(1)], newTarget);
        }
      });
      registerNative(poProxy, OrigPO);
      Object.defineProperty(win, 'PerformanceObserver', { value: poProxy, writable: true, configurable: true, enumerable: false });
    }
  } catch (e) {}

  if (win.Performance && win.Performance.prototype) {
    const P = win.Performance.prototype;
    const perfFilter = (t, th, a) => {
      const list = Reflect.apply(t, th, a);
      return F.perf && F.enabled && !paused && Array.isArray(list) ? list.filter(e => !baitRule('perf', e.name)) : list;
    };
    hookMethod(P, 'getEntries', perfFilter);
    hookMethod(P, 'getEntriesByType', perfFilter);
    hookMethod(P, 'getEntriesByName', perfFilter);
  }

  const adDetectionCookiePattern = /(^|[;\s_-])(adblock[_-]?detect(ed|ion)?|adb[_-]?(status|detect(ed)?)|ads?[_-]?block(ed|er)?|abp[_-]?(detected|status)|fuckadblock|blockadblock|anti[_-]?adblock)[=_-]/i;

  const storageFlagPattern = /^(?:[a-z0-9]{1,12}[_.:-])?(?:ad[_-]?block(?:er)?|adb|abp|fuckadblock|blockadblock|anti[_-]?adblock)(?:[_.:-](?:detect(?:ed|ion)?|status|enabled|active|user|on|found|state|flag|checked?|result|blocked))?$/i;

  hookAccessor(win.Document.prototype, 'cookie', {
    get: (t, thisArg, args) => {
      const cookies = Reflect.apply(t, thisArg, args);
      if (paused || !F.enabled || !F.cookies || typeof cookies !== 'string' || !cookies) return cookies;
      if (!/ad|abp|block/i.test(cookies)) return cookies;
      return cookies.split(';').map(c => c.trim()).filter(c => !adDetectionCookiePattern.test(c)).join('; ');
    },
    set: (t, thisArg, args) => {
      const value = args[0];
      if (!paused && F.enabled && F.cookies && typeof value === 'string' && adDetectionCookiePattern.test(value)) {
        recordBlock('cookie', value.split('=')[0], 'detection cookie');
        return;
      }
      return Reflect.apply(t, thisArg, args);
    }
  });

  try {
    const CS = win.CookieStore && win.CookieStore.prototype;
    if (CS) {
      const flagName = (n) => !paused && F.enabled && F.cookies && typeof n === 'string' && adDetectionCookiePattern.test(n + '=');
      const nameOf = (a) => (a && typeof a === 'object' ? a.name : a);
      hookMethod(CS, 'set', (t, th, a) => {
        const n = a.length > 1 ? a[0] : nameOf(a[0]);
        if (flagName(n)) { recordBlock('cookie', n, 'detection cookie'); return win.Promise.resolve(); }
        return Reflect.apply(t, th, a);
      });
      hookMethod(CS, 'get', (t, th, a) => (flagName(nameOf(a[0])) ? win.Promise.resolve(null) : Reflect.apply(t, th, a)));
      hookMethod(CS, 'getAll', (t, th, a) => {
        if (flagName(nameOf(a[0]))) return win.Promise.resolve([]);
        const p = Reflect.apply(t, th, a);
        return p && typeof p.then === 'function' ? p.then(list => (Array.isArray(list) && F.cookies && F.enabled && !paused ? list.filter(c => !(c && flagName(c.name))) : list)) : p;
      });
    }
  } catch (e) {}

  if (win.Storage && win.Storage.prototype) {
    const flagKey = (k) => !paused && F.enabled && F.storage && typeof k === 'string' && storageFlagPattern.test(k);
    hookMethod(win.Storage.prototype, 'getItem', (t, thisArg, args) => (flagKey(args[0]) ? null : Reflect.apply(t, thisArg, args)));
    hookMethod(win.Storage.prototype, 'setItem', (t, thisArg, args) => {
      if (flagKey(args[0])) { recordBlock('storage', args[0], 'detection flag'); return undefined; }
      return Reflect.apply(t, thisArg, args);
    });
  }

  const safeDefine = (obj, prop, val) => {
    try {
      if (Object.prototype.hasOwnProperty.call(obj, prop)) return;
      const holder = { get [prop]() { return val; }, set [prop](v) {} };
      const d = Object.getOwnPropertyDescriptor(holder, prop);
      customFunctions.set(d.get, `function get ${prop}() { [native code] }`);
      customFunctions.set(d.set, `function set ${prop}() { [native code] }`);
      Object.defineProperty(obj, prop, { get: d.get, set: d.set, configurable: true, enumerable: false });
    } catch (e) {}
  };

  if (isMain && F.globals) {
    ['canRunAds', 'isAdBlockActive', 'hasAdBlocker', 'adblock', 'adblocker', 'abp', 'AdBlock', 'adblockDetected', 'adblockEnabled',
     'adBlockEnabled', 'adBlockDetected', 'isAdBlockEnabled', 'adBlockerDetected', 'isAdBlocked', 'adBlocked', 'adsBlocked', 'AdBlockEnabled', 'adblockActive']
      .forEach(flag => safeDefine(win, flag, flag === 'canRunAds'));

    try {
      if (!win.googletag) {

        const EMPTY_LIST = new Set(['getSlots', 'getTargetingKeys', 'getTargeting', 'getAttributeKeys']);
        const gptChain = new Proxy(function () {}, {
          get(t, p) {
            if (typeof p === 'symbol') return p === Symbol.toPrimitive ? () => '' : undefined;
            if (p === 'then' || p === 'toJSON') return undefined;
            if (EMPTY_LIST.has(p)) return () => [];
            if (p === 'getSlotElementId' || p === 'getAdUnitPath' || p === 'getName') return () => '';
            return gptChain;
          },
          apply() { return gptChain; },
          construct() { return gptChain; }
        });
        const cmd = [];
        cmd.push = function push() {
          const fns = Array.prototype.slice.call(arguments);
          if (F.network && F.enabled && !paused) {
            fns.forEach(fn => { if (typeof fn === 'function') win.setTimeout(() => { try { fn.call(win.googletag); } catch (e) {} }, 0); });
          } else Array.prototype.push.apply(cmd, fns);
          return cmd.length;
        };
        customFunctions.set(cmd.push, 'function push() { [native code] }');
        const gptBase = { cmd, apiReady: true, pubadsReady: true };
        win.googletag = new Proxy(gptBase, {
          get(t, p) {
            if (p in t) return t[p];
            if (typeof p === 'symbol' || p === 'then' || p === 'toJSON') return undefined;
            return gptChain;
          }
        });
      }
      win.googletag.apiReady = true;
      win.googletag.pubadsReady = true;
      if (!win.adsbygoogle) win.adsbygoogle = [];
      win.adsbygoogle.loaded = true;
      win.adsbygoogle.push = function push() { return arguments.length; };
      customFunctions.set(win.adsbygoogle.push, 'function push() { [native code] }');
    } catch (e) {}

    try {
      if (!win.vhit) {
        const vhitStub = new Proxy(function () {}, {
          get(t, p) {
            if (p === 'detectAdblock' || p === 'detectAdBlock' || p === 'checkAdblock' || p === 'isAdblock') {
              return function () {
                Array.prototype.forEach.call(arguments, a => { if (typeof a === 'function') win.setTimeout(() => { try { a(false); } catch (e) {} }, 0); });
                return Promise.resolve(false);
              };
            }
            if (p === 'then' || p === 'toJSON') return undefined;
            if (p === Symbol.toPrimitive) return () => '';
            return vhitStub;
          },
          apply() { return vhitStub; },
          construct() { return vhitStub; }
        });
        safeDefine(win, 'vhit', vhitStub);
      }
    } catch (e) {}

    const fakeAdBlockerLib = {
      onDetected() { return this; },
      onNotDetected(fn) { if (typeof fn === 'function') { try { fn(); } catch (e) {} } return this; },
      setOption() { return this; },
      check() { return this; },
      clearEvent() { return this; },
      emitEvent() { return this; },
      destroy() { return this; }
    };
    ['fuckAdBlock', 'FuckAdBlock', 'blockAdBlock', 'BlockAdBlock', 'AdblockDetector', 'AdBlockDetector', 'uBlockDetector'].forEach(name => {
      try { if (!win[name]) win[name] = fakeAdBlockerLib; } catch (e) {}
    });
  }

  const adblockConsolePattern = /fuckadblock|blockadblock|adblocker detected|adblock detected|please disable.*adblock/i;
  hookMethod(win.console, 'warn', (t, thisArg, args) => {
    try {
      if (F.console && F.enabled) {
        const msg = args.join(' ');
        if (isBait(msg) || adblockConsolePattern.test(msg)) return;
      }
    } catch (e) {}
    return Reflect.apply(t, thisArg, args);
  });
  hookMethod(win.console, 'error', (t, thisArg, args) => {
    try { if (F.console && F.enabled && adblockConsolePattern.test(args.join(' '))) return; } catch (e) {}
    return Reflect.apply(t, thisArg, args);
  });

  win.addEventListener('error', function (event) {
    const target = event.target;
    if (!target || !['SCRIPT', 'IMG', 'IFRAME', 'LINK'].includes(target.tagName)) return;
    const src = target.src || target.href || '';
    if (baitRule('network', src)) {
      event.preventDefault(); event.stopImmediatePropagation();

      if (F.dnsGuard) { markBait(target); fakeLoad(target); }
    }
  }, true);

  if (win.HTMLImageElement) {
    hookAccessor(win.HTMLImageElement.prototype, 'complete', {
      get: (t, thisArg, args) => {
        const v = Reflect.apply(t, thisArg, args);
        return !v && baitNodes.has(thisArg) && F.enabled && F.dnsGuard && !paused ? true : v;
      }
    });
    hookMethod(win.HTMLImageElement.prototype, 'decode', (t, thisArg, args) =>
      (baitNodes.has(thisArg) && F.enabled && F.dnsGuard && !paused ? Promise.resolve() : Reflect.apply(t, thisArg, args)));
  }

  function fakeSocket(Orig, url) {
    const f = new win.EventTarget();
    try { Object.setPrototypeOf(f, Orig.prototype); } catch (e) {}
    const def = (k, v) => { try { Object.defineProperty(f, k, { value: v, writable: true, configurable: true }); } catch (e) {} };
    def('url', String(url)); def('readyState', 0); def('bufferedAmount', 0); def('protocol', '');
    def('extensions', ''); def('binaryType', 'blob'); def('withCredentials', false);
    def('send', () => {});
    def('close', () => { def('readyState', 2); win.setTimeout(() => { def('readyState', 3); try { f.dispatchEvent(new win.Event('close')); } catch (e) {} }, 0); });
    ['onopen', 'onmessage', 'onerror', 'onclose'].forEach(n => {
      let cur = null;
      try {
        Object.defineProperty(f, n, {
          configurable: true,
          get: () => cur,
          set: (fn) => {
            if (cur) f.removeEventListener(n.slice(2), cur);
            cur = typeof fn === 'function' ? fn : null;
            if (cur) f.addEventListener(n.slice(2), cur);
          }
        });
      } catch (e) {}
    });
    win.setTimeout(() => { def('readyState', 1); try { f.dispatchEvent(new win.Event('open')); } catch (e) {} }, jitter());
    return f;
  }
  ['WebSocket', 'EventSource'].forEach(name => {
    try {
      const Orig = win[name];
      if (typeof Orig !== 'function') return;
      const proxy = new Proxy(Orig, {
        construct(target, args, newTarget) {
          const rule = F.network ? baitRule('dnsGuard', args[0]) : '';
          if (rule) { recordBlock(name.toLowerCase(), args[0], rule); return fakeSocket(Orig, args[0]); }
          return Reflect.construct(target, args, newTarget);
        }
      });
      registerNative(proxy, Orig);
      Object.defineProperty(win, name, { value: proxy, writable: true, configurable: true, enumerable: false });
    } catch (e) {}
  });

  const wrapObserver = (name, fix) => {
    try {
      const Orig = win[name];
      if (typeof Orig !== 'function') return;
      const proxy = new Proxy(Orig, {
        construct(target, args, newTarget) {
          const cb = args[0];
          if (typeof cb !== 'function') return Reflect.construct(target, args, newTarget);
          const wrapped = function (entries, observer) {
            let out = entries;
            try { out = Array.prototype.map.call(entries, e => (e && e.target && knownBait(e.target) ? fix(e) : e)); } catch (e) {}
            return cb.call(this, out, observer);
          };
          return Reflect.construct(target, [wrapped, ...args.slice(1)], newTarget);
        }
      });
      registerNative(proxy, Orig);
      Object.defineProperty(win, name, { value: proxy, writable: true, configurable: true, enumerable: false });
    } catch (e) {}
  };
  const fakeEntry = (e, over) => new Proxy(e, {
    get(t, p) { if (typeof p === 'string' && Object.prototype.hasOwnProperty.call(over, p)) return over[p]; const v = t[p]; return typeof v === 'function' ? v.bind(t) : v; }
  });
  wrapObserver('IntersectionObserver', (e) => (e.isIntersecting ? e
    : fakeEntry(e, { isIntersecting: true, intersectionRatio: 1, boundingClientRect: makeRect(e.target, e.boundingClientRect), intersectionRect: makeRect(e.target, e.boundingClientRect) })));
  wrapObserver('ResizeObserver', (e) => {
    if (!(e.contentRect && e.contentRect.height === 0)) return e;
    const s = fakeSize(e.target);
    return fakeEntry(e, { contentRect: makeRect(e.target, null), borderBoxSize: [{ inlineSize: s.w, blockSize: s.h }], contentBoxSize: [{ inlineSize: s.w, blockSize: s.h }] });
  });

  if (isMain && win.Element && win.Element.prototype && typeof win.Element.prototype.attachShadow === 'function') {
    hookMethod(win.Element.prototype, 'attachShadow', (t, th, a) => {
      const root = Reflect.apply(t, th, a);
      try { if (F.enabled && F.shadow && F.overlays && !isHweUi(th)) trackShadow(root); } catch (e) {}
      return root;
    });
  }

  hookMethod(win, 'open', (t, th, a) => {
    const w = Reflect.apply(t, th, a);
    try { if (w && typeof w === 'object') ensureRealm(w); } catch (e) {}
    return w;
  });

  if (win.HTMLIFrameElement && win.HTMLIFrameElement.prototype) {
    hookAccessor(win.HTMLIFrameElement.prototype, 'contentWindow', {
      get: (t, th, a) => { const w = Reflect.apply(t, th, a); if (w) ensureRealm(w); return w; }
    });
    hookAccessor(win.HTMLIFrameElement.prototype, 'contentDocument', {
      get: (t, th, a) => { const d = Reflect.apply(t, th, a); if (d) { try { ensureRealm(d.defaultView); } catch (e) {} } return d; }
    });
  }

  }

  const realmSeen = new WeakSet();
  function ensureRealm(w) {
    try {
      if (!F.frames || !F.enabled || paused || !w) return;
      const key = w.Function.prototype;
      if (realmSeen.has(key)) return;
      realmSeen.add(key);
      installRealm(w, w.document, false);
    } catch (e) {}
  }
  const globalsAtLoad = !!F.globals;
  const stackAtLoad = !!F.stackClean;
  try { realmSeen.add(win.Function.prototype); } catch (e) {}
  installRealm(win, doc, true);

  let aswiftN = 0;
  function fillSlot(el, now) {
    if (!F.fakeAds || !F.dom || selfActive || !el || el.nodeType !== 1 || filledEls.has(el) || el.firstChild) return;
    if (!/^(?:DIV|INS|SPAN|A|P)$/.test(String(el.tagName).toUpperCase())) return;
    filledEls.add(el);
    const doFill = () => {
      try {
        if (el.firstChild || !F.enabled || !F.fakeAds || paused) return;
        const tag = String(el.tagName).toUpperCase();
        if (!/^(?:DIV|INS|SPAN|A|P)$/.test(tag) || isVideoElement(el) || isInsideVideo(el)) return;
        const d = el.ownerDocument || doc;
        let style = '';
        try { style = el.getAttribute('style') || ''; } catch (e) {}

        const parked = OFFSCREEN.test(style) || bornAt.has(el) || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(style);
        const sz = fakeSize(el);
        const n = aswiftN++;
        const hostEl = d.createElement('div');
        hostEl.id = 'aswift_' + n + '_host';
        hostEl.setAttribute('style', parked
          ? 'border:none;height:' + sz.h + 'px;width:' + sz.w + 'px;margin:0;padding:0;position:relative;visibility:visible;background-color:transparent;display:inline-block;'
          : 'border:none;height:0;width:0;margin:0;padding:0;position:absolute;visibility:hidden;overflow:hidden;');
        const fr = d.createElement('iframe');
        fr.id = 'aswift_' + n; fr.name = 'aswift_' + n;
        fr.setAttribute('style', 'left:0;position:absolute;top:0;border:0;width:' + sz.w + 'px;height:' + sz.h + 'px;');
        [['width', sz.w], ['height', sz.h], ['frameborder', 0], ['marginwidth', 0], ['marginheight', 0], ['vspace', 0], ['hspace', 0],
         ['allowtransparency', 'true'], ['scrolling', 'no'], ['title', 'Advertisement'], ['aria-label', 'Advertisement'], ['tabindex', 0],
         ['data-google-container-id', 'a!' + (n + 1)], ['data-load-complete', 'true']].forEach(([k, v]) => fr.setAttribute(k, String(v)));
        sizeMemo.set(hostEl, sz); sizeMemo.set(fr, sz);
        hostEl.appendChild(fr);
        el.appendChild(hostEl);
        el.setAttribute('data-ad-status', 'filled');
        el.setAttribute('data-adsbygoogle-status', 'done');
        recordBlock('fake-ad', elKey(el) || tag.toLowerCase(), 'filled slot');
      } catch (e) {}
    };
    if (now) doFill(); else win.setTimeout(doFill, 30);
  }

  const wallTerm = new RegExp([
    '\\bad[\\s-]?block', '\\bads?[\\s-]?block(?:er|ing)\\b', '\\bdisable (?:your )?ads?\\b', '\\bturn off (?:your )?ads?\\b',
    'bloqueador(?:es)? de (?:anuncios|publicidad|an[uú]ncios)', 'bloqueur de pub', 'werbeblocker', 'blocco (?:della |delle )?pubblicit',
    'блокировщик\\S* рекл', 'блокиров\\S* рекл', 'reklam engelleyici', 'pemblokir iklan', 'blokad[ayę]? reklam', 'reclameblokkering',
    'annonsblockerare', '广告(?:拦截|屏蔽|过滤)', '廣告(?:攔截|封鎖)', '広告ブロック', '광고 ?차단', 'مانع (?:ال)?إعلانات', 'chặn quảng cáo',
    'bloqueador de an[uú]ncios', 'bloqueio de an[uú]ncios', 'adblocker', 'reklamblokkerare', 'reklamblokker', 'mainosten esto', 'บล็อกโฆษณา', 'pemblokiran iklan', 'блокувальник\\S* реклам', 'blokov\\S* reklam', 'مسدود ?کننده تبلیغات', 'विज्ञापन अवरोधक', 'חוסם פרסומות', 'αποκλεισμ\\S* διαφημ',
    '\\bads?[\\s-]?(?:are|is) (?:being )?blocked', 'support (?:us|our site|this site) by (?:disabling|whitelisting|allowing)', 'whitelist (?:us|this (?:site|website))'
  ].join('|'), 'i');
  const wallCta = /(disable|turn off|whitelist|allowlist|allow|pause|detected|support us|supporting|continue|unblock|remove|desactiv|deshabilit|permit|continuar|désactiv|autoris|continuer|deaktiv|erlauben|fortfahren|отключ|разреш|продолж|devre dışı|nonaktif|wyłącz|uitschakel|关闭|禁用|允许|無効|許可|해제|허용)/i;

  const WALL_CLASSES = ['adblock', 'adblock-on', 'adblock-active', 'adblock-detected', 'adblock-enabled', 'adb-enabled', 'adb-detected',
    'has-adblock', 'ab-detected', 'anti-adblock', 'adblock-modal-open', 'adblock-overlay-open', 'adblock-blocked', 'adblocker-detected', 'ad-blocker-detected', 'adb-active', 'abp-detected'];

  const COSMETIC = ['.fc-ab-root', '#adblock-notice', '.adblock-notice', '#adblock-overlay', '.adblock-overlay', '#adblock-modal', '.adblock-modal',
    '#adblock-wall', '.adblock-wall', '#anti-adblock', '.anti-adblock', '#adblock-warning', '.adblock-warning', '#adb-overlay', '.adb-overlay',
    '#adblock-popup', '.adblock-popup', '#adblocker-modal', '.adblocker-modal', '#anti-adblock-overlay', '.anti-adblock-overlay', '.adblock-detected-modal'];
  const COSMETIC_SEL = COSMETIC.join(',');

  const cssEsc = (s) => (win.CSS && win.CSS.escape ? win.CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&'));
  const selectorFor = (el) => {
    try {
      if (el.id && !/\d{4,}/.test(el.id)) return '#' + cssEsc(el.id);
      const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(c => c && c.length < 40 && !/\d{3,}/.test(c));
      if (cls.length) return el.tagName.toLowerCase() + '.' + cls.slice(0, 2).map(cssEsc).join('.');
    } catch (e) {}
    return '';
  };

  const LEARN_KEY = 'uad_learned_walls';
  const readLearned = () => { const o = store.get(LEARN_KEY, {}); return o && typeof o === 'object' ? o : {}; };
  const validSel = (q) => { try { doc.createDocumentFragment().querySelector(q); return true; } catch (e) { return false; } };
  let learnedWalls = [];
  let learnedSel = '';
  const learnedActive = () => learnedWalls.filter(x => x && x.n >= 2 && validSel(x.s)).map(x => x.s);
  const refreshLearnedSel = () => { learnedSel = F.learnWalls ? learnedActive().join(',') : ''; };
  try {
    const l0 = readLearned()[siteKey];
    if (Array.isArray(l0)) learnedWalls = l0.filter(x => x && typeof x.s === 'string' && x.n > 0).slice(0, 12);
  } catch (e) {}
  const learnedThisPage = new Set();
  function learnWall(sel) {
    if (!F.learnWalls || !F.enabled || selfActive || !sel || learnedThisPage.has(sel)) return;

    if (!(sel.charAt(0) === '#' || /^[a-z0-9-]+\.[^.]+\.[^.]+/i.test(sel))) return;
    learnedThisPage.add(sel);
    try {
      const all = readLearned();
      const list = Array.isArray(all[siteKey]) ? all[siteKey] : [];
      let e = list.find(x => x && x.s === sel);
      if (!e) { e = { s: sel, n: 0 }; list.push(e); }
      e.n++; e.t = Date.now();
      list.sort((a, b) => (b.t || 0) - (a.t || 0));
      all[siteKey] = list.slice(0, 12);
      const hosts = Object.keys(all);
      if (hosts.length > 150) hosts.sort((a, b) => ((all[a][0] || {}).t || 0) - ((all[b][0] || {}).t || 0)).slice(0, hosts.length - 120).forEach(k => { if (k !== siteKey) delete all[k]; });
      store.set(LEARN_KEY, all);
      learnedWalls = all[siteKey].slice();
      refreshLearnedSel(); syncCosmetic(true);
    } catch (e) {}
  }
  function forgetWall(sel) {
    try {
      const all = readLearned();
      let list = Array.isArray(all[siteKey]) ? all[siteKey] : [];
      list = sel ? list.filter(x => x && x.s !== sel) : [];
      if (list.length) all[siteKey] = list; else delete all[siteKey];
      store.set(LEARN_KEY, all);
      learnedWalls = list.slice();
      refreshLearnedSel(); syncCosmetic(true);
    } catch (e) {}
  }
  refreshLearnedSel();

  function syncCosmetic(force) {
    const want = F.enabled && F.cosmetic && F.overlays && !paused;
    let css = `body :is(${COSMETIC_SEL}){display:none !important}`;
    if (F.learnWalls) learnedActive().forEach(q => { css += `body ${q}{display:none !important}`; });
    try {
      if (want) {
        if (cosSheet || cosStyleEl) {
          if (force) { try { if (cosSheet) cosSheet.replaceSync(css); else cosStyleEl.textContent = css; } catch (e) {} }
          return;
        }
        try {
          if (win.CSSStyleSheet && 'adoptedStyleSheets' in doc) {
            const sh = new win.CSSStyleSheet();
            sh.replaceSync(css);
            doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sh];
            cosSheet = sh;
            return;
          }
        } catch (e) { cosSheet = null; }
        const root = doc.head || doc.documentElement;
        if (!root) return;
        const st = doc.createElement('style');
        st.textContent = css;
        root.appendChild(st);
        cosStyleEl = st;
      } else {
        if (cosSheet) {
          const sh = cosSheet; cosSheet = null;
          doc.adoptedStyleSheets = Array.from(doc.adoptedStyleSheets).filter(s => s !== sh);
        }
        if (cosStyleEl) { cosStyleEl.remove(); cosStyleEl = null; }
      }
    } catch (e) {}
  }

  function unlockScroll() {
    [doc.documentElement, doc.body].forEach(el => {
      if (!el) return;
      try {
        const cs = win.getComputedStyle(el);
        if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') el.style.setProperty('overflow', 'auto', 'important');
        if (cs.touchAction === 'none') el.style.setProperty('touch-action', 'auto', 'important');
        if (cs.position === 'fixed' && el === doc.body) el.style.setProperty('position', 'static', 'important');
        el.classList.remove('no-scroll', 'noscroll', 'modal-open', 'overflow-hidden', 'overflow-y-hidden', 'is-locked', 'scroll-lock', 'sp-message-open', 'tp-modal-open', 'fc-ab-open');
        WALL_CLASSES.forEach(c => el.classList.remove(c));
      } catch (e) {}
    });
  }

  function unblurPage() {
    if (!F.unblur) return;
    const els = [doc.documentElement, doc.body];
    try { if (doc.body) Array.from(doc.body.children).slice(0, 80).forEach(c => els.push(c)); } catch (e) {}
    els.forEach(el => {
      if (!el) return;
      try {
        const cs = win.getComputedStyle(el);
        if (cs.filter && /blur\(/.test(cs.filter)) el.style.setProperty('filter', 'none', 'important');
        if (cs.pointerEvents === 'none' && (el === doc.body || el === doc.documentElement)) el.style.setProperty('pointer-events', 'auto', 'important');

        if (el !== doc.body && el !== doc.documentElement) {
          if (el.hasAttribute('inert')) el.removeAttribute('inert');
          if (Date.now() < lockGuardUntil && el.getAttribute('aria-hidden') === 'true' && !/^(?:script|style|link|template|noscript)$/i.test(el.tagName)) el.removeAttribute('aria-hidden');
        }
      } catch (e) {}
    });
  }

  function stripWallClasses(el) {
    if (!F.overlays || !F.enabled || paused || !el || !el.classList) return;
    try {
      WALL_CLASSES.forEach(c => {
        if (el.classList.contains(c)) { el.classList.remove(c); recordBlock('wall-class', c, 'class'); }
      });
    } catch (e) {}
  }

  function attachClassWatch(el) {
    if (!el || classWatched.has(el)) return;
    classWatched.add(el);
    try {
      stripWallClasses(el);
      const mo = new win.MutationObserver(() => {
        stripWallClasses(el);

        if (Date.now() < lockGuardUntil && F.enabled && F.overlays && !paused) { unlockScroll(); try { mo.takeRecords(); } catch (e) {} }
      });
      mo.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
    } catch (e) {}
  }

  const parentOf = (el) => {
    const p = el.parentElement;
    if (p) return p;
    try { const r = el.getRootNode && el.getRootNode(); return r && r.host ? r.host : null; } catch (e) { return null; }
  };
  function removeWallFrom(textNode) {
    if (isHweUi(textNode.parentElement)) return false;
    let el = textNode.parentElement, best = null, depth = 0, bestArea = 0;
    const vw = win.innerWidth || 1, vh = win.innerHeight || 1;
    while (el && el !== doc.body && el !== doc.documentElement && depth < 10) {
      let cs;
      try { cs = win.getComputedStyle(el); } catch (e) { break; }
      const pos = cs.position;
      if (pos === 'fixed' || pos === 'sticky' || (pos === 'absolute' && (parseInt(cs.zIndex, 10) || 0) >= 10)) {
        let r; try { r = el.getBoundingClientRect(); } catch (e) { r = null; }
        if (r && (r.width * r.height) >= vw * vh * 0.08) { best = el; bestArea = r.width * r.height; }
      }
      el = parentOf(el); depth++;
    }
    if (!best || restoredNodes.has(best) || isHweUi(best)) return false;
    if (best.querySelector('video,audio') || isVideoElement(best)) return false;

    const btag = String(best.tagName).toLowerCase();
    if (/^(?:header|nav|footer|main|article|aside)$/.test(btag) && bestArea < vw * vh * 0.5) return false;
    try { if (best.querySelectorAll('p').length > 8) return false; } catch (e) {}

    if (best.querySelector('input[type="password"],iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="turnstile"],.g-recaptcha,.h-captcha,.cf-turnstile')) return false;
    const txt = best.textContent || '';
    if (txt.length > 4000) return false;

    if (!wallCta.test(txt) && bestArea < vw * vh * 0.3) return false;
    const label = (best.id || (typeof best.className === 'string' ? best.className : '') || best.tagName).toString().slice(0, 80);
    const rec = { t: Date.now(), node: best, parent: best.parentNode, next: best.nextSibling, sel: selectorFor(best), label };
    recordBlock('overlay', label, 'wall text');
    try { best.remove(); } catch (e) { return false; }
    removedWalls.push(rec); if (removedWalls.length > 5) removedWalls.shift();
    try { learnWall(rec.sel); } catch (e) {}
    lockGuardUntil = Date.now() + 8000;
    unlockScroll();
    unblurPage();
    return true;
  }

  function restoreLastWall() {
    const rec = removedWalls.pop();
    if (!rec || !rec.parent) return false;
    try {
      restoredNodes.add(rec.node);
      lockGuardUntil = 0;
      if (rec.sel) forgetWall(rec.sel);
      rec.parent.insertBefore(rec.node, rec.next && rec.next.parentNode === rec.parent ? rec.next : null);
      return true;
    } catch (e) { return false; }
  }

  function scanWalls(root) {
    if (!F.overlays || !F.enabled || paused || !root || !doc.createTreeWalker) return;
    try {
      const tw = doc.createTreeWalker(root, 4  );
      let n, seen = 0, removed = 0;
      while ((n = tw.nextNode()) && seen++ < 6000) {
        const v = n.nodeValue;
        if (v && v.length > 8 && v.length < 500 && wallTerm.test(v)) {
          if (removeWallFrom(n) && ++removed >= 3) break;
        }
      }
    } catch (e) {}
  }

  const shadowSeen = new WeakSet();
  const shadowRoots = [];
  function trackShadow(root) {
    if (!root || shadowSeen.has(root) || shadowRoots.length >= 300) return;
    if (isHweUi(root.host)) { shadowSeen.add(root); return; }
    shadowSeen.add(root); shadowRoots.push(root);
    try {
      const mo = new win.MutationObserver((muts) => {
        if (paused || !F.enabled || !F.shadow) return;
        for (const m of muts) for (const n of m.addedNodes) { if (n.nodeType === 1) { try { processNode(n); } catch (e) {} } }
      });
      mo.observe(root, { childList: true, subtree: true });
    } catch (e) {}
  }
  function scanShadow() {
    try {

      if (doc.body) {
        const all = doc.body.querySelectorAll('*'), lim = Math.min(all.length, 4000);
        for (let i = 0; i < lim; i++) { const sr = all[i].shadowRoot; if (sr && !shadowSeen.has(sr)) trackShadow(sr); }
      }
      for (let i = shadowRoots.length - 1; i >= 0; i--) {
        const r = shadowRoots[i];
        if (!r.host || !r.host.isConnected) { shadowRoots.splice(i, 1); continue; }
        let txt = ''; try { txt = r.textContent || ''; } catch (e) {}
        if (txt.length >= 12 && txt.length <= 60000 && wallTerm.test(txt)) scanWalls(r);
      }
    } catch (e) {}
  }

  function rescan() {
    if (!F.enabled || paused) return;
    stripWallClasses(doc.documentElement); stripWallClasses(doc.body);
    syncCosmetic();
    if (doc.body) scanWalls(doc.body);
    if (F.shadow) scanShadow();
  }

  function checkCosmeticHit(node) {
    try {
      const sel = learnedSel && F.learnWalls ? COSMETIC_SEL + ',' + learnedSel : COSMETIC_SEL;
      const hit = node.matches && node.matches(sel) ? node : (node.querySelector ? node.querySelector(sel) : null);
      if (hit && !cosmeticSeen.has(hit)) {
        cosmeticSeen.add(hit);
        recordBlock('wall-css', selectorFor(hit) || hit.tagName, 'known wall');
        lockGuardUntil = Date.now() + 8000;
        unlockScroll(); unblurPage();
      }
    } catch (e) {}
  }

  let navTimer = 0;
  const scheduleRescan = () => {
    if (navTimer) return;
    navTimer = win.setTimeout(() => { navTimer = 0; rescan(); }, 500);
  };
  try {
    if (win.History && win.History.prototype) {
      ['pushState', 'replaceState'].forEach(m => hookMethod(win.History.prototype, m, (t, th, a) => {
        const r = Reflect.apply(t, th, a);
        try { scheduleRescan(); } catch (e) {}
        return r;
      }));
    }
    win.addEventListener('popstate', scheduleRescan);

    try { if (win.navigation && typeof win.navigation.addEventListener === 'function') win.navigation.addEventListener('navigatesuccess', scheduleRescan); } catch (e) {}
    try { doc.addEventListener('visibilitychange', () => { if (!doc.hidden) scheduleRescan(); }, { passive: true }); } catch (e) {}
  } catch (e) {}

  function stripPingAttr(root) {
    try {
      if (root.hasAttribute && root.hasAttribute('ping')) root.removeAttribute('ping');
      if (root.querySelectorAll) root.querySelectorAll('a[ping],area[ping]').forEach(a => a.removeAttribute('ping'));
    } catch (e) {}
  }

  const pingGuard = (e) => {
    if (paused || !F.enabled || !F.dom) return;
    try {
      const t = e.target;
      const a = t && t.closest ? t.closest('a[ping],area[ping]') : null;
      if (a) a.removeAttribute('ping');
    } catch (x) {}
  };

  const detectorLibPattern = /fuckAdBlock|blockAdBlock|adblockDetector|AdBlockDetector/i;

  function blockBaitNode(node, kind, src, rule) {
    if (baitNodes.has(node)) return;
    markBait(node);
    recordBlock(kind, src, rule);
    try { node.parentNode && node.parentNode.removeChild(node); } catch (e) {}
    fakeLoad(node);
  }

  function inspectNode(node) {
    const tag = node.tagName;
    if (tag === 'SCRIPT') {
      if (node.src) {
        if (challengeUrlPattern.test(node.src)) { pause('widget'); return; }
        const rule = baitRule('network', node.src);
        if (rule) blockBaitNode(node, 'script', node.src, rule);
        return;
      }
      const text = node.textContent;
      if (!text) return;
      const head = text.length > 20000 ? text.slice(0, 20000) : text;
      if (challengeInlinePattern.test(head)) { pause(/_cf_chl_opt/.test(head) ? 'page' : 'widget'); return; }
      if (paused || !F.enabled || !F.dom || text.length > 200000) return;
      if (detectorLibPattern.test(text) && !/video|player|media|hls|dash|stream/i.test(text)) {
        recordBlock('inline-script', node.id || '(inline)', 'detector lib');
        node.parentNode && node.parentNode.removeChild(node);
      }
    } else if (tag === 'IFRAME') {
      const src = node.src;
      if (!src) return;
      if (challengeUrlPattern.test(src)) { pause('widget'); return; }
      const rule = baitRule('network', src);
      if (rule) blockBaitNode(node, 'iframe', src, rule);
    }
  }

  const wallQueue = new Set();
  let wallTimer = 0;
  const idle = (fn) => {
    try { if (typeof win.requestIdleCallback === 'function') return win.requestIdleCallback(fn, { timeout: 1000 }); } catch (e) {}
    return win.setTimeout(fn, 0);
  };
  function queueWallScan(node) {
    if (!F.overlays || wallQueue.size > 200) return;
    wallQueue.add(node);
    if (wallTimer) return;
    wallTimer = win.setTimeout(() => idle(() => {
      wallTimer = 0;
      const items = Array.from(wallQueue); wallQueue.clear();
      items.forEach(n => {
        if (!n.isConnected) return;

        let txt = '';
        try { txt = n.textContent || ''; } catch (e) { return; }
        if (txt.length < 12) return;
        if (txt.length <= 60000 && !wallTerm.test(txt)) return;
        scanWalls(n);
      });
    }), 150);
  }

  function processNode(node) {
    if (node.nodeType !== 1) return;
    if (node.id && HWE_UI_ID.test(node.id)) return;
    const tag = node.tagName;
    if (tag === 'BODY') attachClassWatch(node);
    inspectNode(node);
    if (F.fakeAds && F.dom && F.enabled && !paused && !selfActive && (tag === 'DIV' || tag === 'INS') && !node.firstChild && isBaitEl(node)) fillSlot(node, true);
    if (tag !== 'SCRIPT' && tag !== 'IFRAME' && node.childElementCount && node.getElementsByTagName) {
      try {
        const ss = node.getElementsByTagName('script'); for (let i = 0; i < ss.length; i++) inspectNode(ss[i]);
        const fs = node.getElementsByTagName('iframe'); for (let i = 0; i < fs.length; i++) inspectNode(fs[i]);
      } catch (e) {}
    }
    if (F.enabled && F.overlays && F.cosmetic && !paused) checkCosmeticHit(node);
    if (tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'LINK' && (node.childElementCount || 0) < 400) queueWallScan(node);
  }

  try {
    doc.addEventListener('beforescriptexecute', (e) => {
      const s = e.target;
      if (!s || !s.src || paused || !F.enabled || !F.network) return;
      const rule = explain(s.src);
      if (rule) { e.preventDefault(); blockBaitNode(s, 'script', s.src, rule); }
    }, true);
  } catch (e) {}

  function startObserver() {
    try {
      stripPingAttr(doc.documentElement);
      ['pointerdown', 'mousedown', 'touchstart', 'click', 'auxclick', 'keydown'].forEach(ev => {
        try { doc.addEventListener(ev, pingGuard, { capture: true, passive: true }); } catch (e) {}
      });
      attachClassWatch(doc.documentElement);
      if (doc.body) attachClassWatch(doc.body);
      syncCosmetic();
      doc.querySelectorAll('script,iframe').forEach(inspectNode);
      const observer = new win.MutationObserver((mutations) => {
        for (const m of mutations) for (const node of m.addedNodes) processNode(node);
      });
      observer.observe(doc.documentElement, { childList: true, subtree: true });
    } catch (e) {}
    const initialWallPass = () => rescan();
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', initialWallPass, { once: true });
    else initialWallPass();
    [1500, 4000, 9000, 15000, 30000].forEach(ms => win.setTimeout(initialWallPass, ms));
  }

  if (doc.documentElement) {
    startObserver();
  } else {
    try {
      const boot = new win.MutationObserver(() => {
        if (doc.documentElement) { boot.disconnect(); startObserver(); }
      });
      boot.observe(doc, { childList: true });
    } catch (e) {}
  }

  async function selfTest() {
    const results = [];
    const add = (name, status, note) => results.push({ name, status, note: note || '' });
    if (!F.enabled) return { skipped: 'Defuser is switched off', results };
    if (paused) return { skipped: 'Paused: a CAPTCHA / challenge is active on this page', results };
    const holder = doc.body || doc.documentElement;
    if (!holder) return { skipped: 'Page is not ready yet', results };
    const BAIT_URL = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
    const els = [];
    selfActive = true; selfHits = 0;
    try {

      if (!F.dom) add('Layout probes', 'skip', 'feature is off');
      else {
        const el = doc.createElement('div');
        el.className = 'adsbygoogle adsbox pub_300x250';
        el.style.cssText = 'position:absolute;left:-9999px;top:0;display:none';
        holder.appendChild(el); els.push(el);
        const cs = win.getComputedStyle(el);
        const ok = el.offsetHeight > 0 && el.getBoundingClientRect().height > 0 && cs.display !== 'none';
        add('Layout probes (offsetHeight, rect, style)', ok ? 'pass' : 'fail');
      }

      if (!F.dom || !F.learn || F.sensitivity === 'lenient') add('Adaptive probe learning', 'skip', 'feature is off');
      else {
        const el = doc.createElement('div');
        el.style.cssText = 'position:absolute;left:-12345px;top:-12345px;display:none';
        holder.appendChild(el); els.push(el);
        add('Adaptive probe learning', el.offsetHeight > 0 ? 'pass' : 'fail');
      }

      if (!F.network) { add('fetch bait', 'skip', 'feature is off'); add('XHR bait', 'skip', 'feature is off'); add('sendBeacon bait', 'skip', 'feature is off'); }
      else {
        const before = selfHits;
        try {
          const r = await win.fetch(BAIT_URL, { mode: 'no-cors' });
          add('fetch bait (opaque no-cors)', r && (r.status === 200 || r.type === 'opaque') && selfHits > before ? 'pass' : 'fail');
        } catch (e) { add('fetch bait', 'fail', 'request rejected'); }

        try {
          const loads = await new Promise((resolve) => {
            let n = 0;
            const x = new win.XMLHttpRequest();
            x.open('GET', BAIT_URL);
            x.onload = () => { n++; };
            x.send();
            win.setTimeout(() => resolve({ n, status: x.status }), 250);
          });
          add('XHR bait', loads.n === 1 && loads.status === 200 ? 'pass' : 'fail', loads.n !== 1 ? `onload fired ${loads.n}×` : '');
        } catch (e) { add('XHR bait', 'fail'); }

        try { add('sendBeacon bait', win.navigator.sendBeacon('https://ad.doubleclick.net/ping', '') === true && selfHits > before ? 'pass' : 'fail'); }
        catch (e) { add('sendBeacon bait', 'fail'); }
      }

      if (!F.network || !F.dnsGuard || !F.fakeLoad) add('Blocked image looks loaded (DNS guard)', 'skip', 'feature is off');
      else {
        try {
          const img = new win.Image(); let loaded = 0, errored = 0;
          img.addEventListener('load', () => loaded++); img.addEventListener('error', () => errored++);
          img.src = 'https://ad.doubleclick.net/pixel.gif';
          await sleep(250);
          add('Blocked image looks loaded (DNS guard)', loaded >= 1 && !errored && img.naturalWidth > 0 && img.complete ? 'pass' : 'fail');
        } catch (e) { add('Blocked image looks loaded (DNS guard)', 'fail'); }
      }

      if (!F.cookies) add('Detection cookie', 'skip', 'feature is off');
      else {
        try {
          doc.cookie = 'adblock_detected=1; path=/';
          const ok = !/adblock_detected/i.test(doc.cookie);
          if (!ok) doc.cookie = 'adblock_detected=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
          add('Detection cookie', ok ? 'pass' : 'fail');
        } catch (e) { add('Detection cookie', 'skip', 'cookies unavailable'); }
      }

      if (!F.storage) add('Storage flag', 'skip', 'feature is off');
      else {
        try {
          win.localStorage.setItem('adblock_detected', '1');
          const ok = win.localStorage.getItem('adblock_detected') === null;
          win.localStorage.removeItem('adblock_detected');
          add('Storage flag', ok ? 'pass' : 'fail');
        } catch (e) { add('Storage flag', 'skip', 'storage unavailable'); }
      }

      if (!F.globals) add('Fake globals', 'skip', 'feature is off');
      else add('Fake globals', win.canRunAds === true ? 'pass' : 'skip', win.canRunAds === true ? '' : 'installs on next page load');

      if (!F.cookies) add('Cookie Store API', 'skip', 'feature is off');
      else if (!win.cookieStore) add('Cookie Store API', 'skip', 'not supported on this page');
      else {
        try {
          await win.cookieStore.set('adblock_detected', '1');
          const c = await win.cookieStore.get('adblock_detected');
          add('Cookie Store API', c === null ? 'pass' : 'fail');
          if (c !== null) { try { await win.cookieStore.delete('adblock_detected'); } catch (e) {} }
        } catch (e) { add('Cookie Store API', 'skip', 'cookie store unavailable'); }
      }

      if (!F.overlays || !F.shadow) add('Shadow-DOM wall remover', 'skip', 'feature is off');
      else {
        try {
          const hostEl = doc.createElement('div');
          holder.appendChild(hostEl); els.push(hostEl);
          const sr = hostEl.attachShadow({ mode: 'open' });
          const sw = doc.createElement('div');
          sw.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483000;background:rgba(0,0,0,.6);color:#fff;display:flex;align-items:center;justify-content:center';
          sw.textContent = 'Ad blocker detected. Please disable your ad blocker to continue.';
          sr.appendChild(sw);
          await sleep(900);
          add('Shadow-DOM wall remover', sw.isConnected ? 'fail' : 'pass');
          const si = removedWalls.findIndex(r => r.node === sw);
          if (si >= 0) removedWalls.splice(si, 1);
        } catch (e) { add('Shadow-DOM wall remover', 'skip', 'shadow DOM unavailable'); }
      }

      if (!F.overlays) add('Wall remover', 'skip', 'feature is off');
      else {
        const wall = doc.createElement('div');
        wall.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483000;background:rgba(0,0,0,.6);color:#fff;display:flex;align-items:center;justify-content:center';
        wall.textContent = 'Ad blocker detected. Please disable your ad blocker to continue.';
        holder.appendChild(wall); els.push(wall);
        await sleep(900);
        add('Wall remover', wall.isConnected ? 'fail' : 'pass');
        const i = removedWalls.findIndex(r => r.node === wall);
        if (i >= 0) removedWalls.splice(i, 1);
      }
    } finally {
      els.forEach(e => { try { e.remove(); } catch (x) {} });
      selfActive = false;
    }
    return { results };
  }

  const summarizeTest = (r) => {
    if (r.skipped) return 'Self-test skipped: ' + r.skipped;
    const pass = r.results.filter(x => x.status === 'pass').length;
    const fail = r.results.filter(x => x.status === 'fail').length;
    return `Self-test: ${pass} passed${fail ? `, ${fail} FAILED` : ''}, ${r.results.length - pass - fail} skipped`;
  };
  const formatTest = (r) => (r.skipped ? 'Skipped: ' + r.skipped
    : r.results.map(x => `${x.status === 'pass' ? '✓' : x.status === 'fail' ? '✗' : '–'} ${x.name}${x.note ? ' (' + x.note + ')' : ''}`).join('\n'));

  try {
    if (sandboxWin) Object.defineProperty(sandboxWin, '__UADefuser', {
      value: Object.freeze({
        version: VERSION, isBait, explain, isVideoResource,
        isPaused: () => paused,
        getStats: () => ({ ...stats }),
        getLog: () => log.slice(),
        getKinds: () => ({ ...kindCounts }),
        selfTest, restoreWall: restoreLastWall, rescan,
        diagnostics: () => diagText(), getLearned: () => learnedWalls.map(x => ({ ...x })), forgetLearned: (q) => forgetWall(q || null)
      }),
      writable: false, configurable: true, enumerable: false
    });
  } catch (e) {}

  if (typeof GM_registerMenuCommand === 'function') {
    try {

      regMenu('⚙ Settings…', async () => {
        const keys = Object.keys(FEATURE_LABELS);
        const lines = keys.map((k, i) => `${i + 1}. [${saved[k] ? 'ON ' : 'OFF'}] ${FEATURE_LABELS[k]}`).join('\n');
        const ans = String(win.prompt(
          `Anti-Adblock Defuser ${VERSION}  ·  ${stats.session} blocked here, ${stats.siteAll} on this site\n` +
          `Type a number to toggle it (page reloads), or a letter:\n\n${lines}\n\n` +
          `s  sensitivity: ${saved.sensitivity} (cycles)\na  allowlist domains\nk  extra bait keywords\n` +
          `t  self-test\nd  copy diagnostics\nr  restore last removed wall\nf  forget remembered walls\n` +
          `e  export settings\ni  import settings`, '') || '').trim().toLowerCase();
        if (!ans) return;
        const n = parseInt(ans, 10);
        if (n >= 1 && n <= keys.length) { saved[keys[n - 1]] = !saved[keys[n - 1]]; saveCfg(); reload(); return; }
        if (ans === 's') { saved.sensitivity = SENSITIVITY[(SENSITIVITY.indexOf(saved.sensitivity) + 1) % SENSITIVITY.length]; saveCfg(); reload(); }
        else if (ans === 'a') {
          const v = win.prompt('Domains that are never treated as bait (comma separated):', saved.allowHosts.join(', '));
          if (v !== null) { saved.allowHosts = sanitizeList(v, true); saveCfg(); reload(); }
        } else if (ans === 'k') {
          const v = win.prompt('Extra bait keywords (comma separated, matched as whole URL/class tokens):', saved.extraKeywords.join(', '));
          if (v !== null) { saved.extraKeywords = sanitizeList(v, false); saveCfg(); reload(); }
        } else if (ans === 't') win.alert(`Anti-Adblock Defuser ${VERSION}\n\n` + formatTest(await selfTest()));
        else if (ans === 'd') copyText(diagText()).then(() => win.alert('Diagnostics copied to the clipboard.')).catch(() => win.prompt('Copy the diagnostics:', diagText()));
        else if (ans === 'r') win.alert(restoreLastWall() ? 'Overlay restored (it will not be removed again).' : 'No removed overlay to restore.');
        else if (ans === 'f') { forgetWall(null); win.alert('Remembered walls cleared for ' + host + '.'); }
        else if (ans === 'e') win.prompt('Copy your settings:', JSON.stringify(saved));
        else if (ans === 'i') {
          const v = win.prompt('Paste settings JSON (page reloads):', '');
          if (!v) return;
          try {
            const o = JSON.parse(v);
            Object.keys(DEFAULTS).forEach(k => {
              if (!(k in o)) return;
              if (Array.isArray(DEFAULTS[k])) saved[k] = sanitizeList(o[k], k !== 'extraKeywords');
              else if (k === 'sensitivity') { if (SENSITIVITY.includes(o[k])) saved[k] = o[k]; }
              else if (typeof DEFAULTS[k] === 'boolean') saved[k] = !!o[k];
            });
            saveCfg(); reload();
          } catch (e) { win.alert('Invalid JSON'); }
        }
      });
    } catch (e) {}
  }

  const diagText = () => {
    const keys = Object.keys(FEATURE_LABELS);
    return [
      `Anti-Adblock Defuser ${VERSION}`,
      `Page: ${host}${win.top !== win ? ' (frame)' : ''}`,
      `Mode: ${hostManaged ? 'HWE Pro plugin' : 'standalone'} · sensitivity ${F.sensitivity} · ${F.enabled ? 'enabled' : 'off'}${paused ? ' · paused (' + pauseKind + ')' : ''}`,
      `Features on: ${keys.filter(k => F[k]).join(', ') || '-'}`,
      `Features off: ${keys.filter(k => !F[k]).join(', ') || '-'}`,
      `Blocked: ${stats.session} here · ${stats.siteAll} on this site · ${stats.allTime} all-time`,
      `Kinds: ${Object.keys(kindCounts).map(k => k + ' ' + kindCounts[k]).join(', ') || '-'}`,
      `Allowlist: ${(F.allowHosts || []).join(', ') || '-'} · Extra keywords: ${(F.extraKeywords || []).join(', ') || '-'}`,
      `Remembered walls: ${learnedWalls.map(x => x.s + ' x' + x.n).join(', ') || '-'}`,
      `Browser: ${navigator.userAgent}`,
      'Recent blocks:',
      ...(log.slice(-15).map(e => `  ${e.kind}${e.rule ? ' [' + e.rule + ']' : ''} ${e.detail}`))
    ].join('\n');
  };

  const applyRuntime = (obj) => {
    mergeInto(F, obj);
    rebuildPatterns();
    refreshLearnedSel();
    syncCosmetic();
    if (F.enabled && F.overlays && !paused) win.setTimeout(rescan, 50);
  };

  try {
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(SHARED_KEY, (name, oldV, newV, remote) => {
        if (!remote) return;
        try {
          const sh = newV && typeof newV === 'object' && newV.cfg ? newV : null;
          applyRuntime(sh ? sharedEffective(sh) : standaloneCfg());
        } catch (e) {}
      });
    }
  } catch (e) {}

  if (win.top === win) {
    win.setTimeout(() => {
      try {
        if (!pluginRan && !win.HWEPro && readShared()) { store.set(SHARED_KEY, null); applyRuntime(standaloneCfg()); }
      } catch (e) {}
    }, 8000);
  }

  const normHost = (s) => String(s || '').trim().toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^\*\./, '').replace(/[\/?#].*$/, '').replace(/:\d+$/, '');
  const normHostList = (v) => Array.from(new Set(sanitizeList(v, true).map(normHost).filter(Boolean)));

  const copyText = (text) => {
    const legacy = () => {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      return ok ? Promise.resolve() : Promise.reject(new Error('copy failed'));
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(legacy);
    } catch (e) {}
    return legacy();
  };

  const FILTER_ROWS = [
    ['network',  'Network bait',        'Fake success (typed per URL) for bait fetch / XHR / beacon / img / script / iframe / link'],
    ['dom',      'DOM / layout probes', 'Bait element size, style and visibility checks'],
    ['smart',    'Smart first-party guard', 'Ignore generic words (ad, sponsor…) in the site\'s own non-file URLs: fewer broken pages in Strict'],
    ['learn',    'Adaptive learning',   'Learn script-made, off-screen, empty probe elements whatever they are called'],
    ['cookies',  'Detection cookies',   'Hide adblock-detection cookies'],
    ['storage',  'Storage flags',       'Hide adblock-detection keys in localStorage / sessionStorage'],
    ['perf',     'Performance API',     'Hide bait requests from performance entries'],
    ['console',  'Console filter',      'Silence detector console noise'],
    ['overlays', 'Overlay remover',     'Remove "disable your adblocker" walls (multilingual) and unlock scrolling'],
    ['cosmetic', 'Known wall CSS',      'Hide well-known wall containers such as Funding Choices'],
    ['unblur',   'Unblur & unlock',     'Clear blur / pointer lock left behind by a removed wall'],
    ['shadow',   'Shadow-DOM walls',    'Also find and remove walls built inside shadow roots (web components, closed roots included)'],
    ['learnWalls', 'Remember removed walls', 'A wall removed on 2 visits is hidden by CSS before it can flash · list in the Shield tab'],
    ['fakeLoad', 'Fake load events',    'Make blocked bait look like it loaded fine'],
    ['fakeAds',  'Fake filled ad slots', 'Probed ad slots get a believable ad frame and "filled" status attributes'],
    ['dnsGuard', 'DNS-block guard',     'Blocked loads fire load (not error), fake WebSocket/EventSource, realistic response timing'],
    ['frames',   'Patch iframe realms', 'Apply every protection inside same-origin iframes a page opens (defeats clean-iframe comparison checks)'],
    ['stackClean', 'Stack-trace cleaner', 'Hide this script\'s own frames from error stack traces · applies on next page load'],
    ['globals',  'Fake globals',        'Fake "no adblock" globals · applies on next page load'],
    ['debug',    'Debug log',           'Print every block to the browser console']
  ];
  const SENS_OPTIONS = [{ value: 'lenient', label: 'Lenient' }, { value: 'balanced', label: 'Balanced' }, { value: 'strict', label: 'Strict' }];
  const SENS_DESC = 'Lenient: known ad networks only · Balanced: + generic bait names · Strict: + very generic words (may affect some sites)';

  const T = (key, extra) => {
    const r = FILTER_ROWS.find(x => x[0] === key);
    return Object.assign({ key, type: 'toggle', label: r[1], desc: r[2], default: DEFAULTS[key] }, extra || {});
  };
  const PLUGIN_SETTINGS = [
    { key: 'enabled', type: 'toggle', label: 'Enable defuser', desc: 'Master switch for every filter', default: true },
    { key: 'sensitivity', type: 'select', label: 'Sensitivity', desc: SENS_DESC, options: SENS_OPTIONS, default: 'balanced' },
    { type: 'group', label: 'Bait & probes', items: [T('network'), T('dom'), T('smart', { when: { key: 'sensitivity', eq: 'strict' } }), T('learn', { when: { key: 'sensitivity', ne: 'lenient' } }), T('cookies'), T('storage'), T('perf'), T('console'), T('fakeLoad'), T('fakeAds', { when: 'dom' }), T('dnsGuard', { when: 'network' }), T('globals')] },
    { type: 'group', label: 'Stealth', items: [T('frames'), T('stackClean')] },
    { type: 'group', label: 'Walls & overlays', items: [T('overlays'), T('cosmetic', { when: 'overlays' }), T('unblur', { when: 'overlays' }), T('shadow', { when: 'overlays' }), T('learnWalls', { when: 'overlays' })] },
    {
      type: 'group', label: 'Lists', collapsed: true, items: [
        { key: 'allowHosts', type: 'list', label: 'Allowlist domains', desc: 'Requests to these hosts are never treated as bait (subdomains included).', placeholder: 'cdn.example.com', default: [], maxItems: 200, validate: (v) => (Array.isArray(v) ? v : []).every(h => /^[a-z0-9*.-]+$/i.test(normHost(h)) && normHost(h).length > 1) || 'Enter plain domains like example.com', },
        {
          key: 'extraKeywords', type: 'list', label: 'Extra bait keywords', desc: 'Matched as whole URL or class tokens.', placeholder: 'sponsor-slot', default: [], maxItems: 200,
          validate: (v) => (Array.isArray(v) ? v : []).every(k => String(k).trim().length >= 2) || 'Keywords need at least 2 characters'
        },
        { key: 'pausedHosts', type: 'list', label: 'Paused sites', desc: 'The defuser does nothing on these sites (subdomains and their frames included).', placeholder: 'example.com', default: [], maxItems: 200, validate: (v) => (Array.isArray(v) ? v : []).every(h => /^[a-z0-9*.-]+$/i.test(normHost(h)) && normHost(h).length > 1) || 'Enter plain domains like example.com', }
      ]
    },
    { type: 'group', label: 'Interface & debugging', collapsed: true, items: [{ key: 'dockCount', type: 'toggle', label: 'Blocked count on dock button', desc: 'Replace the dock label with this page\'s blocked count', default: false }, T('debug')] }
  ];

  const PLUGIN_CSS = `
.uad-wrap{display:flex;flex-direction:column;gap:8px}
.uad-wrap .hx-card{padding:10px 11px !important}
.uad-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.uad-pill{flex:0 0 auto;padding:1px 8px;border:1px solid currentColor;border-radius:99px;font-size:9px;font-weight:800;letter-spacing:.03em}
.uad-pill[data-s="active"]{color:var(--hx-green,#34d399)}
.uad-pill[data-s="off"]{color:var(--hx-muted,#94a3b8)}
.uad-pill[data-s="site"],.uad-pill[data-s="captcha"]{color:var(--hx-gold,#fbbf24)}
.uad-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}
.uad-stat{padding:6px 8px;border:1px solid var(--hx-line,rgba(148,163,184,.16));border-radius:10px;background:var(--hx-surface-2,rgba(255,255,255,.03))}
.uad-stat b{display:block;font-size:15px;line-height:1.2;color:var(--hx-text,#e7eef8)}
.uad-stat span{font-size:9px;letter-spacing:.04em;text-transform:uppercase;color:var(--hx-muted,#94a3b8)}
.uad-kinds{margin:0 0 8px;font-size:10px;line-height:1.5;color:var(--hx-muted,#94a3b8)}
.uad-kinds b{color:var(--hx-cyan,#38bdf8);font-weight:700}
.uad-stack{display:flex;flex-direction:column;gap:5px}
.uad-stack .hx-toggle-row{display:flex;align-items:center;gap:9px;cursor:pointer}
.uad-txt{display:flex;flex-direction:column;gap:1px;min-width:0}
.uad-txt small{font-size:9.5px;line-height:1.35;color:var(--hx-muted,#94a3b8)}
.uad-sec{margin:10px 0 4px;font-size:9.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--hx-muted,#94a3b8)}
.uad-sec:first-child{margin-top:0}
.uad-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}
.uad-row label{font-size:11px;color:var(--hx-text,#e7eef8)}
.uad-note{display:none;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding:6px 9px;border:1px solid var(--hx-gold,#fbbf24);border-radius:10px;font-size:10px;line-height:1.35;color:var(--hx-gold,#fbbf24)}
.uad-note.show{display:flex}
.uad-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.uad-box{max-height:210px;overflow:auto;padding:6px 8px;border:1px solid var(--hx-line,rgba(148,163,184,.16));border-radius:10px;background:var(--hx-surface-2,rgba(255,255,255,.03));font:10.5px/1.5 ui-monospace,Menlo,Consolas,monospace;color:var(--hx-text,#e7eef8)}
.uad-box:empty{display:none}
.uad-box div{display:flex;align-items:center;gap:6px;word-break:break-all}
.uad-box .t{flex:0 0 auto;color:var(--hx-muted,#94a3b8)}
.uad-box .k{flex:0 0 auto;color:var(--hx-cyan,#38bdf8)}
.uad-box .r{flex:0 0 auto;color:var(--hx-gold,#fbbf24)}
.uad-box .e{color:var(--hx-muted,#94a3b8);font-style:italic}
.uad-box .ok{flex:0 0 auto;color:var(--hx-green,#34d399)}
.uad-box .no{flex:0 0 auto;color:var(--hx-red,#f87171)}
.uad-box .sk{flex:0 0 auto;color:var(--hx-muted,#94a3b8)}
.uad-box .n{color:var(--hx-muted,#94a3b8)}
.uad-box .grow{flex:1 1 auto;min-width:0}
.uad-mini{flex:0 0 auto;margin-left:auto;padding:0 6px;border:1px solid var(--hx-line-bright,rgba(148,163,184,.28));border-radius:6px;background:transparent;color:var(--hx-text,#e7eef8);font:inherit;font-size:9.5px;cursor:pointer}
.hwep-modal{z-index:2147483646 !important}
#hider-toast{z-index:2147483647 !important}
`;

  const plugin = {
    id: 'anti-adblock-defuser',
    name: 'Anti-Adblock Defuser',
    version: VERSION,
    api: 3,
    author: 'KTZ',
    icon: '🛡',
    description: 'Stealth anti-adblock bypass: tiered + adaptive bait detection, typed fake responses, shadow-DOM wall remover with undo and memory, storage/cookie flags, self-test, diagnostics. Video and CAPTCHA safe.',
    homepage: 'https://greasyfork.org/scripts/589279',
    updateUrl: 'https://update.greasyfork.org/scripts/589279/Universal%20Stealth%20Mask%20%20Anti-Adblock%20Defuser.meta.js',
    installUrl: 'https://update.greasyfork.org/scripts/589279/Universal%20Stealth%20Mask%20%20Anti-Adblock%20Defuser.user.js',

    performance: { mode: 'priority' },

    permissions: ['ui', 'commands'],
    optionalPermissions: ['hide'],
    settings: PLUGIN_SETTINGS,
    setup(ctx) {
      if (win.top !== win) return;
      pluginRan = true;
      hostManaged = true;
      syncMenu();

      const myHost = host.toLowerCase();
      const has = (f) => { try { return !!ctx.host.features.includes(f); } catch (e) { return false; } };
      const can = (id) => { try { return ctx.permissions ? ctx.permissions.has(id) : true; } catch (e) { return true; } };
      const toast = (m) => { try { if (can('ui')) ctx.toast(m); } catch (e) {} };
      const defer = (fn) => {
        try { if (has('performance') && ctx.performance && ctx.performance.defer) return ctx.performance.defer(fn, 400); } catch (e) {}
        return fn();
      };

      let userEnabled = true, sitePaused = false, pausedHosts = [];
      let dockBtn = null, ui = null, onTab = false;
      const mounted = { ui: false, commands: false };

      const state = () => paused ? 'captcha' : !userEnabled ? 'off' : sitePaused ? 'site' : 'active';
      const STATE_TXT = { active: 'Active', off: 'Off', site: 'Paused on this site', captcha: 'Paused · CAPTCHA' };

      ctx.addStyle(PLUGIN_CSS);

      const dockLabel = () => {
        if (ctx.settings.get('dockCount') && stats.session > 0) return stats.session > 999 ? '999+' : String(stats.session);
        return 'Defuse';
      };

      let dockSig = '', dockRef = null;
      const refreshDock = () => {
        if (!dockBtn) return;
        try {
          const s = state();
          const icon = s === 'active' ? '🛡' : '⏸', label = dockLabel();
          const title = `Anti-Adblock Defuser: ${STATE_TXT[s]} · ${stats.session} blocked here (tap to ${userEnabled ? 'pause' : 'resume'})`;
          const sig = [s === 'active', icon, label, title].join('\u0001');
          if (dockRef === dockBtn && sig === dockSig) return;
          dockRef = dockBtn; dockSig = sig;
          dockBtn.setActive(s === 'active');
          dockBtn.setIcon(icon);
          dockBtn.setLabel(label);
          dockBtn.setTitle(title);
        } catch (e) {}
      };

      const pull = () => {
        const o = {};
        Object.keys(DEFAULTS).forEach(k => {
          if (k === 'disabledHosts') return;
          let v = ctx.settings.get(k);
          if (v === undefined || v === null) v = DEFAULTS[k];
          o[k] = v;
        });
        o.allowHosts = normHostList(o.allowHosts);
        userEnabled = !!o.enabled;
        pausedHosts = normHostList(ctx.settings.get('pausedHosts'));
        sitePaused = hostMatches(pausedHosts, myHost);

        const shared = Object.assign({}, o); delete shared.enabled;
        store.set(SHARED_KEY, { cfg: shared, userEnabled, pausedHosts, t: Date.now() });
        o.enabled = userEnabled && !sitePaused;
        applyRuntime(o);
        refreshDock();
        if (ui) ui.sync();
      };

      const setMaster = (on) => { ctx.settings.set('enabled', !!on); pull(); };
      const setSitePaused = (on) => {
        const rest = pausedHosts.filter(d => !(myHost === d || myHost.endsWith('.' + d)));
        if (on) rest.push(myHost);
        ctx.settings.set('pausedHosts', rest);
        pull();
      };
      const addAllow = (h) => {
        const cur = normHostList(ctx.settings.get('allowHosts'));
        if (!cur.includes(h)) cur.push(h);
        ctx.settings.set('allowHosts', cur);
        pull();
        toast(`Allowed ${h}`);
      };
      const logText = () => log.map(e => `${new Date(e.t).toISOString()} ${e.kind}${e.rule ? ' [' + e.rule + ']' : ''} ${e.detail}`).join('\n') || '(empty)';
      const doCopyLog = () => copyText(logText()).then(() => toast('Block log copied')).catch(() => toast('Clipboard unavailable'));
      const doCopyDiag = () => copyText(diagText()).then(() => toast('Diagnostics copied')).catch(() => toast('Clipboard unavailable'));
      const doClearLog = () => { log.length = 0; stats.session = 0; Object.keys(kindCounts).forEach(k => delete kindCounts[k]); refreshDock(); if (ui) ui.sync(); };
      const doResetAllTime = () => {
        const go = () => { resetAllTime(); if (ui) ui.sync(); };
        if (has('confirm') && can('ui')) ctx.confirm('Reset the all-time blocked counters?', { ok: 'Reset', cancel: 'Cancel', danger: true }).then(ok => { if (ok) go(); });
        else if (win.confirm('Reset the all-time blocked counters?')) go();
      };
      const doRestoreWall = () => toast(restoreLastWall() ? '↩ Overlay restored (it will not be removed again)' : 'No removed overlay to restore');
      const hideWallRule = async (rec) => {
        if (!rec.sel) { toast('No stable selector for this overlay'); return; }
        try {
          if (!can('hide')) {
            const ok = await ctx.permissions.request('hide', 'To save a permanent hide rule for this overlay on this site');
            if (!ok) return;
          }
          const r = ctx.hide(rec.sel, 'site');
          toast(r && r.ok ? `Hide rule saved: ${rec.sel}` : ((r && r.msg) || 'Could not save the rule'));
        } catch (e) { toast('Hide rule not allowed'); }
      };
      const runSelfTest = async () => {
        const r = await selfTest();
        toast(summarizeTest(r));
        return r;
      };

      let pending = false;
      const onBlock = () => {
        if (pending) return; pending = true;
        ctx.setTimeout(() => {
          pending = false;
          refreshDock();
          if (ui && onTab) defer(() => { if (ui) ui.sync(true); });
        }, 300);
      };
      listeners.add(onBlock);

      const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
      const btn = (label, cls, fn) => { const b = mk('button', 'hx-btn ' + cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; };
      const mini = (label, title, fn) => { const b = mk('button', 'uad-mini', label); b.type = 'button'; b.title = title || ''; b.addEventListener('click', fn); return b; };
      const switchRow = (label, desc, onChange) => {
        const row = mk('label', 'hx-toggle-row');
        const input = mk('input', 'hx-check'); input.type = 'checkbox'; input.setAttribute('aria-label', label);
        const txt = mk('span', 'uad-txt'); txt.appendChild(mk('span', null, label));
        const small = mk('small', null, desc || ''); if (!desc) small.style.display = 'none';
        txt.appendChild(small);
        row.append(input, txt);
        input.addEventListener('change', () => onChange(input.checked));
        return { row, input, small };
      };
      const renderTest = (box, r) => {
        box.textContent = '';
        if (r.skipped) { box.appendChild(mk('div', 'e', 'Skipped: ' + r.skipped)); return; }
        r.results.forEach(x => {
          const d = mk('div');
          d.append(mk('span', x.status === 'pass' ? 'ok' : x.status === 'fail' ? 'no' : 'sk', x.status === 'pass' ? '✓' : x.status === 'fail' ? '✗' : '–'), mk('span', 'grow', x.name));
          if (x.note) d.appendChild(mk('span', 'n', x.note));
          box.appendChild(d);
        });
      };

      const buildUI = (root) => {
        root.textContent = '';
        const wrap = mk('div', 'uad-wrap');

        const c1 = mk('div', 'hx-card');
        const head = mk('div', 'uad-head');
        head.appendChild(mk('div', 'hx-menu-title', `🛡 Anti-Adblock Defuser ${VERSION}`));
        const pill = mk('span', 'uad-pill'); head.appendChild(pill);
        const stats2 = mk('div', 'uad-stats');
        const mkStat = (cap) => { const s = mk('div', 'uad-stat'), v = mk('b'); s.append(v, mk('span', null, cap)); stats2.appendChild(s); return v; };
        const vPage = mkStat('This page'), vSite = mkStat('This site'), vAll = mkStat('All-time');
        const kinds = mk('div', 'uad-kinds');
        const stack1 = mk('div', 'uad-stack');
        const master = switchRow('Defuser enabled', 'Master switch for every filter below', on => setMaster(on));
        const site = switchRow(`Active on ${myHost}`, 'Turn off to pause only on this site (subdomains and frames too)', on => setSitePaused(!on));
        stack1.append(master.row, site.row);
        const sensRow = mk('div', 'uad-row');
        const sensLbl = mk('label', null, 'Sensitivity');
        const sens = mk('select', 'hx-th-input');
        [['lenient', 'Lenient · known networks'], ['balanced', 'Balanced'], ['strict', 'Strict · generic words']].forEach(([v, l]) => { const o = mk('option', null, l); o.value = v; sens.appendChild(o); });
        sens.addEventListener('change', () => { ctx.settings.set('sensitivity', sens.value); pull(); });
        sensRow.append(sensLbl, sens);
        c1.append(head, stats2, kinds, stack1, sensRow);

        const c2 = mk('div', 'hx-card');
        c2.appendChild(mk('div', 'uad-sec', 'Filters'));
        const stack2 = mk('div', 'uad-stack');
        const rows = {};
        FILTER_ROWS.forEach(([key, label, desc]) => {
          const r = switchRow(label, desc, on => { ctx.settings.set(key, on); pull(); });
          rows[key] = r; stack2.appendChild(r.row);
        });
        const note = mk('div', 'uad-note');
        note.appendChild(mk('span', null, 'Fake globals / stack cleaner changes apply after a reload.'));
        note.appendChild(btn('↻ Reload', 'btn-gray', reload));
        c2.append(stack2, note);

        const c3 = mk('div', 'hx-card');
        c3.appendChild(mk('div', 'uad-sec', 'Tools'));
        const testBox = mk('div', 'uad-box');
        const wallsBox = mk('div', 'uad-box');
        const acts3 = mk('div', 'uad-acts');
        acts3.append(
          btn('🧪 Self-test', 'btn-blue', async () => { testBox.textContent = ''; testBox.appendChild(mk('div', 'e', 'Running…')); renderTest(testBox, await selfTest()); }),
          btn('🔍 Scan walls', 'btn-gray', () => { rescan(); toast('Scanning for walls…'); }),
          btn('+ Allow this site', 'btn-gray', () => addAllow(myHost)),
          btn('↩ Restore wall', 'btn-gray', () => { doRestoreWall(); ui && ui.sync(true); }),
          btn('📋 Diagnostics', 'btn-gray', doCopyDiag)
        );
        c3.append(acts3, testBox, mk('div', 'uad-sec', 'Removed overlays (this page)'), wallsBox);

        const c4 = mk('div', 'hx-card');
        c4.appendChild(mk('div', 'uad-sec', 'Recent blocks on this page'));
        const logBox = mk('div', 'uad-box');
        const acts4 = mk('div', 'uad-acts');
        acts4.append(
          btn('Copy log', 'btn-gray', doCopyLog),
          btn('Clear log', 'btn-gray', doClearLog),
          btn('Reset all-time', 'btn-red', doResetAllTime)
        );
        c4.append(logBox, acts4);

        const c5 = mk('div', 'hx-card');
        c5.appendChild(mk('div', 'uad-sec', 'Remembered walls (this site)'));
        const learnBox = mk('div', 'uad-box');
        const acts5 = mk('div', 'uad-acts');
        acts5.append(btn('Forget all', 'btn-gray', () => { forgetWall(null); if (ui) ui.sync(true); toast('Remembered walls cleared'); }));
        c5.append(learnBox, acts5);

        wrap.append(c1, c2, c3, c4, c5);
        root.appendChild(wrap);

        const paintKinds = () => {
          kinds.textContent = '';
          const top = Object.keys(kindCounts).sort((a, b) => kindCounts[b] - kindCounts[a]).slice(0, 6);
          if (!top.length) { kinds.textContent = 'No blocks on this page yet.'; return; }
          top.forEach((k, i) => { if (i) kinds.append(' · '); kinds.append(mk('b', null, String(kindCounts[k])), ' ' + k); });
        };
        const paintWalls = () => {
          wallsBox.textContent = '';
          removedWalls.slice().reverse().forEach(rec => {
            const d = mk('div');
            d.append(mk('span', 'grow', rec.label));
            d.append(mini('hide…', rec.sel ? 'Save a HWE Pro hide rule: ' + rec.sel : 'No stable selector', () => hideWallRule(rec)));
            wallsBox.appendChild(d);
          });
        };
        const paintLearned = () => {
          learnBox.textContent = '';
          if (!learnedWalls.length) { learnBox.appendChild(mk('div', 'e', 'Nothing remembered for ' + myHost + ' yet.')); return; }
          learnedWalls.forEach(x => {
            const d = mk('div');
            d.append(mk('span', 'grow', x.s), mk('span', 'n', x.n >= 2 ? 'hidden by CSS' : 'seen ' + x.n + '×'));
            d.appendChild(mini('forget', 'Stop remembering this wall', () => { forgetWall(x.s); if (ui) ui.sync(true); }));
            learnBox.appendChild(d);
          });
        };
        const paintLog = () => {
          logBox.textContent = '';
          const allowed = normHostList(ctx.settings.get('allowHosts'));
          const items = log.slice(-15).reverse();
          if (!items.length) { logBox.appendChild(mk('div', 'e', 'Nothing blocked on this page yet.')); return; }
          items.forEach(e => {
            const d = mk('div');
            d.append(mk('span', 't', new Date(e.t).toLocaleTimeString()), mk('span', 'k', e.kind));
            if (e.rule) d.appendChild(mk('span', 'r', e.rule));
            d.appendChild(mk('span', 'grow', e.detail));
            if (e.host && e.host !== myHost && !hostMatches(allowed, e.host)) {
              d.appendChild(mini('allow', `Never treat ${e.host} as bait`, () => addAllow(e.host)));
            }
            logBox.appendChild(d);
          });
        };

        return {
          sync(liveOnly) {
            const s = state();
            pill.textContent = STATE_TXT[s]; pill.dataset.s = s;
            vPage.textContent = String(stats.session); vSite.textContent = String(stats.siteAll); vAll.textContent = String(stats.allTime);
            paintKinds(); paintLog(); paintWalls(); paintLearned();
            if (liveOnly) return;
            master.input.checked = userEnabled;
            site.input.checked = !sitePaused;
            site.row.style.opacity = userEnabled ? '' : '.55';
            sens.value = SENSITIVITY.includes(ctx.settings.get('sensitivity')) ? ctx.settings.get('sensitivity') : 'balanced';
            FILTER_ROWS.forEach(([key]) => { rows[key].input.checked = !!ctx.settings.get(key); rows[key].row.style.opacity = userEnabled && !sitePaused ? '' : '.55'; });
            note.classList.toggle('show', (!!ctx.settings.get('globals') !== globalsAtLoad) || (!!ctx.settings.get('stackClean') !== stackAtLoad));
          }
        };
      };

      const mountUi = () => {
        if (mounted.ui || !can('ui')) return;
        try {
          ctx.addTab({
            id: 'uad', icon: '🛡', title: 'Anti-Adblock', label: '🛡 Shield',
            render(root) { ui = buildUI(root); ui.sync(); },
            onShow() { onTab = true; if (ui) ui.sync(); }
          });
          dockBtn = ctx.addDockButton({
            id: 'uad', icon: '🛡', label: 'Defuse', title: 'Anti-Adblock Defuser', active: true,
            onClick() {
              setMaster(!userEnabled);
              toast(`🛡 Anti-Adblock Defuser ${userEnabled ? 'enabled' : 'paused'}`);
            }
          });
          mounted.ui = true;
          refreshDock();
        } catch (e) { ctx.log('UI mount failed', e); }
      };

      const mountCommands = () => {
        if (mounted.commands || !can('commands')) return;
        try {
          ctx.addCommand({
            id: 'toggle', title: 'Toggle Anti-Adblock Defuser', icon: '🛡',
            desc: 'Pause or resume all filters everywhere',
            run() { setMaster(!userEnabled); toast(`🛡 Defuser ${userEnabled ? 'enabled' : 'paused'}`); }
          });
          ctx.addCommand({
            id: 'toggle-site', title: 'Pause / resume on this site', icon: '⏯',
            desc: 'Only affects ' + myHost,
            run() { setSitePaused(!sitePaused); toast(`🛡 ${sitePaused ? 'Paused' : 'Active'} on ${myHost}`); }
          });
          ctx.addCommand({
            id: 'allow-site', title: 'Allow this site\'s own requests', icon: '✅',
            desc: 'Never treat requests to ' + myHost + ' as bait (fixes a broken site)',
            run() { addAllow(myHost); }
          });
          ctx.addCommand({
            id: 'rescan', title: 'Scan for adblock walls now', icon: '🔍',
            desc: 'Look for a "disable your adblocker" overlay on this page right now',
            run() { rescan(); toast('Scanning for walls…'); }
          });
          ctx.addCommand({
            id: 'self-test', title: 'Run self-test', icon: '🧪',
            desc: 'Check every protection against this page',
            run() { runSelfTest(); }
          });
          ctx.addCommand({
            id: 'restore-wall', title: 'Restore last removed overlay', icon: '↩',
            desc: 'Undo the last "disable your adblocker" wall removal',
            run: doRestoreWall
          });
          ctx.addCommand({
            id: 'copy-log', title: 'Copy block log', icon: '📋',
            desc: 'Copy recent blocked requests to the clipboard',
            run: doCopyLog
          });
          ctx.addCommand({
            id: 'clear-log', title: 'Clear block log', icon: '🧹',
            desc: 'Clear the log and the counter for this page',
            run() { doClearLog(); toast('Block log cleared'); }
          });
          ctx.addCommand({
            id: 'copy-diag', title: 'Copy diagnostics', icon: '🩺',
            desc: 'Copy version, settings state and recent blocks for a bug report',
            run: doCopyDiag
          });
          ctx.addCommand({
            id: 'forget-walls', title: 'Forget remembered walls on this site', icon: '🧽',
            desc: 'Stop hiding walls that were remembered for ' + myHost,
            run() { forgetWall(null); if (ui) ui.sync(); toast('Remembered walls cleared'); }
          });
          mounted.commands = true;
        } catch (e) { ctx.log('Command mount failed', e); }
      };

      mountUi();
      mountCommands();

      if (has('permissions')) {
        try {
          ctx.permissions.onChange((id, allowed) => {
            if (id === 'ui') { if (allowed) mountUi(); else { ui = null; dockBtn = null; mounted.ui = false; } }
            else if (id === 'commands') { if (allowed) mountCommands(); else mounted.commands = false; }
          });
        } catch (e) {}
      }

      ctx.on('tab', (e) => {
        try {
          onTab = !!(e && e.tab && /-uad$/.test(String(e.tab)));
          if (onTab && ui) ui.sync();
        } catch (x) {}
      });

      const resume = () => { refreshDock(); if (ui && onTab) ui.sync(); };
      if (has('lifecycle')) { try { ctx.lifecycle.onResume(resume); } catch (e) {} }
      else ctx.listen(document, 'visibilitychange', () => { if (!document.hidden) resume(); });

      if (has('page')) { try { ctx.page.onRoute(() => scheduleRescan(), { debounce: 300, ignoreHash: true }); } catch (e) {} }

      ctx.settings.onChange(() => pull());
      pull();

      return () => {
        listeners.delete(onBlock);
        ui = null; dockBtn = null;
        hostManaged = false;
        pluginRan = false;
        store.set(SHARED_KEY, null);
        syncMenu();
        applyRuntime(standaloneCfg());
      };
    }
  };

  try {
    if (win.top === win) {
      const queue = () => { try { const q = (win.__HWEPluginQueue = win.__HWEPluginQueue || []); if (q.indexOf(plugin) < 0) q.push(plugin); } catch (e) {} };
      const direct = () => {
        try {
          if (win.HWEPro && typeof win.HWEPro.register === 'function') {
            const r = win.HWEPro.register(plugin);
            if (r && r.ok === false) { dbg('HWE Pro refused the plugin', r.error); return false; }
            return true;
          }
        } catch (e) { dbg('plugin registration failed', e); }
        return false;
      };
      if (win.HWEPro) {
        if (!direct()) { queue(); win.setTimeout(() => { if (!pluginRan && win.HWEPro && !(win.HWEPro.has && win.HWEPro.has(plugin.id))) direct(); }, 2500); }
      } else queue();
    }
  } catch (e) { dbg('plugin registration failed', e); }
})();
