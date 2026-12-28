// ==UserScript==
// @name         Universal Floating PiP & Stream Detector (v4.9 Rotate & Fit Fix)
// @namespace    http://tampermonkey.net/
// @version      4.9
// @description  PIP - Enchanted (Fixed 90/270 rotate scaling + Fit/Fill/Stretch/16:9/4:3 modes + Video FAB fix)
// @author       bebeb emi-chan(aka gemini)
// @match        *://*/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    var MSG_CHANNEL = '__UPIP_V49_BRIDGE__';
    var isTopWindow = true;
    try {
        isTopWindow = (window.top === window.self);
    } catch (_) {
        isTopWindow = true;
    }

    function isVideoUrl(url) {
        if (!url || typeof url !== 'string') return false;
        if (url.indexOf('blob:') === 0) return true;
        return /\.(m3u8|mp4|webm|mkv|mov|ts)(\?.*)?$/i.test(url) ||
               /\/(m3u8|hls|manifest|master\.txt|video|stream)/i.test(url);
    }

    function normalizeUrl(url) {
        if (!url || typeof url !== 'string') return '';
        var trimmed = url.trim();
        if (!trimmed) return '';
        if (/^https?:\/\//i.test(trimmed) || trimmed.indexOf('blob:') === 0) return trimmed;
        try {
            var a = document.createElement('a');
            a.href = trimmed;
            return a.href || trimmed;
        } catch (_) {
            return trimmed;
        }
    }

    function isBlobUrl(url) {
        return typeof url === 'string' && url.indexOf('blob:') === 0;
    }

    function isHlsUrl(url) {
        return typeof url === 'string' && url.indexOf('.m3u8') !== -1;
    }

    function isBlobSource(url, sourceType) {
        if (isBlobUrl(url)) return true;
        var st = String(sourceType || '').toLowerCase();
        return st.indexOf('blob') !== -1 || st.indexOf('mse') !== -1;
    }

    function isSameOriginBlob(url) {
        if (!isBlobUrl(url)) return false;
        try {
            var withoutPrefix = url.slice(5);
            var parsed = new URL(withoutPrefix);
            return parsed.origin === window.location.origin;
        } catch (_) {
            return false;
        }
    }

    function isSameOriginMedia(url) {
        if (!url) return false;
        if (isBlobUrl(url)) return isSameOriginBlob(url);
        try {
            var parsed = new URL(url, window.location.href);
            return parsed.origin === window.location.origin;
        } catch (_) {
            return false;
        }
    }

    function forwardVideoToTop(url, sourceType) {
        var fullUrl = normalizeUrl(url);
        if (!fullUrl || fullUrl.length < 6) return;

        if (!isTopWindow && window.top) {
            try {
                window.top.postMessage({
                    __pipBridge: MSG_CHANNEL,
                    action: 'VIDEO_DETECTED',
                    url: fullUrl,
                    sourceType: sourceType || 'Frame'
                }, '*');
            } catch (_) {}
        }

        if (isTopWindow && typeof window.__upipTopRegister === 'function') {
            window.__upipTopRegister(fullUrl, sourceType || 'Stream');
        }
    }

    if (!window.__UPIP_V49_DETECTOR_HOOKED__) {
        window.__UPIP_V49_DETECTOR_HOOKED__ = true;

        try {
            var origFetch = window.fetch;
            if (typeof origFetch === 'function') {
                window.fetch = function () {
                    var args = arguments;
                    try {
                        var reqUrl = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url);
                        if (isVideoUrl(reqUrl)) forwardVideoToTop(reqUrl, 'Fetch');
                    } catch (_) {}
                    return origFetch.apply(this, args).then(function (response) {
                        try {
                            if (response && response.url && isVideoUrl(response.url)) {
                                forwardVideoToTop(response.url, 'Fetch');
                            }
                        } catch (_) {}
                        return response;
                    });
                };
            }
        } catch (_) {}

        try {
            var origXHROpen = XMLHttpRequest.prototype.open;
            XMLHttpRequest.prototype.open = function (method, url) {
                try {
                    if (isVideoUrl(url)) forwardVideoToTop(url, 'XHR');
                } catch (_) {}
                return origXHROpen.apply(this, arguments);
            };
        } catch (_) {}

        try {
            if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
                var origCreateObjectURL = URL.createObjectURL;
                URL.createObjectURL = function (obj) {
                    var blobUrl = origCreateObjectURL.apply(this, arguments);
                    try {
                        if (obj && typeof MediaSource !== 'undefined' && obj instanceof MediaSource) {
                            forwardVideoToTop(blobUrl, 'MSE-Blob');
                        } else if (obj && typeof Blob !== 'undefined' && obj instanceof Blob) {
                            if (!obj.type || obj.type.indexOf('video/') === 0 || obj.size > 1024 * 1024) {
                                forwardVideoToTop(blobUrl, 'Blob');
                            }
                        }
                    } catch (_) {}
                    return blobUrl;
                };
            }
        } catch (_) {}

        document.addEventListener('play', function (e) {
            try {
                var target = e.target;
                if (target && (target.tagName === 'VIDEO' || target.tagName === 'SOURCE')) {
                    var src = target.currentSrc || target.src || target.getAttribute('src');
                    if (src) forwardVideoToTop(src, isBlobUrl(src) ? 'BlobPlay' : 'VideoPlay');
                }
            } catch (_) {}
        }, true);

        setInterval(function () {
            try {
                var els = document.querySelectorAll('video, source');
                for (var i = 0; i < els.length; i++) {
                    var src = els[i].currentSrc || els[i].src || els[i].getAttribute('src');
                    if (src) forwardVideoToTop(src, isBlobUrl(src) ? 'BlobDOM' : 'DOM');
                }
                var links = document.querySelectorAll('a[href]');
                for (var j = 0; j < links.length; j++) {
                    if (isVideoUrl(links[j].href)) forwardVideoToTop(links[j].href, 'Link');
                }
            } catch (_) {}
        }, 1200);
    }

    if (!isTopWindow) return;
    if (window.__UNIVERSAL_PIP_V49_TOP_LOADED__) return;
    window.__UNIVERSAL_PIP_V49_TOP_LOADED__ = true;

    var SCALE_MODES = ['fit', 'fill', 'stretch', '16:9', '4:3'];
    var SCALE_LABELS = {
        'fit': 'Fit',
        'fill': 'Fill',
        'stretch': 'Stretch',
        '16:9': '16:9',
        '4:3': '4:3'
    };

    function safeGetVal(key, defVal) {
        try {
            if (!window.localStorage) return defVal;
            var raw = window.localStorage.getItem(key);
            if (raw === null || raw === undefined) return defVal;
            return JSON.parse(raw);
        } catch (_) {
            return defVal;
        }
    }

    function safeSetVal(key, val) {
        try {
            if (window.localStorage) {
                window.localStorage.setItem(key, JSON.stringify(val));
            }
        } catch (_) {}
    }

    var hlsLoadingPromise = null;
    function ensureHlsLibrary() {
        if (typeof window.Hls !== 'undefined') return Promise.resolve(window.Hls);
        if (hlsLoadingPromise) return hlsLoadingPromise;
        hlsLoadingPromise = new Promise(function (resolve) {
            try {
                var s = document.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
                s.async = true;
                s.onload = function () { resolve(window.Hls || null); };
                s.onerror = function () { resolve(null); };
                (document.head || document.documentElement).appendChild(s);
            } catch (_) {
                resolve(null);
            }
        });
        return hlsLoadingPromise;
    }

    var savedScale = safeGetVal('upip_v49_scale_mode', 'fit');
    if (SCALE_MODES.indexOf(savedScale) === -1) savedScale = 'fit';

    var CONFIG = {
        autoOpen: safeGetVal('upip_v49_auto_open', true),
        renderMode: safeGetVal('upip_v49_render_mode', 'hardware'),
        scaleMode: savedScale,
        muted: false,
        rotation: 0,
        locked: false,
        fullscreen: false,
        width: 240,
        height: 135,
        tx: 16,
        ty: 240,
        savedRect: null,
        savedPageOverflowHtml: '',
        savedPageOverflowBody: '',
        savedPageTouchHtml: '',
        savedPageTouchBody: ''
    };

    var detectedVideos = new Map();
    var hlsInstance = null;
    var swAnimFrame = null;
    var currentVideoUrl = '';
    var currentCorsMode = 'none';
    var isPiPOpen = false;
    var eventsBound = false;
    var lastPlayPauseToggleAt = 0;
    var userPausedManually = false;
    var autoPlayClickedOnce = false;
    var autoPlayTimer = null;
    var seekRecoverTimer = null;
    var wasPlayingBeforeSeek = false;
    var canvasCorsBlocked = false;
    var barHideTimer = null;
    var isSeekingBar = false;
    var lastFabToggleAt = 0;

    var STYLE_TEXT = [
        '#upip-fab{position:fixed!important;bottom:74px!important;right:16px!important;z-index:2147483647!important;background:#14141a!important;color:#ffffff!important;border:1.5px solid rgba(255,255,255,0.45)!important;border-radius:999px!important;padding:8px 13px!important;font-family:system-ui,-apple-system,sans-serif!important;font-size:12px!important;font-weight:700!important;line-height:1.2!important;display:flex!important;align-items:center!important;gap:6px!important;box-shadow:0 6px 20px rgba(0,0,0,0.65)!important;cursor:pointer!important;user-select:none!important;-webkit-user-select:none!important;touch-action:manipulation!important;pointer-events:auto!important;}',
        '#upip-fab *{pointer-events:none!important;}',
        '#upip-fab-badge{background:#ff3b30!important;color:#ffffff!important;border-radius:999px!important;padding:1px 6px!important;font-size:10px!important;font-weight:700!important;}',
        '#upip-menu{position:fixed!important;bottom:120px!important;right:16px!important;width:305px!important;max-width:90vw!important;max-height:55vh!important;background:rgba(20,20,26,0.98)!important;color:#f5f5f7!important;border:1px solid rgba(255,255,255,0.2)!important;border-radius:12px!important;z-index:2147483647!important;display:none;flex-direction:column!important;font-family:system-ui,-apple-system,sans-serif!important;font-size:12px!important;box-shadow:0 10px 32px rgba(0,0,0,0.75)!important;overflow:hidden!important;pointer-events:auto!important;}',
        '#upip-menu.open{display:flex!important;}',
        '#upip-menu-header{padding:9px 11px!important;background:rgba(255,255,255,0.06)!important;display:flex!important;justify-content:space-between!important;align-items:center!important;border-bottom:1px solid rgba(255,255,255,0.12)!important;gap:6px!important;}',
        '#upip-menu-list{overflow-y:auto!important;padding:8px!important;display:flex!important;flex-direction:column!important;gap:6px!important;}',
        '.upip-item{background:rgba(255,255,255,0.06)!important;padding:8px!important;border-radius:8px!important;cursor:pointer!important;display:flex!important;flex-direction:column!important;gap:4px!important;border:1px solid rgba(255,255,255,0.08)!important;}',
        '.upip-item.blob-manual{border-color:rgba(255,159,10,0.45)!important;background:rgba(255,159,10,0.08)!important;}',
        '.upip-item:active,.upip-item:hover{background:rgba(10,132,255,0.25)!important;border-color:rgba(10,132,255,0.6)!important;}',
        '.upip-item-top{display:flex!important;justify-content:space-between!important;font-weight:700!important;font-size:11px!important;color:#64d2ff!important;}',
        '.upip-item.blob-manual .upip-item-top{color:#ffd60a!important;}',
        '.upip-item-url{word-break:break-all!important;font-size:10px!important;color:#d1d1d6!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden!important;}',
        '#upip-container{position:fixed!important;top:0!important;left:0!important;width:240px;height:135px;z-index:2147483647!important;background:#000000!important;border-radius:10px!important;box-shadow:0 12px 36px rgba(0,0,0,0.85)!important;border:1px solid rgba(255,255,255,0.3)!important;overflow:visible!important;touch-action:none!important;user-select:none!important;-webkit-user-select:none!important;will-change:transform;font-family:system-ui,-apple-system,sans-serif!important;}',
        '#upip-container.closed{display:none!important;}',
        '#upip-container.is-fullscreen{border-radius:0!important;border:none!important;}',
        '#upip-top-controls{position:absolute;top:-34px;left:0;right:0;display:flex;align-items:center;justify-content:space-between;gap:4px;pointer-events:none;}',
        '#upip-container.is-fullscreen #upip-top-controls{top:10px;left:10px;right:10px;z-index:10;}',
        '#upip-top-controls.locked-mode{top:4px;left:4px;right:auto;}',
        '.upip-ctrl-group{display:flex;align-items:center;gap:3px;pointer-events:auto;flex-wrap:wrap;}',
        '#upip-drag-handle{background:#0a84ff!important;color:#ffffff!important;border:1px solid rgba(255,255,255,0.35)!important;border-radius:6px!important;padding:3px 8px!important;font-size:11px!important;font-weight:700!important;cursor:grab!important;touch-action:none!important;}',
        '#upip-video-wrapper{position:relative;width:100%;height:100%;border-radius:10px;overflow:hidden!important;background:#000000!important;display:flex;align-items:center;justify-content:center;}',
        '#upip-container.is-fullscreen #upip-video-wrapper{border-radius:0!important;}',
        '.upip-media-el{position:absolute!important;top:50%!important;left:50%!important;transform-origin:center center!important;pointer-events:none!important;transition:transform 0.14s ease,width 0.14s ease,height 0.14s ease;}',
        '#upip-canvas{display:none;}',
        '#upip-bottom-bar{position:absolute;left:0;right:0;bottom:0;padding:5px 7px;background:linear-gradient(to top,rgba(0,0,0,0.88),rgba(0,0,0,0.35),transparent);display:flex;flex-direction:column;gap:3px;z-index:4;opacity:1;transition:opacity 0.2s ease;}',
        '#upip-bottom-bar.auto-hidden{opacity:0;pointer-events:none;}',
        '#upip-bottom-bar.hidden,#upip-top-controls.locked-mode .upip-hide-lock,#upip-resize-handle.locked-hide,#upip-container.is-fullscreen #upip-resize-handle,#upip-container.is-fullscreen #upip-drag-handle{display:none!important;}',
        '#upip-action-bar{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-top:1px;}',
        '.upip-bar-btn{background:rgba(28,28,36,0.94)!important;color:#ffffff!important;border:1px solid rgba(255,255,255,0.25)!important;border-radius:6px!important;padding:2px 7px!important;font-size:11px!important;font-weight:700!important;line-height:1.25!important;cursor:pointer!important;display:inline-flex;align-items:center;justify-content:center;gap:3px;}',
        '.upip-bar-btn:active{background:rgba(10,132,255,0.65)!important;}',
        '.upip-bar-btn.active{background:#ff9f0a!important;color:#000000!important;}',
        '.upip-btn{background:rgba(24,24,30,0.92)!important;color:#ffffff!important;border:1px solid rgba(255,255,255,0.22)!important;border-radius:6px!important;padding:3px 6px!important;font-size:10px!important;line-height:1.2!important;cursor:pointer!important;display:inline-flex;align-items:center;justify-content:center;}',
        '.upip-btn:active{background:rgba(255,255,255,0.35)!important;}',
        '.upip-btn.active{background:#ff9f0a!important;color:#000000!important;font-weight:700!important;}',
        '#upip-seek{width:100%;height:4px;accent-color:#0a84ff;cursor:pointer;margin:0;}',
        '#upip-resize-handle{position:absolute;right:-4px;bottom:-4px;width:22px;height:22px;border-radius:6px;background:rgba(255,255,255,0.25);border:1px solid rgba(255,255,255,0.5);cursor:nwse-resize;touch-action:none!important;z-index:6;}',
        '#upip-toast{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(0,0,0,0.85);color:#ffffff;padding:6px 12px;border-radius:8px;font-size:12px;font-weight:600;pointer-events:none;opacity:0;transition:opacity 0.12s ease;z-index:8;white-space:nowrap;border:1px solid rgba(255,255,255,0.16);}'
    ].join('');

    function toggleMenuSafely(e) {
        if (e) {
            if (typeof e.preventDefault === 'function' && e.type === 'touchend') e.preventDefault();
            if (typeof e.stopPropagation === 'function') e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        }
        var now = Date.now();
        if (now - lastFabToggleAt < 250) return;
        lastFabToggleAt = now;
        var menu = document.getElementById('upip-menu');
        if (menu) {
            menu.classList.toggle('open');
        }
    }

    function wakeBottomBar(delayMs) {
        var ms = typeof delayMs === 'number' ? delayMs : 3000;
        var bottomBar = document.getElementById('upip-bottom-bar');
        if (!bottomBar) return;
        bottomBar.classList.remove('auto-hidden');
        clearTimeout(barHideTimer);
        if (ms > 0) {
            barHideTimer = setTimeout(function () {
                if (!isSeekingBar && !CONFIG.locked) {
                    bottomBar.classList.add('auto-hidden');
                }
            }, ms);
        }
    }

    function unlockWebpageScroll() {
        try {
            var html = document.documentElement;
            var body = document.body;
            if (html) {
                if (html.style.overflow === 'hidden') html.style.overflow = CONFIG.savedPageOverflowHtml || '';
                if (html.style.overflowY === 'hidden') html.style.overflowY = '';
                if (html.style.touchAction === 'none') html.style.touchAction = CONFIG.savedPageTouchHtml || 'auto';
            }
            if (body) {
                if (body.style.overflow === 'hidden') body.style.overflow = CONFIG.savedPageOverflowBody || '';
                if (body.style.overflowY === 'hidden') body.style.overflowY = '';
                if (body.style.position === 'fixed') body.style.position = '';
                if (body.style.touchAction === 'none') body.style.touchAction = CONFIG.savedPageTouchBody || 'auto';
            }
        } catch (_) {}
    }

    function getTopTarget() {
        return document.body || document.documentElement;
    }

    function ensureTopStyle() {
        try {
            var host = document.head || document.documentElement || document.body;
            if (!host) return false;
            if (!document.getElementById('upip-v49-style')) {
                var style = document.createElement('style');
                style.id = 'upip-v49-style';
                style.type = 'text/css';
                style.appendChild(document.createTextNode(STYLE_TEXT));
                host.appendChild(style);
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    function initTopDOM() {
        try {
            var target = getTopTarget();
            if (!target) return;
            ensureTopStyle();

            if (!document.getElementById('upip-fab')) {
                var fab = document.createElement('button');
                fab.id = 'upip-fab';
                fab.type = 'button';
                fab.setAttribute('aria-label', 'Video Terdeteksi');
                fab.innerHTML = '<span>🎬 Video</span><span id="upip-fab-badge">0</span>';
                fab.addEventListener('touchend', toggleMenuSafely, { capture: true, passive: false });
                fab.addEventListener('click', toggleMenuSafely, true);
                target.appendChild(fab);
            }

            if (!document.getElementById('upip-menu')) {
                var menu = document.createElement('div');
                menu.id = 'upip-menu';
                menu.innerHTML =
                    '<div id="upip-menu-header">' +
                        '<strong>Video Terdeteksi</strong>' +
                        '<div style="display:flex;gap:6px;align-items:center;">' +
                            '<label style="display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer;">' +
                                '<input type="checkbox" id="upip-auto-toggle" ' + (CONFIG.autoOpen ? 'checked' : '') + '> Auto-Open' +
                            '</label>' +
                            '<button id="upip-scan-btn" class="upip-btn" type="button" title="Scan">🔄</button>' +
                            '<button id="upip-menu-close" class="upip-btn" type="button">✕</button>' +
                        '</div>' +
                    '</div>' +
                    '<div id="upip-menu-list">' +
                        '<div style="color:#8e8e93;text-align:center;padding:12px;">Belum ada stream/video terdeteksi...</div>' +
                    '</div>';
                target.appendChild(menu);
            }

            if (!document.getElementById('upip-container')) {
                var el = document.createElement('div');
                el.id = 'upip-container';
                el.className = 'closed';
                el.innerHTML =
                    '<div id="upip-top-controls">' +
                        '<div class="upip-ctrl-group">' +
                            '<button id="upip-drag-handle" class="upip-hide-lock" type="button" title="Seret PiP">✥</button>' +
                            '<button id="upip-render-btn" class="upip-btn upip-hide-lock" type="button">' + (CONFIG.renderMode === 'hardware' ? '⚡ HW' : '🧠 SW') + '</button>' +
                            '<button id="upip-rotate-btn" class="upip-btn upip-hide-lock" type="button">🔄 0°</button>' +
                            '<button id="upip-scale-btn" class="upip-btn upip-hide-lock" type="button">📐 ' + SCALE_LABELS[CONFIG.scaleMode] + '</button>' +
                            '<button id="upip-lock-btn" class="upip-btn" type="button">🔓</button>' +
                        '</div>' +
                        '<div class="upip-ctrl-group upip-hide-lock">' +
                            '<button id="upip-share-btn" class="upip-btn" type="button">📤</button>' +
                            '<button id="upip-close-btn" class="upip-btn" type="button" style="background:rgba(255,59,48,0.88)!important;">✕</button>' +
                        '</div>' +
                    '</div>' +
                    '<div id="upip-video-wrapper">' +
                        '<video id="upip-video" class="upip-media-el" autoplay playsinline webkit-playsinline preload="metadata"></video>' +
                        '<canvas id="upip-canvas" class="upip-media-el"></canvas>' +
                        '<div id="upip-toast"></div>' +
                    '</div>' +
                    '<div id="upip-bottom-bar">' +
                        '<input type="range" id="upip-seek" min="0" max="100" value="0" step="0.1">' +
                        '<span id="upip-time" style="font-size:10px;color:#e5e5ea;">00:00 / 00:00</span>' +
                        '<div id="upip-action-bar">' +
                            '<button id="upip-bar-play-btn" class="upip-bar-btn" type="button" title="Play / Pause">▶ Play</button>' +
                            '<button id="upip-bar-mute-btn" class="upip-bar-btn" type="button" title="Suara">🔊</button>' +
                            '<button id="upip-fullscreen-btn" class="upip-bar-btn" type="button" title="Fullscreen">⛶</button>' +
                        '</div>' +
                    '</div>' +
                    '<div id="upip-resize-handle"></div>';
                target.appendChild(el);
                clampAndApplyBox();
                updateMenuUI();
            }

            if (!eventsBound && document.getElementById('upip-fab') && document.getElementById('upip-container')) {
                eventsBound = true;
                bindEvents();
            }
        } catch (_) {}
    }

    function isAutoOpenEligible(url, sourceType) {
        if (isBlobSource(url, sourceType)) return false;
        var st = String(sourceType || '').toLowerCase();
        return st === 'dom' || st === 'link' || st === 'manualscan' || isHlsUrl(url) || /\.(mp4|webm|mkv|mov)(\?.*)?$/i.test(url);
    }

    window.__upipTopRegister = function (url, sourceType) {
        if (!url || typeof url !== 'string' || url.length < 6) return;
        if (/\.ts(\?|$)/i.test(url) && Array.from(detectedVideos.keys()).some(function (u) { return isHlsUrl(u); })) {
            return;
        }

        var blobOnly = isBlobSource(url, sourceType);
        var isNew = !detectedVideos.has(url);
        var label = isHlsUrl(url) ? 'HLS (.m3u8)' : (blobOnly ? 'Blob Stream (Manual)' : (sourceType || 'Stream'));
        detectedVideos.set(url, {
            url: url,
            type: label,
            isBlob: blobOnly,
            time: new Date().toLocaleTimeString()
        });

        initTopDOM();
        updateMenuUI();

        if (isNew && CONFIG.autoOpen && !isPiPOpen && isAutoOpenEligible(url, sourceType)) {
            openPiP(url, true);
        }
    };

    window.addEventListener('message', function (event) {
        var data = event.data;
        if (!data || data.__pipBridge !== MSG_CHANNEL) return;
        if (data.action === 'VIDEO_DETECTED' && data.url) {
            window.__upipTopRegister(data.url, data.sourceType || 'Frame');
        }
    }, true);

    function updateMenuUI() {
        var badge = document.getElementById('upip-fab-badge');
        var list = document.getElementById('upip-menu-list');
        if (!badge || !list) return;

        badge.textContent = String(detectedVideos.size);
        if (detectedVideos.size === 0) {
            list.innerHTML = '<div style="color:#8e8e93;text-align:center;padding:12px;">Belum ada stream/video terdeteksi...</div>';
            return;
        }

        list.innerHTML = '';
        Array.from(detectedVideos.values()).reverse().forEach(function (item) {
            var div = document.createElement('div');
            div.className = 'upip-item' + (item.isBlob ? ' blob-manual' : '');
            div.innerHTML =
                '<div class="upip-item-top">' +
                    '<span>' + (item.isBlob ? '🖐 ' : '▶ ') + item.type + '</span>' +
                    '<span>' + item.time + '</span>' +
                '</div>' +
                '<div class="upip-item-url">' + item.url + '</div>';
            div.addEventListener('click', function () {
                openPiP(item.url, true);
                var menuEl = document.getElementById('upip-menu');
                if (menuEl) menuEl.classList.remove('open');
            });
            list.appendChild(div);
        });
    }

    function clampAndApplyBox() {
        var container = document.getElementById('upip-container');
        if (!container) return;

        var vw = window.innerWidth || document.documentElement.clientWidth || 360;
        var vh = window.innerHeight || document.documentElement.clientHeight || 640;

        if (CONFIG.fullscreen) {
            container.classList.add('is-fullscreen');
            container.style.width = vw + 'px';
            container.style.height = vh + 'px';
            container.style.transform = 'translate3d(0px, 0px, 0)';
            return;
        }

        container.classList.remove('is-fullscreen');
        CONFIG.width = Math.max(120, Math.min(vw - 8, CONFIG.width));
        CONFIG.height = Math.max(75, Math.min(vh - 50, CONFIG.height));
        CONFIG.tx = Math.max(4, Math.min(vw - CONFIG.width - 4, CONFIG.tx));
        CONFIG.ty = Math.max(36, Math.min(vh - CONFIG.height - 6, CONFIG.ty));

        container.style.width = CONFIG.width + 'px';
        container.style.height = CONFIG.height + 'px';
        container.style.transform = 'translate3d(' + CONFIG.tx + 'px, ' + CONFIG.ty + 'px, 0)';
    }

    function toggleFullscreen(forceState) {
        var container = document.getElementById('upip-container');
        var fsBtn = document.getElementById('upip-fullscreen-btn');
        if (!container) return;

        var nextState = typeof forceState === 'boolean' ? forceState : !CONFIG.fullscreen;
        if (nextState && !CONFIG.fullscreen) {
            CONFIG.savedRect = { width: CONFIG.width, height: CONFIG.height, tx: CONFIG.tx, ty: CONFIG.ty };
            CONFIG.savedPageOverflowHtml = (document.documentElement && document.documentElement.style.overflow) || '';
            CONFIG.savedPageOverflowBody = (document.body && document.body.style.overflow) || '';
            CONFIG.savedPageTouchHtml = (document.documentElement && document.documentElement.style.touchAction) || '';
            CONFIG.savedPageTouchBody = (document.body && document.body.style.touchAction) || '';
            CONFIG.fullscreen = true;
            if (fsBtn) fsBtn.classList.add('active');
            wakeBottomBar(3000);
            showToast('Fullscreen • 2x Tap: ◀ -10s | ▶ +10s | Tengah Pause');
        } else if (!nextState && CONFIG.fullscreen) {
            CONFIG.fullscreen = false;
            if (fsBtn) fsBtn.classList.remove('active');
            if (CONFIG.savedRect) {
                CONFIG.width = CONFIG.savedRect.width;
                CONFIG.height = CONFIG.savedRect.height;
                CONFIG.tx = CONFIG.savedRect.tx;
                CONFIG.ty = CONFIG.savedRect.ty;
            }
            if (document.fullscreenElement && document.exitFullscreen) {
                try { document.exitFullscreen(); } catch (_) {}
            }
            unlockWebpageScroll();
            wakeBottomBar(3000);
            showToast('Keluar Fullscreen');
        }
        clampAndApplyBox();
        applyRotationTransform();
        if (!CONFIG.fullscreen) unlockWebpageScroll();
    }

    function syncPlayPauseUI() {
        var video = document.getElementById('upip-video');
        var barPlayBtn = document.getElementById('upip-bar-play-btn');
        var isPlaying = !!(video && !video.paused && !video.ended);
        if (barPlayBtn) {
            barPlayBtn.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
            barPlayBtn.classList.toggle('active', isPlaying);
        }
    }

    function syncMuteUI() {
        var video = document.getElementById('upip-video');
        var barMuteBtn = document.getElementById('upip-bar-mute-btn');
        var effectiveMuted = video ? !!video.muted : !!CONFIG.muted;
        if (barMuteBtn) {
            barMuteBtn.textContent = effectiveMuted ? '🔇' : '🔊';
            barMuteBtn.classList.toggle('active', effectiveMuted);
        }
    }

    function setMutedState(mute, showMsg) {
        var video = document.getElementById('upip-video');
        CONFIG.muted = !!mute;
        if (video) video.muted = CONFIG.muted;
        syncMuteUI();
        if (showMsg) showToast(CONFIG.muted ? '🔇 Suara Dimatikan' : '🔊 Suara Aktif');
    }

    function canUseSoftwareCanvas(video, url) {
        if (CONFIG.renderMode !== 'software' || canvasCorsBlocked || !video) return false;
        if (isBlobUrl(url)) {
            return isSameOriginBlob(url);
        }
        var crossOrigin = video.getAttribute('crossorigin');
        return isSameOriginMedia(url) || crossOrigin === 'anonymous' || crossOrigin === 'use-credentials';
    }

    function computeAspectRatio(video, canvas, mode) {
        var vw = (video && video.videoWidth) || (canvas && canvas.width) || 16;
        var vh = (video && video.videoHeight) || (canvas && canvas.height) || 9;
        var natRatio = vw / Math.max(1, vh);

        if (mode === '16:9') return 16 / 9;
        if (mode === '4:3') return 4 / 3;
        return natRatio;
    }

    function applyRotationTransform() {
        var wrapper = document.getElementById('upip-video-wrapper');
        var video = document.getElementById('upip-video');
        var canvas = document.getElementById('upip-canvas');
        if (!wrapper || !video || !canvas) return;

        var boxW = Math.max(1, wrapper.clientWidth || CONFIG.width);
        var boxH = Math.max(1, wrapper.clientHeight || CONFIG.height);
        var rot = ((CONFIG.rotation % 360) + 360) % 360;
        var swapped = (rot === 90 || rot === 270);

        // Dimensi kotak target setelah rotasi
        var effBoxW = swapped ? boxH : boxW;
        var effBoxH = swapped ? boxW : boxH;

        var mode = CONFIG.scaleMode || 'fit';
        var ratio = computeAspectRatio(video, canvas, mode);

        var targetW = effBoxW;
        var targetH = effBoxH;

        if (mode === 'stretch') {
            targetW = effBoxW;
            targetH = effBoxH;
        } else if (mode === 'fill') {
            if (effBoxW / effBoxH > ratio) {
                targetW = effBoxW;
                targetH = effBoxW / ratio;
            } else {
                targetH = effBoxH;
                targetW = effBoxH * ratio;
            }
        } else {
            // 'fit', '16:9', '4:3' -> muat penuh di dalam kotak tanpa terpotong
            if (effBoxW / effBoxH > ratio) {
                targetH = effBoxH;
                targetW = effBoxH * ratio;
            } else {
                targetW = effBoxW;
                targetH = effBoxW / ratio;
            }
        }

        var useCanvas = canUseSoftwareCanvas(video, currentVideoUrl);
        var activeEl = useCanvas ? canvas : video;
        var inactiveEl = useCanvas ? video : canvas;

        activeEl.style.width = Math.round(targetW) + 'px';
        activeEl.style.height = Math.round(targetH) + 'px';
        activeEl.style.maxWidth = 'none';
        activeEl.style.maxHeight = 'none';
        activeEl.style.transform = 'translate(-50%, -50%) rotate(' + rot + 'deg)';

        inactiveEl.style.transform = 'translate(-50%, -50%) rotate(' + rot + 'deg)';
    }

    function startSoftwareRenderLoop() {
        var video = document.getElementById('upip-video');
        var canvas = document.getElementById('upip-canvas');
        if (!video || !canvas) return;
        var ctx = canvas.getContext('2d', { willReadFrequently: true });

        function step() {
            if (!canUseSoftwareCanvas(video, currentVideoUrl) || !isPiPOpen) return;
            if (!video.seeking && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
                try {
                    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
                        canvas.width = video.videoWidth;
                        canvas.height = video.videoHeight;
                        applyRotationTransform();
                    }
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                } catch (_) {
                    canvasCorsBlocked = true;
                    applyRenderMode();
                    return;
                }
            }
            swAnimFrame = requestAnimationFrame(step);
        }

        cancelAnimationFrame(swAnimFrame);
        step();
    }

    function applyRenderMode() {
        var video = document.getElementById('upip-video');
        var canvas = document.getElementById('upip-canvas');
        var btn = document.getElementById('upip-render-btn');
        if (!video || !canvas || !btn) return;

        cancelAnimationFrame(swAnimFrame);
        if (canUseSoftwareCanvas(video, currentVideoUrl)) {
            video.style.display = 'none';
            canvas.style.display = 'block';
            btn.textContent = '🧠 SW';
            startSoftwareRenderLoop();
        } else {
            canvas.style.display = 'none';
            video.style.display = 'block';
            btn.textContent = CONFIG.renderMode === 'software' ? '🧠 HW*' : '⚡ HW';
        }
        applyRotationTransform();
        safeSetVal('upip_v49_render_mode', CONFIG.renderMode);
    }

    function triggerPlayAttempt(video) {
        if (!video || !isPiPOpen || userPausedManually) return;
        if (hlsInstance && typeof hlsInstance.startLoad === 'function') {
            try { hlsInstance.startLoad(); } catch (_) {}
        }
        video.muted = !!CONFIG.muted;
        syncMuteUI();
        var p = video.play();
        if (p && typeof p.then === 'function') {
            p.then(function () {
                syncMuteUI();
                syncPlayPauseUI();
            }).catch(function () {
                if (!isPiPOpen || userPausedManually) return;
                video.muted = true;
                syncMuteUI();
                var mp = video.play();
                if (mp && typeof mp.then === 'function') {
                    mp.then(function () {
                        syncPlayPauseUI();
                        showToast('🔇 Autoplay Mute (ketuk 🔊 utk suara)');
                    }).catch(function () {
                        syncPlayPauseUI();
                    });
                }
            });
        }
    }

    function runPlayButtonOnceWhenLoaded(video) {
        if (!video || !isPiPOpen || userPausedManually || autoPlayClickedOnce) return;
        if (!video.paused && !video.ended) {
            autoPlayClickedOnce = true;
            syncPlayPauseUI();
            return;
        }
        autoPlayClickedOnce = true;
        clearTimeout(autoPlayTimer);
        triggerPlayAttempt(video);
    }

    function schedulePlayButtonOnce(video) {
        if (!video || !isPiPOpen || userPausedManually || autoPlayClickedOnce) return;
        clearTimeout(autoPlayTimer);
        autoPlayTimer = setTimeout(function () {
            runPlayButtonOnceWhenLoaded(video);
        }, 120);
    }

    function performSafeSeek(targetSec) {
        var video = document.getElementById('upip-video');
        var seek = document.getElementById('upip-seek');
        if (!video || !isFinite(targetSec) || targetSec < 0) return;

        var dur = isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
        var clamped = Math.max(0, Math.min(dur, targetSec));
        wasPlayingBeforeSeek = !video.paused && !video.ended && !userPausedManually;

        try {
            if (hlsInstance && typeof hlsInstance.startLoad === 'function') {
                hlsInstance.startLoad(clamped);
            }
            if (typeof video.fastSeek === 'function' && !isHlsUrl(currentVideoUrl) && Math.abs((video.currentTime || 0) - clamped) > 5) {
                video.fastSeek(clamped);
            } else {
                video.currentTime = clamped;
            }
            if (seek && isFinite(dur)) {
                seek.value = (clamped / dur) * 100;
            }
        } catch (_) {}

        clearTimeout(seekRecoverTimer);
        seekRecoverTimer = setTimeout(function () {
            if (!isPiPOpen || userPausedManually) return;
            if (wasPlayingBeforeSeek && video.paused) {
                triggerPlayAttempt(video);
            }
            if (hlsInstance && typeof hlsInstance.startLoad === 'function') {
                try { hlsInstance.startLoad(video.currentTime || clamped); } catch (_) {}
            }
        }, 700);
    }

    function attachVideoSource(video, url, corsMode, shouldAutoplay) {
        if (hlsInstance) {
            try { hlsInstance.destroy(); } catch (_) {}
            hlsInstance = null;
        }

        currentCorsMode = corsMode || 'none';
        try {
            video.pause();
            if (currentCorsMode === 'none') {
                video.removeAttribute('crossorigin');
            } else {
                video.setAttribute('crossorigin', currentCorsMode);
            }
        } catch (_) {}

        if (shouldAutoplay) {
            var onVideoLoaded = function () { schedulePlayButtonOnce(video); };
            video.addEventListener('loadedmetadata', onVideoLoaded, { once: true });
            video.addEventListener('loadeddata', onVideoLoaded, { once: true });
            video.addEventListener('canplay', onVideoLoaded, { once: true });
        }

        if (isHlsUrl(url)) {
            ensureHlsLibrary().then(function (HlsLib) {
                if (!isPiPOpen || currentVideoUrl !== url) return;
                if (HlsLib && HlsLib.isSupported()) {
                    var hlsConfig = {
                        enableWorker: CONFIG.renderMode === 'software',
                        autoStartLoad: true,
                        maxBufferLength: 40,
                        maxMaxBufferLength: 90,
                        backBufferLength: 20,
                        capLevelToPlayerSize: true
                    };
                    if (currentCorsMode !== 'none') {
                        hlsConfig.xhrSetup = function (xhr) {
                            xhr.withCredentials = (currentCorsMode === 'use-credentials');
                        };
                    }
                    hlsInstance = new HlsLib(hlsConfig);
                    hlsInstance.loadSource(url);
                    hlsInstance.attachMedia(video);
                    hlsInstance.on(HlsLib.Events.MANIFEST_PARSED, function () {
                        if (shouldAutoplay) schedulePlayButtonOnce(video);
                    });
                    hlsInstance.on(HlsLib.Events.ERROR, function (_ev, data) {
                        if (!data || !data.fatal || !hlsInstance) return;
                        if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR) {
                            try { hlsInstance.startLoad(); } catch (_) {}
                        } else if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR) {
                            try { hlsInstance.recoverMediaError(); } catch (_) {}
                        }
                    });
                } else {
                    video.src = url;
                    video.load();
                }
            });
        } else {
            video.src = url;
            video.load();
            if (shouldAutoplay) {
                setTimeout(function () {
                    if (isPiPOpen && currentVideoUrl === url && video.paused && !userPausedManually) {
                        triggerPlayAttempt(video);
                    }
                }, 250);
            }
        }
    }

    function retryWithCorsFallback(video) {
        if (!isPiPOpen || !currentVideoUrl || isBlobUrl(currentVideoUrl)) {
            showToast('⚠️ Blob/Stream tidak bisa diputar (CORS/MSE)');
            return false;
        }
        if (currentCorsMode === 'none') {
            canvasCorsBlocked = false;
            showToast('↻ Coba CORS anonymous...');
            attachVideoSource(video, currentVideoUrl, 'anonymous', !userPausedManually);
            applyRenderMode();
            return true;
        }
        if (currentCorsMode === 'anonymous') {
            canvasCorsBlocked = false;
            showToast('↻ Coba CORS credentials...');
            attachVideoSource(video, currentVideoUrl, 'use-credentials', !userPausedManually);
            applyRenderMode();
            return true;
        }
        canvasCorsBlocked = true;
        currentCorsMode = 'none';
        showToast('↻ Fallback non-CORS (HW)');
        attachVideoSource(video, currentVideoUrl, 'none', !userPausedManually);
        applyRenderMode();
        return true;
    }

    function closePiPSession() {
        clearTimeout(autoPlayTimer);
        clearTimeout(seekRecoverTimer);
        clearTimeout(barHideTimer);
        if (CONFIG.fullscreen) toggleFullscreen(false);
        cancelAnimationFrame(swAnimFrame);

        var video = document.getElementById('upip-video');
        var container = document.getElementById('upip-container');
        if (video) {
            try {
                video.pause();
                video.removeAttribute('src');
                video.removeAttribute('crossorigin');
                video.load();
            } catch (_) {}
        }
        if (hlsInstance) {
            try { hlsInstance.destroy(); } catch (_) {}
            hlsInstance = null;
        }
        if (container) container.classList.add('closed');
        isPiPOpen = false;
        userPausedManually = false;
        autoPlayClickedOnce = false;
        wasPlayingBeforeSeek = false;
        currentCorsMode = 'none';
        syncPlayPauseUI();
        unlockWebpageScroll();
    }

    function openPiP(url, shouldAutoplay) {
        initTopDOM();
        var container = document.getElementById('upip-container');
        var video = document.getElementById('upip-video');
        var seek = document.getElementById('upip-seek');
        var timeLabel = document.getElementById('upip-time');
        if (!container || !video || !url) return;

        clearTimeout(autoPlayTimer);
        clearTimeout(seekRecoverTimer);
        currentVideoUrl = url;
        isPiPOpen = true;
        canvasCorsBlocked = false;
        CONFIG.muted = false;
        userPausedManually = !shouldAutoplay;
        autoPlayClickedOnce = false;
        wasPlayingBeforeSeek = false;
        lastPlayPauseToggleAt = 0;

        if (seek) seek.value = 0;
        if (timeLabel) timeLabel.textContent = '00:00 / 00:00';

        container.classList.remove('closed');
        clampAndApplyBox();
        wakeBottomBar(3000);
        syncPlayPauseUI();

        document.querySelectorAll('video').forEach(function (v) {
            if (v !== video && !v.paused) v.pause();
        });

        video.muted = false;
        video.autoplay = false;
        syncMuteUI();

        var initialCors = (CONFIG.renderMode === 'software' && isSameOriginMedia(url)) ? 'anonymous' : 'none';
        attachVideoSource(video, url, initialCors, shouldAutoplay);
        applyRenderMode();
    }

    function showToast(msg, sticky) {
        var toast = document.getElementById('upip-toast');
        if (!toast) return;
        toast.textContent = msg;
        toast.style.opacity = '1';
        clearTimeout(toast._t);
        if (!sticky) {
            toast._t = setTimeout(function () { toast.style.opacity = '0'; }, 950);
        }
    }

    function hideToast() {
        var toast = document.getElementById('upip-toast');
        if (!toast) return;
        clearTimeout(toast._t);
        toast.style.opacity = '0';
    }

    function formatTime(sec) {
        if (!isFinite(sec) || sec < 0) return '00:00';
        var m = Math.floor(sec / 60).toString().padStart(2, '0');
        var s = Math.floor(sec % 60).toString().padStart(2, '0');
        return m + ':' + s;
    }

    function formatSignedDelta(deltaSec) {
        var sign = deltaSec >= 0 ? '+' : '-';
        var abs = Math.round(Math.abs(deltaSec));
        var m = Math.floor(abs / 60).toString().padStart(2, '0');
        var s = (abs % 60).toString().padStart(2, '0');
        return sign + m + ':' + s;
    }

    function bindEvents() {
        var menu = document.getElementById('upip-menu');
        var container = document.getElementById('upip-container');
        var wrapper = document.getElementById('upip-video-wrapper');
        var video = document.getElementById('upip-video');
        var canvas = document.getElementById('upip-canvas');
        var topControls = document.getElementById('upip-top-controls');
        var bottomBar = document.getElementById('upip-bottom-bar');
        var resizeHandle = document.getElementById('upip-resize-handle');
        var seek = document.getElementById('upip-seek');
        var timeLabel = document.getElementById('upip-time');

        document.getElementById('upip-menu-close').addEventListener('click', function (e) {
            e.stopPropagation();
            menu.classList.remove('open');
        });

        document.getElementById('upip-scan-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            document.querySelectorAll('video, source').forEach(function (el) {
                var src = el.currentSrc || el.src || el.getAttribute('src');
                if (src) window.__upipTopRegister(src, isBlobUrl(src) ? 'BlobScan' : 'ManualScan');
            });
            showToast('Scan video selesai');
        });

        document.getElementById('upip-auto-toggle').addEventListener('change', function (e) {
            CONFIG.autoOpen = e.target.checked;
            safeSetVal('upip_v49_auto_open', CONFIG.autoOpen);
        });

        document.getElementById('upip-close-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            closePiPSession();
        });

        document.getElementById('upip-fullscreen-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            if (CONFIG.locked) return showToast('Terkunci');
            toggleFullscreen();
        });

        document.getElementById('upip-render-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            wakeBottomBar(3000);
            CONFIG.renderMode = CONFIG.renderMode === 'hardware' ? 'software' : 'hardware';
            if (CONFIG.renderMode === 'software') {
                canvasCorsBlocked = false;
                if (currentVideoUrl && !isBlobUrl(currentVideoUrl) && currentCorsMode === 'none') {
                    attachVideoSource(video, currentVideoUrl, 'anonymous', !userPausedManually);
                }
            }
            applyRenderMode();
            showToast(canUseSoftwareCanvas(video, currentVideoUrl) ? 'Software Render (CPU)' : 'Hardware Render (CORS-safe)');
        });

        document.getElementById('upip-bar-mute-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            wakeBottomBar(3000);
            setMutedState(!CONFIG.muted, true);
        });

        var rotateBtn = document.getElementById('upip-rotate-btn');
        rotateBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (CONFIG.locked) return showToast('Terkunci');
            wakeBottomBar(3000);
            CONFIG.rotation = (CONFIG.rotation + 90) % 360;
            rotateBtn.textContent = '🔄 ' + CONFIG.rotation + '°';
            applyRotationTransform();
            showToast('Rotasi ' + CONFIG.rotation + '° (' + SCALE_LABELS[CONFIG.scaleMode] + ')');
        });

        var scaleBtn = document.getElementById('upip-scale-btn');
        scaleBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (CONFIG.locked) return showToast('Terkunci');
            wakeBottomBar(3000);
            var idx = SCALE_MODES.indexOf(CONFIG.scaleMode);
            CONFIG.scaleMode = SCALE_MODES[(idx + 1) % SCALE_MODES.length];
            safeSetVal('upip_v49_scale_mode', CONFIG.scaleMode);
            scaleBtn.textContent = '📐 ' + SCALE_LABELS[CONFIG.scaleMode];
            applyRotationTransform();
            showToast('Mode: ' + SCALE_LABELS[CONFIG.scaleMode]);
        });

        var lockBtn = document.getElementById('upip-lock-btn');
        lockBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            CONFIG.locked = !CONFIG.locked;
            lockBtn.textContent = CONFIG.locked ? '🔒' : '🔓';
            lockBtn.classList.toggle('active', CONFIG.locked);
            topControls.classList.toggle('locked-mode', CONFIG.locked);
            bottomBar.classList.toggle('hidden', CONFIG.locked);
            resizeHandle.classList.toggle('locked-hide', CONFIG.locked);
            if (!CONFIG.locked) wakeBottomBar(3000);
            showToast(CONFIG.locked ? 'Terkunci' : 'Dibuka');
        });

        document.getElementById('upip-share-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            wakeBottomBar(3000);
            if (!currentVideoUrl) return;
            if (navigator.share) {
                navigator.share({ title: 'Video Stream', url: currentVideoUrl }).catch(function () {});
                return;
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(currentVideoUrl).then(function () {
                    showToast('Link disalin');
                }).catch(function () {});
            }
        });

        video.addEventListener('loadedmetadata', function () {
            if (isFinite(video.duration) && video.duration > 0) {
                timeLabel.textContent = formatTime(video.currentTime || 0) + ' / ' + formatTime(video.duration);
            }
            applyRotationTransform();
        });

        video.addEventListener('waiting', function () {
            if (isPiPOpen && !userPausedManually) {
                showToast('⏳ Buffering...');
            }
        });

        video.addEventListener('stalled', function () {
            if (isPiPOpen && !userPausedManually) {
                showToast('⚠️ Stream lambat / terputus');
            }
        });

        video.addEventListener('error', function () {
            if (!isPiPOpen) return;
            syncPlayPauseUI();
            if (!retryWithCorsFallback(video)) {
                showToast('⚠️ Gagal memutar stream');
            }
        });

        video.addEventListener('seeking', function () {
            if (canUseSoftwareCanvas(video, currentVideoUrl) && canvas) canvas.style.opacity = '0.65';
        });

        video.addEventListener('seeked', function () {
            if (canvas) canvas.style.opacity = '1';
            if (video.duration && isFinite(video.duration)) {
                seek.value = (video.currentTime / video.duration) * 100;
                timeLabel.textContent = formatTime(video.currentTime) + ' / ' + formatTime(video.duration);
            }
            if (!userPausedManually && isPiPOpen && video.paused) {
                triggerPlayAttempt(video);
            }
            wakeBottomBar(3000);
        });

        video.addEventListener('playing', function () {
            if (canvas) canvas.style.opacity = '1';
            hideToast();
            autoPlayClickedOnce = true;
            clearTimeout(autoPlayTimer);
            clearTimeout(seekRecoverTimer);
            syncMuteUI();
            syncPlayPauseUI();
            applyRotationTransform();
            wakeBottomBar(3000);
        });

        video.addEventListener('pause', function () {
            syncPlayPauseUI();
        });

        video.addEventListener('volumechange', function () {
            CONFIG.muted = !!video.muted;
            syncMuteUI();
        });

        video.addEventListener('timeupdate', function () {
            if (video.duration && !isSeekingBar && !video.seeking) {
                seek.value = (video.currentTime / video.duration) * 100;
                timeLabel.textContent = formatTime(video.currentTime) + ' / ' + formatTime(video.duration);
            }
        });

        seek.addEventListener('touchstart', function (e) {
            e.stopPropagation();
            isSeekingBar = true;
            wasPlayingBeforeSeek = !video.paused && !video.ended && !userPausedManually;
            wakeBottomBar(0);
        }, { passive: true });

        seek.addEventListener('mousedown', function (e) {
            e.stopPropagation();
            isSeekingBar = true;
            wasPlayingBeforeSeek = !video.paused && !video.ended && !userPausedManually;
            wakeBottomBar(0);
        });

        seek.addEventListener('input', function (e) {
            e.stopPropagation();
            isSeekingBar = true;
            wakeBottomBar(0);
            if (video.duration && isFinite(video.duration)) {
                var target = (seek.value / 100) * video.duration;
                timeLabel.textContent = formatTime(target) + ' / ' + formatTime(video.duration);
                performSafeSeek(target);
            }
        });

        var finishSeeking = function (e) {
            if (e) e.stopPropagation();
            isSeekingBar = false;
            if (video.duration && isFinite(video.duration)) {
                var target = (seek.value / 100) * video.duration;
                performSafeSeek(target);
            }
            wakeBottomBar(3000);
        };
        seek.addEventListener('touchend', finishSeeking, { passive: true });
        seek.addEventListener('mouseup', finishSeeking);
        seek.addEventListener('change', finishSeeking);

        var dragMode = null;
        var startX = 0, startY = 0, lastX = 0, lastY = 0;
        var origTx = 0, origTy = 0, origW = 0, origH = 0;
        var scrubStartTime = 0, scrubTargetTime = null, scrubMoved = false;
        var pinchStartDist = 0, pinchStartW = 0, pinchStartH = 0, pinchCenterX = 0, pinchCenterY = 0;

        var pendingTapReleaseTime = 0;
        var pendingTapReleaseX = 0;
        var touchStartedInVideo = false;
        var touchMovedTooFar = false;

        var PX_PER_SECOND = 18;

        function unmuteOnUserGesture() {
            if (!CONFIG.muted && video.muted) {
                video.muted = false;
                syncMuteUI();
            }
        }

        function togglePlayPauseSafely(fromManualButton) {
            var now = Date.now();
            if (now - lastPlayPauseToggleAt < 220) return;
            lastPlayPauseToggleAt = now;
            clearTimeout(autoPlayTimer);
            wakeBottomBar(3000);

            if (video.paused || video.ended) {
                userPausedManually = false;
                autoPlayClickedOnce = true;
                triggerPlayAttempt(video);
                syncPlayPauseUI();
                if (fromManualButton) showToast('▶ Play');
            } else {
                userPausedManually = true;
                video.pause();
                syncPlayPauseUI();
                if (fromManualButton) showToast('⏸ Pause');
            }
        }

        document.getElementById('upip-bar-play-btn').addEventListener('click', function (e) {
            e.stopPropagation();
            togglePlayPauseSafely(true);
        });

        function seekBySeconds(deltaSec) {
            var dur = isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
            var cur = video.currentTime || 0;
            var next = Math.max(0, Math.min(dur, cur + deltaSec));
            performSafeSeek(next);
            return next;
        }

        function handleZoneDoubleTap(clientX) {
            unmuteOnUserGesture();
            wakeBottomBar(3000);
            var rect = wrapper.getBoundingClientRect();
            var relX = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;

            if (relX < 0.35) {
                var t1 = seekBySeconds(-10);
                showToast('◀◀ -10s (' + formatTime(t1) + ')');
            } else if (relX > 0.65) {
                var t2 = seekBySeconds(10);
                showToast('+10s ▶▶ (' + formatTime(t2) + ')');
            } else {
                togglePlayPauseSafely(true);
            }
        }

        function getTouchDistance(t1, t2) {
            return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
        }

        function computePerSecondTarget(dx) {
            var dur = isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
            var stepSec = Math.round(dx / PX_PER_SECOND);
            var target = Math.max(0, Math.min(dur, scrubStartTime + stepSec));
            return { target: target, deltaSec: Math.round(target - scrubStartTime) };
        }

        function onStartDrag(clientX, clientY, mode) {
            if (CONFIG.locked) return;
            if (mode === 'move' && CONFIG.fullscreen) return;
            dragMode = mode;
            startX = clientX;
            startY = clientY;
            lastX = clientX;
            lastY = clientY;
            origTx = CONFIG.tx;
            origTy = CONFIG.ty;
            origW = CONFIG.width;
            origH = CONFIG.height;
        }

        function onMoveDrag(clientX, clientY, ev) {
            if (!dragMode || dragMode === 'pinch') return;
            lastX = clientX;
            lastY = clientY;
            var dx = clientX - startX;
            var dy = clientY - startY;

            if (Math.hypot(dx, dy) > 12) touchMovedTooFar = true;

            if (dragMode === 'scrub1s') {
                if (ev && ev.cancelable) ev.preventDefault();
                if (Math.abs(dx) >= PX_PER_SECOND * 0.5) scrubMoved = true;
                if (scrubMoved) {
                    wakeBottomBar(3000);
                    var info = computePerSecondTarget(dx);
                    scrubTargetTime = info.target;
                    var durText = isFinite(video.duration) && video.duration > 0 ? ' / ' + formatTime(video.duration) : '';
                    showToast(formatSignedDelta(info.deltaSec) + '  (' + formatTime(info.target) + durText + ')', true);
                }
                return;
            }

            if (ev && ev.cancelable) ev.preventDefault();
            if (dragMode === 'move') {
                CONFIG.tx = origTx + dx;
                CONFIG.ty = origTy + dy;
            } else if (dragMode === 'resize') {
                if (CONFIG.fullscreen) toggleFullscreen(false);
                CONFIG.width = origW + dx;
                CONFIG.height = origH + dy;
            }
            clampAndApplyBox();
            applyRotationTransform();
        }

        function onEndDrag() {
            if (dragMode === 'scrub1s') {
                if (scrubMoved && scrubTargetTime !== null) {
                    unmuteOnUserGesture();
                    performSafeSeek(scrubTargetTime);
                }
                hideToast();
            }
            dragMode = null;
            scrubMoved = false;
            scrubTargetTime = null;
            wakeBottomBar(3000);
            if (!CONFIG.fullscreen) unlockWebpageScroll();
        }

        container.addEventListener('touchstart', function (e) {
            if (e.target.id === 'upip-seek') return;
            wakeBottomBar(3000);
            if (CONFIG.locked || e.target.closest('button')) return;

            if (e.touches.length === 2) {
                touchStartedInVideo = false;
                pendingTapReleaseTime = 0;
                if (CONFIG.fullscreen) toggleFullscreen(false);
                var t1 = e.touches[0];
                var t2 = e.touches[1];
                var dist = getTouchDistance(t1, t2);
                if (dist > 10) {
                    dragMode = 'pinch';
                    pinchStartDist = dist;
                    pinchStartW = CONFIG.width;
                    pinchStartH = CONFIG.height;
                    pinchCenterX = (t1.clientX + t2.clientX) / 2;
                    pinchCenterY = (t1.clientY + t2.clientY) / 2;
                    origTx = CONFIG.tx;
                    origTy = CONFIG.ty;
                }
                return;
            }

            if (e.touches.length === 1 && dragMode !== 'pinch') {
                var t = e.touches[0];
                var inVideo = !!e.target.closest('#upip-video-wrapper');
                touchStartedInVideo = inVideo;
                touchMovedTooFar = false;
                lastX = t.clientX;
                lastY = t.clientY;

                if (CONFIG.fullscreen && inVideo) {
                    dragMode = 'scrub1s';
                    startX = t.clientX;
                    startY = t.clientY;
                    scrubStartTime = video.currentTime || 0;
                    scrubTargetTime = null;
                    scrubMoved = false;
                    return;
                }

                var mode = e.target.id === 'upip-resize-handle' ? 'resize' : 'move';
                onStartDrag(t.clientX, t.clientY, mode);
            }
        }, { capture: true, passive: true });

        document.addEventListener('touchmove', function (e) {
            if (!dragMode) return;
            if (dragMode === 'pinch' && e.touches.length >= 2) {
                if (e.cancelable) e.preventDefault();
                var dist = getTouchDistance(e.touches[0], e.touches[1]);
                if (pinchStartDist > 0) {
                    var factor = dist / pinchStartDist;
                    var newW = Math.max(120, Math.min(window.innerWidth - 8, pinchStartW * factor));
                    var ratio = pinchStartH / Math.max(1, pinchStartW);
                    var newH = newW * ratio;

                    var curCenterX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                    var curCenterY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                    CONFIG.width = newW;
                    CONFIG.height = newH;
                    CONFIG.tx = origTx - (newW - pinchStartW) / 2 + (curCenterX - pinchCenterX);
                    CONFIG.ty = origTy - (newH - pinchStartH) / 2 + (curCenterY - pinchCenterY);

                    clampAndApplyBox();
                    applyRotationTransform();
                }
                return;
            }
            if (e.touches.length === 1) {
                var t = e.touches[0];
                onMoveDrag(t.clientX, t.clientY, e);
            }
        }, { capture: true, passive: false });

        document.addEventListener('touchend', function (e) {
            var wasScrubbing = dragMode === 'scrub1s' && scrubMoved;
            var canCountAsTap = touchStartedInVideo && !touchMovedTooFar && !wasScrubbing && e.touches.length === 0;

            if (e.touches.length < 2 && dragMode === 'pinch') {
                dragMode = null;
                if (!CONFIG.fullscreen) unlockWebpageScroll();
            } else if (e.touches.length === 0) {
                onEndDrag();
            }

            if (canCountAsTap) {
                var now = Date.now();
                var elapsed = now - pendingTapReleaseTime;
                var distFromPrevTap = Math.abs(lastX - pendingTapReleaseX);

                if (pendingTapReleaseTime > 0 && elapsed >= 60 && elapsed <= 380 && distFromPrevTap < 24) {
                    handleZoneDoubleTap(lastX);
                    pendingTapReleaseTime = 0;
                    pendingTapReleaseX = 0;
                } else {
                    pendingTapReleaseTime = now;
                    pendingTapReleaseX = lastX;
                }
            }
            touchStartedInVideo = false;
        }, { capture: true, passive: true });

        document.addEventListener('touchcancel', function () {
            touchStartedInVideo = false;
            pendingTapReleaseTime = 0;
            onEndDrag();
        }, { capture: true, passive: true });

        var mouseDownInVideo = false;
        var mouseMovedTooFar = false;
        var lastMouseTapTime = 0;
        var lastMouseTapX = 0;

        container.addEventListener('mousedown', function (e) {
            if (e.target.id === 'upip-seek') return;
            wakeBottomBar(3000);
            if (CONFIG.locked || e.target.closest('button')) return;
            var inVideo = !!e.target.closest('#upip-video-wrapper');
            mouseDownInVideo = inVideo;
            mouseMovedTooFar = false;
            lastX = e.clientX;
            lastY = e.clientY;

            if (CONFIG.fullscreen && inVideo) {
                dragMode = 'scrub1s';
                startX = e.clientX;
                startY = e.clientY;
                scrubStartTime = video.currentTime || 0;
                scrubTargetTime = null;
                scrubMoved = false;
                return;
            }
            var mode = e.target.id === 'upip-resize-handle' ? 'resize' : 'move';
            onStartDrag(e.clientX, e.clientY, mode);
        }, { capture: true });

        document.addEventListener('mousemove', function (e) {
            if (!dragMode) return;
            if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) mouseMovedTooFar = true;
            onMoveDrag(e.clientX, e.clientY, e);
        }, { capture: true });

        document.addEventListener('mouseup', function (e) {
            var wasScrubbing = dragMode === 'scrub1s' && scrubMoved;
            onEndDrag();

            if (mouseDownInVideo && !mouseMovedTooFar && !wasScrubbing) {
                var now = Date.now();
                var elapsed = now - lastMouseTapTime;
                if (lastMouseTapTime > 0 && elapsed >= 60 && elapsed <= 380 && Math.abs(e.clientX - lastMouseTapX) < 24) {
                    handleZoneDoubleTap(e.clientX);
                    lastMouseTapTime = 0;
                } else {
                    lastMouseTapTime = now;
                    lastMouseTapX = e.clientX;
                }
            }
            mouseDownInVideo = false;
        }, { capture: true });

        document.addEventListener('fullscreenchange', function () {
            if (!document.fullscreenElement) {
                if (CONFIG.fullscreen) toggleFullscreen(false);
                unlockWebpageScroll();
            }
        });

        window.addEventListener('resize', function () {
            clampAndApplyBox();
            applyRotationTransform();
            if (!CONFIG.fullscreen) unlockWebpageScroll();
        });

        window.addEventListener('pagehide', function () {
            closePiPSession();
        }, { capture: true });

        window.addEventListener('beforeunload', function () {
            closePiPSession();
        }, { capture: true });
    }

    setTimeout(initTopDOM, 50);
    setInterval(initTopDOM, 1000);
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initTopDOM);
        window.addEventListener('load', initTopDOM);
    }
})();
