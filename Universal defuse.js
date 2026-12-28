// ==UserScript==
// @name         通用去广告净化器 Universal Ad Cleaner
// @namespace    https://workbuddy.local/userscripts
// @version      1.0.0
// @description  通用型去广告脚本：广告域名拦截、弹窗/弹窗新标签拦截、DOM 选择器与启发式清理、反广告拦截提示移除、MutationObserver 持续监控；保护播放器与正文，兼容多数站点。
// @author       WorkBuddy
// @match        *://*/*
// @grant        unsafeWindow
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-start
// @downloadURL https://update.sleazyfork.org/scripts/608542/%E9%80%9A%E7%94%A8%E5%8E%BB%E5%B9%BF%E5%91%8A%E5%87%80%E5%8C%96%E5%99%A8%20Universal%20Ad%20Cleaner.user.js
// @updateURL https://update.sleazyfork.org/scripts/608542/%E9%80%9A%E7%94%A8%E5%8E%BB%E5%B9%BF%E5%91%8A%E5%87%80%E5%8C%96%E5%99%A8%20Universal%20Ad%20Cleaner.meta.js
// ==/UserScript==

(function () {
  'use strict';

  /* ========================= 配置（可通过油猴菜单切换） ========================= */
  var DEFAULT_CFG = {
    popupBlock: true,          // 拦截 window.open 弹窗与广告新标签
    floatHeuristic: true,      // 浮动广告启发式（fixed/sticky + 面积 + 层级 + 广告证据）
    hideAntiAdblockNotice: true, // 移除"请关闭广告拦截器"类提示层
    videoAdSkip: false,        // 尝试跳过第三方广告源的前贴片
    aggressive: false,         // 激进模式：中等特征即可判定为广告
    debug: false,              // 控制台输出清理日志
    scanInterval: 1200         // 周期性复查间隔 ms
  };
  var CFG = {};
  Object.keys(DEFAULT_CFG).forEach(function (k) { CFG[k] = DEFAULT_CFG[k]; });
  try {
    if (typeof GM_getValue === 'function') {
      Object.keys(DEFAULT_CFG).forEach(function (k) {
        var v = GM_getValue('uac_' + k, null);
        if (v !== null && typeof v === typeof DEFAULT_CFG[k]) CFG[k] = v;
      });
    }
  } catch (_) {}
  function saveCfg() {
    try {
      if (typeof GM_setValue === 'function') {
        Object.keys(CFG).forEach(function (k) { GM_setValue('uac_' + k, CFG[k]); });
      }
    } catch (_) {}
  }

  /* ========================= 广告特征库 ========================= */
  // 广告网络域名（只匹配明确的广告平台，避免误伤 CDN/统计）
  var AD_HOST_RE = /(^|\.)(doubleclick|googlesyndication|googleadservices|adservice|adnxs|adsafeprotected|exoclick|juicyads|trafficjunky|popads|popcash|propellerads|propeller|adsterra|hilltopads|clickadu|richads|ad-maven|admaven|mgid|taboola|outbrain|revcontent|criteo|pubmatic|rubicon|openx|adcolony|vungle|chartboost|appnext|mintegral|bidswitch|casalemedia|smartadserver|adform|adpushup|adsrvr|yieldmo|sovrn|epom|im-ads|ts-outstream|msg-im|sadie-shop|adspirit|adverticum)/i;

  var AD_IFRAME_HOSTS = ['doubleclick', 'googlesyndication', 'googleadservices', 'exoclick', 'juicyads',
    'trafficjunky', 'popads', 'popcash', 'propeller', 'adsterra', 'adnxs', 'adservice', 'mgid',
    'taboola', 'outbrain', 'revcontent', 'criteo', 'hilltopads', 'clickadu', 'richads', 'ad-maven',
    'openx', 'rubicon', 'pubmatic'];
  var AD_IFRAME_SEL = AD_IFRAME_HOSTS.map(function (h) {
    return 'iframe[src*="' + h + '"]';
  }).join(',');

  // 强特征 token：命中即删（除非是 html/body 等 absolutely protected 元素）
  var STRONG_TOKEN_RE = /^(ad|ads|advert|adverts|advertise|advertisement|advertising|adsense|adsbygoogle|adslot|adunit|adbox|adframe|adcontainer|adwrap|adarea|adzone|adfloat|adfixed|adpopup|adpop|adside|adtop|adbottom|adhead|adfoot|adblock|adbanner|adimage|adserver|adservice|popunder|popads|popcash|propeller|adsterra|exoclick|juicyads|trafficjunky|mgid|taboola|outbrain|revcontent|criteo|topad|bottomad|leftad|rightad|headad|footad|floatad|bannerad|googlead|googleads|textad|imagead|videoad|outstream)$/i;

  // 中等特征 token：需要额外证据（广告文案 / 外链 / 广告 iframe / fixed 浮层）
  var MEDIUM_TOKEN_RE = /^(banner|banners|sponsor|sponsored|promo|promotion|promotions|advertorial|float|floating|fixed|sticky|overlay|popup|pop)$/i;

  // 快速预筛（避免对全站每个节点做昂贵的 getComputedStyle）
  var QUICK_RE = /(^|[^a-z])(ad|ads|advert|banner|sponsor|promo|pop|float|fixed|sticky|overlay|recommend)([^a-z]|$)/i;

  var AD_TEXT_RE = /(广告|advertisement|advertising|sponsored|promoted|推广|赞助|关闭广告|跳过广告|打开\s*App|please\s+disable.{0,24}ad|ad\s*blocker\s*detected|you\s+are\s+using\s+an\s+ad\s*blocker)/i;
  var ANTI_ADBLOCK_RE = /(关闭|禁用|停用|关掉|disable|deactivate|turn\s*off).{0,16}(广告拦截|广告屏蔽|广告过滤|ad\s*-?\s*block(er)?)|(检测到|发现).{0,12}(广告拦截|广告屏蔽|ad\s*-?\s*block)|ad\s*-?\s*block(er)?\s*(detected|found)|you\s+are\s+using\s+an\s+ad\s*-?\s*block/i;
  var SMALL_UI_RE = /(回到顶部|返回顶部|back\s*to\s*top|scroll\s*to\s*top|客服|feedback|反馈)/i;
  var AD_PATH_RE = /(^|\/)(ad|ads|advert|promo|popup|popunder)(\/|$|[?=])/i;

  // 保护名单：播放器子树、语义正文、表单控件、脚本自身 UI
  var PLAYER_SEL = 'video,audio,#player,.player,.plyr,.dplayer,.artplayer,.xgplayer,.video-js,.jwplayer,.flowplayer,.fp-player,.video-player,.video-wrapper,.watch__main,.player__frame,[data-plyr],[id*="player"],[class*="player-"]';
  var CORE_SEL = 'html,body,main,article,header,footer,nav,[role="main"],[role="navigation"],form,fieldset,label,input,textarea,select,option,button,#app,#root,.container,.wrapper,.main-content,.site-header,.site-footer';
  var CANDIDATE_SEL = 'iframe,frame,embed,object,ins,[id],[class],[style],[role="dialog"],[role="alertdialog"]';

  /* ========================= 基础工具 ========================= */
  var state = {
    removed: 0,
    seen: new WeakSet(),
    roots: new WeakSet(),
    lastClick: 0
  };

  function log() {
    if (CFG.debug) console.info.apply(console, ['[UAC]'].concat(Array.prototype.slice.call(arguments)));
  }

  function isAdUrl(u) {
    if (!u) return false;
    var s = String(u);
    if (AD_HOST_RE.test(s)) return true;
    try {
      var h = new URL(s, location.href).hostname;
      return AD_HOST_RE.test(h);
    } catch (_) {
      return false;
    }
  }

  function normName(el) {
    var s = '';
    if (typeof el.className === 'string') s += ' ' + el.className;
    else if (el.className && el.className.baseVal) s += ' ' + el.className.baseVal;
    if (el.id) s += ' ' + el.id;
    // 拆分 camelCase：adContainer -> ad-container
    return s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  }

  function tokensOf(name) {
    return name.split(/[^a-z0-9]+/).filter(Boolean);
  }

  function isProtected(el, force) {
    if (force) return false;
    if (!el || el.nodeType !== 1) return true;
    if (el === document.documentElement || el === document.body) return true;
    if (el.id === 'uac-panel' || (el.closest && el.closest('#uac-panel'))) return true;
    if (/^(VIDEO|AUDIO|SOURCE|TRACK|CANVAS)$/.test(el.nodeName)) return true;
    if (el.closest && el.closest(PLAYER_SEL)) return true;
    if (el.matches && el.matches(CORE_SEL)) return true;
    return false;
  }

  function restoreScroll() {
    setTimeout(function () {
      try {
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
      } catch (_) {}
    }, 50);
  }

  function nuke(el, reason, force) {
    if (!el || el.nodeType !== 1) return;
    if (state.seen.has(el) && !force) return;
    if (isProtected(el, force)) return;
    state.seen.add(el);
    try {
      if (el.remove) el.remove();
      else if (el.parentNode) el.parentNode.removeChild(el);
    } catch (_) {
      try { el.style.setProperty('display', 'none', 'important'); } catch (__) {}
    }
    state.removed++;
    log('removed <' + el.tagName.toLowerCase() + '> by ' + reason);
  }

  /* ========================= 广告证据判定 ========================= */
  function hasAdEvidence(el) {
    try {
      var txt = (el.textContent || '').slice(0, 500);
      if (AD_TEXT_RE.test(txt)) return true;
      var frames = el.querySelectorAll('iframe,embed,object');
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        if (isAdUrl(f.getAttribute('src') || f.getAttribute('data'))) return true;
      }
      var links = el.querySelectorAll('a[href]');
      for (var j = 0; j < links.length; j++) {
        var a = links[j];
        if (isAdUrl(a.href)) return true;
        if (a.getAttribute('rel') && /sponsored|advertisement/.test(a.getAttribute('rel'))) return true;
      }
      var bg = getComputedStyle(el).backgroundImage || '';
      if (AD_HOST_RE.test(bg)) return true;
    } catch (_) {}
    return false;
  }

  function isFloatAd(el) {
    if (el.childElementCount > 60) return false; // 大概率是正常页面布局容器
    var cs;
    try { cs = getComputedStyle(el); } catch (_) { return false; }
    if (!/(fixed|sticky)/.test(cs.position)) return false;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    if (r.width < 70 || r.height < 45) return false;
    var area = (r.width * r.height) / Math.max(1, window.innerWidth * window.innerHeight);
    if (area < 0.015 || area > 0.85) return false;
    var txt = (el.textContent || '').slice(0, 80);
    if (SMALL_UI_RE.test(txt) && r.width * r.height < 9000) return false; // 返回顶部/客服按钮
    var z = parseInt(cs.zIndex, 10) || 0;
    if (z < 5 && area < 0.08) return false;
    return hasAdEvidence(el) || (CFG.aggressive && z >= 100);
  }

  function isInterstitial(el) {
    try {
      var cs = getComputedStyle(el);
      if (!/(fixed|absolute)/.test(cs.position)) return false;
      var r = el.getBoundingClientRect();
      var area = (r.width * r.height) / Math.max(1, window.innerWidth * window.innerHeight);
      if (area < 0.45) return false;
      var t = (el.textContent || '').slice(0, 600);
      if (!AD_TEXT_RE.test(t)) return false;
      if (el.querySelector('video') && !isAdUrl(el.querySelector('video').currentSrc)) return false;
      return true;
    } catch (_) {
      return false;
    }
  }

  function isAntiAdblock(el) {
    var t = (el.textContent || '').slice(0, 300);
    if (!ANTI_ADBLOCK_RE.test(t)) return false;
    try {
      var cs = getComputedStyle(el);
      if (/(fixed|absolute|sticky)/.test(cs.position)) return true;
      if (el.getAttribute('role') === 'dialog' || el.getAttribute('role') === 'alertdialog') return true;
    } catch (_) {}
    return false;
  }

  /* ========================= 单节点扫描 ========================= */
  function scanNode(el) {
    if (!el || el.nodeType !== 1 || state.seen.has(el)) return;

    // 影子 DOM 也纳入监控
    if (el.shadowRoot) watchRoot(el.shadowRoot);

    var tag = el.nodeName;
    var src = (el.getAttribute && (el.getAttribute('src') || el.getAttribute('data'))) || '';

    // 1) 广告网络 iframe / 嵌入对象
    if ((tag === 'IFRAME' || tag === 'FRAME' || tag === 'EMBED' || tag === 'OBJECT') && isAdUrl(src)) {
      nuke(el, 'ad-frame', true); // 播放器内的广告网络 iframe 同样清除
      return;
    }
    // 2) Google AdSense
    if (tag === 'INS' && (el.classList.contains('adsbygoogle') || el.hasAttribute('data-ad-client'))) {
      nuke(el, 'adsense', true);
      return;
    }
    if (el.hasAttribute('data-ad-client') || el.hasAttribute('data-ad-slot') || el.hasAttribute('data-ad-unit')) {
      nuke(el, 'data-ad', true);
      return;
    }

    var name = normName(el);
    var frameLike = /^(IFRAME|FRAME|EMBED|OBJECT)$/.test(tag);
    // 快速预筛：无广告特征、非框架、非 fixed 内联样式、非 dialog 的节点直接跳过
    if (!QUICK_RE.test(name) && !frameLike && !/fixed|sticky/.test(el.getAttribute('style') || '') &&
        !el.hasAttribute('role')) {
      return;
    }

    var toks = tokensOf(name);
    var strong = false, medium = false;
    for (var i = 0; i < toks.length; i++) {
      if (STRONG_TOKEN_RE.test(toks[i])) { strong = true; break; }
      if (MEDIUM_TOKEN_RE.test(toks[i])) medium = true;
    }
    if (strong) { nuke(el, 'strong-class:' + name.slice(0, 60), true); return; }
    if (medium && (hasAdEvidence(el) || CFG.aggressive)) { nuke(el, 'medium-class:' + name.slice(0, 60)); return; }

    if (CFG.floatHeuristic && isFloatAd(el)) { nuke(el, 'float-ad'); return; }
    if (isInterstitial(el)) { nuke(el, 'interstitial', true); restoreScroll(); return; }
    if (CFG.hideAntiAdblockNotice && isAntiAdblock(el)) { nuke(el, 'anti-adblock', true); restoreScroll(); }
  }

  function scanAll(root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll(CANDIDATE_SEL);
    for (var i = 0; i < list.length; i++) scanNode(list[i]);
  }

  function sweep(doc) {
    try {
      scanAll(doc || document);
    } catch (_) {}
  }

  /* ========================= 持续监控 ========================= */
  function onMutation(muts) {
    for (var i = 0; i < muts.length; i++) {
      var m = muts[i];
      if (m.type === 'childList') {
        for (var j = 0; j < m.addedNodes.length; j++) {
          var n = m.addedNodes[j];
          if (n.nodeType === 1) {
            scanNode(n);
            scanAll(n);
          }
        }
      } else if (m.type === 'attributes' && m.target && m.target.id !== 'uac-global-ad-style') {
        scanNode(m.target);
      }
    }
  }

  function watchRoot(root) {
    if (!root || state.roots.has(root)) return;
    state.roots.add(root);
    try {
      var obs = new MutationObserver(onMutation);
      obs.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'id', 'style', 'src', 'href']
      });
    } catch (_) {}
  }

  /* ========================= CSS 层（最先生效） ========================= */
  function injectCSS() {
    var id = 'uac-global-ad-style';
    if (document.getElementById(id)) return;
    var hide = 'display:none!important;visibility:hidden!important;opacity:0!important;' +
      'width:0!important;height:0!important;max-height:0!important;min-height:0!important;' +
      'overflow:hidden!important;pointer-events:none!important;z-index:-2147483648!important;' +
      'position:absolute!important;left:-99999px!important;';
    var selectors = [
      AD_IFRAME_SEL,
      'ins.adsbygoogle,.adsbygoogle,[data-ad-client],[data-ad-slot],[data-ad-unit],[data-ad-format]',
      '[id^="msg-im-"],#msg-im-container,#msg-im-container-wrapper,.ts-outstream-video',
      '[class^="ad-"],[class*=" ad-"],[id^="ad-container"],[id^="ad-"],[id*="popup-ad"],[class*="popup-ad"],[id*="ad-popup"],[class*="ad-popup"]',
      '.pop-box,.popup-ad,.ad-float,.float-ad,.ad-banner,.video-ad,.ad-overlay,.ad-modal,.ad-wrapper,.ad-box',
      'a[href*="popads"],a[href*="exoclick"],a[href*="juicyads"],a[href*="trafficjunky"],a[href*="adsterra"]'
    ].join(',');
    var s = document.createElement('style');
    s.id = id;
    s.textContent = selectors + '{' + hide + '}';
    (document.head || document.documentElement || document).appendChild(s);
  }

  /* ========================= 弹窗拦截 ========================= */
  function shouldBlockPopup(url) {
    if (!CFG.popupBlock) return false;
    var recentClick = Date.now() - state.lastClick < 1500;
    var s = url == null ? '' : String(url);
    if (!s || /^about:blank$/i.test(s)) return !recentClick;
    if (isAdUrl(s)) return true;
    try {
      var u = new URL(s, location.href);
      if (u.hostname === location.hostname) {
        if (AD_PATH_RE.test(u.pathname + u.search)) return true;
        return !recentClick;
      }
      // 跨域弹窗一律拦截（广告站绝大多数跳外链）
      return true;
    } catch (_) {
      return true;
    }
  }

  function installPopupBlocker() {
    var w = null;
    try { w = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window; }
    catch (_) { w = window; }
    var orig = null;
    try { orig = w.open; } catch (_) { orig = window.open; }
    if (typeof orig !== 'function') return;

    function fakeWindow() {
      return {
        closed: true,
        focus: function () {}, blur: function () {}, close: function () {},
        moveTo: function () {}, resizeTo: function () {}, scrollTo: function () {},
        document: {
          write: function () {}, writeln: function () {}, close: function () {},
          open: function () { return this; }
        },
        location: { href: '', replace: function () {}, assign: function () {}, reload: function () {} }
      };
    }
    function patched(url, name, features, replace) {
      if (shouldBlockPopup(url)) {
        log('blocked popup', url);
        return fakeWindow();
      }
      try { return orig.call(w, url, name, features, replace); }
      catch (_) { return fakeWindow(); }
    }
    try { w.open = patched; }
    catch (_) { try { window.open = patched; } catch (__) {} }

    try {
      document.addEventListener('click', function (e) {
        if (e.isTrusted) state.lastClick = Date.now();
        var a = e.target && e.target.closest && e.target.closest('a[href]');
        if (!a) return;
        if (isAdUrl(a.href) || (a.target === '_blank' && AD_PATH_RE.test(a.pathname || ''))) {
          e.preventDefault();
          e.stopImmediatePropagation();
          log('blocked ad link', a.href);
        }
      }, true);
    } catch (_) {}
  }

  /* ========================= 视频广告前贴片（可选） ========================= */
  function installVideoAdSkip() {
    try {
      document.addEventListener('timeupdate', function (e) {
        if (!CFG.videoAdSkip) return;
        var v = e.target;
        if (!v || v.nodeName !== 'VIDEO') return;
        var src = v.currentSrc || v.src || '';
        if (!AD_HOST_RE.test(src) && !/(^|\/)ad(s)?\//i.test(src)) return;
        try {
          if (v.duration > 0 && v.duration < 180 && v.currentTime < v.duration - 0.3) {
            v.currentTime = v.duration;
            log('skipped video ad', src);
          }
        } catch (_) {}
      }, true);
    } catch (_) {}
  }

  /* ========================= 菜单 ========================= */
  function setupMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    function toggle(key, label) {
      GM_registerMenuCommand('UAC · ' + label + '：' + (CFG[key] ? '开' : '关'), function () {
        CFG[key] = !CFG[key];
        saveCfg();
        log(label + ' => ' + CFG[key]);
      });
    }
    try {
      GM_registerMenuCommand('UAC · 立即重新扫描本页', function () {
        state.seen = new WeakSet();
        sweep(document);
      });
      toggle('popupBlock', '弹窗拦截');
      toggle('floatHeuristic', '浮动广告启发式');
      toggle('hideAntiAdblockNotice', '反广告拦截提示清理');
      toggle('videoAdSkip', '视频前贴片跳过');
      toggle('aggressive', '激进模式');
      toggle('debug', '调试日志');
      GM_registerMenuCommand('UAC · 查看清理统计', function () {
        console.info('[UAC] 已清理 ' + state.removed + ' 个广告节点');
      });
    } catch (_) {}
  }

  /* ========================= 启动 ========================= */
  injectCSS();
  installPopupBlocker();
  installVideoAdSkip();
  setupMenu();

  var root = document.documentElement || document;
  watchRoot(root);
  sweep(document);
  setTimeout(function () { sweep(document); }, 300);
  setTimeout(function () { sweep(document); }, 1500);
  document.addEventListener('DOMContentLoaded', function () { sweep(document); }, { once: true });
  window.addEventListener('load', function () { sweep(document); }, { once: true });
  setInterval(function () {
    if (document.readyState !== 'loading') sweep(document);
  }, CFG.scanInterval);

  log('Universal Ad Cleaner started, match all sites');
})();
