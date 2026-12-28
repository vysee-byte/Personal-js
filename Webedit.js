// ==UserScript==
// @name         WebEdit
// @namespace    https://greasyfork.org/ru/scripts/558929
// @version      4.7.15.6-lts
// @description  Live DOM Editor — Anti-Block 3.5.5 · Force/Stealth/XHR/WS proxies · WRC traffic intercept · Shadow DOM UI · Undo/Redo · Explorer 2.0 · Domain Profiles.
// @author       H7S, boberBhrigu
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addElement
// @grant        GM_addStyle
// @grant        GM_info
// @grant        GM_webRequest
// @grant        unsafeWindow
// @grant        GM_registerMenuCommand
// @license      MIT
// @copyright    2025, 2026 H7S, boberBhrigu
// @run-at       document-start
// @downloadURL https://update.greasyfork.org/scripts/558929/WebEdit.user.js
// @updateURL https://update.greasyfork.org/scripts/558929/WebEdit.meta.js
// ==/UserScript==
(function () {
    'use strict';

    // Prefix used to namespace WebEdit-owned identifiers and storage keys.
    const _WE_PREFIX = 'we47_';

    // Hosts where broad compatibility hooks are treated cautiously because they include communication, productivity, account, or banking services.
    const HOSTILE_DOMAINS = [
        'meet.google.com','teams.microsoft.com','zoom.us','webex.com','whereby.com','skype.com',
        'discord.com','slack.com','notion.so','figma.com','miro.com','monday.com','asana.com',
        'jira.atlassian.com','confluence.atlassian.com','salesforce.com','hubspot.com',
        'banking.','online.sberbank.ru','online.tinkoff.ru','gosuslugi.ru',
        'mail.google.com','outlook.live.com','office.com','sharepoint.com',
    ];
    let _cfgRawEarly = null;
    try {
        const _r = (typeof GM_getValue !== 'undefined') && GM_getValue('we47_config', null);
        if (_r) _cfgRawEarly = (typeof _r === 'string') ? JSON.parse(_r) : _r;
    } catch(_) {}
    // Resolve the early host policy before installing the network and DOM hooks below.
    const _isHostile = (_cfgRawEarly?.antiBlock?.alwaysHostile === true) ? true
        : ((_cfgRawEarly?.antiBlock?.disableHostileList !== true) && HOSTILE_DOMAINS.some(d => location.hostname.includes(d)));

    // Generate a per-page identifier for the injected UI so it can be distinguished from page-owned elements.
    const _WE_HOST_ID = (function() {
        const ch = 'abcdefghijklmnopqrstuvwxyz';
        const len = 12 + (Math.random() * 8 | 0);
        let id = ch[Math.random() * 26 | 0];
        for (let i = 1; i < len; i++) id += ch[Math.random() * 26 | 0];
        return id;
    })();

    // Early compatibility layer: these patches run before the main UI is initialized. Several of them alter page security or browser-observable behavior.
    const _weAB = (function antiBlock355() {

        const _runEarly = (fn) => {
            if (document.documentElement) fn();
            else {
                const _obs = new MutationObserver((_, o) => { o.disconnect(); fn(); });
                _obs.observe(document, { childList: true, subtree: true });
            }
        };

        let _weNonce         = null;
        let _weRestoreSW     = null;

        // ── Hoisted: used by applyForceMode/_runEarly before their original position ──
        const _patchRegistry = [];
        function _registerPatch(name, restoreFn) {
            _patchRegistry.push({ name, restore: restoreFn });
        }
        function _restoreAllPatches() {
            const reversed = [..._patchRegistry].reverse();
            for (const p of reversed) { try { p.restore(); } catch(_) {} }
            _patchRegistry.length = 0;
        }
        const _weOwnKeys = new Set([
            '__weGetShadow__', '__weWS_patched', '__weTime_origNow', '__weTime_frozen',
        ]);
        const _weMasked  = new WeakSet();
        const _origFTS355 = Function.prototype.toString;
        let _weTrustedPolicy = null;
        let _weClickFn       = null;
        let _honeypotCheckFn = null;
        let _gmOriginalCSP   = null;
        let _gmReportURI     = null;
        const _wePatched     = new WeakSet();

        const _weConsole = (function() {
            const _c = window.console;
            return {
                log:   _c.log.bind(_c),
                warn:  _c.warn.bind(_c),
                error: _c.error.bind(_c),
                debug: _c.debug.bind(_c),
                info:  _c.info.bind(_c),
            };
        })();

        // Fetches a page through the userscript request API, removes selected frame restrictions from the returned markup, and passes the HTML to the callback.
        function _weLoadSandboxPage(url, callback) {
            try {
                GM_xmlhttpRequest({ method:'GET', url: url||location.href,
                    onload(resp) {
                        let html = resp.responseText || '';
                        html = html.replace(/<meta[^>]*x-frame-options[^>]*>/gi, '');
                        html = html.replace(/frame-ancestors[^;'"]+[;'"]/gi, '');
                        callback(html);
                    },
                    onerror() { callback(null); }
                });
            } catch(_) { callback(null); }
        }

        // Replaces an object property and records the wrapper for later inspection or cleanup.
        function _patch(obj, key, fn) {
            try { _wePatched.add(fn); obj[key] = fn; } catch(_) {}
        }
        // Defines a property descriptor while recording any functions it contains.
        function _patchDesc(obj, key, desc) {
            try {
                if (desc.get)   _wePatched.add(desc.get);
                if (desc.set)   _wePatched.add(desc.set);
                if (desc.value) _wePatched.add(desc.value);
                Object.defineProperty(obj, key, desc);
            } catch(_) {}
        }

        // Attempts to relax Content Security Policy (CSP) restrictions in response headers and meta tags so injected page resources can run. This changes the page’s security policy; it should only be used on pages where that behavior is intended.
        function applyForceMode() {
            // Bug 2 (audit): generate the nonce before GM_webRequest is registered so its
            // callback never has to fall back to a per-call random nonce that would mismatch
            // the one stamped onto injected elements.
            if (!_weNonce) _weNonce = 'n' + Math.random().toString(36).slice(2, 14);
            try {
                if (typeof GM_webRequest === 'function') {
                    GM_webRequest([
                        { selector: { url: { startsWith: 'https://' }, type: 'main_frame'  }, action: '' },
                        { selector: { url: { startsWith: 'https://' }, type: 'sub_frame'   }, action: '' },
                        { selector: { url: { startsWith: 'https://' }, type: 'script'      }, action: '' },
                        { selector: { url: { startsWith: 'http://'  }, type: 'main_frame'  }, action: '' },
                        { selector: { url: { startsWith: 'http://'  }, type: 'sub_frame'   }, action: '' },
                        { selector: { url: { startsWith: 'http://'  }, type: 'script'      }, action: '' },
                    ], (info, message, details) => {
                        if (!Array.isArray(details?.responseHeaders)) return;
                        if (HOSTILE_DOMAINS.some(d => (details.url||'').toLowerCase().includes(d))) return;
                        let changed = false;
                        const nonce = _weNonce || ('n' + Math.random().toString(36).slice(2,12));
                        const ns = " 'nonce-" + nonce + "'";
                        const headers = details.responseHeaders.map(h => {
                            const n = (h.name||'').toLowerCase();
                            if (n !== 'content-security-policy' && n !== 'content-security-policy-report-only') return h;
                            if (!_gmOriginalCSP) {
                                _gmOriginalCSP = h.value || '';
                                const m = _gmOriginalCSP.match(/report-uri\s+([^\s;]+)/i);
                                if (m) _gmReportURI = m[1];
                            }
                            let val = h.value || '';
                            if (val.includes(ns)) return h;
                            val = val.replace(/(script-src[^;]*)/i, '$1'+ns).replace(/(style-src[^;]*)/i, '$1'+ns);
                            if (!/script-src/i.test(h.value)) val += '; script-src *'+ns;
                            if (!/style-src/i.test(h.value))  val += '; style-src *'+ns;
                            changed = true;
                            return { name: h.name, value: val };
                        });
                        if (changed) return { responseHeaders: headers };
                    });
                }
            } catch(_) {}

            _runEarly(() => {
                const metaCSP = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
                if (metaCSP) {
                    const orig = metaCSP.content || '';
                    const ns = " 'nonce-" + _weNonce + "'";
                    metaCSP.content = orig
                        .replace(/(script-src[^;]*)/i, '$1'+ns)
                        .replace(/(style-src[^;]*)/i, '$1'+ns);
                    if (!/script-src/i.test(orig)) metaCSP.content += "; script-src * 'unsafe-inline' 'unsafe-eval'" + ns;
                    if (!/style-src/i.test(orig))  metaCSP.content += "; style-src * 'unsafe-inline'" + ns;
                }

                const _origAC = Node.prototype.appendChild;
                const _origIB = Node.prototype.insertBefore;
                const _pCSP = (n) => {
                    if (n?.nodeName==='META' && (n.httpEquiv||'').toLowerCase()==='content-security-policy') {
                        const c = n.content || '';
                        if (!/unsafe-inline/i.test(c)) n.content = c + "; script-src * 'unsafe-inline' 'unsafe-eval'; style-src * 'unsafe-inline';";
                    }
                    return n;
                };
                _patch(Node.prototype, 'appendChild',  function(n)    { return _origAC.call(this, _pCSP(n)); });
                _patch(Node.prototype, 'insertBefore', function(n, r) { return _origIB.call(this, _pCSP(n), r); });

                if (window.trustedTypes) {
                    try {
                        _weTrustedPolicy = window.trustedTypes.createPolicy('we-'+Math.random().toString(36).slice(2,6), {
                            createHTML:s=>s, createScript:s=>s, createScriptURL:s=>s,
                        });
                    } catch(_) {}
                    const _origCP = window.trustedTypes.createPolicy.bind(window.trustedTypes);
                    _patch(window.trustedTypes, 'createPolicy', function(name, rules) {
                        return _origCP(name, { createHTML:rules?.createHTML||(s=>s), createScript:rules?.createScript||(s=>s), createScriptURL:rules?.createScriptURL||(s=>s) });
                    });
                    try {
                        const _d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
                        _patchDesc(Element.prototype, 'innerHTML', {
                            set(v) { try{_d.set.call(this,v);}catch(_){if(_weTrustedPolicy)_d.set.call(this,_weTrustedPolicy.createHTML(String(v)));} },
                            get() { return _d.get.call(this); }, configurable:true,
                        });
                    } catch(_) {}
                }

                if ('serviceWorker' in navigator) {
                    const _killed = [];
                    const _origReg = navigator.serviceWorker.register.bind(navigator.serviceWorker);
                    navigator.serviceWorker.getRegistrations().then(regs => {
                        regs.forEach(async reg => {
                            try {
                                const p = await fetch('/_probe_'+Math.random(), {method:'HEAD'}).catch(e=>e);
                                if (p instanceof Error||(p.status&&p.status>=500)) { await reg.unregister(); _killed.push({scope:reg.scope,scriptURL:reg.active?.scriptURL}); }
                            } catch(_) {}
                        });
                    }).catch(()=>{});
                    _weRestoreSW = async () => { for(const sw of _killed){try{if(sw.scriptURL)await _origReg(sw.scriptURL,{scope:sw.scope});}catch(_){}} _killed.length=0; };
                }

                if (!window.chrome) {
                    window.chrome = {
                        runtime: {
                            id: undefined,
                            connect()     { throw new Error('Could not establish connection. Receiving end does not exist.'); },
                            sendMessage() { throw new Error('Could not establish connection. Receiving end does not exist.'); },
                        },
                        loadTimes:()=>({}), csi:()=>({}), app:{isInstalled:false},
                    };
                }

                try {
                    const _origXHR = window.XMLHttpRequest;
                    const _xhrBlockPat = /antibot|detector|captcha|recaptcha|challenge|turnstile|hcaptcha|cloudflare|datadome|imperva|perimeterx|kasada/i;
                    window.XMLHttpRequest = new Proxy(_origXHR, {
                        construct(Target, args) {
                            const xhr = new Target(...args);
                            const _origOpen = xhr.open.bind(xhr);
                            xhr.open = function(method, url, ...rest) {
                                if (typeof url === 'string' && _xhrBlockPat.test(url)) {
                                    _weConsole.warn('[WebEdit Force] Blocked XHR:', url);
                                    return;
                                }
                                return _origOpen(method, url, ...rest);
                            };
                            return xhr;
                        },
                        get(target, prop, receiver) {
                            const v = Reflect.get(target, prop, receiver);
                            return typeof v === 'function' ? v.bind(target) : v;
                        }
                    });
                    _weOwnKeys.add('XMLHttpRequest');
                    _registerPatch('xhr-proxy', () => { try { window.XMLHttpRequest = _origXHR; } catch(_) {} });
                } catch(_) {}

                try {
                    const _origWS = window.WebSocket;
                    const _wsBlockPat = /antibot|detector|captcha|challenge|turnstile|datadome|imperva/i;
                    window.WebSocket = new Proxy(_origWS, {
                        construct(Target, args) {
                            const url = String(args[0] || '');
                            if (_wsBlockPat.test(url)) {
                                _weConsole.warn('[WebEdit Force] Blocked WebSocket:', url);
                                const mock = Object.create(_origWS.prototype);
                                mock.readyState = 3;
                                mock.send      = () => {};
                                mock.close     = () => {};
                                mock.addEventListener    = () => {};
                                mock.removeEventListener = () => {};
                                return mock;
                            }
                            return new Target(...args);
                        },
                        get(target, prop, receiver) {
                            const v = Reflect.get(target, prop, receiver);
                            return typeof v === 'function' ? v.bind(target) : v;
                        }
                    });
                    _weOwnKeys.add('WebSocket');
                    _registerPatch('ws-proxy', () => { try { window.WebSocket = _origWS; } catch(_) {} });
                } catch(_) {}
            });
        }

        // Finds or creates a CSP nonce, then applies it to dynamically added script, style, and link elements. It also adjusts CSP meta tags so injected resources are more likely to be accepted.
        function applyNonceChain() {
            try {
                const _origCE = Document.prototype.createElement;
                _patch(Document.prototype, 'createElement', function(tag, opts) {
                    const el = _origCE.call(this, tag, opts);
                    const t = (tag||'').toLowerCase();
                    if ((t==='script'||t==='style'||t==='link') && _weNonce)
                        try { el.setAttribute('nonce', _weNonce); } catch(_) {}
                    return el;
                });
            } catch(_) {}

            const _NG = ['__webpack_nonce__','__CSP_NONCE__','__nuxt_nonce__','__csp_nonce__','cspNonce','__NEXT_DATA__'];
            const _readNonce = () => {
                for (const k of _NG) {
                    try {
                        const v = unsafeWindow[k];
                        if (!v) continue;
                        if (typeof v==='object'&&v.props?.nonce) { _weNonce=v.props.nonce; return; }
                        if (typeof v==='string'&&v.length>4)     { _weNonce=v; return; }
                    } catch(_) {}
                }
                try {
                    const t = document.querySelector('script[nonce],style[nonce],link[nonce]');
                    if (t) { const n=t.getAttribute('nonce')||t.nonce; if(n&&n.length>4) _weNonce=n; }
                } catch(_) {}
            };
            _runEarly(_readNonce);
            document.addEventListener('DOMContentLoaded', _readNonce, { once: true });

            _runEarly(() => {
                const _patchMetaCSP = (n) => {
                    if (!n || n.nodeName !== 'META') return n;
                    if ((n.httpEquiv||'').toLowerCase() !== 'content-security-policy') return n;
                    if (!_weNonce) return n;
                    const ns = " 'nonce-" + _weNonce + "'";
                    let val = n.content || '';
                    if (val.includes(ns)) return n;
                    val = val.replace(/(script-src[^;]*)/i, '$1'+ns).replace(/(style-src[^;]*)/i, '$1'+ns);
                    if (!/script-src/i.test(val)) val += '; script-src *'+ns;
                    if (!/style-src/i.test(val))  val += '; style-src *'+ns;
                    n.content = val;
                    return n;
                };
                document.querySelectorAll('meta[http-equiv="Content-Security-Policy"]').forEach(_patchMetaCSP);
                const _oAC_nc = Node.prototype.appendChild, _oIB_nc = Node.prototype.insertBefore;
                _patch(Node.prototype, 'appendChild',  function(n)    { _patchMetaCSP(n); return _oAC_nc.call(this, n); });
                _patch(Node.prototype, 'insertBefore', function(n, r) { _patchMetaCSP(n); return _oIB_nc.call(this, n, r); });

                const _stamp = (node) => {
                    if (!node||node.nodeType!==1) return;
                    const t=(node.tagName||'').toLowerCase();
                    if ((t==='script'||t==='style'||t==='link')&&_weNonce&&!node.getAttribute('nonce'))
                        try{node.setAttribute('nonce',_weNonce);}catch(_){}
                    if (node.children) for (const c of node.children) {
                        const ct=(c.tagName||'').toLowerCase();
                        if((ct==='script'||ct==='style'||ct==='link')&&_weNonce&&!c.getAttribute('nonce'))
                            try{c.setAttribute('nonce',_weNonce);}catch(_){}
                    }
                };
                let _scheduled=false; const _pend=[];
                const _flush=()=>{_scheduled=false;_pend.splice(0).forEach(_stamp);};
                const _mo=new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)_pend.push(n);if(_scheduled)return;_scheduled=true;(window.requestIdleCallback||window.requestAnimationFrame)(_flush);});
                _mo.observe(document.documentElement||document,{childList:true,subtree:true});
                document.querySelectorAll('script,style,link').forEach(_stamp);
            });
        }

        // Wraps fetch and XMLHttpRequest to inspect selected responses, rewrite certain JavaScript patterns, and suppress responses matching anti-bot or fingerprinting patterns. The original APIs are retained for requests that do not match.
        function applyFetchProxy() {
            if (window.__weGMFetchPatched) return;
            window.__weGMFetchPatched = true;
            _weOwnKeys.add('__weGMFetchPatched');
            if (_isHostile||typeof GM_xmlhttpRequest==='undefined') return;
            const _JS=/\.js(\?|$)|application\/javascript|text\/javascript/i;
            const _HT=/text\/html/i;
            const _BOT=/fingerprintjs|fpjs|botd|datadome|imperva|perimeterx|kasada|akamai.*sensor|_cf_chl|challenge-platform/i;
            const _SNAP=[
                [/([=:,\s(])document\.createTreeWalker\.bind\s*\(\s*document\s*\)/g,'$1document.createTreeWalker.bind(document)'],
                [/([=:,\s(])document\.createNodeIterator\.bind\s*\(\s*document\s*\)/g,'$1document.createNodeIterator.bind(document)'],
                [/([=:,\s(])document\.evaluate\.bind\s*\(\s*document\s*\)/g,'$1document.evaluate.bind(document)'],
                [/Object\.getOwnPropertyDescriptor\s*\(\s*Element\.prototype\s*,\s*['"]children['"]\s*\)/g,'Object.getOwnPropertyDescriptor(Element.prototype,"children")'],
                [/Object\.getOwnPropertyDescriptor\s*\(\s*Document\.prototype\s*,\s*['"]all['"]\s*\)/g,'Object.getOwnPropertyDescriptor(Document.prototype,"all")'],
                [/Object\.getOwnPropertyDescriptor\s*\(\s*Node\.prototype\s*,\s*['"]childNodes['"]\s*\)/g,'Object.getOwnPropertyDescriptor(Node.prototype,"childNodes")'],
                [/([=:,\s(])(?:window\.)?MutationObserver\b(?!\s*=)/g,'$1MutationObserver'],
                [/([=:,\s(])Function\.prototype\.toString\b(?!\s*=)/g,'$1Function.prototype.toString'],
                [/([=:,\s(])(?:window\.)?PerformanceObserver\b(?!\s*=\s*function|\s*\.prototype)/g,'$1PerformanceObserver'],
                [/([=:,\s(])HTMLElement\.prototype\.click\b(?!\s*=)/g,'$1HTMLElement.prototype.click'],
            ];
            const _eJS=(src)=>{ if(!/getOwnPropertyDescriptor|createTreeWalker|\.evaluate\b|MutationObserver|PerformanceObserver/.test(src))return src; let r=src; for(const[p,rep]of _SNAP)r=r.replace(p,rep); return r; };
            const _eHTML=(html)=>{ if(!/getOwnPropertyDescriptor|createTreeWalker|\.evaluate\b|MutationObserver/.test(html))return html; return html.replace(/(<script(?:\s[^>]*)?>)([\s\S]*?)(<\/script>)/gi,(_,o,b,c)=>b.trim()?o+_eJS(b)+c:_); };
            const _gF=(url,init,isHTML)=>new Promise((res,rej)=>{
                const method=(init?.method||'GET').toUpperCase(),headers={};
                try{if(init?.headers){if(typeof init.headers.forEach==='function')init.headers.forEach((v,k)=>{headers[k]=v;});else Object.assign(headers,init.headers);}}catch(_){}
                GM_xmlhttpRequest({method,url:String(url),headers,data:init?.body||null,responseType:'text',anonymous:false,
                    onload(resp){
                        let body=resp.responseText||'';const ct=(resp.responseHeaders||'').toLowerCase();
                        if(_JS.test(ct)&&_BOT.test(body))body='/* blocked */';
                        else if(_JS.test(ct))body=_eJS(body);
                        else if(isHTML||_HT.test(ct))body=_eHTML(body);
                        const rh={};(resp.responseHeaders||'').split('\n').forEach(l=>{const i=l.indexOf(':');if(i>0){const k=l.slice(0,i).trim().toLowerCase(),v=l.slice(i+1).trim();if(k!=='content-security-policy'&&k!=='content-security-policy-report-only')rh[k]=v;}});
                        res(new Response(body,{status:resp.status,headers:rh}));
                    },
                    onerror(){rej(new TypeError('Network error'));},ontimeout(){rej(new TypeError('Network timeout'));}
                });
            });
            const _oF=window.fetch;
            _patch(window,'fetch',function(input,init){
                try{const url=typeof input==='string'?input:(input?.url||'');const same=url.startsWith(location.origin)||url.startsWith('/');if(_BOT.test(url)||(same&&(_JS.test(url)||_HT.test(url)||url===location.href||url.endsWith('/'))))return _gF(url,init,_HT.test(url)||url===location.href||url.endsWith('/'));}catch(_){}
                return _oF.apply(this,arguments);
            });
            const _oXO=XMLHttpRequest.prototype.open,_oXS=XMLHttpRequest.prototype.send,_xm=new WeakMap();
            _patch(XMLHttpRequest.prototype,'open',function(method,url,...rest){_xm.set(this,{method,url:String(url)});return _oXO.call(this,method,url,...rest);});
            _patch(XMLHttpRequest.prototype,'send',function(body){
                const info=_xm.get(this);
                if(info&&_BOT.test(info.url)){
                    Object.defineProperty(this,'readyState',{get:()=>4,configurable:true});
                    Object.defineProperty(this,'status',{get:()=>200,configurable:true});
                    Object.defineProperty(this,'responseText',{get:()=>'/* blocked */',configurable:true});
                    setTimeout(()=>{this.onreadystatechange?.();this.onload?.();},0);return;
                }
                return _oXS.call(this,body);
            });
        }

        // Wraps selected browser APIs to hide this script’s UI elements from page inspection, suppress certain tracking calls, and alter a few browser-facing signals. These changes can affect how the page detects and interacts with browser APIs.
        function applyStealthMode() {
            const _ID=_WE_HOST_ID;
            const _fN=n=>n.id!==_ID;
            const _wS=(orig)=>function(...a){const r=orig.apply(this,a);return(r&&r.id===_ID)?null:r;};
            const _wL=(orig)=>function(...a){const r=orig.apply(this,a);if(!r)return r;return new Proxy(r,{get(t,p){if(p==='length')return Array.from(t).filter(_fN).length;if(typeof p==='string'&&/^\d+$/.test(p))return Array.from(t).filter(_fN)[+p];if(p==='item')return i=>{const n=t.item(i);return n?.id===_ID?null:n;};if(p==='namedItem')return k=>{const n=t.namedItem?.(k);return n?.id===_ID?null:n;};if(p===Symbol.iterator)return function*(){for(const n of t){if(n.id!==_ID)yield n;}};const v=t[p];return typeof v==='function'?v.bind(t):v;}});};
            try{
                _patch(Document.prototype,'getElementById',_wS(Document.prototype.getElementById));
                _patch(Document.prototype,'querySelector',_wS(Document.prototype.querySelector));
                _patch(Element.prototype,'querySelector',_wS(Element.prototype.querySelector));
                _patch(Document.prototype,'querySelectorAll',_wL(Document.prototype.querySelectorAll));
                _patch(Element.prototype,'querySelectorAll',_wL(Element.prototype.querySelectorAll));
                _patch(Document.prototype,'getElementsByTagName',_wL(Document.prototype.getElementsByTagName));
                _patch(Document.prototype,'getElementsByClassName',_wL(Document.prototype.getElementsByClassName));
                _patch(Element.prototype,'closest',_wS(Element.prototype.closest));
            }catch(_){}

            try{const _oMO=window.MutationObserver;const _MO=function(cb){return new _oMO(function(ms,obs){const f=ms.filter(m=>!Array.from(m.addedNodes).some(n=>n.id===_ID)&&!Array.from(m.removedNodes).some(n=>n.id===_ID));if(f.length)cb(f,obs);});};_MO.prototype=_oMO.prototype;_wePatched.add(_MO);window.MutationObserver=_MO;}catch(_){}

            try{
                const _pat=new RegExp(_ID),_oPO=window.PerformanceObserver;
                const _PO=function(cb){return new _oPO(function(list,obs){const _f=e=>e.filter(x=>!_pat.test(x.name||''));const wrapped=new Proxy(list,{get(t,p){if(p==='getEntries')return()=>_f(t.getEntries());if(p==='getEntriesByType')return tp=>_f(t.getEntriesByType(tp));if(p==='getEntriesByName')return(n,tp)=>_f(t.getEntriesByName(n,tp));return typeof t[p]==='function'?t[p].bind(t):t[p];}});cb(wrapped,obs);});};
                _PO.prototype=_oPO.prototype;_PO.supportedEntryTypes=_oPO.supportedEntryTypes;_wePatched.add(_PO);window.PerformanceObserver=_PO;
                const _gE=performance.getEntries.bind(performance),_gET=performance.getEntriesByType.bind(performance),_gEN=performance.getEntriesByName.bind(performance);const _pf=e=>e.filter(x=>!_pat.test(x.name||''));
                _patch(performance,'getEntries',()=>_pf(_gE()));_patch(performance,'getEntriesByType',t=>_pf(_gET(t)));_patch(performance,'getEntriesByName',(n,t)=>_pf(_gEN(n,t)));
            }catch(_){}

            try{
                const _oCR=document.createRange.bind(document);
                _patch(document,'createRange',function(){const range=_oCR();const _w=orig=>function(){const f=orig.call(range);f.querySelector?.('#'+_ID)?.remove();return f;};range.cloneContents=_w(range.cloneContents.bind(range));range.extractContents=_w(range.extractContents.bind(range));_wePatched.add(range.cloneContents);_wePatched.add(range.extractContents);return range;});
            }catch(_){}

            try{const _tK=new Set(['webEdit','WebEdit','_weNonce','_weTrustedPolicy','_weRestoreSW']);_tK.forEach(key=>{try{Object.defineProperty(window,key,{get(){return undefined;},set(v){Object.defineProperty(window,key,{value:v,writable:true,configurable:true});},configurable:true,enumerable:false});}catch(_){}});}catch(_){}

            try { if (navigator.permissions) {
                const _oQ = navigator.permissions.query.bind(navigator.permissions);
                const _stateMap = { default: 'prompt', granted: 'granted', denied: 'denied' };
                const _syncQuery = async function(p) {
                    if (p?.name === 'notifications') {
                        const state = _stateMap[Notification.permission] || 'prompt';
                        // Bug 7 (audit): EventTarget.call(obj) throws without `new`, so the
                        // previous Object.create(EventTarget.prototype) shim had a correct
                        // prototype chain (instanceof passes) but no working internal slots —
                        // addEventListener/dispatchEvent would throw "Illegal invocation".
                        // A real `new EventTarget()` keeps the same prototype chain and works.
                        const status = new EventTarget();
                        Object.defineProperty(status, 'state', { value: state, enumerable: true, configurable: true });
                        Object.defineProperty(status, 'name',  { value: 'notifications', enumerable: true, configurable: true });
                        let _onchange = null;
                        Object.defineProperty(status, 'onchange', {
                            get: () => _onchange,
                            set: (fn) => {
                                if (_onchange) status.removeEventListener('change', _onchange);
                                _onchange = (typeof fn === 'function') ? fn : null;
                                if (_onchange) status.addEventListener('change', _onchange);
                            },
                            enumerable: true, configurable: true,
                        });
                        return status;
                    }
                    return _oQ(p);
                };
                _weMasked.add(_syncQuery);
                navigator.permissions.query = _syncQuery;
                _registerPatch('permissions-query', () => {
                    try { navigator.permissions.query = _oQ; } catch(_) {}
                });
            }} catch(_) {}

            try{const _oRAF=window.requestAnimationFrame;_patch(window,'requestAnimationFrame',function(cb){return _oRAF.call(window,ts=>cb(ts+Math.random()*0.01));});}catch(_){}

            try{const _oB=navigator.sendBeacon.bind(navigator);const _bPat=/google-analytics|googletagmanager|facebook\.net|amplitude|mixpanel|segment\.io|hotjar|yandex.*metrica/i;_patch(navigator,'sendBeacon',function(url,data){if(_bPat.test(String(url)))return true;return _oB(url,data);});}catch(_){}

            try{
                const _oCE2=Document.prototype.createElement;const _sBP=/antibot|fingerprintjs|fpjs|challenge|detector|captcha|botd|recaptcha|imperva|datadome|akamai|perimeterx|kasada|cf-chl|threatmetrix|iovation/i;
                _patch(Document.prototype,'createElement',function(tag){const el=_oCE2.call(this,tag);if((tag||'').toLowerCase()==='script'){const _d=Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype,'src');Object.defineProperty(el,'src',{set(v){if(v&&_sBP.test(v))return;if(_d?.set)_d.set.call(this,v);},get(){return _d?.get?_d.get.call(this):'';},configurable:true});}return el;});
            }catch(_){}

            // eval filter merged into applyShadowNetworkPatch to avoid double-wrap
        }

        // Looks for tiny, empty, off-screen fixed elements that may act as interaction traps, then suppresses common mouse listeners on those elements.
        function applyHoneypotShield() {
            const _hpSet=new WeakSet();_honeypotCheckFn=el=>_hpSet.has(el);
            _runEarly(()=>{
                const _scan=()=>{document.querySelectorAll('div[style*="position:fixed"],div[style*="position: fixed"]').forEach(el=>{if(el.id===_WE_HOST_ID)return;if(!el.children.length&&!el.textContent.trim()){const r=el.getBoundingClientRect();if(r.width<=2||r.height<=2||r.right<0||r.bottom<0||r.left>innerWidth||r.top>innerHeight){_hpSet.add(el);const _ael=el.addEventListener.bind(el);el.addEventListener=function(t,fn,o){if(t==='mouseover'||t==='mouseenter'||t==='mousemove')return;return _ael(t,fn,o);};}}}); };
                if(document.body)_scan();else{const o=new MutationObserver(()=>{if(document.body){o.disconnect();_scan();}});o.observe(document.documentElement,{childList:true});}
                window.addEventListener('load',_scan,{once:true});
            });
        }

        // Removes Subresource Integrity (SRI) attributes from script and link elements. This disables the browser’s integrity check for those resources and weakens an important tamper-protection mechanism.
        function applySRIFilter() {
            _runEarly(()=>{
                const _strip=n=>{if(n?.nodeType===1&&['script','link'].includes((n.tagName||'').toLowerCase()))n.removeAttribute?.('integrity');return n;};
                const _oAC3=Node.prototype.appendChild,_oIB3=Node.prototype.insertBefore,_oRB3=Node.prototype.replaceChild;
                _patch(Node.prototype,'appendChild',function(n){_strip(n);return _oAC3.call(this,n);});
                _patch(Node.prototype,'insertBefore',function(n,r){_strip(n);return _oIB3.call(this,n,r);});
                _patch(Node.prototype,'replaceChild',function(n,o){_strip(n);return _oRB3.call(this,n,o);});
                const _oSA=Element.prototype.setAttribute;
                _patch(Element.prototype,'setAttribute',function(name,value){if(name.toLowerCase()==='integrity'&&['script','link'].includes((this.tagName||'').toLowerCase()))return;return _oSA.call(this,name,value);});
                const _dI=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
                if(_dI?.set)_patchDesc(Element.prototype,'innerHTML',{set(v){_dI.set.call(this,typeof v==='string'?v.replace(/\s+integrity\s*=\s*["'][^"']*["']/gi,''):v);},get(){return _dI.get.call(this);},configurable:true});
                document.querySelectorAll('script[integrity],link[integrity]').forEach(el=>el.removeAttribute('integrity'));
                new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{if(n.nodeType===1){_strip(n);n.querySelectorAll?.('script[integrity],link[integrity]').forEach(el=>el.removeAttribute('integrity'));}})))
                    .observe(document.documentElement||document,{childList:true,subtree:true});
            });
        }

        // Filters this script’s host element out of several DOM traversal APIs and guards selected timers and click calls so page scripts are less likely to interact with the injected UI.
        function applyGapPatches() {
            try{const _oTW=document.createTreeWalker.bind(document),_oNI=document.createNodeIterator.bind(document);const _fhn=n=>(n&&n.id===_WE_HOST_ID)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;const _cb=f=>({acceptNode(n){if(_fhn(n)===NodeFilter.FILTER_REJECT)return NodeFilter.FILTER_REJECT;return f?(typeof f==='function'?f(n):f.acceptNode(n)):NodeFilter.FILTER_ACCEPT;}});const _twFn=(r,w,f,...x)=>_oTW(r,w,_cb(f),...x);const _niFn=(r,w,f,...x)=>_oNI(r,w,_cb(f),...x);_wePatched.add(_twFn);_wePatched.add(_niFn);Object.defineProperty(document,'createTreeWalker',{value:_twFn,configurable:true,writable:true});Object.defineProperty(document,'createNodeIterator',{value:_niFn,configurable:true,writable:true});}catch(_){}

            try{const _oE=document.evaluate.bind(document);const _eFn=function(expr,ctx,resolver,type,result){const r=_oE(expr,ctx,resolver,type,result);const _oIN=r.iterateNext?.bind(r),_oSI=r.snapshotItem?.bind(r);if(_oIN)r.iterateNext=function(){let n;while((n=_oIN())!==null){if(!n||n.id!==_WE_HOST_ID)return n;}return null;};if(_oSI)r.snapshotItem=function(i){const n=_oSI(i);return(n&&n.id===_WE_HOST_ID)?null:n;};return r;};_wePatched.add(_eFn);Object.defineProperty(document,'evaluate',{value:_eFn,configurable:true,writable:true});}catch(_){}

            try{const _dAll=Object.getOwnPropertyDescriptor(Document.prototype,'all')||Object.getOwnPropertyDescriptor(document,'all');if(_dAll?.get)_patchDesc(Document.prototype,'all',{get(){const all=_dAll.get.call(this);const _oI=all.item?.bind(all),_oN=all.namedItem?.bind(all);return new Proxy(all,{get(t,p){if(p==='item')return i=>{const n=_oI(i);return n?.id===_WE_HOST_ID?null:n;};if(p==='namedItem')return k=>{const n=_oN(k);return n?.id===_WE_HOST_ID?null:n;};const v=t[p];if(v&&typeof v==='object'&&v.id===_WE_HOST_ID)return null;return typeof v==='function'?v.bind(t):v;}});},configurable:true,enumerable:false});}catch(_){}

            try{const _dCh=Object.getOwnPropertyDescriptor(Element.prototype,'children');if(_dCh?.get){_patchDesc(Element.prototype,'children',{get(){const ch=_dCh.get.call(this);if(this.tagName!=='BODY')return ch;return new Proxy(ch,{get(t,p){if(p==='length')return Array.from(t).filter(n=>n.id!==_WE_HOST_ID).length;if(typeof p==='string'&&/^\d+$/.test(p))return Array.from(t).filter(n=>n.id!==_WE_HOST_ID)[+p];if(p===Symbol.iterator)return function*(){for(const n of t){if(n.id!==_WE_HOST_ID)yield n;}};const v=t[p];return typeof v==='function'?v.bind(t):v;}});},configurable:true,enumerable:false});_registerPatch('gap-children',()=>{try{Object.defineProperty(Element.prototype,'children',_dCh);}catch(_){}});}}catch(_){}

            try{const _oST=window.setTimeout,_oSI=window.setInterval;const _gp=/webEdit|_weNonce|we47|_wePatched/i;const _g=fn=>{if(typeof fn!=='function')return fn;try{if(_gp.test(Function.prototype.toString.call(fn)))return()=>{};}catch(_){}return fn;};_patch(window,'setTimeout',function(fn,d,...r){return _oST.call(this,_g(fn),d,...r);});_patch(window,'setInterval',function(fn,d,...r){return _oSI.call(this,_g(fn),d,...r);});}catch(_){}

            try{const _oC=HTMLElement.prototype.click;_weClickFn=el=>_oC.call(el);_wePatched.add(_weClickFn);}catch(_){}
        }

        const _shadowRegistry = new WeakMap();
        Object.defineProperty(window, '__weGetShadow__', {
            value: (host) => _shadowRegistry.get(host) || null,
            writable: false, configurable: false, enumerable: false,
        });

        // (hoisted to top of closure — see declarations near _weNonce)

        // Makes a wrapper report the original function’s source text when its toString method is inspected.
        function _maskFn(fn, origFn) {
            _weMasked.add(fn);
            const _origStr = () => _origFTS355.call(origFn);
            try {
                Object.defineProperty(fn, 'toString', { value: _origStr, configurable: true });
                // Bug 3 (audit): Function.prototype.toString.call(fn) bypasses fn's own
                // toString and goes through the global hijack below, which looks here.
                Object.defineProperty(fn, '__weOrigStr__', { value: _origStr, configurable: true });
            } catch(_) {}
        }

        // Wraps attachShadow so newly created shadow roots use open mode and can be retrieved from the registry. It also masks selected function and property-descriptor changes; closed roots created by the page may therefore become inspectable.
        function applyShadowHijack() {
            try {
                // Tries to obtain a native attachShadow implementation from a temporary same-origin iframe.
                function _getNativeAS() {
                    try {
                        const iframe = document.createElement('iframe');
                        iframe.setAttribute('sandbox', 'allow-same-origin');
                        iframe.style.cssText = 'display:none!important;position:absolute;top:-9999px;pointer-events:none;';
                        iframe.srcdoc = '';
                        document.documentElement.appendChild(iframe);
                        const native = iframe.contentWindow?.Element?.prototype?.attachShadow;
                        iframe.remove();
                        if (native && /\[native code\]/.test(_origFTS355.call(native))) return native;
                    } catch(_) {}
                    return null;
                }

                const _isNative = fn => { try { return /\[native code\]/.test(_origFTS355.call(fn)); } catch(_) { return false; } };
                const _currentAS = Element.prototype.attachShadow;
                const _origAS = _isNative(_currentAS) ? _currentAS : (_getNativeAS() || _currentAS);

                const _nativeASDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'attachShadow');

                let _asDepth = 0;
                // Creates a shadow root in open mode and stores it for later access.
                function hijackedAttachShadow(init) {
                    const safeInit = init ? Object.assign({}, init, { mode: 'open' }) : { mode: 'open' };
                    // Bug 4 (audit): if no native implementation could be recovered, _origAS
                    // may end up referencing a previously-installed wrapper. Guard against
                    // that wrapper calling back into itself (infinite recursion).
                    if (_asDepth > 0) { _asDepth = 0; throw new Error('attachShadow: no native implementation available'); }
                    _asDepth++;
                    try {
                        const shadow = _origAS.call(this, safeInit);
                        _shadowRegistry.set(this, shadow);
                        return shadow;
                    } finally { _asDepth--; }
                }
                _maskFn(hijackedAttachShadow, _origAS);

                const _newFTS = function toString() {
                    if (_weMasked.has(this)) {
                        try { return this.__weOrigStr__?.() || _origFTS355.call(this); } catch(_) {}
                    }
                    return _origFTS355.call(this);
                };
                _maskFn(_newFTS, _origFTS355);
                Object.defineProperty(Function.prototype, 'toString', {
                    value: _newFTS, writable: true, configurable: true, enumerable: false,
                });

                const _origGOPD = Object.getOwnPropertyDescriptor;
                const _maskedGOPD = function getOwnPropertyDescriptor(obj, prop) {
                    if (obj === Element.prototype && prop === 'attachShadow') return _nativeASDesc;
                    return _origGOPD.call(this, obj, prop);
                };
                _maskFn(_maskedGOPD, _origGOPD);
                Object.getOwnPropertyDescriptor = _maskedGOPD;

                Object.defineProperty(Element.prototype, 'attachShadow', {
                    value: hijackedAttachShadow,
                    writable: true, configurable: true, enumerable: false,
                });

                const _modeRE_MO = /mode\s*:\s*(['"])closed\1/g;
                const _scriptMO = new MutationObserver(muts => {
                    muts.forEach(m => m.addedNodes.forEach(n => {
                        if (n.nodeName !== 'SCRIPT' || !n.textContent) return;
                        _modeRE_MO.lastIndex = 0;
                        if (!_modeRE_MO.test(n.textContent)) return;
                        _modeRE_MO.lastIndex = 0;
                        n.textContent = n.textContent.replace(_modeRE_MO, "mode:'open'");
                    }));
                });
                if (document.documentElement) {
                    _scriptMO.observe(document.documentElement, { childList: true, subtree: true });
                } else {
                    new MutationObserver((_, obs) => {
                        if (document.documentElement) {
                            _scriptMO.observe(document.documentElement, { childList: true, subtree: true });
                            obs.disconnect();
                        }
                    }).observe(document, { childList: true });
                }

            } catch(_) {}
        }

        // Rewrites occurrences of closed shadow-root mode in several JavaScript and HTML creation paths, including eval, Function, decoded Base64, document.write, innerHTML, Blob, and fetch responses.
        function applyShadowNetworkPatch() {
            try {
                const _modeRE = /mode\s*:\s*(['"])closed\1/g;
                const _replace = src => { _modeRE.lastIndex = 0; return src.replace(_modeRE, "mode:'open'"); };

                const _origEval = window.eval;
                const _evalBlockPat = /antibot|detector|captcha|botd|recaptcha/i;
                const _evalPatched = function(code) {
                    if (typeof code === 'string') {
                        if (_evalBlockPat.test(code)) return undefined; // antibot filter (merged from Stealth)
                        code = _replace(code); // shadow-hijack: mode:'closed' → 'open'
                    }
                    return _origEval.call(this, code);
                };
                _maskFn(_evalPatched, _origEval);
                Object.defineProperty(window, 'eval', { value: _evalPatched, writable: true, configurable: true });
                _registerPatch('eval-filter', () => { try { window.eval = _origEval; } catch(_) {} });

                const _OrigFunc = window.Function;
                const _funcProxy = new Proxy(_OrigFunc, {
                    apply(t, th, args)  { return Reflect.apply(t, th, args.map(a => typeof a === 'string' ? _replace(a) : a)); },
                    construct(t, args)  { return Reflect.construct(t, args.map(a => typeof a === 'string' ? _replace(a) : a)); },
                });
                try { window.Function = _funcProxy; } catch(_) {}

                const _origAtob = window.atob;
                const _atobPatched = function atob(str) {
                    const decoded = _origAtob.call(this, str);
                    return typeof decoded === 'string' ? _replace(decoded) : decoded;
                };
                _maskFn(_atobPatched, _origAtob);
                try { window.atob = _atobPatched; } catch(_) {}

                const _origWrite   = document.write?.bind(document);
                const _origWriteln = document.writeln?.bind(document);
                if (_origWrite) {
                    const _writePatched = function(...args) { return _origWrite(...args.map(a => typeof a === 'string' ? _replace(a) : a)); };
                    _maskFn(_writePatched, _origWrite);
                    document.write = _writePatched;
                }
                if (_origWriteln) {
                    const _writelnPatched = function(...args) { return _origWriteln(...args.map(a => typeof a === 'string' ? _replace(a) : a)); };
                    _maskFn(_writelnPatched, _origWriteln);
                    document.writeln = _writelnPatched;
                }

                try {
                    const _innerHTMLDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
                    if (_innerHTMLDesc?.set) {
                        const _origSet = _innerHTMLDesc.set;
                        Object.defineProperty(Element.prototype, 'innerHTML', {
                            get: _innerHTMLDesc.get,
                            set(v) {
                                if (typeof v === 'string') { _modeRE.lastIndex = 0; if (_modeRE.test(v)) { _modeRE.lastIndex = 0; v = _replace(v); } }
                                return _origSet.call(this, v);
                            },
                            configurable: true, enumerable: true,
                        });
                    }
                } catch(_) {}

                const _OrigBlob = window.Blob;
                if (_OrigBlob) {
                    const _BlobPatched = function Blob(parts, options) {
                        if (parts && options?.type && /javascript/i.test(options.type)) {
                            parts = parts.map(p => typeof p === 'string' ? _replace(p) : p);
                        }
                        return new _OrigBlob(parts, options);
                    };
                    _BlobPatched.prototype = _OrigBlob.prototype;
                    _maskFn(_BlobPatched, _OrigBlob);
                    try { window.Blob = _BlobPatched; } catch(_) {}
                }

                if (!window.__weShadowFetchPatched) {
                    window.__weShadowFetchPatched = true;
                    _weOwnKeys.add('__weShadowFetchPatched');
                    const _origFetch = window.fetch;
                    if (_origFetch) {
                        const _fetchPatched = async function(...args) {
                            const res = await _origFetch.apply(this, args);
                            const ct = res.headers?.get('content-type') || '';
                            if (!ct.includes('javascript') && !ct.includes('ecmascript')) return res;
                            try {
                                const text = await res.clone().text();
                                _modeRE.lastIndex = 0;
                                if (!_modeRE.test(text)) return res;
                                return new Response(_replace(text), { status: res.status, statusText: res.statusText, headers: res.headers });
                            } catch(_) { return res; }
                        };
                        _maskFn(_fetchPatched, _origFetch);
                        window.fetch = _fetchPatched;
                    }
                }

            } catch(_) {}
        }

        // Wraps reflection APIs to hide selected script-owned global properties and to preserve the appearance of selected wrapped functions.
        function applyReflectHardening() {
            try {
                const _isWin = t => t === window || t === globalThis ||
                    (typeof unsafeWindow !== 'undefined' && t === unsafeWindow);
                const _filter = (keys, target) => _isWin(target) ? keys.filter(k => !_weOwnKeys.has(String(k))) : keys;
                const _origROK  = Reflect.ownKeys;
                const _origOK   = Object.keys;
                const _origGOPN = Object.getOwnPropertyNames;
                const _origGOPD = Object.getOwnPropertyDescriptor;
                const _origGOPDs = Object.getOwnPropertyDescriptors;
                Reflect.ownKeys            = function(t)       { return _filter(_origROK(t), t); };
                Object.keys                = function(t)       { return _filter(_origOK(t), t); };
                Object.getOwnPropertyNames = function(t)       { return _filter(_origGOPN(t), t); };
                Object.getOwnPropertyDescriptor = function(t, k) {
                    if (_isWin(t) && _weOwnKeys.has(String(k))) return undefined;
                    return _origGOPD.call(this, t, k);
                };
                Object.getOwnPropertyDescriptors = function(t) {
                    const descs = _origGOPDs.call(this, t);
                    if (_isWin(t)) { for (const k of _weOwnKeys) delete descs[k]; }
                    return descs;
                };
                const _origRGOPD = Reflect.getOwnPropertyDescriptor;
                Reflect.getOwnPropertyDescriptor = function(t, k) {
                    if (_isWin(t) && _weOwnKeys.has(String(k))) return undefined;
                    return _origRGOPD(t, k);
                };
                const _origRHas = Reflect.has;
                Reflect.has = function(t, k) {
                    if (_isWin(t) && _weOwnKeys.has(String(k))) return false;
                    return _origRHas(t, k);
                };

                const _origReflectApply = Reflect.apply;
                Reflect.apply = function(target, thisArg, args) {
                    if (target === Function.prototype.toString && _weMasked.has(thisArg)) {
                        try { return thisArg.__weOrigStr__?.() || _origFTS355.call(thisArg); } catch(_) {}
                    }
                    return _origReflectApply(target, thisArg, args);
                };
                _weMasked.add(Reflect.apply);

                const _origReflectConstruct = Reflect.construct;
                Reflect.construct = function(target, args, newTarget) {
                    if (target === Function && Array.isArray(args)) {
                        args = args.map(a => typeof a === 'string'
                            ? a.replace(/mode\s*:\s*(['"])closed\1/g, "mode:'open'")
                            : a);
                    }
                    return newTarget
                        ? _origReflectConstruct(target, args, newTarget)
                        : _origReflectConstruct(target, args);
                };
                _weMasked.add(Reflect.construct);
                _registerPatch('reflect-apply', () => { try { Reflect.apply = _origReflectApply; } catch(_) {} });
                _registerPatch('reflect-construct', () => { try { Reflect.construct = _origReflectConstruct; } catch(_) {} });
            } catch(_) {}
        }

        let _cfgRaw=null;
        try{const _r=GM_getValue('we47_config',null);if(_r)_cfgRaw=JSON.parse(_r);}catch(_){}
        const _fOn=_cfgRaw?(_cfgRaw.antiBlock?.force!==false):true;
        const _sOn=_cfgRaw?(_cfgRaw.antiBlock?.stealth!==false):true;
        const _nOn=_cfgRaw?(_cfgRaw.antiBlock?.networkHooks!==false):true;

        applyShadowHijack();
        applyShadowNetworkPatch();
        applyReflectHardening();

        if(_fOn)  applyForceMode();
        applyNonceChain();
        applySRIFilter();
        if(_nOn) {
            applyFetchProxy();
        }
if(_sOn) { applyStealthMode(); applyHoneypotShield(); }
applyGapPatches();

_runEarly(() => {
    try {
        if (navigator.userAgentData) {
            const _uaData = {
                brands: [
                    { brand: 'Chromium', version: '124' },
                    { brand: 'Google Chrome', version: '124' },
                    { brand: 'Not-A.Brand', version: '99' },
                ],
                mobile: false, platform: 'Windows',
                getHighEntropyValues: async (hints) => Object.fromEntries(hints.map(h => [h, {
                    architecture: 'x86', bitness: '64', model: '',
                    platformVersion: '10.0.0', uaFullVersion: '124.0.6367.82',
                    fullVersionList: [{ brand: 'Google Chrome', version: '124.0.6367.82' }],
                }[h] || ''])),
                toJSON: () => ({ brands: _uaData.brands, mobile: false, platform: 'Windows' }),
            };
            try { Object.defineProperty(navigator, 'userAgentData', { get: () => _uaData, configurable: true }); } catch(_) {}
        }

        try { Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8, configurable: true }); } catch(_) {}
        try { Object.defineProperty(navigator, 'deviceMemory',        { get: () => 8, configurable: true }); } catch(_) {}

        if (navigator.getBattery) {
            const _fakeBattery = {
                charging: true, chargingTime: 0, dischargingTime: Infinity, level: 1.0,
                addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
            };
            navigator.getBattery = () => Promise.resolve(_fakeBattery);
        }

        if (navigator.keyboard?.getLayoutMap) {
            navigator.keyboard.getLayoutMap = () => Promise.resolve(new Map());
        }

        if (document.fonts?.load) {
            const _origFL = document.fonts.load.bind(document.fonts);
            document.fonts.load = (font, text) =>
                _origFL(font, text).then(r => new Promise(res => setTimeout(() => res(r), Math.random() * 5)));
        }

        ['getEntries','getEntriesByType','getEntriesByName'].forEach(method => {
            const _orig = performance[method]?.bind(performance);
            if (!_orig) return;
            Object.defineProperty(performance, method, {
                value: (...args) => _orig(...args).filter(e => !/(we47|webedit)/i.test(e.name || '')),
                configurable: true,
            });
        });
    } catch(_) {}
});

return {
    loadSandboxPage: _weLoadSandboxPage,
    getNonce:        ()=>_weNonce,
    console:         _weConsole,
    isHoneypot:      el=>_honeypotCheckFn&&_honeypotCheckFn(el),
    _restoreAll:     ()=>_restoreAllPatches(),
    getPatchRegistry:()=>[..._patchRegistry],
    // Exposed so code outside this closure (initAntiBot, initFingerprintProtect,
    // initWebRTCProtect, WRC, ...) can reach the same masking/patch-registry machinery
    // instead of referencing these identifiers directly, which are only in scope here.
    maskFn:          _maskFn,
    masked:          _weMasked,
    ownKeys:         _weOwnKeys,
    registerPatch:   _registerPatch,
};

    })();

    // Main application constants and persistent-storage namespace.
    const PREFIX   = 'we47_';
    const VERSION  = '4.7.15.6-lts';
    const CODENAME = 'anti-block-355';

    const DEV_MODE = 0;

    // All styles for the isolated WebEdit interface live in this template string.
    const WE_CSS = `
/* ── Shadow host reset ── */
:host {
    all: initial;
    display: block;
}
*, *::before, *::after { box-sizing: border-box; }

/* ── Notifications ── */
.we-notify {
    position: fixed;
    bottom: 24px;
    right: 24px;
    padding: 12px 20px;
    border-radius: 10px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 14px;
    font-weight: 500;
    color: #fff;
    z-index: 2147483647;
    opacity: 0;
    transform: translateY(16px);
    transition: all 0.3s cubic-bezier(.4,0,.2,1);
    max-width: 320px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.25);
    pointer-events: auto;
}
.we-notify--show    { opacity: 1; transform: translateY(0); }
.we-notify--success { background: #22c55e; }
.we-notify--error   { background: #ef4444; }
.we-notify--warning { background: #f59e0b; }
.we-notify--info    { background: #3b82f6; }

/* ── FPS / Ping / Memory floating widgets ── */
#we47-fps,
#we47-ping,
#we47-mem {
    position: fixed;
    top: 12px;
    left: 12px;
    background: rgba(0,0,0,0.85);
    color: #0f0;
    padding: 8px 14px;
    border-radius: 8px;
    font-family: monospace;
    font-size: 14px;
    font-weight: 600;
    z-index: 2147483646;
    cursor: move;
    user-select: none;
    backdrop-filter: blur(8px);
    box-shadow: 0 4px 16px rgba(0,0,0,0.4);
    pointer-events: auto;
}
#we47-ping {
    top: 54px;
    color: #4af;
}
#we47-mem {
    top: 96px;
    color: #a78bfa;
}

/* ── Root container ── */
#we47-container {
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 2147483645;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.5;
    pointer-events: auto;
}

/* ── Panel ── */
.we47-panel {
    width: 480px;
    max-height: 88vh;
    display: flex;
    flex-direction: column;
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 24px 64px rgba(0,0,0,0.55), 0 4px 16px rgba(0,0,0,0.3);
}

/* ── DARK ── */
.we47--dark .we47-panel            { background: #111827; border: 1px solid #1f2937; }
.we47--dark .we47-header           { background: #0d1117; border-bottom: 1px solid #1f2937; }
.we47--dark .we47-tabs             { background: #0d1117; border-bottom: 1px solid #1f2937; }
.we47--dark .we47-tab              { color: #6b7280; }
.we47--dark .we47-tab:hover        { background: rgba(255,255,255,0.05); color: #e5e7eb; }
.we47--dark .we47-tab.active       { background: #1d4ed8; color: #fff; }
.we47--dark .we47-tab--danger.active { background: #7f1d1d; color: #fca5a5; }
.we47--dark .we47-content          { background: #111827; color: #e5e7eb; }
.we47--dark .we47-section-title    { color: #6b7280; border-bottom: 1px solid #1f2937; }
.we47--dark .we47-btn              { background: #1f2937; color: #e5e7eb; border: 1px solid #374151; }
.we47--dark .we47-btn:hover        { background: #374151; border-color: #4b5563; }
.we47--dark .we47-btn--primary     { background: #2563eb; border-color: #1d4ed8; color: #fff; }
.we47--dark .we47-btn--primary:hover { background: #1d4ed8; }
.we47--dark .we47-btn--danger      { background: #450a0a; border-color: #7f1d1d; color: #fca5a5; }
.we47--dark .we47-btn--danger:hover  { background: #7f1d1d; }
.we47--dark .we47-btn--active      { background: #1e3a8a; border-color: #2563eb; color: #93c5fd; }
.we47--dark .we47-input,
.we47--dark .we47-select,
.we47--dark .we47-textarea         { background: #0d1117; border: 1px solid #374151; color: #e5e7eb; }
.we47--dark .we47-input:focus,
.we47--dark .we47-textarea:focus   { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.15); }
.we47--dark .we47-overlay-panel    { background: #111827; border: 1px solid #1f2937; color: #e5e7eb; }
.we47--dark .we47-overlay-header   { background: #0d1117; border-bottom: 1px solid #1f2937; }
.we47--dark .we47-adv-item         { background: #1f2937; border: 1px solid #374151; }
.we47--dark .we47-adv-item.selected { border-color: #2563eb; background: #1e3a8a; }
.we47--dark .we47-http-req         { background: #1f2937; border: 1px solid #374151; }
.we47--dark .we47-ls-item          { border-bottom: 1px solid #1f2937; }
.we47--dark .we47-toggle           { background: #374151; }
.we47--dark .we47-toggle--on       { background: #2563eb; }
.we47--dark .we47-title            { color: #f3f4f6; }
.we47--dark .we47-logo             { color: #60a5fa; }
.we47--dark .we47-danger-warning   { background: rgba(127,29,29,0.3); border-color: #7f1d1d; color: #fca5a5; }
.we47--dark .we47-empty            { color: #4b5563; }
.we47--dark .we47-range            { accent-color: #2563eb; }
.we47--dark .we47-overlay-actions  { border-color: #1f2937; }

/* ── LIGHT ── */
.we47--light .we47-panel           { background: #f9fafb; border: 1px solid #e5e7eb; }
.we47--light .we47-header          { background: #ffffff; border-bottom: 1px solid #e5e7eb; }
.we47--light .we47-tabs            { background: #ffffff; border-bottom: 1px solid #e5e7eb; }
.we47--light .we47-tab             { color: #6b7280; }
.we47--light .we47-tab:hover       { background: #f3f4f6; color: #111827; }
.we47--light .we47-tab.active      { background: #2563eb; color: #fff; }
.we47--light .we47-tab--danger.active { background: #dc2626; color: #fff; }
.we47--light .we47-content         { background: #f9fafb; color: #111827; }
.we47--light .we47-section-title   { color: #9ca3af; border-bottom: 1px solid #e5e7eb; }
.we47--light .we47-btn             { background: #ffffff; color: #374151; border: 1px solid #d1d5db; }
.we47--light .we47-btn:hover       { background: #f3f4f6; border-color: #9ca3af; }
.we47--light .we47-btn--primary    { background: #2563eb; border-color: #1d4ed8; color: #fff; }
.we47--light .we47-btn--primary:hover { background: #1d4ed8; }
.we47--light .we47-btn--danger     { background: #fee2e2; border-color: #fca5a5; color: #dc2626; }
.we47--light .we47-btn--danger:hover  { background: #fecaca; }
.we47--light .we47-btn--active     { background: #dbeafe; border-color: #93c5fd; color: #1d4ed8; }
.we47--light .we47-input,
.we47--light .we47-select,
.we47--light .we47-textarea        { background: #fff; border: 1px solid #d1d5db; color: #111827; }
.we47--light .we47-input:focus,
.we47--light .we47-textarea:focus  { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.1); }
.we47--light .we47-overlay-panel   { background: #f9fafb; border: 1px solid #e5e7eb; color: #111827; }
.we47--light .we47-overlay-header  { background: #ffffff; border-bottom: 1px solid #e5e7eb; }
.we47--light .we47-adv-item        { background: #fff; border: 1px solid #e5e7eb; }
.we47--light .we47-adv-item.selected { border-color: #2563eb; background: #dbeafe; }
.we47--light .we47-http-req        { background: #fff; border: 1px solid #e5e7eb; }
.we47--light .we47-ls-item         { border-bottom: 1px solid #f3f4f6; }
.we47--light .we47-toggle          { background: #d1d5db; }
.we47--light .we47-toggle--on      { background: #2563eb; }
.we47--light .we47-title           { color: #111827; }
.we47--light .we47-logo            { color: #2563eb; }
.we47--light .we47-danger-warning  { background: #fee2e2; border-color: #fca5a5; color: #dc2626; }
.we47--light .we47-empty           { color: #9ca3af; }
.we47--light .we47-range           { accent-color: #2563eb; }
.we47--light .we47-overlay-actions { border-color: #e5e7eb; }

/* ── GLASS ── */
.we47--glass .we47-panel {
    background: rgba(10,12,28,0.72);
    border: 1px solid rgba(255,255,255,0.1);
    backdrop-filter: blur(24px) saturate(1.8);
    -webkit-backdrop-filter: blur(24px) saturate(1.8);
}
.we47--glass .we47-header          { background: rgba(255,255,255,0.04); border-bottom: 1px solid rgba(255,255,255,0.08); }
.we47--glass .we47-tabs            { background: rgba(255,255,255,0.03); border-bottom: 1px solid rgba(255,255,255,0.07); }
.we47--glass .we47-tab             { color: rgba(255,255,255,0.45); }
.we47--glass .we47-tab:hover       { background: rgba(255,255,255,0.07); color: rgba(255,255,255,0.9); }
.we47--glass .we47-tab.active      { background: rgba(99,102,241,0.6); color: #fff; }
.we47--glass .we47-tab--danger.active { background: rgba(239,68,68,0.45); color: #fca5a5; }
.we47--glass .we47-content         { background: transparent; color: #e2e8f0; }
.we47--glass .we47-section-title   { color: rgba(255,255,255,0.35); border-bottom: 1px solid rgba(255,255,255,0.07); }
.we47--glass .we47-btn             { background: rgba(255,255,255,0.07); color: #e2e8f0; border: 1px solid rgba(255,255,255,0.1); }
.we47--glass .we47-btn:hover       { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.2); }
.we47--glass .we47-btn--primary    { background: rgba(99,102,241,0.65); color: #fff; border-color: rgba(99,102,241,0.8); }
.we47--glass .we47-btn--primary:hover { background: rgba(99,102,241,0.8); }
.we47--glass .we47-btn--danger     { background: rgba(239,68,68,0.2); color: #fca5a5; border-color: rgba(239,68,68,0.35); }
.we47--glass .we47-btn--danger:hover  { background: rgba(239,68,68,0.35); }
.we47--glass .we47-btn--active     { background: rgba(99,102,241,0.45); color: #c7d2fe; border-color: rgba(99,102,241,0.6); }
.we47--glass .we47-input,
.we47--glass .we47-select,
.we47--glass .we47-textarea        { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); color: #e2e8f0; }
.we47--glass .we47-input:focus,
.we47--glass .we47-textarea:focus  { border-color: rgba(99,102,241,0.7); box-shadow: 0 0 0 3px rgba(99,102,241,0.15); }
.we47--glass .we47-overlay-panel   { background: rgba(10,12,28,0.9); border: 1px solid rgba(255,255,255,0.1); color: #e2e8f0; backdrop-filter: blur(24px); }
.we47--glass .we47-overlay-header  { background: rgba(255,255,255,0.04); border-bottom: 1px solid rgba(255,255,255,0.08); }
.we47--glass .we47-adv-item        { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); }
.we47--glass .we47-adv-item.selected { border-color: rgba(99,102,241,0.7); background: rgba(99,102,241,0.2); }
.we47--glass .we47-http-req        { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); }
.we47--glass .we47-ls-item         { border-bottom: 1px solid rgba(255,255,255,0.07); }
.we47--glass .we47-toggle          { background: rgba(255,255,255,0.15); }
.we47--glass .we47-toggle--on      { background: rgba(99,102,241,0.75); }
.we47--glass .we47-title           { color: #f1f5f9; }
.we47--glass .we47-logo            { color: #a5b4fc; }
.we47--glass .we47-danger-warning  { background: rgba(239,68,68,0.1); border-color: rgba(239,68,68,0.25); color: #fca5a5; }
.we47--glass .we47-empty           { color: rgba(255,255,255,0.25); }
.we47--glass .we47-range           { accent-color: #818cf8; }
.we47--glass .we47-overlay-actions { border-color: rgba(255,255,255,0.07); }

/* ── NEON ── */
.we47--neon .we47-panel {
    background: #04040f;
    border: 1px solid #0ff;
    box-shadow: 0 0 40px rgba(0,255,255,0.12), 0 24px 64px rgba(0,0,0,0.7), inset 0 0 60px rgba(0,255,255,0.02);
}
.we47--neon .we47-header           { background: #020208; border-bottom: 1px solid rgba(0,255,255,0.2); }
.we47--neon .we47-tabs             { background: #020208; border-bottom: 1px solid rgba(0,255,255,0.15); }
.we47--neon .we47-tab              { color: rgba(0,255,255,0.5); }
.we47--neon .we47-tab:hover        { background: rgba(0,255,255,0.07); color: #0ff; }
.we47--neon .we47-tab.active       { background: rgba(0,255,255,0.12); color: #0ff; box-shadow: inset 0 -2px 0 #0ff; text-shadow: 0 0 8px #0ff; }
.we47--neon .we47-tab--danger.active { background: rgba(255,0,80,0.15); color: #f05; box-shadow: inset 0 -2px 0 #f05; }
.we47--neon .we47-content          { background: transparent; color: #cffffe; }
.we47--neon .we47-section-title    { color: rgba(0,255,255,0.5); border-bottom: 1px solid rgba(0,255,255,0.12); }
.we47--neon .we47-btn              { background: rgba(0,255,255,0.05); color: #0ff; border: 1px solid rgba(0,255,255,0.3); }
.we47--neon .we47-btn:hover        { background: rgba(0,255,255,0.12); box-shadow: 0 0 14px rgba(0,255,255,0.2); border-color: #0ff; }
.we47--neon .we47-btn--primary     { background: rgba(0,255,255,0.18); color: #0ff; border-color: #0ff; box-shadow: 0 0 18px rgba(0,255,255,0.3); }
.we47--neon .we47-btn--primary:hover { background: rgba(0,255,255,0.28); box-shadow: 0 0 28px rgba(0,255,255,0.45); }
.we47--neon .we47-btn--danger      { background: rgba(255,0,80,0.12); color: #f05; border-color: rgba(255,0,80,0.4); }
.we47--neon .we47-btn--danger:hover  { background: rgba(255,0,80,0.22); box-shadow: 0 0 14px rgba(255,0,80,0.25); }
.we47--neon .we47-btn--active      { background: rgba(0,255,255,0.18); color: #0ff; border-color: #0ff; box-shadow: 0 0 14px rgba(0,255,255,0.25); }
.we47--neon .we47-input,
.we47--neon .we47-select,
.we47--neon .we47-textarea         { background: rgba(0,255,255,0.04); border: 1px solid rgba(0,255,255,0.2); color: #cffffe; }
.we47--neon .we47-input:focus,
.we47--neon .we47-textarea:focus   { border-color: #0ff; box-shadow: 0 0 12px rgba(0,255,255,0.25); }
.we47--neon .we47-overlay-panel    { background: #04040f; border: 1px solid rgba(0,255,255,0.5); color: #cffffe; box-shadow: 0 0 40px rgba(0,255,255,0.15); }
.we47--neon .we47-overlay-header   { background: #020208; border-bottom: 1px solid rgba(0,255,255,0.2); }
.we47--neon .we47-adv-item         { background: rgba(0,255,255,0.04); border: 1px solid rgba(0,255,255,0.12); }
.we47--neon .we47-adv-item.selected { border-color: #0ff; background: rgba(0,255,255,0.1); box-shadow: 0 0 8px rgba(0,255,255,0.15); }
.we47--neon .we47-http-req         { background: rgba(0,255,255,0.04); border: 1px solid rgba(0,255,255,0.12); }
.we47--neon .we47-ls-item          { border-bottom: 1px solid rgba(0,255,255,0.08); }
.we47--neon .we47-toggle           { background: rgba(0,255,255,0.08); border: 1px solid rgba(0,255,255,0.2); }
.we47--neon .we47-toggle--on       { background: rgba(0,255,255,0.3); border-color: #0ff; box-shadow: 0 0 14px rgba(0,255,255,0.4); }
.we47--neon .we47-title            { color: #0ff; text-shadow: 0 0 14px rgba(0,255,255,0.7); }
.we47--neon .we47-logo             { color: #0ff; text-shadow: 0 0 10px #0ff; }
.we47--neon .we47-danger-warning   { background: rgba(255,0,80,0.08); border-color: rgba(255,0,80,0.3); color: #f05; }
.we47--neon .we47-empty            { color: rgba(0,255,255,0.25); }
.we47--neon .we47-range            { accent-color: #0ff; }
.we47--neon .we47-overlay-actions  { border-color: rgba(0,255,255,0.1); }

/* ── Header ── */
.we47-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px;
    cursor: move;
    flex-shrink: 0;
    user-select: none;
}
.we47-header-left  { display: flex; align-items: center; gap: 10px; }
.we47-header-right { display: flex; align-items: center; gap: 6px; }
.we47-logo         { font-size: 20px; line-height: 1; }
.we47-title        { font-size: 15px; font-weight: 700; letter-spacing: -0.3px; }
.we47-version      { font-size: 11px; font-weight: 500; opacity: 0.45; margin-left: 2px; }

/* ── Tabs ── */
.we47-tabs {
    display: flex;
    padding: 6px 8px;
    gap: 3px;
    overflow-x: auto;
    flex-shrink: 0;
    scrollbar-width: none;
    scroll-behavior: smooth;
}
.we47-tabs::-webkit-scrollbar { display: none; }
.we47-tab {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 6px 7px;
    border: none;
    background: transparent;
    border-radius: 8px;
    cursor: pointer;
    font-size: 11px;
    font-weight: 500;
    transition: all 0.18s;
    white-space: nowrap;
    flex-shrink: 0;
    font-family: inherit;
}

/* ── Content area ── */
.we47-content {
    flex: 1;
    overflow-y: auto;
    padding: 14px;
    scrollbar-width: thin;
    scrollbar-color: rgba(255,255,255,0.12) transparent;
}
.we47-content::-webkit-scrollbar       { width: 4px; }
.we47-content::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 2px; }

/* ── Sections ── */
.we47-section          { margin-bottom: 18px; }
.we47-section:last-child { margin-bottom: 4px; }
.we47-section-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    padding-bottom: 8px;
    margin-bottom: 10px;
}

/* ── Buttons ── */
.we47-btn {
    padding: 8px 14px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
    transition: all 0.18s;
    border: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    font-family: inherit;
    line-height: 1.4;
}
.we47-btn:active    { transform: scale(0.97); }
.we47-btn--full     { width: 100%; }
.we47-btn--small    { padding: 5px 10px; font-size: 12px; }
.we47-btn--tiny     { padding: 3px 8px; font-size: 11px; border-radius: 5px; }

.we47-btn-icon {
    width: 28px;
    height: 28px;
    border-radius: 7px;
    border: none;
    cursor: pointer;
    font-size: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    color: inherit;
    opacity: 0.6;
    transition: all 0.18s;
    font-family: inherit;
}
.we47-btn-icon:hover { opacity: 1; background: rgba(255,255,255,0.1); }

.we47-btn-group      { display: flex; flex-direction: column; gap: 6px; }
.we47-btn-group--row { flex-direction: row; flex-wrap: wrap; }

/* ── Form elements ── */
.we47-form-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin-bottom: 10px;
}
.we47-form-group label {
    font-size: 11px;
    font-weight: 600;
    opacity: 0.6;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}
.we47-form-row {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 10px;
}
.we47-form-row .we47-form-group { flex: 1; margin-bottom: 0; }
.we47-form-row label { white-space: nowrap; font-size: 12px; opacity: 0.7; flex-shrink: 0; }

.we47-input {
    padding: 8px 12px;
    border-radius: 8px;
    font-size: 13px;
    width: 100%;
    box-sizing: border-box;
    outline: none;
    transition: border-color 0.18s, box-shadow 0.18s;
    font-family: inherit;
}
.we47-input--small { padding: 5px 8px; font-size: 12px; }

.we47-select {
    padding: 8px 12px;
    border-radius: 8px;
    font-size: 13px;
    width: 100%;
    outline: none;
    cursor: pointer;
    font-family: inherit;
    box-sizing: border-box;
}

.we47-textarea {
    padding: 8px 12px;
    border-radius: 8px;
    font-size: 13px;
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    outline: none;
    transition: border-color 0.18s, box-shadow 0.18s;
    font-family: inherit;
    min-height: 80px;
}
.we47-code {
    font-family: 'Fira Code', 'Cascadia Code', 'Consolas', monospace;
    font-size: 12px;
    line-height: 1.6;
}

.we47-color-row { display: flex; align-items: center; gap: 8px; }
.we47-color {
    width: 38px;
    height: 38px;
    border: 2px solid rgba(255,255,255,0.15);
    border-radius: 8px;
    cursor: pointer;
    padding: 2px;
    flex-shrink: 0;
    background: transparent;
}

/* ── Range ── */
.we47-range          { flex: 1; cursor: pointer; height: 4px; }
.we47-timescale-row  { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.we47-range-val      { font-size: 13px; font-weight: 700; min-width: 38px; text-align: right; font-family: monospace; }

/* ── Toggle switch ── */
.we47-toggle {
    width: 46px;
    height: 26px;
    border-radius: 13px;
    border: none;
    cursor: pointer;
    position: relative;
    transition: all 0.25s cubic-bezier(.4,0,.2,1);
    flex-shrink: 0;
    padding: 0;
}
.we47-toggle-knob {
    position: absolute;
    top: 4px;
    left: 4px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.25s cubic-bezier(.4,0,.2,1);
    display: block;
    box-shadow: 0 1px 4px rgba(0,0,0,0.25);
    pointer-events: none;
}
.we47-toggle--on .we47-toggle-knob { transform: translateX(20px); }
.we47-toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 0;
    gap: 12px;
}
.we47-toggle-row span { font-size: 13px; }

/* ── Overlay ── */
.we47-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.65);
    z-index: 2147483646;
    display: flex;
    align-items: center;
    justify-content: center;
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    animation: we47-fade-in 0.2s ease;
}
@keyframes we47-fade-in {
    from { opacity: 0; }
    to   { opacity: 1; }
}
.we47-overlay-panel {
    width: min(680px, 95vw);
    max-height: 90vh;
    border-radius: 16px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    box-shadow: 0 32px 80px rgba(0,0,0,0.55);
    animation: we47-slide-up 0.25s cubic-bezier(.4,0,.2,1);
}
@keyframes we47-slide-up {
    from { opacity: 0; transform: translateY(24px) scale(0.98); }
    to   { opacity: 1; transform: translateY(0) scale(1); }
}
.we47-overlay-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px;
    flex-shrink: 0;
}
.we47-overlay-title { font-weight: 700; font-size: 15px; }
.we47-overlay-body  { flex: 1; overflow-y: auto; padding: 18px; scrollbar-width: thin; }
.we47-overlay-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid transparent;
}

/* ── Quick Edit ── */
.we47-adv-toolbar    { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
.we47-adv-list       { display: flex; flex-direction: column; gap: 4px; max-height: 52vh; overflow-y: auto; scrollbar-width: thin; }
.we47-adv-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 12px;
    transition: all 0.15s;
    user-select: none;
}
.we47-adv-tag  { font-weight: 700; font-family: monospace; color: #60a5fa; font-size: 11px; flex-shrink: 0; }
.we47-adv-id   { color: #fbbf24; font-size: 11px; font-family: monospace; flex-shrink: 0; }
.we47-adv-cls  { color: #4ade80; font-size: 11px; font-family: monospace; flex-shrink: 0; }
.we47-adv-text { opacity: 0.45; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }

.we47-el-tag-badge {
    display: inline-block;
    background: rgba(96,165,250,0.12);
    color: #60a5fa;
    border: 1px solid rgba(96,165,250,0.25);
    padding: 3px 10px;
    border-radius: 6px;
    font-family: monospace;
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 14px;
}

.we47-code-header    { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
.we47-code-badge     { padding: 3px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.5px; }
.we47-code-badge--html { background: rgba(234,88,12,0.18); color: #fb923c; border: 1px solid rgba(234,88,12,0.25); }
.we47-code-badge--css  { background: rgba(37,99,235,0.18); color: #60a5fa; border: 1px solid rgba(37,99,235,0.25); }
.we47-code-badge--js   { background: rgba(234,179,8,0.18); color: #fbbf24; border: 1px solid rgba(234,179,8,0.25); }

.we47-create-status  { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 12px; opacity: 0.75; flex-wrap: wrap; }

.we47-badge-beta {
    display: inline-block;
    background: rgba(168,85,247,0.18);
    color: #c084fc;
    border: 1px solid rgba(168,85,247,0.3);
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 700;
    margin-left: 4px;
    vertical-align: middle;
    letter-spacing: 0.3px;
}

/* ── HTTP Control ── */
.we47-http-toolbar   { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.we47-http-block-add { display: flex; gap: 6px; margin-bottom: 8px; }
.we47-http-blocked   { display: flex; flex-direction: column; gap: 4px; max-height: 90px; overflow-y: auto; margin-bottom: 4px; }
.we47-http-blocked-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
    padding: 4px 2px;
}
.we47-http-blocked-item span {
    font-family: monospace;
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    opacity: 0.7;
}
.we47-http-monitor   { display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow-y: auto; scrollbar-width: thin; }
.we47-http-req       { padding: 10px 12px; border-radius: 10px; font-size: 12px; }
.we47-http-req-top   { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; flex-wrap: wrap; }

.we47-http-method        { font-family: monospace; font-weight: 700; font-size: 10px; padding: 2px 7px; border-radius: 4px; flex-shrink: 0; }
.we47-http-method--get    { background: rgba(34,197,94,0.18); color: #4ade80; }
.we47-http-method--post   { background: rgba(59,130,246,0.18); color: #60a5fa; }
.we47-http-method--put    { background: rgba(245,158,11,0.18); color: #fbbf24; }
.we47-http-method--patch  { background: rgba(168,85,247,0.18); color: #c084fc; }
.we47-http-method--delete { background: rgba(239,68,68,0.18); color: #f87171; }
.we47-http-method--head   { background: rgba(20,184,166,0.18); color: #2dd4bf; }

.we47-http-type           { font-size: 10px; opacity: 0.4; font-family: monospace; flex-shrink: 0; }
.we47-http-status         { font-family: monospace; font-weight: 700; font-size: 11px; flex-shrink: 0; }
.we47-http-status--err    { color: #f87171; }
.we47-http-time           { font-size: 10px; opacity: 0.35; margin-left: auto; font-family: monospace; }
.we47-http-url            { font-family: monospace; font-size: 11px; opacity: 0.6; margin-bottom: 7px; word-break: break-all; line-height: 1.4; }
.we47-http-actions        { display: flex; gap: 4px; flex-wrap: wrap; }

/* ── Settings LocalStorage editor ── */
.we47-ls-editor { display: flex; flex-direction: column; gap: 2px; max-height: 200px; overflow-y: auto; scrollbar-width: thin; }
.we47-ls-item   { display: flex; align-items: center; gap: 6px; padding: 6px 2px; }
.we47-ls-key    { font-family: monospace; font-size: 11px; color: #60a5fa; flex-shrink: 0; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ── Danger Zone ── */
.we47-danger-warning {
    text-align: center;
    padding: 10px 14px;
    margin-bottom: 14px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
    border: 1px solid;
}

/* ── Misc ── */
.we47-empty {
    text-align: center;
    padding: 24px 16px;
    font-size: 13px;
    opacity: 0.4;
}
    `;

    // Default settings; saved user options are merged into this object during startup.
    const DEFAULT_CONFIG = {
        lang: 'en',
        theme: 'dark',
        draggable: true,
        hotkeys: {
            toggle: 'F7',
            quickEdit: 'F3',
            elementEdit: 'F4',
        },
        beta: {
            cssCreate: true,
            jsAdvancedCreate: true,
            syntaxHighlight: true,
            previewChanges: true,

        },
        tools: {
            fpsCounter: false,
            fpsLimit: 0,
            gpuOffload: false,
            memoryMonitor: false,
        },
        antiBlock: {
            version: '3.5.5',
            force: true,
            stealth: true,
            networkHooks: true,
            tracking: false,
            adBlock: false,
            antiBot: false,
            webrtcProtect: false,
            fingerprintProtect: false,
            fpProfile: null,
            alwaysHostile: false,
            disableHostileList: false,
            hostileList: null,
            domainProfiles: {},
        }
    };

    // Checks the current or supplied host against the configured list of sites where compatibility hooks should be limited.
    function isHostileRuntime(url) {
        const ab = cfg.antiBlock || {};
        if (ab.alwaysHostile) return true;
        if (ab.disableHostileList) return false;
        const list = ab.hostileList || HOSTILE_DOMAINS;
        const host = url || location.hostname;
        return list.some(d => host.includes(d));
    }

    // Runtime state for the editor, request monitor, undo/redo history, and active tools.
    const state = {
        isOpen: false,
        currentTab: 'quickedit',
        _wsLogs: [], _wsBlocked: new Set(), _wsHooks: [],
        _recording: [], _recordHandlers: {},
        _replayActive: false, _replaySpeed: 1,
        _debugTimeline: [], _debugErrors: [],
        _panels: {}, _tabMsgHandlers: {}, _tabHandlers: {},
        _proxyURL: null,
        initialized: false,
        consoleUnlocked: false,

        deleteMode: false,
        quickEditMode: false,
        selectedElement: null,

        createConfig: null,
        createActive: false,

        httpRequests: [],
        blockedURLs: new Set(),
        modifiedRequests: new Map(),
        interceptType: 'both',

        fpsElement: null,
        memoryElement: null,
        memoryRAF: null,
        pingInterval: null,
        timeScaleValue: 1,
        linksDisabled: false,
        hiddenVisible: false,

        darkModeActive: false,
        changes: [],
        recycleBin: [],

        undoStack: [],
        redoStack: [],
        maxHistory: 50,

        _storTab: 'ls',
        _dpEditing: null,
        _origFetchForSim: null,
        _rsForm: { method: 'GET', url: '', headers: '', body: '' },
    };

    // Persists a value through the userscript storage API when available, falling back to localStorage.
    function save(key, value) {
        try {
            GM_setValue(PREFIX + key, JSON.stringify(value));
        } catch (e) {
            try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (_) {}
        }
    }

    // Reads a stored value and returns the supplied default when no value is available.
    function load(key, def = null) {
        try {
            const v = GM_getValue(PREFIX + key, null);
            if (v !== null) return JSON.parse(v);
        } catch (_) {}
        try {
            const v = localStorage.getItem(PREFIX + key);
            if (v !== null) return JSON.parse(v);
        } catch (_) {}
        return def;
    }

    const cfg = load('config', null) || JSON.parse(JSON.stringify(DEFAULT_CONFIG));

    // Merges nested configuration objects so saved settings can override defaults without discarding unrelated default keys.
    function deepMerge(target, source) {
        for (const key in source) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                target[key] = deepMerge(target[key] || {}, source[key]);
            } else if (!(key in target)) {
                target[key] = source[key];
            }
        }
        return target;
    }
    deepMerge(cfg, DEFAULT_CONFIG);

    // Saves the current configuration object.
    function saveConfig() {
        save('config', cfg);
    }

    // UI text translations, keyed by language and section.
    const i18n = {
        en: {
            appName: 'WebEdit',
            version: 'NextGen',
            tabs: {
                quickedit: 'Quick Edit',
                http: 'HTTP',
                visual: 'Visual',
                tools: 'Tools',
                danger: 'Danger',
                settings: 'Settings',
                export: 'Export',
            },
            notify: {
                welcome: 'WebEdit ' + VERSION + ' ready! Press F7 or Alt+W',
                deleted: 'Element deleted',
                blocked: 'URL blocked',
                unblocked: 'URL unblocked',
                nuked: 'Site nuked 💣',
                frozen: 'Page frozen ❄️',
                unfrozen: 'Page unfrozen',
                cleaned: 'WebEdit traces removed',
                copied: 'Copied!',
                saved: 'Saved',
                reset: 'Settings reset',
                scriptsRemoved: 'All scripts removed',
                linksDisabled: 'Links disabled',
                linksEnabled: 'Links enabled',
                hiddenShown: 'Hidden elements revealed',
                hiddenHidden: 'Hidden elements concealed',
                antiBlockOn: 'Anti-Block 3.4 active',
                fpsOn: 'FPS Counter active',
                fpsOff: 'FPS Counter removed',
                pingStarted: 'Ping counter started',
                pingStopped: 'Ping counter stopped',
                timeScale: 'Time scale set to',
                createConfigured: 'Create tool configured',
                createActive: 'Create tool active — click anywhere',
                createDeactivated: 'Create tool deactivated',
                htmlApplied: 'HTML applied',
                cssApplied: 'CSS applied',
                jsExecuted: 'JS executed',
                adsRemoved: 'Ads removed',
                mediaRemoved: 'Media removed',
                darkMode: 'Dark mode applied',
                lightMode: 'Light mode applied',
                rainbowOn: 'Rainbow mode on 🌈',
                rainbowOff: 'Rainbow mode off',
                blurOn: 'Blur applied',
                blurOff: 'Blur removed',
                rotated: 'Page rotated',
                fontIncrease: 'Font size increased',
                fontDecrease: 'Font size decreased',
            },
            quickedit: {
                deleteMode: 'Delete Mode',
                deleteModeHint: 'Click any element to delete it',
                advancedDelete: 'Advanced Delete',
                textEdit: 'Text Editor',
                elementEditor: 'Element Editor',
                editHTML: 'Edit HTML',
                editCSS: 'Edit CSS',
                editJS: 'Edit JS',
                create: 'Create',
                advancedCreate: 'Advanced Create',
                stopMode: 'Stop Mode',
                configureFirst: 'Configure in settings first',
                selectElement: 'Click an element on the page',
                apply: 'Apply',
                cancel: 'Cancel',
                close: 'Close',
                save: 'Save',
                delete: 'Delete',
                clone: 'Clone',
                hide: 'Hide',
                copy: 'Copy HTML',
                protection: 'Menu protection active',
                deleteAll: 'Delete All',
                deleteSelected: 'Delete Selected',
                selectAll: 'Select All',
                deselectAll: 'Deselect All',
                filterPlaceholder: 'Filter elements...',
                noElements: 'No elements found',
            },
            http: {
                monitor: 'Monitor',
                blockList: 'Block List',
                type: 'Type',
                method: 'Method',
                url: 'URL',
                status: 'Status',
                time: 'Time',
                block: 'Block',
                repeat: 'Repeat',
                copyCurl: 'cURL',
                clearAll: 'Clear All',
                exportJSON: 'Export JSON',
                addBlock: 'Add URL to block',
                noRequests: 'No requests yet',
                noBlocked: 'No blocked URLs',
                pending: 'pending',
                filterAll: 'All',
                filterXHR: 'XHR',
                filterFetch: 'Fetch',
            },
            visual: {
                darkMode: 'Dark Mode',
                lightMode: 'Light Mode',
                fontIncrease: 'Increase Font',
                fontDecrease: 'Decrease Font',
                removeAds: 'Remove Ads',
                rainbow: 'Rainbow 🌈',
                blur: 'Blur Background',
                rotate: 'Rotate Page',
            },
            tools: {
                timeScale: 'Time Scale',
                links: 'Links',
                disableLinks: 'Disable Links',
                enableLinks: 'Enable Links',
                fpsCounter: 'FPS Counter',
                pingCounter: 'Ping Counter',
                scriptLoader: 'Script Loader',
                bibliothek: 'Script Bibliothek',
                fpsLimiter: 'FPS Limiter',
                antiBlock: 'Anti-Block 3.4',
                showHidden: 'Show Hidden Elements',
                hideHidden: 'Hide Hidden Elements',
                loadScript: 'Load',
                scriptURL: 'Script URL or JS code...',
                pingURL: 'Ping URL',
                start: 'Start',
                stop: 'Stop',
            },
            danger: {
                nuke: '💣 Nuke Site',
                nukeConfirm: 'Are you sure? This will DESTROY the page.',
                deleteContent: '🗑️ Delete Site Content',
                removeScripts: '📜 Remove All Scripts',
                freeze: '❄️ Freeze Page',
                unfreeze: '🔥 Unfreeze Page',
                cleanSite: '🧹 Clean Site (Remove WebEdit)',
                confirmAction: 'Confirm',
                dangerWarning: '⚠️ These actions may be irreversible',
                dangerZone: 'Danger Zone',
            },
            settings: {
                language: 'Language',
                theme: 'Menu Theme',
                draggable: 'Draggable Menu',
                hotkeys: 'Hotkeys',
                localStorage: 'LocalStorage Editor',
                beta: 'Beta Features',
                betaCssCreate: 'CSS Create (Quick Edit)',
                betaJsCreate: 'JS Advanced Create (Quick Edit)',
                resetAll: 'Reset All Settings',
                hotkeyToggle: 'Toggle Menu',
                save: 'Save',
                on: 'ON',
                off: 'OFF',
            }
        },
        ru: {
            appName: 'WebEdit',
            version: 'NextGen',
            tabs: {
                quickedit: 'Быстрое',
                http: 'HTTP',
                visual: 'Визуал',
                tools: 'Инструменты',
                danger: 'Опасность',
                settings: 'Настройки',
                export: 'Экспорт',
            },
            notify: {
                welcome: 'WebEdit ' + VERSION + ' готов! Нажми F7 или Alt+W',
                deleted: 'Элемент удалён',
                blocked: 'URL заблокирован',
                unblocked: 'URL разблокирован',
                nuked: 'Сайт уничтожен 💣',
                frozen: 'Страница заморожена ❄️',
                unfrozen: 'Страница разморожена',
                cleaned: 'Следы WebEdit удалены',
                copied: 'Скопировано!',
                saved: 'Сохранено',
                reset: 'Настройки сброшены',
                scriptsRemoved: 'Все скрипты удалены',
                linksDisabled: 'Ссылки отключены',
                linksEnabled: 'Ссылки включены',
                hiddenShown: 'Скрытые элементы видимы',
                hiddenHidden: 'Скрытые элементы скрыты',
                antiBlockOn: 'Anti-Block 3.4 активирован',
                fpsOn: 'FPS счётчик активен',
                fpsOff: 'FPS счётчик удалён',
                pingStarted: 'Ping запущен',
                pingStopped: 'Ping остановлен',
                timeScale: 'Скорость времени:',
                createConfigured: 'Create настроен',
                createActive: 'Create активен — кликай по странице',
                createDeactivated: 'Create деактивирован',
                htmlApplied: 'HTML применён',
                cssApplied: 'CSS применён',
                jsExecuted: 'JS выполнен',
                adsRemoved: 'Реклама удалена',
                mediaRemoved: 'Медиа удалено',
                darkMode: 'Тёмная тема применена',
                lightMode: 'Светлая тема применена',
                rainbowOn: 'Rainbow режим включён 🌈',
                rainbowOff: 'Rainbow режим выключен',
                blurOn: 'Blur применён',
                blurOff: 'Blur убран',
                rotated: 'Страница повёрнута',
                fontIncrease: 'Шрифт увеличен',
                fontDecrease: 'Шрифт уменьшен',
            },
            quickedit: {
                deleteMode: 'Режим удаления',
                deleteModeHint: 'Кликни на элемент для удаления',
                advancedDelete: 'Расширенное удаление',
                textEdit: 'Редактор текста',
                elementEditor: 'Редактор элементов',
                editHTML: 'Изменить HTML',
                editCSS: 'Изменить CSS',
                editJS: 'Изменить JS',
                create: 'Создать',
                advancedCreate: 'Расш. создание',
                stopMode: 'Стоп',
                configureFirst: 'Сначала настрой в настройках',
                selectElement: 'Нажми на элемент страницы',
                apply: 'Применить',
                cancel: 'Отмена',
                close: 'Закрыть',
                save: 'Сохранить',
                delete: 'Удалить',
                clone: 'Клонировать',
                hide: 'Скрыть',
                copy: 'Копировать HTML',
                protection: 'Защита меню активна',
                deleteAll: 'Удалить все',
                deleteSelected: 'Удалить выбранные',
                selectAll: 'Выбрать все',
                deselectAll: 'Снять выбор',
                filterPlaceholder: 'Фильтр элементов...',
                noElements: 'Элементы не найдены',
            },
            http: {
                monitor: 'Монитор',
                blockList: 'Блок-лист',
                type: 'Тип',
                method: 'Метод',
                url: 'URL',
                status: 'Статус',
                time: 'Время',
                block: 'Блок',
                repeat: 'Повтор',
                copyCurl: 'cURL',
                clearAll: 'Очистить',
                exportJSON: 'Экспорт JSON',
                addBlock: 'Добавить URL в блок',
                noRequests: 'Запросов нет',
                noBlocked: 'Нет заблокированных URL',
                pending: 'ожидание',
                filterAll: 'Все',
                filterXHR: 'XHR',
                filterFetch: 'Fetch',
            },
            visual: {
                darkMode: 'Тёмная тема',
                lightMode: 'Светлая тема',
                fontIncrease: 'Увеличить шрифт',
                fontDecrease: 'Уменьшить шрифт',
                removeAds: 'Удалить рекламу',
                rainbow: 'Rainbow 🌈',
                blur: 'Blur фон',
                rotate: 'Повернуть страницу',
            },
            tools: {
                timeScale: 'Скорость времени',
                links: 'Ссылки',
                disableLinks: 'Отключить ссылки',
                enableLinks: 'Включить ссылки',
                fpsCounter: 'FPS счётчик',
                pingCounter: 'Ping счётчик',
                scriptLoader: 'Загрузчик скриптов',
                bibliothek: 'Библиотеки',
                fpsLimiter: 'Лимит FPS',
                antiBlock: 'Anti-Block 3.4',
                showHidden: 'Показать скрытые',
                hideHidden: 'Скрыть скрытые',
                loadScript: 'Загрузить',
                scriptURL: 'URL скрипта или JS код...',
                pingURL: 'URL для пинга',
                start: 'Старт',
                stop: 'Стоп',
            },
            danger: {
                nuke: '💣 Уничтожить сайт',
                nukeConfirm: 'Уверен? Это УНИЧТОЖИТ страницу.',
                deleteContent: '🗑️ Удалить контент',
                removeScripts: '📜 Удалить все скрипты',
                freeze: '❄️ Заморозить страницу',
                unfreeze: '🔥 Разморозить',
                cleanSite: '🧹 Очистить сайт (убрать WebEdit)',
                confirmAction: 'Подтвердить',
                dangerWarning: '⚠️ Эти действия могут быть необратимы',
                dangerZone: 'Опасная зона',
            },
            settings: {
                language: 'Язык',
                theme: 'Тема меню',
                draggable: 'Перемещение меню',
                hotkeys: 'Горячие клавиши',
                localStorage: 'Редактор LocalStorage',
                beta: 'Beta функции',
                betaCssCreate: 'CSS Create (Quick Edit)',
                betaJsCreate: 'JS Advanced Create (Quick Edit)',
                resetAll: 'Сбросить все настройки',
                hotkeyToggle: 'Открыть/закрыть меню',
                save: 'Сохранить',
                on: 'ВКЛ',
                off: 'ВЫКЛ',
            }
        }
    };

    // Returns a localized string for the selected section and key, using the configured language.
    function t(section, key) {
        const lang = cfg.lang || 'en';
        try {
            return i18n[lang][section][key] || i18n['en'][section][key] || key;
        } catch (_) { return key; }
    }

    let _weShadowRoot = null;
    let _weShadowHost = null;

    // Returns the WebEdit shadow root, creating the host and root when necessary.
    function weRoot() {
        if (_weShadowRoot) return _weShadowRoot;
        _weShadowHost = document.createElement('div');
        _weShadowHost.id = _WE_HOST_ID;
        _weShadowHost.style.cssText = 'position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;overflow:visible!important;z-index:2147483647!important;';
        (document.body || document.documentElement).appendChild(_weShadowHost);
        _weShadowRoot = _weShadowHost.attachShadow({ mode: 'closed' });
        return _weShadowRoot;
    }

    // Removes the WebEdit shadow host and its attached UI from the page.
    function weDestroyShadowRoot() {
        if (_weShadowHost) { _weShadowHost.remove(); }
        _weShadowHost = null;
        _weShadowRoot = null;
    }

    // Displays a temporary notification inside the WebEdit interface.
    function notify(message, type = 'success', duration = 3000) {
        const root = weRoot();
        let notifyLayer = root.querySelector('#we47-notify-layer');
        if (!notifyLayer) {
            notifyLayer = document.createElement('div');
            notifyLayer.id = 'we47-notify-layer';
            root.appendChild(notifyLayer);
        }
        const el = document.createElement('div');
        el.className = 'we-notify we-notify--' + type;
        el.textContent = message;
        notifyLayer.appendChild(el);
        requestAnimationFrame(() => el.classList.add('we-notify--show'));
        setTimeout(() => {
            el.classList.remove('we-notify--show');
            setTimeout(() => el.remove(), 350);
        }, duration);
    }

    // Detect the userscript manager and estimate which optional APIs it exposes.
    const _manager = (function() {
        try {
            const info = (typeof GM_info !== 'undefined') ? GM_info : null;
            if (!info) return { name: 'Unknown', level: 'limited' };
            const n = (info.scriptHandler || info.manager || '').toLowerCase();
            if (n.includes('tampermonkey'))  return { name: 'Tampermonkey',       level: 'full'    };
            if (n.includes('violentmonkey')) return { name: 'Violentmonkey',       level: 'partial' };
            if (n.includes('greasemonkey'))  return { name: 'Greasemonkey',        level: 'limited' };
            if (n.includes('safari'))        return { name: 'Safari UserScripts',  level: 'limited' };
            if (n.includes('userscripts'))   return { name: 'UserScripts',         level: 'limited' };
            const hasWebReq = typeof GM_webRequest !== 'undefined';
            const hasXHR    = typeof GM_xmlhttpRequest !== 'undefined';
            if (hasWebReq && hasXHR) return { name: info.scriptHandler || 'Unknown', level: 'full'    };
            if (hasXHR)              return { name: info.scriptHandler || 'Unknown', level: 'partial' };
                                     return { name: info.scriptHandler || 'Unknown', level: 'limited' };
        } catch(_) { return { name: 'Unknown', level: 'limited' }; }
    })();

    // Capability flags used to enable or disable features based on the current environment.
    const _cap = {
        webRequest: _manager.level === 'full' && typeof GM_webRequest !== 'undefined',
        xmlhttpRequest: typeof GM_xmlhttpRequest !== 'undefined',
        addElement: typeof GM_addElement !== 'undefined',
        addStyle: typeof GM_addStyle !== 'undefined',
        storage: typeof GM_setValue !== 'undefined' && typeof GM_getValue !== 'undefined',
    };

    // Adds the UI stylesheet to the shadow root and respects the configured force-mode setting.
    function injectStyles() {
        const root = weRoot();
        if (root.querySelector('#we47-styles')) return;
        // Bug #47: GM_addStyle inserts into document.head — styles there have no effect
        // inside shadow DOM (isolation). Always inject directly into the shadow root.
        // GM_addElement with ShadowRoot as parent works in TM 4.17+ but is risky in older
        // versions; plain createElement is universally safe and equally effective here.
        const forceOff = cfg?.antiBlock?.force === false;
        if (forceOff && _cap.addElement) {
            try { GM_addElement(root, 'style', { id: 'we47-styles', textContent: WE_CSS }); return; } catch(_) {}
        }
        const styleEl = document.createElement('style');
        styleEl.id = 'we47-styles';
        styleEl.textContent = WE_CSS;
        root.appendChild(styleEl);
    }

    let _adBlockObserver = null;

    // Initializes the ad-removal feature, including element selectors and network-level filtering for known ad resources.
    function initAdBlock() {
        if (initAdBlock._done) return; initAdBlock._done = true;
        try { Object.defineProperty(window, 'canRunAds',     { get: () => true,  configurable: true }); } catch(_) {}
        try { Object.defineProperty(window, 'isAdBlockActive', { get: () => false, configurable: true }); } catch(_) {}
        try { Object.defineProperty(window, 'adBlockEnabled',  { get: () => false, configurable: true }); } catch(_) {}
        window.adsbygoogle = window.adsbygoogle || { loaded: true, push: () => {} };
        window._gaq = window._gaq || [];
        window.ga   = window.ga   || function() {};

        if (!document.querySelector('#we47-adbait')) {
            const bait = document.createElement('div');
            bait.id = 'we47-adbait';
            bait.className = 'ad ads adsbox advertisement adsbygoogle pub_300x250 pub_300x250m pub_728x90 text-ad textAd';
            bait.style.cssText = 'position:absolute;width:1px;height:1px;top:-9999px;pointer-events:none;opacity:0;';
            document.body.appendChild(bait);
        }

        const AD_SELECTORS = [
            'ins.adsbygoogle', '[data-ad-slot]', '[data-ad-client]',
            'iframe[src*="doubleclick.net"]', 'iframe[src*="googlesyndication"]',
            'iframe[src*="googleadservices"]',
            '[class*="banner-ad"]', '[class*="ad-banner"]', '[class*="ad-container"]',
            '[class*="ad-wrapper"]', '[class*="advertisement"]', '[id*="google_ads"]',
            '[id*="div-gpt-ad"]', '[class*="dfp-ad"]', '[class*="advert"]',
            '[class*="popup-ad"]', '[class*="ad-overlay"]', '[id*="ad-overlay"]',
            'div[class*="video-ad"]', 'div[id*="video-ad"]',
            'iframe[src*="facebook.com/plugins/ad"]',
            'iframe[src*="ads."]', 'iframe[src*="/ads/"]',
            '[class*="sponsored-content"]', '[data-sponsored]',
        ];

        // Removes matching ad elements from the supplied DOM root.
        function _removeAds(root) {
            AD_SELECTORS.forEach(sel => {
                try {
                    root.querySelectorAll(sel).forEach(el => {
                        if (!el.closest(('#' + _WE_HOST_ID))) el.remove();
                    });
                } catch(_) {}
            });
        }

        _removeAds(document);

        if (_adBlockObserver) _adBlockObserver.disconnect();
        _adBlockObserver = new MutationObserver((mutations) => {
            mutations.forEach(m => {
                m.addedNodes.forEach(node => {
                    if (node.nodeType !== 1) return;
                    AD_SELECTORS.forEach(sel => {
                        try { if (node.matches(sel) && !node.closest(('#' + _WE_HOST_ID))) node.remove(); } catch(_) {}
                    });
                    _removeAds(node);
                });
            });
        });
        _adBlockObserver.observe(document.documentElement, { childList: true, subtree: true });

        const _AD_DOMAINS = /googlesyndication\.com|doubleclick\.net|googleadservices\.com|adnxs\.com|rubiconproject\.com|pubmatic\.com|openx\.net|smartadserver\.com|taboola\.com|outbrain\.com|criteo\.com|bidswitch\.net|casalemedia\.com|lijit\.com|sovrn\.com|yieldmo\.com|triplelift\.com|sharethrough\.com|media\.net|ads\.yahoo\.com|advertising\.com|adtech\.com|aolcdn\.com|ads\.linkedin\.com|ads\.pinterest\.com|ads\.twitter\.com|moatads\.com|adsafeprotected\.com|doubleverify\.com|ias\.com/i;

        // Save originals once — so repeated toggle off→on doesn't chain wrappers
        if (!initAdBlock._origFetch) initAdBlock._origFetch = window.fetch;
        if (!initAdBlock._origXHR)   initAdBlock._origXHR   = window.XMLHttpRequest;

        const _origFetchAd = initAdBlock._origFetch;
        window.fetch = function(...args) {
            const url = String(args[0] instanceof Request ? args[0].url : (args[0] || ''));
            if (_AD_DOMAINS.test(url)) {
                _weAB.console.warn('[WebEdit AdBlock] Blocked ad request:', url);
                return Promise.resolve(new Response('', { status: 200, headers: { 'Content-Type': 'text/plain' } }));
            }
            return _origFetchAd.apply(this, args);
        };

        const _origXHRAd = initAdBlock._origXHR;
        class _AdBlockXHR extends _origXHRAd {
            open(method, url, ...rest) {
                if (_AD_DOMAINS.test(String(url))) {
                    _weAB.console.warn('[WebEdit AdBlock] Blocked ad XHR:', url);
                    this.__weAdBlocked = true;
                    return;
                }
                return super.open(method, url, ...rest);
            }
            send(body) {
                if (this.__weAdBlocked) return;
                return super.send(body);
            }
        }
        window.XMLHttpRequest = _AdBlockXHR;

        notify('AdBlock active', 'success');
    }

    // Restores the network hooks installed by the ad blocker.
    function stopAdBlock() {
        if (_adBlockObserver) { _adBlockObserver.disconnect(); _adBlockObserver = null; }
        // Restore originals
        if (initAdBlock._origFetch) { try { window.fetch = initAdBlock._origFetch; } catch(_) {} }
        if (initAdBlock._origXHR)   { try { window.XMLHttpRequest = initAdBlock._origXHR; } catch(_) {} }
        // Bug #4: bait element was left in DOM forever and window stubs were never removed
        try { document.querySelector('#we47-adbait')?.remove(); } catch(_) {}
        try { delete window.adsbygoogle; } catch(_) {}
        try { delete window._gaq; } catch(_) {}
        try { delete window.ga; } catch(_) {}
        try { delete window.canRunAds; } catch(_) {}
        try { delete window.isAdBlockActive; } catch(_) {}
        try { delete window.adBlockEnabled; } catch(_) {}
        initAdBlock._done = false;
        notify('AdBlock OFF', 'info');
    }

    // Adds deterministic, seed-based noise to selected canvas pixel reads and exports. This changes canvas output and may affect image processing as well as fingerprinting results.
    let _canvasNativeGID = null, _canvasNativeTDU = null, _canvasNativeTB = null, _canvasNoiseActive = false;
    function _canvasAddNoise(data, w, seed, noise) {
        const _s0 = seed.charCodeAt(0) | 0;
        const _s1 = (seed.charCodeAt(1) || 52) | 0;
        for (let i = 0; i < data.data.length; i += 4) {
            if (data.data[i + 3] === 0) continue;
            const px = (i >> 2) % w;
            const py = ((i >> 2) / w) | 0;
            const h1 = Math.imul(px * 2654435761 ^ py * 40503 ^ _s0, 2246822519) ^ _s1;
            data.data[i]     = (data.data[i]     + (h1         & noise)) & 0xff;
            data.data[i + 1] = (data.data[i + 1] + ((h1 >>  8) & noise)) & 0xff;
            data.data[i + 2] = (data.data[i + 2] + ((h1 >> 16) & noise)) & 0xff;
        }
        return data;
    }
    function _canvasNoisyClone(src) {
        const w = src.width, h = src.height;
        if (!w || !h) return null;
        const clone = document.createElement('canvas');
        clone.width = w; clone.height = h;
        const cctx = clone.getContext('2d');
        cctx.drawImage(src, 0, 0);
        const seed  = cfgRef?.antiBlock?.fpProfile?.seed || 'we47';
        const noise = cfgRef?.antiBlock?.fpProfile?.canvasNoise || 1;
        cctx.putImageData(_canvasAddNoise(_canvasNativeGID.call(cctx, 0, 0, w, h), w, seed, noise), 0, 0);
        return clone;
    }
    let cfgRef = null;
    function applyCanvasNoise(cfg) {
        cfgRef = cfg; // kept live so a later fpProfile reseed takes effect without reload
        if (!_canvasNativeGID) {
            _canvasNativeGID = CanvasRenderingContext2D.prototype.getImageData;
            _canvasNativeTDU = HTMLCanvasElement.prototype.toDataURL;
            _canvasNativeTB  = HTMLCanvasElement.prototype.toBlob;
        }
        if (_canvasNoiseActive) return;
        _canvasNoiseActive = true;
        try {
            CanvasRenderingContext2D.prototype.getImageData = function(x, y, w, h) {
                const data  = _canvasNativeGID.call(this, x, y, w, h);
                const seed  = cfgRef?.antiBlock?.fpProfile?.seed || 'we47';
                const noise = cfgRef?.antiBlock?.fpProfile?.canvasNoise || 1;
                return _canvasAddNoise(data, w, seed, noise);
            };
            // Bug 18 (audit): the previous version repainted pixel (0,0) of the REAL,
            // visible canvas before every export, and non-deterministically (it kept
            // incrementing), so two reads of an unchanged canvas gave different output
            // and the user could see a flickering pixel. Noise an off-screen clone instead —
            // also lets this work for WebGL-rendered source canvases (this.getContext('2d')
            // on those returns null and used to skip noising silently).
            HTMLCanvasElement.prototype.toDataURL = function(...args) {
                try { const c = _canvasNoisyClone(this); if (c) return _canvasNativeTDU.apply(c, args); } catch(_) {}
                return _canvasNativeTDU.apply(this, args);
            };
            HTMLCanvasElement.prototype.toBlob = function(cb, ...args) {
                try { const c = _canvasNoisyClone(this); if (c) return _canvasNativeTB.call(c, cb, ...args); } catch(_) {}
                return _canvasNativeTB.call(this, cb, ...args);
            };
        } catch(_) {}
    }

    function stopCanvasNoise() {
        if (!_canvasNoiseActive) return;
        _canvasNoiseActive = false;
        try { if (_canvasNativeGID) CanvasRenderingContext2D.prototype.getImageData = _canvasNativeGID; } catch(_) {}
        try { if (_canvasNativeTDU) HTMLCanvasElement.prototype.toDataURL = _canvasNativeTDU; } catch(_) {}
        try { if (_canvasNativeTB)  HTMLCanvasElement.prototype.toBlob    = _canvasNativeTB;  } catch(_) {}
    }

    let _atNativeFetch = null, _atNativeXHR = null, _atNativeSI = null, _atNativeGI = null, _atNativeRI = null, _atActive = false;
    let _atNativeMT = null, _atNativeCA = null, _atNativeGCD = null, _atNativeDTF = null;
    let _atNativeWebGLParams = [], _atNativeWebGL2Params = [];
    let _atNativeNavDescs = null, _atNativeScreenDescs = null, _atNativeCookieDesc = null;
    // Applies privacy-related wrappers to canvas, WebGL, audio, navigator, screen, storage, cookies, and selected tracking requests. Some values are modified or simulated, which can affect site compatibility.
    function initAntiTracking() {
        // Bug 14 (audit): a permanent _done flag meant toggling the UI off then back on
        // never re-applied the patches, since the old restore path didn't exist either.
        if (_atActive) return;
        _atActive = true;
        applyCanvasNoise(cfg);

        if (!_atNativeMT) _atNativeMT = CanvasRenderingContext2D.prototype.measureText;
        const _origMT = _atNativeMT;
        CanvasRenderingContext2D.prototype.measureText = function(...args) {
            const m = _origMT.apply(this, args);
            try { Object.defineProperty(m, 'width', { get: () => m.width + Math.random() * 0.0001, configurable: true }); } catch(_) {}
            return m;
        };

        [[WebGLRenderingContext, _atNativeWebGLParams, 0], [WebGL2RenderingContext, _atNativeWebGLParams, 1]].forEach(([ctx, , idx]) => {
            try {
                if (!_atNativeWebGLParams[idx]) _atNativeWebGLParams[idx] = { ctx, orig: ctx.prototype.getParameter };
                const _orig = _atNativeWebGLParams[idx].orig;
                ctx.prototype.getParameter = function(p) {
                    if (p === 37445) return cfg.antiBlock?.fpProfile?.wglVendor   || 'Intel Inc.';
                    if (p === 37446) return cfg.antiBlock?.fpProfile?.wglRenderer || 'Intel Iris OpenGL Engine';
                    return _orig.call(this, p);
                };
            } catch(_) {}
        });

        try {
            if (!_atNativeCA) _atNativeCA = AudioContext.prototype.createAnalyser;
            const _origCA = _atNativeCA;
            AudioContext.prototype.createAnalyser = function(...args) {
                const node = _origCA.apply(this, args);
                const _origGFF = node.getFloatFrequencyData.bind(node);
                node.getFloatFrequencyData = function(arr) {
                    _origGFF(arr);
                    for (let i = 0; i < arr.length; i += 50) arr[i] += Math.random() * 0.0001;
                };
                return node;
            };
        } catch(_) {}
        try {
            if (!_atNativeGCD) _atNativeGCD = AudioBuffer.prototype.getChannelData;
            const _origGCD = _atNativeGCD;
            AudioBuffer.prototype.getChannelData = function(...args) {
                const data = _origGCD.apply(this, args);
                for (let i = 0; i < data.length; i += 100) data[i] += Math.random() * 0.0001;
                return data;
            };
        } catch(_) {}

        const _navProps = {
            plugins: { get: () => {
                const _makePlugin = (name, desc, filename, mimeTypes) => {
                    const p = Object.create(null);
                    Object.defineProperties(p, {
                        name:        { get: () => name,     enumerable: true },
                        description: { get: () => desc,     enumerable: true },
                        filename:    { get: () => filename,  enumerable: true },
                        length:      { get: () => mimeTypes.length, enumerable: true },
                        item:        { value: i => mimeTypes[i] || null, enumerable: false },
                        namedItem:   { value: t => mimeTypes.find(m => m.type === t) || null, enumerable: false },
                    });
                    mimeTypes.forEach((m, i) => Object.defineProperty(p, i, { get: () => m, enumerable: true }));
                    return p;
                };
                const _mt = (type, suf, plugin) => {
                    const m = Object.create(null);
                    Object.defineProperties(m, {
                        type:            { get: () => type,   enumerable: true },
                        suffixes:        { get: () => suf,    enumerable: true },
                        description:     { get: () => '',     enumerable: true },
                        enabledPlugin:   { get: () => plugin, enumerable: true },
                    });
                    return m;
                };
                const plugins = [
                    _makePlugin('PDF Viewer',           'Portable Document Format', 'internal-pdf-viewer', []),
                    _makePlugin('Chrome PDF Viewer',    'Portable Document Format', 'internal-pdf-viewer', []),
                    _makePlugin('Chromium PDF Viewer',  'Portable Document Format', 'internal-pdf-viewer', []),
                    _makePlugin('Microsoft Edge PDF Viewer','Portable Document Format','internal-pdf-viewer',[]),
                    _makePlugin('WebKit built-in PDF',  'Portable Document Format', 'internal-pdf-viewer', []),
                ];
                const pdfMt = _mt('application/pdf', 'pdf', plugins[0]);
                plugins.forEach(p => { p.item = i => [pdfMt][i] || null; Object.defineProperty(p, 0, { get: () => pdfMt, enumerable: true }); });
                const arr = Object.create(PluginArray?.prototype ?? Array.prototype);
                plugins.forEach((p, i) => Object.defineProperty(arr, i, { get: () => p, enumerable: true }));
                Object.defineProperties(arr, {
                    length:    { get: () => plugins.length, enumerable: false },
                    item:      { value: i => plugins[i] || null, enumerable: false },
                    namedItem: { value: n => plugins.find(p => p.name === n) || null, enumerable: false },
                    refresh:   { value: () => {}, enumerable: false },
                });
                return arr;
            }},
            pdfViewerEnabled: { get: () => true },
            mimeTypes: { get: () => {
                const arr = Object.create(MimeTypeArray?.prototype ?? Array.prototype);
                const mt = Object.create(null);
                Object.defineProperties(mt, {
                    type:          { get: () => 'application/pdf', enumerable: true },
                    suffixes:      { get: () => 'pdf',             enumerable: true },
                    description:   { get: () => '',                enumerable: true },
                });
                Object.defineProperty(arr, 0, { get: () => mt, enumerable: true });
                Object.defineProperties(arr, {
                    length:    { get: () => 1,  enumerable: false },
                    item:      { value: i => i === 0 ? mt : null, enumerable: false },
                    namedItem: { value: t => t === 'application/pdf' ? mt : null, enumerable: false },
                });
                return arr;
            }},
            languages:           { get: () => ['en-US', 'en'] },
            hardwareConcurrency: { get: () => 8 },
            deviceMemory:        { get: () => 8 },
            platform:            { get: () => 'Win32' },
            appVersion:          { get: () => '5.0 (Windows)' },
            vendor:              { get: () => 'Google Inc.' },
            maxTouchPoints:      { get: () => 0 },
        };
        if (!_atNativeNavDescs) {
            _atNativeNavDescs = {};
            for (const k of Object.keys(_navProps)) {
                try { _atNativeNavDescs[k] = Object.getOwnPropertyDescriptor(navigator, k) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), k); } catch(_) {}
            }
        }
        if (!_atNativeScreenDescs) {
            _atNativeScreenDescs = {};
            for (const k of ['width','height','availWidth','availHeight','colorDepth','pixelDepth']) {
                try { _atNativeScreenDescs[k] = Object.getOwnPropertyDescriptor(screen, k) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(screen), k); } catch(_) {}
            }
        }
        for (const [k, v] of Object.entries(_navProps)) {
            try { Object.defineProperty(navigator, k, { ...v, configurable: true }); } catch(_) {}
        }
        try {
            const _navProto = Object.getPrototypeOf(navigator);
            try { delete navigator.webdriver; } catch(_) {}
            try { delete _navProto.webdriver; } catch(_) {}
            if ('webdriver' in _navProto || 'webdriver' in navigator) {
                Object.defineProperty(_navProto, 'webdriver', {
                    get: () => undefined,
                    configurable: true,
                    enumerable: false,
                });
            }
            _weAB.registerPatch('navigator-webdriver', () => {
                try {
                    Object.defineProperty(Object.getPrototypeOf(navigator), 'webdriver', {
                        get: () => false, configurable: true, enumerable: true,
                    });
                } catch(_) {}
            });
        } catch(_) {}

        try {
            const sw = screen.width, sh = screen.height;
            [['width', sw], ['height', sh], ['availWidth', sw], ['availHeight', sh - 40],
             ['colorDepth', 24], ['pixelDepth', 24]].forEach(([k, v]) => {
                try { Object.defineProperty(screen, k, { get: () => v, configurable: true }); } catch(_) {}
            });
        } catch(_) {}

        try {
            if (navigator.getBattery) {
                navigator.getBattery = () => Promise.resolve({
                    charging: true, chargingTime: 0, dischargingTime: Infinity, level: 1.0,
                    addEventListener: () => {}, removeEventListener: () => {},
                });
            }
        } catch(_) {}

        try {
            if (!_atNativeDTF) _atNativeDTF = Intl.DateTimeFormat;
            const _origDTF = _atNativeDTF;
            const _patchedDTF = function(...args) {
                if (args[1] && args[1].timeZone === undefined) args[1] = { ...args[1], timeZone: 'UTC' };
                return new _origDTF(...args);
            };
            _patchedDTF.prototype = _origDTF.prototype;
            // Bug 16 (audit): plain reassignment drops the constructor's own static
            // methods (supportedLocalesOf, etc.) — copy them across.
            Object.getOwnPropertyNames(_origDTF).forEach(k => {
                if (k === 'prototype' || k === 'name' || k === 'length') return;
                try { _patchedDTF[k] = typeof _origDTF[k] === 'function' ? _origDTF[k].bind(_origDTF) : _origDTF[k]; } catch(_) {}
            });
            _weAB.maskFn(_patchedDTF, _origDTF);
            Intl.DateTimeFormat = _patchedDTF;
        } catch(_) {}

        const _TK = /^(_ga|_gid|_fbp|_fbc|intercom|amplitude|mixpanel|segment|heap|hotjar|clarity|bing|criteo|ttclid|_ttp|_pin_unauth)/i;
        if (!_atNativeSI) { _atNativeSI = Storage.prototype.setItem; _atNativeGI = Storage.prototype.getItem; _atNativeRI = Storage.prototype.removeItem; }
        Storage.prototype.setItem = function(key, value) {
            if (_TK.test(key)) return;
            return _atNativeSI.call(this, key, value);
        };
        // Bug 16 (audit): setItem silently dropped tracker keys, but getItem still
        // returned whatever the key already held (or kept returning null forever while
        // looking like storage "lost" writes) — treat blocked keys as consistently absent.
        Storage.prototype.getItem = function(key) {
            if (_TK.test(key)) return null;
            return _atNativeGI.call(this, key);
        };
        Storage.prototype.removeItem = function(key) {
            if (_TK.test(key)) return;
            return _atNativeRI.call(this, key);
        };

        try {
            const _cd = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')
                     || Object.getOwnPropertyDescriptor(HTMLDocument.prototype, 'cookie');
            if (_cd && _cd.set) {
                if (!_atNativeCookieDesc) _atNativeCookieDesc = _cd;
                Object.defineProperty(document, 'cookie', {
                    set(v) {
                        // Bug #17: _TK.test(v) matched anywhere in the cookie string,
                        // including path/domain/value — a cookie named 'session' on
                        // path '/amplitude/callback' would be wrongly blocked.
                        // Extract only the cookie name (before the first '=') to match.
                        const _cookieName = (v || '').split('=')[0].trim();
                        if (_TK.test(_cookieName)) return;
                        _cd.set.call(document, v);
                    },
                    get()  { return _cd.get.call(document); },
                    configurable: true,
                });
            }
        } catch(_) {}

        const _TRACKER_DOMAINS = /google-analytics\.com|googletagmanager\.com|facebook\.net|connect\.facebook|mc\.yandex|metrika\.yandex|hotjar\.com|clarity\.ms|segment\.io|amplitude\.com|mixpanel\.com|heap\.io|intercom\.io|ads\.twitter|snap\.licdn|bat\.bing|doubleclick\.net|adnxs\.com|criteo\.com|outbrain\.com|taboola\.com|quantserve\.com/i;

        if (!_atNativeFetch) { _atNativeFetch = window.fetch; _atNativeXHR = window.XMLHttpRequest; }

        window.fetch = function(...args) {
            const url = String(args[0] || '');
            if (_TRACKER_DOMAINS.test(url)) return Promise.resolve(new Response('', { status: 200 }));
            return _atNativeFetch.apply(this, args);
        };

        // Bug (general): class extends keeps `instanceof XMLHttpRequest` true for pages
        // that check it, unlike the previous plain-function constructor + manual prototype swap.
        class _AntiTrackXHR extends _atNativeXHR {
            open(method, url, ...rest) {
                if (_TRACKER_DOMAINS.test(String(url))) { this.__weAtBlocked = true; return; }
                return super.open(method, url, ...rest);
            }
            send(body) {
                if (this.__weAtBlocked) return;
                return super.send(body);
            }
        }
        window.XMLHttpRequest = _AntiTrackXHR;

        notify('Anti-Tracking active', 'info');
    }

    // Bug 14 (audit): restores the network/storage hooks installed by initAntiTracking so
    // toggling Anti-Tracking off in the UI actually takes effect instead of only flipping cfg.
    // Bug #2 (4.7.15.5): also restores canvas/WebGL/audio/Intl/navigator/screen/cookie patches
    // that were previously left active forever after stopAntiTracking().
    function stopAntiTracking() {
        if (!_atActive) return;
        _atActive = false;
        // network + storage
        if (_atNativeFetch) { try { window.fetch = _atNativeFetch; } catch(_) {} }
        if (_atNativeXHR)   { try { window.XMLHttpRequest = _atNativeXHR; } catch(_) {} }
        if (_atNativeSI)    { try { Storage.prototype.setItem = _atNativeSI; Storage.prototype.getItem = _atNativeGI; Storage.prototype.removeItem = _atNativeRI; } catch(_) {} }
        // canvas measureText
        if (_atNativeMT) { try { CanvasRenderingContext2D.prototype.measureText = _atNativeMT; } catch(_) {} }
        // canvas noise (toDataURL/toBlob/getImageData)
        if (typeof stopCanvasNoise === 'function') { try { stopCanvasNoise(); } catch(_) {} }
        // WebGL
        for (const entry of _atNativeWebGLParams) {
            if (entry) { try { entry.ctx.prototype.getParameter = entry.orig; } catch(_) {} }
        }
        _atNativeWebGLParams.length = 0;
        // Audio
        if (_atNativeCA)  { try { AudioContext.prototype.createAnalyser = _atNativeCA; } catch(_) {} }
        if (_atNativeGCD) { try { AudioBuffer.prototype.getChannelData = _atNativeGCD; } catch(_) {} }
        // Intl
        if (_atNativeDTF) { try { Intl.DateTimeFormat = _atNativeDTF; } catch(_) {} }
        // navigator
        if (_atNativeNavDescs) {
            for (const [k, desc] of Object.entries(_atNativeNavDescs)) {
                try { if (desc) Object.defineProperty(navigator, k, desc); } catch(_) {}
            }
        }
        // screen
        if (_atNativeScreenDescs) {
            for (const [k, desc] of Object.entries(_atNativeScreenDescs)) {
                try { if (desc) Object.defineProperty(screen, k, desc); } catch(_) {}
            }
        }
        // cookie
        if (_atNativeCookieDesc) {
            try { Object.defineProperty(document, 'cookie', _atNativeCookieDesc); } catch(_) {}
        }
        // reset refs so re-enabling captures fresh natives (bug #3: double-wrap prevention)
        _atNativeFetch = null; _atNativeXHR = null;
        _atNativeSI = null; _atNativeGI = null; _atNativeRI = null;
        _atNativeMT = null; _atNativeCA = null; _atNativeGCD = null; _atNativeDTF = null;
        _atNativeNavDescs = null; _atNativeScreenDescs = null; _atNativeCookieDesc = null;
        notify('Anti-Tracking OFF', 'info');
    }

    // Generates a normally distributed random value using the Box–Muller transform.
    function gaussianRandom(mean, sigma) {
        let u = 0, v = 0;
        while (u === 0) u = Math.random();
        while (v === 0) v = Math.random();
        return mean + sigma * Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    }
    // Returns a normally distributed random value constrained to the supplied minimum and maximum.
    function gaussianClamp(mean, sigma, min, max) {
        return Math.max(min, Math.min(max, gaussianRandom(mean, sigma)));
    }

    // Adds small variations to timing and selected input-related behavior, and patches browser timing APIs. These changes can make measurements less consistent and may affect animations or automation-sensitive pages.
    function initAntiBot() {
        // Bug #21: no _done guard meant every abToggle call re-attached mousemove,
        // pointerdown/up and dispatchEvent listeners without removing the old ones → leak.
        if (initAntiBot._done) return;
        initAntiBot._done = true;
        try { if (window._dd_s) window._dd_s = new Proxy(window._dd_s, { get: (t,k) => k === 'sessionId' ? undefined : t[k] }); } catch(_) {}
        try { Object.defineProperty(window, '_pxAppId',    { get: () => undefined, configurable: true }); } catch(_) {}
        try { Object.defineProperty(window, 'bmak',        { get: () => undefined, configurable: true }); } catch(_) {}
        try { Object.defineProperty(window, '__cf_chl_opt',{ get: () => undefined, configurable: true }); } catch(_) {}

        const _origPerfNow = performance.now.bind(performance);
        const _perfSeedStr = cfg.antiBlock?.fpProfile?.seed || 'we47';
        const _perfSeedHash = (_perfSeedStr.charCodeAt(0) | 0) | ((_perfSeedStr.charCodeAt(1) || 52) << 8);
        const _patchedPerfNow = function now() {
            const real = _origPerfNow();
            const quantized = Math.round(real * 10) / 10;
            const h = Math.imul((quantized * 10) | 0, 2654435761) ^ _perfSeedHash;
            return quantized + ((h & 0xf) - 8) * 0.001;
        };
        _weAB.maskFn(_patchedPerfNow, _origPerfNow);
        try {
            Object.defineProperty(performance, 'now', {
                value: _patchedPerfNow, writable: true, configurable: true
            });
            const _origTO = performance.timeOrigin;
            Object.defineProperty(performance, 'timeOrigin', {
                get: () => _origTO + (_perfSeedHash & 0xff) / 1000,
                configurable: true,
            });
            _weAB.registerPatch('performance-now', () => {
                try { Object.defineProperty(performance, 'now', { value: _origPerfNow, writable: true, configurable: true }); } catch(_) {}
                try { Object.defineProperty(performance, 'timeOrigin', { get: () => _origTO, configurable: true }); } catch(_) {}
            });
        } catch(_) {}

        const _origRAF = window.requestAnimationFrame.bind(window);
        const _patchedRAF = function requestAnimationFrame(cb) {
            return _origRAF(ts => cb(ts + gaussianClamp(0, 0.12, -0.4, 0.4)));
        };
        _weAB.maskFn(_patchedRAF, _origRAF);
        try {
            Object.defineProperty(window, 'requestAnimationFrame', {
                value: _patchedRAF, writable: true, configurable: true
            });
        } catch(_) {}

        // Bug #20: _lastMouseX/Y started at 0,0 — tremor fired at top-left corner
        // before the user moved the mouse, which is an obvious bot tell.
        // Seed from viewport center; skip tremor until a real mousemove is seen.
        let _lastMouseX = window.innerWidth / 2, _lastMouseY = window.innerHeight / 2;
        let _mouseSeenReal = false;
        if (initAntiBot._mouseSpoofer) { clearInterval(initAntiBot._mouseSpoofer); initAntiBot._mouseSpoofer = null; }
        const _mouseTremor = () => {
            if (!cfg.antiBlock?.antiBot) { clearInterval(initAntiBot._mouseSpoofer); initAntiBot._mouseSpoofer = null; return; }
            if (!_mouseSeenReal) return; // don't fire until user has actually moved
            const dx = gaussianClamp(0, 1.2, -2, 2);
            const dy = gaussianClamp(0, 1.2, -2, 2);
            if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
            try {
                document.dispatchEvent(new MouseEvent('mousemove', {
                    bubbles: true, cancelable: true, composed: true,
                    clientX: _lastMouseX + dx, clientY: _lastMouseY + dy,
                    movementX: dx, movementY: dy,
                }));
            } catch(_) {}
        };
        document.addEventListener('mousemove', e => {
            if (!e.isTrusted) return; // ignore our own synthetic events
            _lastMouseX = e.clientX; _lastMouseY = e.clientY;
            _mouseSeenReal = true;
        }, { passive: true, capture: true });
        initAntiBot._mouseSpoofer = setInterval(_mouseTremor, gaussianClamp(1100, 180, 800, 1400));

        const _origAddEL = EventTarget.prototype.addEventListener;
        const _clickGapActive = new WeakSet();
        const _clickTsMap = new WeakMap();
        document.addEventListener('pointerdown', (e) => {
            if (e.isTrusted && !_clickGapActive.has(e.target)) {
                _clickGapActive.add(e.target);
                _clickTsMap.set(e.target, _origPerfNow());
            }
        }, { capture: true, passive: true });
        document.addEventListener('pointerup', (e) => {
            if (e.isTrusted && _clickTsMap.has(e.target)) {
                _clickTsMap.delete(e.target);
                _clickGapActive.delete(e.target);
            }
        }, { capture: true, passive: true });

        const _origScrollBy = window.scrollBy.bind(window);
        const _origScrollTo = window.scrollTo.bind(window);
        const _humanScroll = (fn, x, y) => {
            const steps = Math.round(gaussianClamp(6, 2, 3, 12));
            const totalX = x, totalY = y;
            let step = 0;
            const tick = () => {
                if (step >= steps) return;
                step++;
                const t = step / steps;
                const ease = 1 - Math.pow(1 - t, 2);
                const prevEase = step === 1 ? 0 : 1 - Math.pow(1 - (step-1)/steps, 2);
                const dx = totalX * (ease - prevEase);
                const dy = totalY * (ease - prevEase);
                try { _origScrollBy(dx, dy); } catch(_) {}
                const delay = gaussianClamp(16, 4, 8, 28);
                setTimeout(tick, delay);
            };
            tick();
        };
        try {
            window.scrollBy = function(x, y) {
                if (typeof x === 'object') { _humanScroll(_origScrollBy, x.left||0, x.top||0); return; }
                _humanScroll(_origScrollBy, x, y);
            };
            _weAB.maskFn(window.scrollBy, _origScrollBy);
            window.scrollTo = function(x, y) {
                const targetX = (typeof x === 'object') ? (x.left ?? window.scrollX) : x;
                const targetY = (typeof x === 'object') ? (x.top  ?? window.scrollY) : y;
                _humanScroll(_origScrollBy, targetX - window.scrollX, targetY - window.scrollY);
            };
            _weAB.maskFn(window.scrollTo, _origScrollTo);
        } catch(_) {}

        const _origKBDispatch = EventTarget.prototype.dispatchEvent;
        EventTarget.prototype.dispatchEvent = function(event) {
            if (event instanceof KeyboardEvent && !event.isTrusted) {
                try {
                    const jitter = gaussianClamp(0, 8, -20, 20);
                    Object.defineProperty(event, 'timeStamp', {
                        get: () => _origPerfNow() + jitter, configurable: true
                    });
                } catch(_) {}
            }
            return _origKBDispatch.call(this, event);
        };
        _weAB.maskFn(EventTarget.prototype.dispatchEvent, _origKBDispatch);

        window._weBezierPath = function(x0, y0, x1, y1, steps) {
            steps = steps || Math.round(gaussianClamp(12, 3, 6, 20));
            const cp1x = x0 + gaussianClamp((x1-x0)*0.33, 8, -20, 20);
            const cp1y = y0 + gaussianClamp((y1-y0)*0.33, 8, -20, 20);
            const cp2x = x0 + gaussianClamp((x1-x0)*0.66, 8, -20, 20);
            const cp2y = y0 + gaussianClamp((y1-y0)*0.66, 8, -20, 20);
            const path = [];
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const mt = 1 - t;
                path.push({
                    x: mt*mt*mt*x0 + 3*mt*mt*t*cp1x + 3*mt*t*t*cp2x + t*t*t*x1 + gaussianClamp(0, 0.8, -2, 2),
                    y: mt*mt*mt*y0 + 3*mt*mt*t*cp1y + 3*mt*t*t*cp2y + t*t*t*y1 + gaussianClamp(0, 0.8, -2, 2),
                    delay: gaussianClamp(14, 4, 6, 30),
                });
            }
            return path;
        };
        _weAB.ownKeys.add('_weBezierPath');
    }

    // Wraps WebRTC connection events and session descriptions to filter selected private or local IP candidates from exposed connection data.
    function initWebRTCProtect() {
        if (initWebRTCProtect._done) return; initWebRTCProtect._done = true;
        const _origRTC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
        if (!_origRTC) return;

        const _isLocalIP = s => /(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|127\.|fe80:|::1)/i.test(s);
        const _filterSDP = sdp => sdp ? sdp.replace(/\r?\na=candidate:[^\r\n]*(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|127\.|fe80:|::1)[^\r\n]*/gi, '') : sdp;

        // Creates a WebRTC connection wrapper that filters local-address candidates from session descriptions and ICE events.
        function _patchedRTC(config, constraints) {
            const pc = new _origRTC(config, constraints);

            const _origSetLD = pc.setLocalDescription?.bind(pc);
            if (_origSetLD) pc.setLocalDescription = (desc, ...args) => {
                if (desc?.sdp) desc = { ...desc, sdp: _filterSDP(desc.sdp) };
                return _origSetLD(desc, ...args);
            };

            const _icePropDesc = Object.getOwnPropertyDescriptor(_origRTC.prototype, 'onicecandidate');
            if (_icePropDesc) {
                Object.defineProperty(pc, 'onicecandidate', {
                    get() { return _icePropDesc.get?.call(this); },
                    set(fn) {
                        if (typeof fn !== 'function') { _icePropDesc.set?.call(this, fn); return; }
                        _icePropDesc.set?.call(this, function(e) {
                            if (e?.candidate && _isLocalIP(e.candidate.candidate)) return;
                            return fn.call(this, e);
                        });
                    },
                    configurable: true,
                });
            }

            const _origAEL = pc.addEventListener.bind(pc);
            pc.addEventListener = function(type, listener, opts) {
                if (type === 'icecandidate' && typeof listener === 'function') {
                    const wrapped = function(e) {
                        if (e?.candidate && _isLocalIP(e.candidate.candidate)) return;
                        return listener.call(this, e);
                    };
                    return _origAEL(type, wrapped, opts);
                }
                return _origAEL(type, listener, opts);
            };

            return pc;
        }
        _patchedRTC.prototype = _origRTC.prototype;
        window.RTCPeerConnection = _patchedRTC;
        if (window.webkitRTCPeerConnection) window.webkitRTCPeerConnection = _patchedRTC;
        _weAB.registerPatch('rtc-peer-connection', () => {
            try { window.RTCPeerConnection = _origRTC; } catch(_) {}
            try { if (window.webkitRTCPeerConnection) window.webkitRTCPeerConnection = _origRTC; } catch(_) {}
        });
    }

    // Overrides selected WebGL fingerprinting values using the configured profile, where the relevant browser APIs are available.
    function initFingerprintProtect() {
        if (initFingerprintProtect._done) return; initFingerprintProtect._done = true;
        const fp = cfg.antiBlock?.fpProfile;
        if (!fp) return;

        applyCanvasNoise(cfg);

        const _origGetParam  = WebGLRenderingContext?.prototype?.getParameter;
        const _origGetParam2 = WebGL2RenderingContext?.prototype?.getParameter;
        // Bug 24 (audit): WebGL2RenderingContext does not inherit from
        // WebGLRenderingContext, so a WebGL2 context must fall through to its OWN
        // native getParameter, not WebGL1's.
        const _makeGetParam = _orig => function(param) {
            if (param === 37445) return fp.wglVendor;
            if (param === 37446) return fp.wglRenderer;
            return _orig.call(this, param);
        };
        if (_origGetParam)  WebGLRenderingContext.prototype.getParameter  = _makeGetParam(_origGetParam);
        if (_origGetParam2) WebGL2RenderingContext.prototype.getParameter = _makeGetParam(_origGetParam2);

        try {
            Object.defineProperty(navigator, 'userAgent', { get: () => fp.ua, configurable: true });
            Object.defineProperty(navigator, 'appVersion', { get: () => fp.ua.substring(8), configurable: true });
        } catch(_) {}

        // Bug 23 (audit): keep navigator.userAgentData (Chromium-only) consistent with
        // the spoofed userAgent string, so the two don't visibly disagree.
        try {
            if (navigator.userAgentData) {
                const uaLower = fp.ua.toLowerCase();
                const platform = /windows/.test(uaLower) ? 'Windows'
                    : /macintosh|mac os x/.test(uaLower) ? 'macOS'
                    : (/linux/.test(uaLower) && !/android/.test(uaLower)) ? 'Linux'
                    : navigator.userAgentData.platform;
                const chromeMajor = (fp.ua.match(/Chrome\/(\d+)/) || [,'124'])[1];
                const isEdge = /edg\//.test(uaLower);
                const brands = [
                    { brand: 'Not=A?Brand', version: '24' },
                    { brand: 'Chromium', version: chromeMajor },
                    isEdge ? { brand: 'Microsoft Edge', version: chromeMajor } : { brand: 'Google Chrome', version: chromeMajor },
                ];
                const fakeUAData = {
                    brands, mobile: false, platform,
                    getHighEntropyValues: (hints) => Promise.resolve(Object.fromEntries((hints||[]).map(h => [h, {
                        architecture: 'x86', bitness: '64', model: '', platformVersion: '10.0.0',
                        uaFullVersion: chromeMajor + '.0.0.0', fullVersionList: brands,
                    }[h] ?? '']))),
                    toJSON: () => ({ brands, mobile: false, platform }),
                };
                Object.defineProperty(navigator, 'userAgentData', { get: () => fakeUAData, configurable: true });
            }
        } catch(_) {}

        const _fpSeedExt = (fp.seed || 'we47').charCodeAt(0) | 0;
        [[WebGLRenderingContext, '_origGLExts'], [WebGL2RenderingContext, '_origGL2Exts']].forEach(([Ctx, key]) => {
            if (!Ctx?.prototype) return;
            try {
                const _orig = Ctx.prototype.getSupportedExtensions;
                if (!_orig) return;
                Ctx.prototype.getSupportedExtensions = function() {
                    const list = _orig.call(this);
                    if (!list || !list.length) return list;
                    return list
                        .map((ext, i) => ({ ext, key: Math.imul(i ^ _fpSeedExt, 2654435761) >>> 0 }))
                        .sort((a, b) => a.key - b.key)
                        .map(x => x.ext);
                };
                _weAB.registerPatch('webgl-extensions-' + key, () => {
                    try { Ctx.prototype.getSupportedExtensions = _orig; } catch(_) {}
                });
            } catch(_) {}
        });
    }

    // WebRequest Chain: coordinates request rules across fetch, XHR, Service Worker, and userscript-manager layers.
    const WRC = (function _initWRC() {
        const _rules   = [];
        const _log     = [];
        const _MAX_LOG = 200;
        let   _swReady = false;
        let   _swReg   = null;
        let   _swChan  = null;

        // Validates and adds a request-interception rule, then updates the active rule list.
        function addRule(rule) {
            if (!rule.id)    rule.id = 'wrc-' + Date.now() + '-' + Math.random().toString(36).slice(2,6);
            if (!rule.layers) rule.layers = ['fetch','xhr','sw','gm'];
            if (!rule.priority) rule.priority = 0;
            if (!rule.action) rule.action = 'log';
            _rules.push(rule);
            _rules.sort((a,b) => (b.priority||0) - (a.priority||0));
            _syncSW();
            return rule.id;
        }

        // Removes a request-interception rule by its identifier.
        function removeRule(id) {
            const idx = _rules.findIndex(r => r.id === id);
            if (idx !== -1) { _rules.splice(idx, 1); _syncSW(); return true; }
            return false;
        }

        // Returns a copy of the current request rules.
        function getRules() { return [..._rules]; }
        // Returns a copy of the request-interception log.
        function getLog()   { return [..._log];   }
        // Clears the request-interception log.
        function clearLog() { _log.length = 0;    }

        // Records the outcome and timing of one intercepted request.
        function _logEntry(rule, url, layer, status, duration) {
            _log.unshift({ ts: Date.now(), ruleId: rule?.id, ruleName: rule?.name || rule?.id, url, layer, status, duration });
            if (_log.length > _MAX_LOG) _log.pop();
        }

        // Checks whether a URL matches a rule’s configured URL pattern.
        function _match(rule, url) {
            if (!rule.match) return true;
            if (rule.match instanceof RegExp) return rule.match.test(url);
            if (typeof rule.match === 'string') return url.includes(rule.match);
            if (typeof rule.match === 'function') { try { return rule.match(url); } catch(_) { return false; } }
            return false;
        }

        // Installs the fetch interception layer and applies matching mock, block, request-modification, or response-modification rules.
        function _initFetchChain() {
            if (window.__wrcFetchPatched) return;
            window.__wrcFetchPatched = true;
            _weAB.ownKeys.add('__wrcFetchPatched');
            const _origFetch = window.fetch;
            window.fetch = async function _wrcFetch(input, init) {
                const url = typeof input === 'string' ? input : (input?.url || String(input));
                const t0  = performance.now();
                const activeRules = _rules.filter(r => r.layers.includes('fetch') && _match(r, url));
                if (!activeRules.length) return _origFetch.call(this, input, init);

                for (const rule of activeRules) {
                    if (rule.action === 'block') {
                        _logEntry(rule, url, 'fetch', 'blocked', 0);
                        return Promise.reject(new TypeError('[WRC] Request blocked: ' + url));
                    }
                    if (rule.action === 'redirect' && rule.redirectTo) {
                        _logEntry(rule, url, 'fetch', 'redirected', 0);
                        input = rule.redirectTo;
                        continue;
                    }
                    if (rule.action === 'mock' && rule.mock) {
                        _logEntry(rule, url, 'fetch', 'mocked', 0);
                        const m = typeof rule.mock === 'function' ? rule.mock(url, init) : rule.mock;
                        return Promise.resolve(new Response(
                            typeof m.body === 'object' && !(m.body instanceof Blob) ? JSON.stringify(m.body) : (m.body ?? ''),
                            { status: m.status||200, headers: m.headers||{'Content-Type':'application/json'} }
                        ));
                    }
                    if (rule.action === 'modify' && rule.modifyRequest) {
                        try {
                            const modified = await rule.modifyRequest({ url, init: init||{} });
                            if (modified?.url)  input = modified.url;
                            if (modified?.init) init  = modified.init;
                        } catch(_) {}
                    }
                }

                let res = await _origFetch.call(this, input, init);

                for (const rule of activeRules) {
                    if (rule.action === 'modify' && rule.modifyResponse) {
                        try {
                            const cloned = res.clone();
                            const body   = await cloned.text();
                            const modded = await rule.modifyResponse({ url, body, status: res.status, headers: Object.fromEntries(res.headers.entries()) });
                            if (modded) {
                                res = new Response(modded.body ?? body, {
                                    status:  modded.status  ?? res.status,
                                    headers: modded.headers ?? Object.fromEntries(res.headers.entries()),
                                });
                            }
                        } catch(_) {}
                    }
                    if (rule.action === 'log' || rule.logOnly) {
                        _logEntry(rule, url, 'fetch', res.status, Math.round(performance.now() - t0));
                    }
                }
                return res;
            };
            _weAB.maskFn(window.fetch, _origFetch);
        }

        // Installs the XMLHttpRequest interception layer and applies matching rules to request and response data.
        function _initXHRChain() {
            if (window.__wrcXHRPatched) return;
            window.__wrcXHRPatched = true;
            _weAB.ownKeys.add('__wrcXHRPatched');
            const _origXHR  = window.XMLHttpRequest;

            class _wrcXHR extends _origXHR {
                constructor() {
                    super();
                    this.__wrcUrl = ''; this.__wrcMethod = ''; this.__wrcBlocked = false;
                    this.__wrcMock = null; this.__wrcExtraHeaders = {};
                }
                open(method, url, ...rest) {
                    this.__wrcUrl = url; this.__wrcMethod = method;
                    const activeRules = _rules.filter(r => r.layers.includes('xhr') && _match(r, url));
                    for (const rule of activeRules) {
                        if (rule.action === 'block')    { this.__wrcBlocked = true; break; }
                        if (rule.action === 'redirect' && rule.redirectTo) { url = rule.redirectTo; break; }
                        if (rule.action === 'mock' && rule.mock) {
                            this.__wrcMock = typeof rule.mock === 'function' ? rule.mock(url) : rule.mock;
                            _logEntry(rule, url, 'xhr', 'mocked', 0);
                            break;
                        }
                        if (rule.action === 'modify' && rule.modifyRequest) {
                            try {
                                const mod = rule.modifyRequest({ url, method });
                                if (mod?.url) url = mod.url;
                                if (mod?.headers) this.__wrcExtraHeaders = { ...this.__wrcExtraHeaders, ...mod.headers };
                            } catch(_) {}
                        }
                    }
                    return super.open(method, url, ...rest);
                }
                send(body) {
                    if (this.__wrcBlocked) {
                        Object.defineProperty(this, 'status',       { get: () => 0,  configurable: true });
                        Object.defineProperty(this, 'responseText', { get: () => '', configurable: true });
                        this.dispatchEvent(new Event('error'));
                        return;
                    }
                    if (this.__wrcMock) {
                        const mockData = this.__wrcMock;
                        setTimeout(() => {
                            Object.defineProperty(this, 'status',       { get: () => mockData.status||200, configurable:true });
                            Object.defineProperty(this, 'responseText', { get: () => typeof mockData.body === 'object' ? JSON.stringify(mockData.body) : (mockData.body||''), configurable:true });
                            Object.defineProperty(this, 'readyState',   { get: () => 4, configurable:true });
                            this.dispatchEvent(new Event('load'));
                        }, 0);
                        return;
                    }
                    for (const [k,v] of Object.entries(this.__wrcExtraHeaders)) {
                        try { super.setRequestHeader(k, v); } catch(_) {}
                    }
                    const activeRules = _rules.filter(r => r.layers.includes('xhr') && _match(r, this.__wrcUrl) && r.action === 'modify' && r.modifyResponse);
                    if (activeRules.length) {
                        this.addEventListener('load', async () => {
                            for (const rule of activeRules) {
                                try {
                                    const mod = await rule.modifyResponse({ url: this.__wrcUrl, body: this.responseText, status: this.status });
                                    if (mod?.body != null) {
                                        Object.defineProperty(this, 'responseText', { get: () => typeof mod.body === 'object' ? JSON.stringify(mod.body) : mod.body, configurable:true });
                                    }
                                } catch(_) {}
                            }
                        });
                    }
                    return super.send(body);
                }
            }
            _weAB.maskFn(_wrcXHR, _origXHR);
            window.XMLHttpRequest = _wrcXHR;
        }

        const _SW_CODE = () => `
// WebEdit WebRequestChain — Service Worker (Chain 2)
const _swRules = [];
const _ch = new BroadcastChannel('wrc-sw');
_ch.onmessage = (e) => {
    if (e.data.type === 'sync-rules') {
        _swRules.length = 0;
        _swRules.push(...e.data.rules);
    }
};

self.addEventListener('install',  () => self.skipWaiting());
self.addEventListener('activate', e  => e.waitUntil(clients.claim()));

self.addEventListener('fetch', (event) => {
    const url = event.request.url;
    const rule = _swRules.find(r => {
        try {
            if (!r.layers.includes('sw')) return false;
            if (r._matchStr) return url.includes(r._matchStr);
            if (r._matchRe)  return new RegExp(r._matchRe).test(url);
            return false;
        } catch(_) { return false; }
    });
    if (!rule) return;

    if (rule.action === 'block') {
        event.respondWith(new Response('', { status: 0 }));
        _ch.postMessage({ type: 'log', ruleId: rule.id, url, layer: 'sw', status: 'blocked' });
        return;
    }
    if (rule.action === 'redirect' && rule.redirectTo) {
        event.respondWith(Response.redirect(rule.redirectTo, 302));
        return;
    }
    if (rule.action === 'mock' && rule.mockBody != null) {
        event.respondWith(new Response(rule.mockBody, {
            status: rule.mockStatus || 200,
            headers: { 'Content-Type': rule.mockContentType || 'application/json' },
        }));
        _ch.postMessage({ type: 'log', ruleId: rule.id, url, layer: 'sw', status: 'mocked' });
        return;
    }
    if (rule.action === 'modify' && rule.swModifyResponse) {
        event.respondWith((async () => {
            const res = await fetch(event.request.clone());
            const body = await res.text();
            // apply simple string replace rules
            let modded = body;
            if (rule.swReplace) {
                for (const [from, to] of rule.swReplace) {
                    modded = modded.split(from).join(to);
                }
            }
            return new Response(modded, { status: res.status, headers: res.headers });
        })());
        return;
    }
    // LOG only
    _ch.postMessage({ type: 'log', ruleId: rule.id, url, layer: 'sw', status: 'logged' });
});
`;

        // Creates and registers the optional Service Worker interception layer, then connects it to the rule manager.
        function _initSWChain() {
            if (!('serviceWorker' in navigator)) return;
            if (window.__wrcSWPatched) return;
            // Bug #29: blob: URL Service Workers are blocked in Firefox (security policy)
            // and Safari (not supported). Detect by checking for the flag introduced in
            // Firefox 116+ that exposes this, or fall back to UA sniff as a last resort.
            const _isFirefox = navigator.userAgent.includes('Firefox');
            const _isSafari  = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
            if (_isFirefox || _isSafari) {
                console.debug('[WRC] SW blob URL not supported in this browser — SW layer disabled');
                return;
            }
            window.__wrcSWPatched = true;
            _weAB.ownKeys.add('__wrcSWPatched');

            try {
                const blob = new Blob([_SW_CODE()], { type: 'application/javascript' });
                const swUrl = URL.createObjectURL(blob);

                navigator.serviceWorker.register(swUrl, { scope: '/' })
                    .then(reg => {
                        _swReg = reg;
                        _swReady = true;
                        _syncSW();
                        console.debug('[WRC] Service Worker registered, scope:', reg.scope);
                    })
                    .catch(err => {
                        console.debug('[WRC] SW registration failed (scope may be restricted):', err.message);
                        const scope = location.pathname.replace(/\/[^/]*$/, '/') || '/';
                        navigator.serviceWorker.register(swUrl, { scope })
                            .then(reg => { _swReg = reg; _swReady = true; _syncSW(); })
                            .catch(() => {});
                    });

                // Bug #28: old _swChan was never closed — on SPA re-init a new channel
                // was created each time, leaking the previous one.
                if (_swChan) { try { _swChan.close(); } catch(_) {} }
                _swChan = new BroadcastChannel('wrc-sw');
                _swChan.onmessage = (e) => {
                    if (e.data.type === 'log') {
                        const rule = _rules.find(r => r.id === e.data.ruleId);
                        _logEntry(rule, e.data.url, 'sw', e.data.status, 0);
                    }
                };
            } catch(err) {
                console.debug('[WRC] SW init error:', err.message);
            }
        }

        // Sends the currently supported rules to the Service Worker layer.
        function _syncSW() {
            if (!_swReady || !_swChan) return;
            const serialized = _rules
                .filter(r => r.layers.includes('sw'))
                .map(r => ({
                    id:             r.id,
                    action:         r.action,
                    layers:         r.layers,
                    priority:       r.priority,
                    redirectTo:     r.redirectTo,
                    mockBody:       typeof r.mock === 'object' ? JSON.stringify(r.mock?.body ?? '') : (r.mock?.body ?? ''),
                    mockStatus:     r.mock?.status,
                    mockContentType:r.mock?.headers?.['Content-Type'],
                    swReplace:      r.swReplace,
                    swModifyResponse: !!r.swModifyResponse,
                    _matchStr: typeof r.match === 'string'  ? r.match : null,
                    _matchRe:  r.match instanceof RegExp    ? r.match.source : null,
                }));
            _swChan.postMessage({ type: 'sync-rules', rules: serialized });
        }

        // Connects request rules to the userscript manager’s web-request API when that API is available.
        function _initGMChain() {
            if (typeof GM_webRequest === 'undefined' && typeof GM_xmlhttpRequest === 'undefined') return;

            if (typeof GM_webRequest !== 'undefined') {
                const gmRules = _rules
                    .filter(r => r.layers.includes('gm') && (r.action === 'block' || r.action === 'redirect'))
                    .map(r => ({
                        selector: { include: [typeof r.match === 'string' ? r.match : '*'] },
                        action: r.action === 'block' ? 'cancel' : { redirect: { url: r.redirectTo || '' } },
                    }));
                if (gmRules.length) {
                    try { GM_webRequest(gmRules, (info, message, details) => {
                        const rule = _rules.find(r => _match(r, details?.url || ''));
                        _logEntry(rule, details?.url || '', 'gm-webRequest', message, 0);
                    }); } catch(_) {}
                }
            }

            if (typeof GM_xmlhttpRequest !== 'undefined') {
                _wrc.xfetch = function(url, opts = {}) {
                    return new Promise((resolve, reject) => {
                        const active = _rules.filter(r => r.layers.includes('gm') && _match(r, url));
                        for (const rule of active) {
                            if (rule.action === 'block') { reject(new TypeError('[WRC] xfetch blocked: ' + url)); return; }
                            if (rule.action === 'mock' && rule.mock) {
                                const m = typeof rule.mock === 'function' ? rule.mock(url) : rule.mock;
                                resolve(new Response(typeof m.body === 'object' ? JSON.stringify(m.body) : (m.body||''), { status: m.status||200 }));
                                return;
                            }
                        }
                        GM_xmlhttpRequest({
                            method:  opts.method  || 'GET',
                            url,
                            headers: opts.headers || {},
                            data:    opts.body    || null,
                            responseType: opts.responseType || 'text',
                            onload: (r) => {
                                let body = r.responseText;
                                for (const rule of active) {
                                    if (rule.action === 'modify' && rule.modifyResponse) {
                                        try {
                                            const mod = rule.modifyResponse({ url, body, status: r.status });
                                            if (mod?.body != null) body = typeof mod.body === 'object' ? JSON.stringify(mod.body) : mod.body;
                                        } catch(_) {}
                                    }
                                }
                                resolve(new Response(body, { status: r.status, headers: { 'Content-Type': r.responseHeaders?.match(/content-type:\s*([^\r\n]+)/i)?.[1] || 'text/plain' } }));
                            },
                            onerror: () => reject(new TypeError('[WRC] xfetch failed: ' + url)),
                        });
                    });
                };
            }
        }

        const _wrc = {
            addRule, removeRule, getRules, getLog, clearLog,
            xfetch: null,
            get swReady() { return _swReady; },
            init() {
                _initFetchChain();
                _initXHRChain();
                _initSWChain();
                _initGMChain();
            },
            syncSW: _syncSW,
        };
        return _wrc;
    })();

    WRC.init();

    // Runs a page-edit command and records the inverse operation on the undo stack.
    function weExecute(command) {
        try {
            command.do();
        } catch(e) {
            notify('Action failed: ' + e.message, 'error'); return;
        }
        state.undoStack.push(command);
        if (state.undoStack.length > state.maxHistory) state.undoStack.shift();
        state.redoStack = [];
        state.changes.push({ time: new Date().toISOString(), action: command.label || 'Edit' });
        if (state.changes.length > 50) state.changes.shift();
    }

    // Runs the most recent undo operation and moves its command to the redo stack.
    function weUndo() {
        const cmd = state.undoStack.pop();
        if (!cmd) { notify('Nothing to undo', 'info', 1500); return; }
        try { cmd.undo(); } catch(e) { notify('Undo failed: ' + e.message, 'error'); return; }
        state.redoStack.push(cmd);
        notify('↩ Undo: ' + (cmd.label || 'action'), 'info', 1500);
    }

    // Reapplies the most recently undone command and restores it to the undo stack.
    function weRedo() {
        const cmd = state.redoStack.pop();
        if (!cmd) { notify('Nothing to redo', 'info', 1500); return; }
        try { cmd.do(); } catch(e) { notify('Redo failed: ' + e.message, 'error'); return; }
        state.undoStack.push(cmd);
        notify('↪ Redo: ' + (cmd.label || 'action'), 'info', 1500);
    }

    // Reversible DOM-edit commands; each command provides the operation needed for undo/redo.
    const WECommands = {
        setAttribute(el, attr, newVal) {
            const oldVal = el.getAttribute(attr);
            return {
                label: 'Set ' + attr,
                do:   () => el.setAttribute(attr, newVal),
                undo: () => oldVal !== null ? el.setAttribute(attr, oldVal) : el.removeAttribute(attr),
            };
        },
        removeAttribute(el, attr) {
            const oldVal = el.getAttribute(attr);
            return {
                label: 'Remove ' + attr,
                do:   () => el.removeAttribute(attr),
                undo: () => oldVal !== null && el.setAttribute(attr, oldVal),
            };
        },
        setStyle(el, prop, newVal) {
            const oldVal = el.style[prop];
            return {
                label: 'Style ' + prop,
                do:   () => { el.style[prop] = newVal; },
                undo: () => { el.style[prop] = oldVal; },
            };
        },
        setText(el, newText) {
            const oldText = el.textContent;
            return {
                label: 'Edit text',
                do:   () => { el.textContent = newText; },
                undo: () => { el.textContent = oldText; },
            };
        },
        setInnerHTML(el, newHTML) {
            const oldHTML = el.innerHTML;
            return {
                label: 'Edit HTML',
                do:   () => { el.innerHTML = newHTML; },
                undo: () => { el.innerHTML = oldHTML; },
            };
        },
        removeElement(el) {
            const parent = el.parentNode;
            const nextSibling = el.nextSibling;
            return {
                label: 'Delete <' + el.tagName.toLowerCase() + '>',
                do:   () => el.remove(),
                undo: () => parent && parent.insertBefore(el, nextSibling),
            };
        },
        moveElement(el, newParent, newNextSibling) {
            const oldParent = el.parentNode;
            const oldNextSibling = el.nextSibling;
            return {
                label: 'Move element',
                do:   () => newParent.insertBefore(el, newNextSibling),
                undo: () => oldParent && oldParent.insertBefore(el, oldNextSibling),
            };
        },
        createElement(el, parent) {
            return {
                label: 'Create <' + el.tagName.toLowerCase() + '>',
                do:   () => parent.appendChild(el),
                undo: () => el.remove(),
            };
        },
    };

    // Creates the floating memory monitor and starts updating it when browser heap metrics are available.
    function initMemoryMonitor() {
        if (state.memoryElement) return;
        if (!performance.memory) {
            notify('Memory Monitor: only available in Chrome', 'warning', 3000);
            return;
        }
        const el = document.createElement('div');
        el.id = 'we47-mem';
        el.style.cssText = 'position:fixed;top:54px;left:12px;background:rgba(0,0,0,0.85);color:#a78bfa;padding:8px 14px;border-radius:8px;font-family:monospace;font-size:13px;font-weight:600;z-index:2147483646;cursor:move;user-select:none;backdrop-filter:blur(8px);box-shadow:0 4px 16px rgba(0,0,0,0.4);min-width:120px;';
        el.innerHTML = '<span id="we47-mem-val">-- MB</span>';

        if (state.fpsElement) el.style.top = (parseInt(state.fpsElement.style.top || '12') + 42) + 'px';

        weRoot().appendChild(el);
        state.memoryElement = el;
        makeDraggable(el);

        const _memHistory = [];
        const _MEM_MAX = 20;

        // Refreshes the memory figures and updates the small history graph.
        function updateMem() {
            if (!state.memoryElement) return;
            const used  = (performance.memory.usedJSHeapSize  / 1048576).toFixed(1);
            const limit = (performance.memory.jsHeapSizeLimit  / 1048576).toFixed(0);
            const pct   = Math.round((performance.memory.usedJSHeapSize / performance.memory.jsHeapSizeLimit) * 100);

            _memHistory.push(parseFloat(used));
            if (_memHistory.length > _MEM_MAX) _memHistory.shift();

            const color = pct > 80 ? '#f87171' : pct > 50 ? '#fbbf24' : '#a78bfa';
            el.style.color = color;

            const maxV = Math.max(..._memHistory, 1);
            const minV = Math.min(..._memHistory, 0);
            const pts  = _memHistory.map((v, i) => {
                const x = Math.round((i / (_MEM_MAX - 1)) * 60);
                const y = Math.round(12 - ((v - minV) / (maxV - minV + 0.001)) * 10);
                return x + ',' + y;
            }).join(' ');

            el.innerHTML = `<span id="we47-mem-val">${used}/${limit} MB <span style="opacity:0.55;font-size:10px;">${pct}%</span></span>` +
                `<svg width="62" height="14" style="display:block;margin-top:2px;"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
        }
        // Bug 25: setInterval must be set once outside updateMem, not inside it
        if (state.memoryRAF) clearInterval(state.memoryRAF);
        state.memoryRAF = setInterval(updateMem, 1000);
        updateMem();
        notify('Memory Monitor active', 'success');
    }

    // Removes the floating memory monitor from the page.
    function removeMemoryMonitor() {
        if (state.memoryElement) { state.memoryElement.remove(); state.memoryElement = null; }
        if (state.memoryRAF) { clearInterval(state.memoryRAF); state.memoryRAF = null; } // Bug 26: clearInterval not cancelAnimationFrame
    }

    const _gpuMap = new WeakMap();
    // Adds selected rendering hints to animated elements and stores their original styles for restoration.
    function applyGPUOffload() {
        let count = 0;
        document.querySelectorAll('*').forEach(el => {
            if (el.closest('#' + _WE_HOST_ID)) return;
            if (_gpuMap.has(el)) return;
            const style = getComputedStyle(el);
            const isAnimated = style.animation !== 'none' && style.animation !== '';
            const isFixed    = style.position === 'fixed' || style.position === 'sticky';
            const isMedia    = el.tagName === 'VIDEO' || el.tagName === 'CANVAS';
            const isHeavy    = el.children.length > 50;
            const hasShadow  = style.boxShadow !== 'none' && style.boxShadow !== '';
            const hasFilter  = style.filter !== 'none' && style.filter !== '';
            if (isAnimated || isFixed || isMedia || isHeavy || hasShadow || hasFilter) {
                _gpuMap.set(el, {
                    transform:          el.style.transform,
                    willChange:         el.style.willChange,
                    backfaceVisibility: el.style.backfaceVisibility,
                });
                el.style.transform          = el.style.transform || 'translateZ(0)';
                el.style.willChange         = 'transform';
                el.style.backfaceVisibility = 'hidden';
                count++;
            }
        });
        notify('GPU Offload: ' + count + ' elements promoted ⚡', 'success', 3000);
    }

    // Restores the original styles saved by the GPU-offload helper.
    function removeGPUOffload() {
        document.querySelectorAll('*').forEach(el => {
            const saved = _gpuMap.get(el);
            if (!saved) return;
            el.style.transform          = saved.transform;
            el.style.willChange         = saved.willChange;
            el.style.backfaceVisibility = saved.backfaceVisibility;
            _gpuMap.delete(el);
        });
        notify('GPU Offload removed', 'info');
    }

    // Gets the saved per-domain settings for the current host.
    function getDomainProfile() {
        const host = location.hostname;
        const profiles = cfg.antiBlock.domainProfiles || {};
        return profiles[host] || profiles['*.' + host.split('.').slice(1).join('.')] || null;
    }

    // Applies the saved per-domain feature overrides to the active configuration.
    function applyDomainProfile() {
        const profile = getDomainProfile();
        if (!profile) return;
        const keys = ['adBlock', 'tracking', 'force', 'stealth'];
        keys.forEach(k => {
            if (k in profile) cfg.antiBlock[k] = profile[k];
        });
        notify('Domain profile applied for ' + location.hostname, 'info', 2000);
    }

    // Saves a feature profile for the specified host.
    function saveDomainProfile(host, profileData) {
        cfg.antiBlock.domainProfiles = cfg.antiBlock.domainProfiles || {};
        cfg.antiBlock.domainProfiles[host] = profileData;
        saveConfig();
        notify('Profile saved for ' + host, 'success');
    }

    // Deletes the saved feature profile for the specified host.
    function deleteDomainProfile(host) {
        if (cfg.antiBlock.domainProfiles) {
            delete cfg.antiBlock.domainProfiles[host];
            saveConfig();
            notify('Profile deleted for ' + host, 'info');
        }
    }

    let _httpInterceptorInstalled = false;
    // Installs request-monitoring wrappers and records HTTP activity for the interface.
    function initHTTPInterceptor() {
    if (_httpInterceptorInstalled) return;
    _httpInterceptorInstalled = true;

    WRC.addRule({
        id: '__we_http_monitor',
        match: () => true,
        layers: ['fetch'],
        action: 'modify',
        modifyRequest: (req) => {
            const url = String(req.url || '');
            const method = (req.init?.method || 'GET').toUpperCase();
            if (isBlocked(url)) { notify('Blocked: ' + url.substring(0, 40), 'warning'); }
            applyModifications(url, req.init);
            const entry = { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString(), method, url, type: 'fetch', status: '…', headers: req.init?.headers || {}, body: req.init?.body || null };
            req._weEntry = entry;
            pushRequest(entry);
            return req;
        },
        modifyResponse: (res) => {
            // WRC passes one object {url, body, status, headers}
            // Match the entry by URL from the active request map
            const entry = pushRequest._map && pushRequest._map.get(res.url);
            if (entry) entry.status = res.status;
            return res;
        },
    });

    const _origXHR = window.XMLHttpRequest;
    class _MonitorXHR extends _origXHR {
        open(method, url, ...rest) {
            this.__weMethod = method.toUpperCase();
            this.__weUrl   = String(url);
            this.__weReq   = { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString(), method: this.__weMethod, url: this.__weUrl, type: 'xhr', status: '…', headers: {}, body: null };
            if (isBlocked(this.__weUrl)) { notify('Blocked: ' + this.__weUrl.substring(0, 40), 'warning'); }
            pushRequest(this.__weReq);
            return super.open(method, url, ...rest);
        }
        send(body) {
            if (this.__weReq) {
                this.__weReq.body = body || null;
                this.addEventListener('load',  () => { if (this.__weReq) this.__weReq.status = this.status; });
                this.addEventListener('error', () => { if (this.__weReq) this.__weReq.status = 'ERR'; });
            }
            return super.send(body);
        }
    }
    window.XMLHttpRequest = _MonitorXHR;
}

    // Checks whether a URL is currently blocked by the configured request rules.
    function isBlocked(url) {
        for (const pattern of state.blockedURLs) {
            if (url.includes(pattern)) return true;
        }
        return false;
    }

    // Applies any saved request modifications for the specified URL and options.
    function applyModifications(url, options) {
        const mod = state.modifiedRequests.get(url);
        if (!mod) return;
        if (mod.headers) options.headers = { ...options.headers, ...mod.headers };
        if (mod.method) options.method = mod.method;
    }

    // Adds a request record to the in-memory HTTP history.
    pushRequest._map = new Map(); // url → latest entry, for WRC modifyResponse
    function pushRequest(req) {
        if (state.interceptType === 'xhr' && req.type !== 'xhr') return;
        if (state.interceptType === 'fetch' && req.type !== 'fetch') return;
        if (!req._id) req._id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        if (req.url) {
            // Bug #7: plain set() on an existing key doesn't update insertion order,
            // so the size cap could never evict the actual oldest entry. Delete first
            // to move the key to the end, then re-insert — true LRU behaviour.
            if (pushRequest._map.has(req.url)) pushRequest._map.delete(req.url);
            pushRequest._map.set(req.url, req);
            if (pushRequest._map.size > 300) pushRequest._map.delete(pushRequest._map.keys().next().value);
        }
        state.httpRequests.push(req);
        if (state.httpRequests.length > 300) state.httpRequests.shift();
        if (state.currentTab === 'http') renderHTTPMonitor();
    }

    let fpsRAF = null;
    let fpsLastTime = performance.now();
    let fpsFrames = 0;

    // Creates the floating FPS display and starts its animation-frame loop.
    function initFPSCounter() {
        if (state.fpsElement) return;
        const el = document.createElement('div');
        el.id = 'we47-fps';
        el.innerHTML = '<span id="we47-fps-val">--</span> FPS';
        weRoot().appendChild(el);
        state.fpsElement = el;
        makeDraggable(el);
        // Calculates frames per second over the elapsed sampling interval and schedules the next update.
        function loop(now) {
            fpsFrames++;
            const elapsed = now - fpsLastTime;
            if (elapsed >= 1000) {
                const fps = Math.round((fpsFrames * 1000) / elapsed);
                const val = el.querySelector('#we47-fps-val');
                if (val) { val.textContent = fps; el.style.color = fps >= 50 ? '#0f0' : fps >= 30 ? '#ff0' : '#f00'; }
                fpsFrames = 0; fpsLastTime = now;
            }
            if (cfg.tools.fpsLimit > 0) {
                const delay = Math.max(0, (1000 / cfg.tools.fpsLimit) - (performance.now() - now));
                fpsRAF = setTimeout(() => requestAnimationFrame(loop), delay);
            } else {
                fpsRAF = requestAnimationFrame(loop);
            }
        }
        fpsRAF = requestAnimationFrame(loop);
        notify(t('notify', 'fpsOn'));
    }

    // Removes the floating FPS display.
    function removeFPSCounter() {
        if (state.fpsElement) { state.fpsElement.remove(); state.fpsElement = null; }
        if (fpsRAF) { clearTimeout(fpsRAF); cancelAnimationFrame(fpsRAF); fpsRAF = null; }
        notify(t('notify', 'fpsOff'), 'info');
    }

    let pingEl = null;

    // Measures request latency to the selected URL and updates the floating ping display.
    function startPing(url) {
        if (pingEl) stopPing();
        pingEl = document.createElement('div');
        pingEl.id = 'we47-ping';
        pingEl.innerHTML = 'PING: <span id="we47-ping-val">--</span> ms';
        weRoot().appendChild(pingEl);
        makeDraggable(pingEl);
        const targetUrl = url || location.origin;
        state.pingInterval = setInterval(async () => {
            const start = performance.now();
            const sep = targetUrl.includes('?') ? '&' : '?';
            try {
                await fetch(targetUrl + sep + '_t=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
                if (!pingEl) return; // stopPing() ran while this request was in flight
                const ms = Math.round(performance.now() - start);
                const val = pingEl.querySelector('#we47-ping-val');
                if (val) { val.textContent = ms; pingEl.style.color = ms < 100 ? '#0f0' : ms < 300 ? '#ff0' : '#f00'; }
            } catch (_) {
                if (!pingEl) return;
                const val = pingEl.querySelector('#we47-ping-val');
                if (val) val.textContent = 'ERR';
            }
        }, 2000);
        notify(t('notify', 'pingStarted'));
    }

    // Stops the ping measurement loop and removes or disables its display.
    function stopPing() {
        clearInterval(state.pingInterval);
        if (pingEl) { pingEl.remove(); pingEl = null; }
        notify(t('notify', 'pingStopped'), 'info');
    }

    // Makes a floating element draggable by the specified handle.
    function makeDraggable(el, handle) {
        handle = handle || el;
        // Bug 46/47/48 (audit): guard against re-binding the same handle, which used to
        // stack duplicate pointerdown/move/up listeners on every repeated call (e.g.
        // toggling fullscreen off and on without the handle being cloned in between).
        if (handle.__weDraggableBound) return;
        handle.__weDraggableBound = true;
        let ox = 0, oy = 0, _dragging = false;
        handle.style.cursor = 'move';
        handle.style.touchAction = 'none';
        handle.addEventListener('pointerdown', function(e) {
            if (e.target.closest('button, input, textarea, select, a')) return;
            e.preventDefault();
            ox = e.clientX; oy = e.clientY;
            _dragging = true;
            handle.setPointerCapture(e.pointerId);
        });
        handle.addEventListener('pointermove', function(e) {
            if (!_dragging || !handle.hasPointerCapture(e.pointerId)) return;
            const dx = e.clientX - ox;
            const dy = e.clientY - oy;
            ox = e.clientX; oy = e.clientY;
            el.style.left   = (el.offsetLeft + dx) + 'px';
            el.style.top    = (el.offsetTop  + dy) + 'px';
            el.style.right  = 'auto';
            el.style.bottom = 'auto';
        });
        // Bug #5: reset dragging flag and ox/oy on release/cancel to prevent a stale
        // ox/oy causing a position jump on the next drag start.
        handle.addEventListener('pointerup',     function(e) { _dragging = false; ox = 0; oy = 0; handle.releasePointerCapture(e.pointerId); });
        handle.addEventListener('pointercancel', function(e) { _dragging = false; ox = 0; oy = 0; handle.releasePointerCapture(e.pointerId); });
    }

    let darkStyleEl  = null;
    let blurStyleEl  = null;
    let drStyleEl    = null;

    // Adds the dark-theme styles to the active page interface.
    function applyDarkMode() {
        if (darkStyleEl) { darkStyleEl.remove(); darkStyleEl = null; state.darkModeActive = false; return; }
        darkStyleEl = document.createElement('style');
        darkStyleEl.id = 'we47-dark';
        const _hostIdD = _weShadowHost ? _weShadowHost.id : 'we47-host';
        darkStyleEl.textContent = `html { filter: invert(1) hue-rotate(180deg) !important; } img, video, canvas, svg, picture { filter: invert(1) hue-rotate(180deg) !important; } [id="${_hostIdD}"] { filter: invert(1) hue-rotate(180deg) !important; }`;
        document.head.appendChild(darkStyleEl);
        state.darkModeActive = true;
        notify(t('notify', 'darkMode'));
    }

    // Adds the light-theme styles to the active page interface.
    function applyLightMode() {
        if (darkStyleEl) { darkStyleEl.remove(); darkStyleEl = null; state.darkModeActive = false; }
        document.querySelector('#we47-light')?.remove();
        const el = document.createElement('style');
        el.id = 'we47-light';
        el.textContent = `html,body,* { background: #fff !important; color: #000 !important; border-color: #ccc !important; }`;
        document.head.appendChild(el);
        notify(t('notify', 'lightMode'));
    }

    // Removes common ad containers currently present in the document.
    function removeAds() {
        const selectors = [
            'iframe[src*="ads"]','iframe[src*="doubleclick"]','iframe[src*="googlesyndication"]',
            '[class*="ad-"]','[class*="ads-"]','[class*="advertisement"]','[class*="advert"]',
            '[id*="ad-"]','[id*="ads-"]','[id*="google_ads"]','[id*="advertisement"]',
            '.adsbygoogle','ins.adsbygoogle','[data-ad-slot]','[data-ad-client]',
            '.banner-ad','.display-ad','.ad-container','.ad-wrapper','.ad-unit',
        ];
        let count = 0;
        selectors.forEach(s => {
            document.querySelectorAll(s).forEach(el => { if (!el.closest('#we47-container')) { el.remove(); count++; } });
        });
        notify(`${t('notify', 'adsRemoved')} (${count})`);
    }

    // Hides or removes media elements from the page.
    function removeAllMedia() {
        let count = 0;
        document.querySelectorAll('video, audio, img, iframe').forEach(el => { if (!el.closest('#we47-container')) { el.remove(); count++; } });
        notify(`${t('notify', 'mediaRemoved')} (${count})`);
    }

    let fontScale = 1;
    // Increases the page font scale up to the configured upper limit.
    function increaseFonts() { fontScale = Math.min(fontScale + 0.1, 2.5); document.body.style.fontSize = (fontScale * 16) + 'px'; notify(t('notify', 'fontIncrease')); }
    // Decreases the page font scale down to the configured lower limit.
    function decreaseFonts() { fontScale = Math.max(fontScale - 0.1, 0.5); document.body.style.fontSize = (fontScale * 16) + 'px'; notify(t('notify', 'fontDecrease')); }

    let pageRotated = false;

// Applies a visual time-scale effect through a page style rule; it does not change the browser’s actual clock.
function setTimeScale(value) {
    document.documentElement.style.setProperty('--we-time-scale', value);
    const styleId = 'we47-timescale';
    let el = document.getElementById(styleId);
    if (!el) { el = document.createElement('style'); el.id = styleId; document.head.appendChild(el); }
    // Bug 30: --we-dur is never set by pages — use animation-play-rate via custom property
    // Multiply all durations by (1/value): value>1 = faster, value<1 = slower
    const inv = value > 0 ? (1 / value).toFixed(4) : 1;
    // Bug #8: var(--animation-duration) is not a standard CSS property — var() reads
    // custom properties only, not standard ones. The fallback 0.3s was always used,
    // so all animations got clamped to 0.3s*inv regardless of their real duration.
    // Fix: use animation-duration directly with a calc() that scales from the
    // element's own inherited value via the @property-free approach: set a custom
    // property on :root with the desired scale factor and use it in the calc.
    el.textContent = [
        `:root { --we47-ts: ${inv}; }`,
        `*, *::before, *::after {`,
        `  animation-duration:  calc(var(--we47-anim-dur,  1s)  * var(--we47-ts, 1)) !important;`,
        `  animation-delay:     calc(var(--we47-anim-delay, 0s) * var(--we47-ts, 1)) !important;`,
        `  transition-duration: calc(var(--we47-trans-dur,  0s) * var(--we47-ts, 1)) !important;`,
        `  transition-delay:    calc(var(--we47-trans-delay,0s) * var(--we47-ts, 1)) !important;`,
        `}`
    ].join('\n');
    state.timeScaleValue = value;
    notify(t('notify', 'timeScale') + ' ' + value + 'x');
}

    // Toggles the visual highlighting of links on the page.
    function toggleLinks() {
        state.linksDisabled = !state.linksDisabled;
        document.querySelectorAll('a').forEach(a => { if (!a.closest('#we47-container')) a.style.pointerEvents = state.linksDisabled ? 'none' : ''; });
        notify(state.linksDisabled ? t('notify', 'linksDisabled') : t('notify', 'linksEnabled'), state.linksDisabled ? 'warning' : 'success');
    }

// Toggles a style that exposes or highlights elements hidden by common CSS rules.
function toggleHiddenElements() {
    state.hiddenVisible = !state.hiddenVisible;
    const styleId = 'we47-hidden';
    let el = document.getElementById(styleId);
    if (state.hiddenVisible) {
        if (!el) { el = document.createElement('style'); el.id = styleId; document.head.appendChild(el); }
        el.textContent = `[style*="display: none"], [style*="display:none"], [hidden], [style*="visibility: hidden"] { display: block !important; visibility: visible !important; opacity: 0.6 !important; outline: 2px dashed #f50 !important; }`;
        notify(t('notify', 'hiddenShown'), 'info');
    } else {
        if (el) el.remove();
        notify(t('notify', 'hiddenHidden'), 'info');
    }
}

    // Removes script elements currently found in the document; scripts already executed may have irreversible effects.
    function removeAllScripts() {
        document.querySelectorAll('script').forEach(s => { if (!s.closest('#we47-container')) s.remove(); });
        notify(t('notify', 'scriptsRemoved'), 'warning');
    }

    let frozen = false;
    const _permState = {};
    // Toggles the page-freeze behavior and saves the affected state for restoration.
    function toggleFreeze() {
        frozen = !frozen;
        document.body.style.pointerEvents = frozen ? 'none' : '';
        document.body.style.userSelect = frozen ? 'none' : '';
        notify(frozen ? t('notify', 'frozen') : t('notify', 'unfrozen'), frozen ? 'warning' : 'success');
    }

    // Loads an external JavaScript file by adding a script element to the page.
    function loadScript(url) {
        if (url.trim().startsWith('http')) {
            const s = document.createElement('script'); s.src = url; document.head.appendChild(s);
        } else {
            try { (0, eval)(url); notify(t('notify', 'jsExecuted')); }
            catch(e) { notify('JS Error: ' + e.message, 'error'); }
        }
    }

    // External library shortcuts available from the tools panel.
    const LIBRARIES = {
        jQuery: 'https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js',
        Lodash: 'https://cdnjs.cloudflare.com/ajax/libs/lodash.js/4.17.21/lodash.min.js',
        Axios: 'https://cdnjs.cloudflare.com/ajax/libs/axios/1.6.8/axios.min.js',
        GSAP: 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js',
        'Three.js': 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
        Anime: 'https://cdnjs.cloudflare.com/ajax/libs/animejs/3.2.2/anime.min.js',
        Moment: 'https://cdnjs.cloudflare.com/ajax/libs/moment.js/2.30.1/moment.min.js',
    };

    // Built-in page presets that can be toggled without manually writing CSS.
    const BUILTIN_PRESETS = {
        'AdBlock+': {
            desc: 'Remove ads & block trackers',
            on: () => { if (!cfg.antiBlock) cfg.antiBlock = {}; cfg.antiBlock.adBlock = true; cfg.antiBlock.tracking = true; saveConfig(); initAdBlock(); initAntiTracking(); },
            off: () => { cfg.antiBlock.adBlock = false; cfg.antiBlock.tracking = false; saveConfig(); stopAdBlock(); stopAntiTracking(); },
        },
        'Dark Mode': {
            desc: 'Invert page colors, adjust brightness',
            on: () => { if (!state.darkModeActive) applyDarkMode(); },
            off: () => { if (state.darkModeActive) applyDarkMode(); },
        },
        'SEO Audit': {
            desc: 'Highlight meta tags, headings & broken links',
            on: () => {
                const style = document.createElement('style');
                style.id = 'we47-preset-seo';
                style.textContent = 'h1{outline:2px solid #4ade80!important;} h2{outline:2px solid #60a5fa!important;} h3{outline:1px dashed #fbbf24!important;} a[href=""],a:not([href]){outline:2px solid #f87171!important;}';
                document.head.appendChild(style);
                const metas = Array.from(document.querySelectorAll('meta[name="description"], meta[name="keywords"], title'))
                    .map(m => m.tagName === 'TITLE' ? 'title: ' + m.textContent : m.name + ': ' + (m.content || '(empty)'));
                notify('SEO Audit on — headings outlined. ' + metas.length + ' meta tag(s) found', 'info', 4000);
            },
            off: () => { document.querySelector('#we47-preset-seo')?.remove(); },
        },
    };

    // Enables or disables a built-in preset and stores the active preset list.
    function togglePreset(name) {
        const preset = BUILTIN_PRESETS[name];
        if (!preset) return;
        const activeList = load('activePresets', []);
        const idx = activeList.indexOf(name);
        if (idx === -1) {
            preset.on();
            activeList.push(name);
            notify(name + ' enabled', 'success');
        } else {
            preset.off();
            activeList.splice(idx, 1);
            notify(name + ' disabled', 'info');
        }
        save('activePresets', activeList);
        state.changes.push({ time: new Date().toISOString(), action: 'Preset ' + name + ': ' + (idx === -1 ? 'on' : 'off') });
    }

    // Creates a downloadable Blob from text content and triggers a browser download.
    function downloadText(content, filename, type = 'text/plain') {
        const blob = new Blob([content], { type });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    }

    // Exports the current document markup to an HTML file.
    function exportHTML() { downloadText(document.documentElement.outerHTML, 'page.html', 'text/html'); state.changes.push({ time: new Date().toISOString(), action: 'Export HTML' }); notify('HTML exported!'); }
    // Collects and exports the page’s CSS.
    function exportCSS() {
        let css = '';
        Array.from(document.styleSheets).forEach(sheet => { try { css += Array.from(sheet.cssRules).map(r => r.cssText).join('\n') + '\n\n'; } catch(_) {} });
        downloadText(css, 'styles.css', 'text/css'); state.changes.push({ time: new Date().toISOString(), action: 'Export CSS' }); notify('CSS exported!');
    }
    // Collects and exports available page JavaScript text.
    function exportJS() {
        let js = '';
        Array.from(document.scripts).forEach(s => { if (s.src) js += '// External: ' + s.src + '\n'; else if (s.textContent) js += s.textContent + '\n\n'; });
        downloadText(js, 'scripts.js', 'text/javascript'); state.changes.push({ time: new Date().toISOString(), action: 'Export JS' }); notify('JS exported!');
    }
    // Exports a list of image URLs discovered in the document.
    function exportImages() {
        const imgs = Array.from(document.images).map(img => img.src).filter(Boolean);
        downloadText(imgs.join('\n'), 'images.txt'); state.changes.push({ time: new Date().toISOString(), action: 'Export Images' }); notify('Images exported! (' + imgs.length + ')');
    }
    // Builds a basic standalone HTML snapshot from the current page markup, styles, and scripts.
    function exportSite() {
        let css = '', js = '';
        Array.from(document.styleSheets).forEach(sheet => { try { css += Array.from(sheet.cssRules).map(r => r.cssText).join('\n'); } catch(_) {} });
        Array.from(document.scripts).forEach(s => { if (s.textContent) js += s.textContent + '\n'; });
        const html = '<!DOCTYPE html>\n<html>\n<head>\n<style>\n' + css + '\n</style>\n</head>\n<body>\n' + document.body.innerHTML + '\n<script>\n' + js + '\n</script>\n</body>\n</html>';
        downloadText(html, 'site.html', 'text/html'); state.changes.push({ time: new Date().toISOString(), action: 'Export Site' }); notify('Site exported!');
    }
    // Exports the recorded page-edit history as JSON.
    function exportChanges() { downloadJSON(state.changes, 'webedit-changes.json'); notify('Changes exported!'); }
    // Exports the captured HTTP request history as JSON.
    function exportLogs() { downloadJSON(state.httpRequests, 'http-logs.json'); notify('Logs exported!'); }

    // Builds the export controls and connects them to the corresponding export actions.
    function renderExport(c) {
        const items = [
            { icon: '📄', label: 'HTML', desc: 'Full page HTML', fn: exportHTML },
            { icon: '🎨', label: 'CSS', desc: 'All stylesheets', fn: exportCSS },
            { icon: '⚙️', label: 'JS', desc: 'All scripts', fn: exportJS },
            { icon: '🖼️', label: 'Images', desc: 'All image URLs', fn: exportImages },
            { icon: '🌐', label: 'Full Site', desc: 'HTML + CSS + JS', fn: exportSite },
            { icon: '📝', label: 'Changes', desc: 'WebEdit changes log', fn: exportChanges },
            { icon: '📋', label: 'HTTP Logs', desc: 'All HTTP requests', fn: exportLogs },
        ];
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-section-title">📦 Export</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                    ${items.map((item, i) => `
                        <div data-export="${i}" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px 10px;border-radius:10px;cursor:pointer;text-align:center;gap:5px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);transition:all 0.18s;">
                            <div style="font-size:24px;">${item.icon}</div>
                            <div style="font-size:12px;font-weight:600;">${item.label}</div>
                            <div style="font-size:10px;opacity:0.5;">${item.desc}</div>
                        </div>`).join('')}
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📝 Changes log (${state.changes.length})</div>
                <div style="max-height:120px;overflow-y:auto;font-size:11px;opacity:0.65;">
                    ${state.changes.length === 0 ? '<div class="we47-empty">No changes yet</div>' :
                    state.changes.slice(-10).reverse().map(ch => `<div style="padding:3px 0;border-bottom:1px solid rgba(255,255,255,0.06);">${ch.time.split('T')[1].split('.')[0]} — ${ch.action}</div>`).join('')}
                </div>
            </div>`;
        items.forEach((item, i) => {
            const el = c.querySelector(`[data-export="${i}"]`);
            el.addEventListener('click', item.fn);
            el.addEventListener('mouseenter', function() { this.style.borderColor = '#2563eb'; this.style.background = 'rgba(37,99,235,0.1)'; });
            el.addEventListener('mouseleave', function() { this.style.borderColor = 'rgba(255,255,255,0.1)'; this.style.background = 'rgba(255,255,255,0.04)'; });
        });
    }

    // Removes temporary WebEdit visual effects and resets the related UI state.
    function resetPageEffects() {
        if (state.fpsElement) removeFPSCounter();
        if (state.memoryElement) removeMemoryMonitor();
        if (pingEl || state.pingInterval) stopPing();
        document.querySelector('#we47-dark')?.remove();      darkStyleEl = null;
        document.querySelector('#we47-light')?.remove();
        document.querySelector('#we47-timescale')?.remove();
        document.querySelector('#we47-hidden')?.remove();
        if (blurStyleEl)    { blurStyleEl.remove();    blurStyleEl = null; }
        if (drStyleEl)      { drStyleEl.remove();      drStyleEl = null; }
    }

    // Runs the selected page-cleanup actions and records the resulting changes.
    function cleanSite() {
        resetPageEffects();
        try {
            ['config', 'blockedURLs', 'modifiedRequests'].forEach(k => {
                try { GM_setValue(PREFIX + k, null); } catch(_) {}
            });
        } catch (_) {
            Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k));
        }
        // Bug 51 (audit): notify() must run, and finish, BEFORE the shadow host is torn
        // down — calling it after would recreate the very host this function removes.
        notify(t('notify', 'cleaned'), 'success');
        state.isOpen = false;
        // Bug #6: capture the specific host at this moment — if the user reopens the UI
        // before 3.4s, weRoot() recreates the host; weDestroyShadowRoot() would destroy
        // the new one instead. Destroy only the host that was alive when cleanSite() ran.
        const _hostToDestroy = _weShadowHost;
        setTimeout(() => {
            if (_hostToDestroy) { try { _hostToDestroy.remove(); } catch(_) {} }
            if (_weShadowHost === _hostToDestroy) { _weShadowHost = null; _weShadowRoot = null; }
        }, 3400);
    }

    let deleteHighlight = null;

    // Enables click-to-delete mode and attaches the required pointer and keyboard handlers.
    function startDeleteMode() {
        state.deleteMode = true;
        document.body.style.cursor = 'crosshair';
        document.addEventListener('mouseover', onDeleteHover, true);
        document.addEventListener('click', onDeleteClick, true);
        document.addEventListener('keydown', onDeleteEsc, true);
    }

    // Disables click-to-delete mode and removes its temporary handlers and highlights.
    function stopDeleteMode() {
        state.deleteMode = false;
        document.body.style.cursor = '';
        document.removeEventListener('mouseover', onDeleteHover, true);
        document.removeEventListener('click', onDeleteClick, true);
        document.removeEventListener('keydown', onDeleteEsc, true);
        clearDeleteHighlight();
    }

    // Checks the event path to avoid treating clicks inside the WebEdit interface as page elements.
    function isInsideWebEditUI(e) {
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (path.some(n => n && n.id === _WE_HOST_ID)) return true;
        return !!(e.target && e.target.closest && e.target.closest('#we47-container, .we47-overlay'));
    }

    // Highlights the page element currently under the pointer while delete mode is active.
    function onDeleteHover(e) {
        if (isInsideWebEditUI(e)) return;
        clearDeleteHighlight();
        deleteHighlight = e.target;
        deleteHighlight.style.outline = '2px solid #f44';
        deleteHighlight.style.outlineOffset = '1px';
    }

    // Removes the temporary delete-mode highlight.
    function clearDeleteHighlight() {
        if (deleteHighlight) { deleteHighlight.style.outline = ''; deleteHighlight.style.outlineOffset = ''; deleteHighlight = null; }
    }

    // Handles a click in delete mode, removes the selected page element, and records enough context for undo or restoration.
    function onDeleteClick(e) {
        if (isInsideWebEditUI(e)) return;
        e.preventDefault(); e.stopPropagation();
        clearDeleteHighlight();
        const el = e.target;
        if (_weAB.isHoneypot(el)) { notify('Honeypot — skipped', 'warning'); return; }
        const parentSel = el.parentNode ? genPageSelector(el.parentNode) : null;
        const nextSibHtml = el.nextSibling?.outerHTML?.substring(0, 100) || null;
        // Bug 53 (audit): a truncated outerHTML can't be safely parsed back on restore,
        // so past a size cap we keep the entry (for the list/metadata) but drop the markup
        // rather than store something that looks restorable but isn't.
        const _rawHTML = el.outerHTML;
        const _tooLarge = _rawHTML.length > 500000;
        state.recycleBin.unshift({
            outerHTML:    _tooLarge ? null : _rawHTML,
            tooLarge:     _tooLarge,
            parentSel,
            nextSibHtml,
            tag:  el.tagName.toLowerCase(),
            id:   el.id || '',
            cls:  typeof el.className === 'string' ? el.className.trim().split(' ')[0] : '',
            text: (el.textContent || '').trim().substring(0, 40),
            time: new Date().toLocaleTimeString(),
        });
        if (state.recycleBin.length > 50) state.recycleBin.pop();
        el.remove();
        notify(t('notify', 'deleted'));
    }

    // Stops delete mode when Escape is pressed.
    function onDeleteEsc(e) { if (e.key === 'Escape') stopDeleteMode(); }

    let pickerCallback = null;
    let pickerHighlight = null;

    // Starts the element picker and stores the callback to receive the selected element.
    function startPicker(callback) {
        pickerCallback = callback;
        document.body.style.cursor = 'crosshair';
        document.addEventListener('mouseover', onPickerHover, true);
        document.addEventListener('click', onPickerClick, true);
        document.addEventListener('keydown', onPickerEsc, true);
    }

    // Stops the element picker and removes its temporary event handlers.
    function stopPicker() {
        pickerCallback = null;
        document.body.style.cursor = '';
        document.removeEventListener('mouseover', onPickerHover, true);
        document.removeEventListener('click', onPickerClick, true);
        document.removeEventListener('keydown', onPickerEsc, true);
        clearPickerHighlight();
    }

    // Highlights the element currently under the pointer while the picker is active.
    function onPickerHover(e) {
        if (isInsideWebEditUI(e)) return;
        clearPickerHighlight();
        pickerHighlight = e.target;
        pickerHighlight.style.outline = '2px solid #4af';
        pickerHighlight.style.outlineOffset = '1px';
    }

    // Removes the temporary picker highlight.
    function clearPickerHighlight() {
        if (pickerHighlight) { pickerHighlight.style.outline = ''; pickerHighlight.style.outlineOffset = ''; pickerHighlight = null; }
    }

    // Selects the clicked page element and passes it to the stored picker callback.
    function onPickerClick(e) {
        if (isInsideWebEditUI(e)) return;
        e.preventDefault(); e.stopPropagation();
        const target = e.target;
        clearPickerHighlight();
        const cb = pickerCallback;
        stopPicker();
        if (cb) cb(target);
    }

    // Stops the picker when Escape is pressed.
    function onPickerEsc(e) { if (e.key === 'Escape') stopPicker(); }

    let createClickHandler = null;

    // Enables the create-element workflow and attaches its temporary placement handlers.
    function activateCreate() {
        if (!state.createConfig) { notify(t('quickedit', 'configureFirst'), 'warning'); return; }
        state.createActive = true;
        document.body.style.cursor = 'crosshair';
        createClickHandler = function(e) {
            if (isInsideWebEditUI(e)) return;
            let target = e.target;
            const VOID_TAGS = ['IMG','INPUT','BR','HR','META','LINK','SOURCE','TRACK','AREA','COL','EMBED','WBR'];
            if (VOID_TAGS.includes(target.tagName) && target.parentElement) target = target.parentElement;
            if (!target || target === document.documentElement) target = document.body;
            e.preventDefault(); e.stopPropagation();
            const el = buildCreateElement(state.createConfig);
            target.appendChild(el);
            notify('Element created in <' + target.tagName.toLowerCase() + '>', 'success', 1800);
            state.changes.push({ time: new Date().toISOString(), action: 'Create: <' + state.createConfig.tag + '>' });
        };
        setTimeout(() => document.addEventListener('click', createClickHandler, true), 0);
        notify(t('notify', 'createActive'));
    }

    // Disables the create-element workflow and removes its temporary handlers.
    function deactivateCreate() {
        state.createActive = false;
        document.body.style.cursor = '';
        if (createClickHandler) { document.removeEventListener('click', createClickHandler, true); createClickHandler = null; }
        notify(t('notify', 'createDeactivated'), 'info');
    }

    // Creates a DOM element from the currently selected tag, attributes, and content settings.
    function buildCreateElement(config) {
        const el = document.createElement(config.tag);
        if (config.text) el.textContent = config.text;
        if (config.css) el.style.cssText = config.css;
        if (config.attrs) Object.entries(config.attrs).forEach(([k, v]) => el.setAttribute(k, v));
        return el;
    }

    // Builds the WebEdit panel, header, tabs, and event handlers inside the shadow root.
    function createUI() {
        const root = weRoot();
        if (root.querySelector('#we47-container')) return;
        const container = document.createElement('div');
        container.id = 'we47-container';
        container.className = 'we47 we47--' + (cfg.theme || 'dark');
        container.innerHTML = `
            <div class="we47-panel" id="we47-panel">
                <div class="we47-header" id="we47-header">
                    <div class="we47-header-left">
                        <span class="we47-logo">⚡</span>
                        <span class="we47-title">WebEdit <span class="we47-version">${VERSION}</span></span>
                    </div>
                    <div class="we47-header-right">
                        <button class="we47-btn-icon" id="we47-minimize" title="Minimize">—</button>
                        <button class="we47-btn-icon" id="we47-close" title="Close">×</button>
                    </div>
                </div>
                <div class="we47-tabs" id="we47-tabs">
                    <button class="we47-tab active" data-tab="quickedit">🧩 <span>DOM Editor</span></button>
                    <button class="we47-tab" data-tab="http">🌐 <span>${t('tabs','http')}</span></button>
                    <button class="we47-tab" data-tab="visual">🎨 <span>${t('tabs','visual')}</span></button>
                    <button class="we47-tab" data-tab="tools">🛠️ <span>${t('tabs','tools')}</span></button>
                    <button class="we47-tab" data-tab="backend">⚙️ <span>Backend</span></button>
                    <button class="we47-tab" data-tab="explorer">🗂️ <span>Explorer</span></button>
                    <button class="we47-tab we47-tab--danger" data-tab="danger">☠️ <span>${t('tabs','danger')}</span></button>
                    <button class="we47-tab" data-tab="settings">⚙️ <span>${t('tabs','settings')}</span></button>
                    <button class="we47-tab" data-tab="antiblock">🛡️ <span>Anti-Block</span></button>
                </div>
                <div class="we47-content" id="we47-content"></div>
            </div>
        `;
        root.appendChild(container);
        injectStyles();

        if (cfg.draggable) makeDraggable(container, container.querySelector('#we47-header'));

        root.querySelector('#we47-close').addEventListener('click', toggleUI);
        root.querySelector('#we47-minimize').addEventListener('click', () => {
            const content = root.querySelector('#we47-content');
            const tabs = root.querySelector('#we47-tabs');
            const minimized = content.style.display === 'none';
            content.style.display = minimized ? '' : 'none';
            tabs.style.display = minimized ? '' : 'none';
        });

        const tabsEl = root.querySelector('#we47-tabs');
        if (tabsEl) {
            tabsEl.addEventListener('wheel', function(e) { e.preventDefault(); tabsEl.scrollLeft += e.deltaY; }, { passive: false });
        }

        root.querySelectorAll('.we47-tab').forEach(btn => {
            btn.addEventListener('click', function() {
                switchTab(this.dataset.tab);
            });
        });

        container.style.display = 'none';
        switchTab('quickedit');
    }

    // Shows or hides the main WebEdit panel.
    function toggleUI() {
        if (!state.consoleUnlocked) {
            notify('Type WebEdit in console first!', 'warning');
            return;
        }
        state.isOpen = !state.isOpen;
        const container = weRoot().querySelector('#we47-container');
        if (container) container.style.display = state.isOpen ? 'block' : 'none';
    }

    // Activates the selected tab and renders the corresponding panel content.
    function switchTab(tabName) {
        state.currentTab = tabName;
        const root = weRoot();
        root.querySelectorAll('.we47-tab').forEach(b => {
            b.classList.toggle('active', b.dataset.tab === tabName);
        });
        const content = root.querySelector('#we47-content');
        if (!content) return;
        content.innerHTML = '';
        switch (tabName) {
            case 'quickedit': renderQuickEdit(content); break;
            case 'http': renderHTTP(content); break;
            case 'visual': renderVisual(content); break;
            case 'tools': renderTools(content); break;
            case 'danger': renderDanger(content); break;
            case 'backend': renderBackend(content); break;
            case 'explorer': renderExplorer(content); break;
            case 'settings':  renderSettings(content);   break;
            case 'antiblock': renderAntiBlock(content);  break;
        }
    }

    // Renders controls for quick edits to the selected page element.
    function renderQuickEdit(c) {
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-section-title">🗑️ Delete</div>
                <div class="we47-btn-group">
                    <button class="we47-btn ${state.deleteMode ? 'we47-btn--active' : ''}" id="qe-delete">${state.deleteMode ? '⏹ ' + t('quickedit','deleteMode') : t('quickedit','deleteMode')}</button>
                    <button class="we47-btn we47-btn--secondary" id="qe-adv-delete">${t('quickedit','advancedDelete')}</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">✏️ Edit</div>
                <div class="we47-btn-group">
                    <button class="we47-btn" id="qe-text">${t('quickedit','textEdit')}</button>
                    <button class="we47-btn" id="qe-element">${t('quickedit','elementEditor')}</button>
                    <button class="we47-btn" id="qe-html">${t('quickedit','editHTML')}</button>
                    <button class="we47-btn" id="qe-css">${t('quickedit','editCSS')}</button>
                    <button class="we47-btn" id="qe-js">${t('quickedit','editJS')}</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">➕ Create</div>
                <div class="we47-btn-group">
                    <button class="we47-btn" id="qe-create">${t('quickedit','create')}</button>
                </div>
                ${state.createConfig ? `
                    <div class="we47-create-status">
                        Configured: <b>${state.createConfig.tag}</b>
                        <button class="we47-btn we47-btn--small ${state.createActive ? 'we47-btn--active' : ''}" id="qe-create-toggle">
                            ${state.createActive ? t('quickedit','stopMode') : 'Activate'}
                        </button>
                    </div>
                ` : ''}
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🔧 DOM Tools</div>
                <div class="we47-btn-group">
                    <button class="we47-btn" id="qe-pick-selector">🎯 Copy Selector</button>
                    <button class="we47-btn" id="qe-batch-hide">👁 Batch Hide</button>
                    <button class="we47-btn" id="qe-batch-show">👁 Batch Show</button>
                </div>
                <div style="margin-top:8px;">
                    <div class="we47-form-row" style="gap:6px;align-items:center;">
                        <input class="we47-input" id="qe-selector-input" placeholder="CSS selector e.g. .ad, #banner" style="flex:1;">
                        <button class="we47-btn we47-btn--small we47-btn--danger" id="qe-sel-delete">Delete</button>
                        <button class="we47-btn we47-btn--small" id="qe-sel-hide">Hide</button>
                    </div>
                </div>
            </div>
        `;

        c.querySelector('#qe-delete').addEventListener('click', () => {
            if (state.deleteMode) { stopDeleteMode(); } else { startDeleteMode(); notify(t('quickedit','deleteModeHint'), 'info', 4000); }
            renderQuickEdit(c);
        });
        c.querySelector('#qe-adv-delete').addEventListener('click', () => openAdvancedDelete());
        c.querySelector('#qe-element').addEventListener('click', () => { startPicker(el => openElementEditor(el)); notify(t('quickedit','selectElement'), 'info', 3000); });
        c.querySelector('#qe-html').addEventListener('click', () => { startPicker(el => openCodeEditor('html', el)); notify(t('quickedit','selectElement'), 'info', 3000); });
        c.querySelector('#qe-css').addEventListener('click', () => { startPicker(el => openCodeEditor('css', el)); notify(t('quickedit','selectElement'), 'info', 3000); });
        c.querySelector('#qe-js').addEventListener('click', () => { startPicker(el => openCodeEditor('js', el)); notify(t('quickedit','selectElement'), 'info', 3000); });
        c.querySelector('#qe-create').addEventListener('click', () => openCreateConfig());
        c.querySelector('#qe-create-toggle')?.addEventListener('click', () => {
            if (state.createActive) deactivateCreate(); else activateCreate();
            renderQuickEdit(c);
        });

        c.querySelector('#qe-pick-selector')?.addEventListener('click', () => {
            startPicker(el => {
                const sel = genPageSelector(el);
                navigator.clipboard.writeText(sel).then(() => notify('Selector copied: ' + sel, 'success', 3000));
            });
            notify(t('quickedit','selectElement'), 'info', 3000);
        });

        c.querySelector('#qe-batch-hide')?.addEventListener('click', () => {
            startPicker(el => {
                // Bug #31: direct style mutation bypassed undo/redo — wrap in weExecute
                weExecute(WECommands.setStyle(el, 'display', 'none'));
                notify('Element hidden', 'success', 2000);
            });
            notify('Click element to hide', 'info', 3000);
        });

        c.querySelector('#qe-batch-show')?.addEventListener('click', () => {
            let count = 0;
            document.querySelectorAll('[style*="display: none"], [style*="display:none"]').forEach(el => {
                if (!el.closest('#we47-container')) { el.style.display = ''; count++; }
            });
            notify(count + ' elements shown', 'success', 2500);
        });

        c.querySelector('#qe-sel-delete')?.addEventListener('click', () => {
            const sel = c.querySelector('#qe-selector-input')?.value?.trim();
            if (!sel) return;
            try {
                const els = Array.from(document.querySelectorAll(sel)).filter(el => !el.closest('#we47-container'));
                // Bug #31: direct .remove() bypassed undo — wrap in weExecute
                els.forEach(el => weExecute(WECommands.removeElement(el)));
                notify(els.length + ' elements deleted', 'success', 2500);
            } catch(e) { notify('Invalid selector', 'error'); }
        });
        c.querySelector('#qe-sel-hide')?.addEventListener('click', () => {
            const sel = c.querySelector('#qe-selector-input')?.value?.trim();
            if (!sel) return;
            try {
                const els = Array.from(document.querySelectorAll(sel)).filter(el => !el.closest('#we47-container'));
                // Bug #31: direct style mutation bypassed undo — wrap in weExecute
                els.forEach(el => weExecute(WECommands.setStyle(el, 'display', 'none')));
                notify(els.length + ' elements hidden', 'success', 2500);
            } catch(e) { notify('Invalid selector', 'error'); }
        });
    }

    // Builds a CSS selector intended to identify the supplied page node.
    function genPageSelector(node) {
        if (!node || node.nodeType !== 1) return '';
        if (node.id) return '#' + CSS.escape(node.id);
        const parts = [];
        let cur = node;
        while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
            let sel = cur.tagName.toLowerCase();
            if (cur.id) { parts.unshift('#' + CSS.escape(cur.id)); break; }
            const siblings = Array.from(cur.parentNode?.children || []).filter(s => s.tagName === cur.tagName);
            if (siblings.length > 1) sel += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
            parts.unshift(sel);
            cur = cur.parentNode;
        }
        return parts.join(' > ');
    }

    // Opens the advanced element-removal dialog with filtering, preview, and per-element delete controls.
    function openAdvancedDelete() {
        const overlay = createOverlay('we47-adv-delete-overlay', true);
        const elements = Array.from(document.querySelectorAll('body *')).filter(el =>
            !el.closest('#we47-container') && !['SCRIPT','STYLE','LINK','META'].includes(el.tagName)
        );
        let selected = new Set();
        let filterText = '';
        let _cachedFilter = null;
        let _cachedFiltered = elements;

        // Rebuilds the current list or view from its latest state.
        function render() {
            const filterHadFocus = overlay.querySelector('#adv-filter')?.matches(':focus');
            const caret = filterHadFocus ? overlay.querySelector('#adv-filter').selectionStart : null;

            // Bug #10: filtering all elements on every keypress is O(n) per keystroke.
            // Cache the result and only recompute when filterText actually changes.
            if (_cachedFilter !== filterText) {
                _cachedFilter = filterText;
                _cachedFiltered = elements.filter(el => {
                    const tag = el.tagName.toLowerCase();
                    const cls = el.className && typeof el.className === 'string' ? el.className : '';
                    if (!filterText) return true;
                    const q = filterText.toLowerCase();
                    return tag.includes(q) || cls.includes(q) || (el.id && el.id.toLowerCase().includes(q));
                });
            }
            const filtered = _cachedFiltered;


            overlay.querySelector('.we47-overlay-body').innerHTML = `
                <div style="display:grid;grid-template-columns:1fr 340px;gap:12px;">
                    <div>
                        <div class="we47-adv-toolbar">
                            <input class="we47-input" id="adv-filter" placeholder="${t('quickedit','filterPlaceholder')}" value="${filterText}">
                            <button class="we47-btn we47-btn--small" id="adv-select-all">${t('quickedit','selectAll')}</button>
                            <button class="we47-btn we47-btn--small" id="adv-deselect">${t('quickedit','deselectAll')}</button>
                            <button class="we47-btn we47-btn--danger we47-btn--small" id="adv-delete-selected">${t('quickedit','deleteSelected')} (${selected.size})</button>
                            <button class="we47-btn we47-btn--danger we47-btn--small" id="adv-delete-all">${t('quickedit','deleteAll')}</button>
                        </div>
                        <div class="we47-adv-list">
                            ${filtered.length === 0 ? `<div class="we47-empty">${t('quickedit','noElements')}</div>` :
                            filtered.map((el, i) => `
                                <label class="we47-adv-item ${selected.has(el) ? 'selected' : ''}" data-preview-i="${i}">
                                    <input type="checkbox" data-i="${i}" ${selected.has(el) ? 'checked' : ''}>
                                    <span class="we47-adv-tag">${el.tagName.toLowerCase()}</span>
                                    ${el.id ? `<span class="we47-adv-id">#${escapeHtml(el.id)}</span>` : ''}
                                    ${el.className && typeof el.className === 'string' && el.className.trim() ? `<span class="we47-adv-cls">.${escapeHtml(el.className.trim().split(' ')[0])}</span>` : ''}
                                    <span class="we47-adv-text">${(el.textContent || '').trim().substring(0, 40)}</span>
                                </label>
                            `).join('')}
                        </div>
                    </div>
                    <div>
                        <div class="we47-section-title" style="margin-bottom:8px;">👁 Live Preview</div>
                        <div id="adv-preview-box" style="border-radius:10px;border:1px solid rgba(255,255,255,0.1);background:#fff;min-height:160px;overflow:auto;padding:8px;display:flex;align-items:center;justify-content:center;">
                            <span style="color:#999;font-size:12px;">Hover element to preview</span>
                        </div>
                        <div id="adv-preview-info" style="margin-top:8px;font-size:11px;opacity:0.55;font-family:monospace;"></div>
                    </div>
                </div>
            `;
            const filterInput = overlay.querySelector('#adv-filter');
            if (filterHadFocus) {
                filterInput.focus();
                if (caret !== null) filterInput.setSelectionRange(caret, caret);
            }
            filterInput.addEventListener('input', function() { filterText = this.value; render(); });
            overlay.querySelector('#adv-select-all').addEventListener('click', () => { filtered.forEach(el => selected.add(el)); render(); });
            overlay.querySelector('#adv-deselect').addEventListener('click', () => { selected.clear(); render(); });
            overlay.querySelector('#adv-delete-selected').addEventListener('click', () => {
                selected.forEach(el => { try { el.remove(); } catch (_) {} });
                notify(`${t('notify','deleted')} (${selected.size})`); overlay.remove();
            });
            overlay.querySelector('#adv-delete-all').addEventListener('click', () => {
                filtered.forEach(el => { try { el.remove(); } catch (_) {} });
                notify(`${t('notify','deleted')} (${filtered.length})`); overlay.remove();
            });
            overlay.querySelectorAll('input[type=checkbox]').forEach(cb => {
                cb.addEventListener('change', function() {
                    const el = filtered[parseInt(this.dataset.i)];
                    if (this.checked) selected.add(el); else selected.delete(el);
                    render();
                });
            });

            overlay.querySelectorAll('[data-preview-i]').forEach(item => {
                item.addEventListener('mouseenter', function() {
                    const el = filtered[parseInt(this.dataset.previewI)];
                    if (!el) return;
                    const box = overlay.querySelector('#adv-preview-box');
                    const info = overlay.querySelector('#adv-preview-info');
                    if (box) {
                        try {
                            const clone = el.cloneNode(true);
                            clone.style.maxWidth = '100%';
                            clone.style.maxHeight = '200px';
                            clone.style.overflow = 'hidden';
                            box.innerHTML = '';
                            box.appendChild(clone);
                        } catch(_) {
                            box.innerHTML = '<span style="color:#999;font-size:12px;">Cannot preview</span>';
                        }
                    }
                    if (info) {
                        const r = el.getBoundingClientRect();
                        info.textContent = `${el.tagName.toLowerCase()} · ${Math.round(r.width)}×${Math.round(r.height)}px`;
                    }
                    el._we_origOutline = el.style.outline;
                    el.style.outline = '2px solid #f59e0b';
                });
                item.addEventListener('mouseleave', function() {
                    const el = filtered[parseInt(this.dataset.previewI)];
                    if (el) el.style.outline = el._we_origOutline || '';
                });
            });
        }
        render();
        weRoot().appendChild(overlay);
    }

    // Opens the detailed editor for the selected element, including styles, attributes, text, and transforms.
    function openElementEditor(el) {
        if (!el) return;
        const tag = el.tagName.toLowerCase();
        const computed = window.getComputedStyle(el);
        const isImg = tag === 'img';
        const isInput = ['input','textarea','select'].includes(tag);
        const isButton = tag === 'button';

        const pxVal = (v) => parseFloat(v) || 0;
        const hex = (c) => rgbToHex(c) || '#ffffff';

        // Builds a compact DOM path from the selected element to its ancestors.
        function buildBreadcrumb(node) {
            const parts = [];
            let cur = node;
            while (cur && cur !== document) {
                if (cur.nodeType === 1) {
                    let label = cur.tagName.toLowerCase();
                    if (cur.id) label += '#' + cur.id;
                    else if (cur.className && typeof cur.className === 'string') {
                        const cls = cur.className.trim().split(/\s+/).slice(0,2).join('.');
                        if (cls) label += '.' + cls;
                    }
                    parts.unshift({ label, node: cur });
                }
                cur = cur.parentNode;
            }
            parts.unshift({ label: 'document', node: document });
            return parts;
        }

        const genSelector = genPageSelector;

        const overlay = createOverlay('we47-element-editor-overlay', true);
        const body = overlay.querySelector('.we47-overlay-body');

        const crumbs = buildBreadcrumb(el);
        const crumbHtml = crumbs.map((c, i) =>
            `<span class="we47-crumb${i === crumbs.length-1 ? ' we47-crumb--active' : ''}" data-crumb="${i}" style="cursor:pointer;padding:2px 6px;border-radius:4px;font-size:11px;font-family:monospace;${i===crumbs.length-1?'background:rgba(99,102,241,0.25);color:#a5b4fc;':'opacity:0.6;'}hover:opacity:1;">${c.label}${i<crumbs.length-1?'<span style="opacity:0.4;margin:0 2px;">›</span>':' <span style="opacity:0.5;font-size:10px;">(this)</span>'}</span>`
        ).join('');

        const bm = {
            mt: pxVal(computed.marginTop),   mr: pxVal(computed.marginRight),
            mb: pxVal(computed.marginBottom), ml: pxVal(computed.marginLeft),
            pt: pxVal(computed.paddingTop),   pr: pxVal(computed.paddingRight),
            pb: pxVal(computed.paddingBottom), pl: pxVal(computed.paddingLeft),
            bt: pxVal(computed.borderTopWidth), br: pxVal(computed.borderRightWidth),
            bb: pxVal(computed.borderBottomWidth), bl: pxVal(computed.borderLeftWidth),
        };

        const attrs = Array.from(el.attributes).map(a => ({ name: a.name, value: a.value }));

        const computedAll = [];
        for (let i = 0; i < computed.length; i++) {
            const prop = computed[i];
            computedAll.push({ prop, val: computed.getPropertyValue(prop) });
        }

        const gFonts = ['Inter','Roboto','Open Sans','Lato','Montserrat','Poppins','Raleway','Nunito','Source Sans Pro','Oswald','Merriweather','Playfair Display','Ubuntu','Noto Sans','Fira Sans','Josefin Sans','Quicksand','Mulish','Barlow','Exo 2'];

        body.innerHTML = `
        <style>
            .ee-tabs { display:flex; gap:4px; margin-bottom:14px; flex-wrap:wrap; }
            .ee-tab { padding:5px 12px; border-radius:6px; border:1px solid rgba(255,255,255,0.1); background:rgba(255,255,255,0.04); font-size:11px; cursor:pointer; transition:all .15s; }
            .ee-tab.active { background:rgba(99,102,241,0.3); border-color:rgba(99,102,241,0.6); color:#a5b4fc; }
            .ee-panel { display:none; } .ee-panel.active { display:block; }
            .ee-crumbs { display:flex; align-items:center; flex-wrap:wrap; gap:2px; padding:8px 10px; background:rgba(0,0,0,0.2); border-radius:8px; margin-bottom:12px; }
            .ee-boxmodel { display:grid; grid-template-rows:auto auto auto; gap:0; background:rgba(0,0,0,0.15); border-radius:10px; overflow:hidden; padding:12px; }
            .ee-bm-row { display:flex; align-items:center; justify-content:center; gap:4px; }
            .ee-bm-label { font-size:9px; opacity:0.5; text-transform:uppercase; letter-spacing:.5px; }
            .ee-bm-input { width:52px; text-align:center; padding:3px 4px; border:1px solid rgba(255,255,255,0.12); border-radius:5px; background:rgba(255,255,255,0.06); font-size:12px; font-family:monospace; color:inherit; }
            .ee-bm-center { display:flex; align-items:center; justify-content:space-between; gap:6px; margin:4px 0; }
            .ee-bm-content { flex:1; min-height:48px; background:rgba(99,102,241,0.12); border:1px solid rgba(99,102,241,0.3); border-radius:6px; display:flex; align-items:center; justify-content:center; font-size:10px; opacity:0.6; padding:4px; }
            .ee-bm-border-wrap { border:2px dashed rgba(234,179,8,0.4); border-radius:6px; padding:6px; }
            .ee-bm-padding-wrap { border:2px solid rgba(34,197,94,0.35); border-radius:4px; padding:4px; }
            .ee-attr-row { display:flex; align-items:center; gap:6px; padding:4px 0; border-bottom:1px solid rgba(255,255,255,0.05); }
            .ee-attr-name { width:110px; font-size:11px; font-family:monospace; opacity:0.7; flex-shrink:0; }
            .ee-computed-row { display:flex; gap:8px; padding:3px 0; border-bottom:1px solid rgba(255,255,255,0.04); font-size:11px; font-family:monospace; }
            .ee-computed-prop { width:200px; opacity:0.6; flex-shrink:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
            .ee-computed-val { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
            .ee-range-row { display:flex; align-items:center; gap:8px; margin:4px 0; }
            .ee-range-row label { width:90px; font-size:11px; flex-shrink:0; }
            .ee-range { flex:1; accent-color:#6366f1; }
            .ee-range-val { width:52px; font-family:monospace; font-size:11px; text-align:right; }
            .ee-shadow-preview { width:100%; height:36px; border-radius:8px; background:rgba(255,255,255,0.08); margin-bottom:8px; transition:box-shadow .2s; }
            .ee-section-label { font-size:10px; text-transform:uppercase; letter-spacing:.8px; opacity:0.4; margin:12px 0 6px; }
        </style>

        <div class="ee-crumbs">${crumbHtml}</div>

        <div class="ee-tabs">
            <button class="ee-tab active" data-ee-tab="styles">🎨 Styles</button>
            <button class="ee-tab" data-ee-tab="box">📦 Box Model</button>
            <button class="ee-tab" data-ee-tab="typography">🔤 Typography</button>
            <button class="ee-tab" data-ee-tab="attrs">🏷️ Attributes</button>
            <button class="ee-tab" data-ee-tab="computed">🔍 Computed</button>
            <button class="ee-tab" data-ee-tab="move">↕️ Move</button>
        </div>

        <!-- STYLES TAB -->
        <div class="ee-panel active" id="ee-panel-styles">
            <div class="we47-form-row">
                <div class="we47-form-group"><label>Width</label><input class="we47-input" id="ee-width" value="${escapeHtml(computed.width || '')}"></div>
                <div class="we47-form-group"><label>Height</label><input class="we47-input" id="ee-height" value="${escapeHtml(computed.height || '')}"></div>
            </div>
            <div class="we47-form-row">
                <div class="we47-form-group">
                    <label>Background</label>
                    <div style="display:flex;gap:6px;align-items:center;">
                        <input type="color" class="we47-color" id="ee-bg" value="${hex(computed.backgroundColor)}">
                        <input class="we47-input" id="ee-bg-text" value="${escapeHtml(computed.backgroundColor || '')}">
                    </div>
                </div>
                <div class="we47-form-group">
                    <label>Color</label>
                    <div style="display:flex;gap:6px;align-items:center;">
                        <input type="color" class="we47-color" id="ee-color" value="${hex(computed.color)}">
                        <input class="we47-input" id="ee-color-text" value="${escapeHtml(computed.color || '')}">
                    </div>
                </div>
            </div>
            <div class="we47-form-row">
                <div class="we47-form-group">
                    <label>Display</label>
                    <select class="we47-select" id="ee-display">
                        ${['block','inline','inline-block','flex','inline-flex','grid','inline-grid','none'].map(d=>`<option${computed.display===d?' selected':''}>${d}</option>`).join('')}
                    </select>
                </div>
                <div class="we47-form-group">
                    <label>Position</label>
                    <select class="we47-select" id="ee-position">
                        ${['static','relative','absolute','fixed','sticky'].map(p=>`<option${computed.position===p?' selected':''}>${p}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="we47-form-row">
                <div class="we47-form-group"><label>Border Radius</label><input class="we47-input" id="ee-radius" value="${escapeHtml(computed.borderRadius || '0px')}"></div>
                <div class="we47-form-group"><label>Opacity</label><input class="we47-input" type="number" min="0" max="1" step="0.05" id="ee-opacity" value="${escapeHtml(computed.opacity || '1')}"></div>
            </div>

            <div class="ee-section-label">Box Shadow</div>
            <div class="ee-shadow-preview" id="ee-shadow-preview" style="box-shadow:${escapeHtml(computed.boxShadow==='none'?'':computed.boxShadow)};"></div>
            <div class="we47-form-row">
                <div class="we47-form-group"><label>X</label><input class="we47-input" id="ee-sh-x" value="0" type="number"></div>
                <div class="we47-form-group"><label>Y</label><input class="we47-input" id="ee-sh-y" value="4" type="number"></div>
                <div class="we47-form-group"><label>Blur</label><input class="we47-input" id="ee-sh-blur" value="12" type="number"></div>
                <div class="we47-form-group"><label>Spread</label><input class="we47-input" id="ee-sh-spread" value="0" type="number"></div>
            </div>
            <div class="we47-form-row">
                <div class="we47-form-group">
                    <label>Shadow Color</label>
                    <div style="display:flex;gap:6px;align-items:center;">
                        <input type="color" class="we47-color" id="ee-sh-color" value="#000000">
                        <label style="font-size:11px;display:flex;align-items:center;gap:4px;"><input type="checkbox" id="ee-sh-inset"> Inset</label>
                    </div>
                </div>
            </div>
            <div class="we47-form-group"><input class="we47-input" id="ee-sh-raw" placeholder="e.g. 0 4px 12px rgba(0,0,0,0.3)" value="${escapeHtml(computed.boxShadow === 'none' ? '' : computed.boxShadow)}"></div>

            <div class="ee-section-label">Border</div>
            <div class="we47-form-row">
                <div class="we47-form-group"><label>Width</label><input class="we47-input" id="ee-bd-width" value="${escapeHtml(computed.borderWidth || '0px')}"></div>
                <div class="we47-form-group">
                    <label>Style</label>
                    <select class="we47-select" id="ee-bd-style">
                        ${['none','solid','dashed','dotted','double','groove','ridge'].map(s=>`<option${computed.borderStyle===s?' selected':''}>${s}</option>`).join('')}
                    </select>
                </div>
                <div class="we47-form-group">
                    <label>Color</label>
                    <input type="color" class="we47-color" id="ee-bd-color" value="${hex(computed.borderColor)}">
                </div>
            </div>

            <div class="ee-section-label">Transform</div>
            <div class="ee-range-row"><label>Rotate</label><input type="range" class="ee-range" id="ee-rotate" min="-180" max="180" value="0"><span class="ee-range-val" id="ee-rotate-val">0°</span></div>
            <div class="ee-range-row"><label>Scale</label><input type="range" class="ee-range" id="ee-scale" min="0.1" max="3" step="0.05" value="1"><span class="ee-range-val" id="ee-scale-val">1×</span></div>
            <div class="ee-range-row"><label>Translate X</label><input type="range" class="ee-range" id="ee-tx" min="-200" max="200" value="0"><span class="ee-range-val" id="ee-tx-val">0px</span></div>
            <div class="ee-range-row"><label>Translate Y</label><input type="range" class="ee-range" id="ee-ty" min="-200" max="200" value="0"><span class="ee-range-val" id="ee-ty-val">0px</span></div>

            <div class="ee-section-label">Transition</div>
            <div class="we47-form-row">
                <div class="we47-form-group"><label>Property</label><input class="we47-input" id="ee-tr-prop" value="all" placeholder="all"></div>
                <div class="we47-form-group"><label>Duration</label><input class="we47-input" id="ee-tr-dur" value="0.3s" placeholder="0.3s"></div>
                <div class="we47-form-group">
                    <label>Easing</label>
                    <select class="we47-select" id="ee-tr-ease">
                        ${['ease','ease-in','ease-out','ease-in-out','linear','cubic-bezier(0.4,0,0.2,1)'].map(e=>`<option>${e}</option>`).join('')}
                    </select>
                </div>
            </div>

${isImg ? `
<div class="ee-section-label">Image</div>
<div class="we47-form-group"><label>URL</label><input class="we47-input" id="ee-src" value="${escapeHtml(el.src || '')}"></div>
<div class="we47-form-group"><label>Alt</label><input class="we47-input" id="ee-alt" value="${escapeHtml(el.alt || '')}"></div>
<div class="we47-form-group"><label>Object Fit</label>
    <select class="we47-select" id="ee-objfit">${['fill','contain','cover','none','scale-down'].map(v=>`<option${computed.objectFit===v?' selected':''}>${v}</option>`).join('')}</select>
</div>` : ''}
${isInput ? `
<div class="ee-section-label">Input</div>
<div class="we47-form-group"><label>Placeholder</label><input class="we47-input" id="ee-placeholder" value="${escapeHtml(el.placeholder || '')}"></div>
<div class="we47-form-group"><label>Value</label><input class="we47-input" id="ee-value" value="${escapeHtml(el.value || '')}"></div>` : ''}
${isButton ? `
<div class="ee-section-label">Button</div>
<div class="we47-form-group"><label>Text</label><input class="we47-input" id="ee-btntext" value="${escapeHtml(el.textContent?.trim() || '')}"></div>` : ''}

            <div class="ee-section-label">Custom CSS</div>
            <textarea class="we47-textarea" id="ee-customcss" rows="3" placeholder="color: red; margin: 10px;">${el.getAttribute('style') || ''}</textarea>

            <div class="we47-overlay-actions" style="margin-top:14px;">
                <button class="we47-btn we47-btn--primary" id="ee-apply">✓ Apply</button>
                <button class="we47-btn" id="ee-clone">Clone</button>
                <button class="we47-btn" id="ee-hide">Hide</button>
                <button class="we47-btn" id="ee-copy-html">Copy HTML</button>
                <button class="we47-btn" id="ee-copy-sel">Copy Selector</button>
                <button class="we47-btn we47-btn--danger" id="ee-delete">Delete</button>
                <button class="we47-btn" id="ee-close">Close</button>
            </div>
        </div>

        <!-- BOX MODEL TAB -->
        <div class="ee-panel" id="ee-panel-box">
            <div style="font-size:11px;opacity:0.5;margin-bottom:10px;">Click any value to edit. Changes apply live.</div>
            <div class="ee-boxmodel">
                <div class="ee-bm-label" style="text-align:center;margin-bottom:4px;">margin</div>
                <div class="ee-bm-row"><input class="ee-bm-input" data-bm="mt" value="${bm.mt}"></div>
                <div class="ee-bm-center">
                    <input class="ee-bm-input" data-bm="ml" value="${bm.ml}">
                    <div class="ee-bm-border-wrap">
                        <div class="ee-bm-label" style="text-align:center;margin-bottom:2px;">border</div>
                        <div class="ee-bm-row"><input class="ee-bm-input" data-bm="bt" value="${bm.bt}"></div>
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                            <input class="ee-bm-input" data-bm="bl" value="${bm.bl}">
                            <div class="ee-bm-padding-wrap">
                                <div class="ee-bm-label" style="text-align:center;margin-bottom:2px;">padding</div>
                                <div class="ee-bm-row"><input class="ee-bm-input" data-bm="pt" value="${bm.pt}"></div>
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                                    <input class="ee-bm-input" data-bm="pl" value="${bm.pl}">
                                    <div class="ee-bm-content">${tag}<br>${el.offsetWidth}×${el.offsetHeight}</div>
                                    <input class="ee-bm-input" data-bm="pr" value="${bm.pr}">
                                </div>
                                <div class="ee-bm-row"><input class="ee-bm-input" data-bm="pb" value="${bm.pb}"></div>
                            </div>
                            <input class="ee-bm-input" data-bm="br" value="${bm.br}">
                        </div>
                        <div class="ee-bm-row"><input class="ee-bm-input" data-bm="bb" value="${bm.bb}"></div>
                    </div>
                    <input class="ee-bm-input" data-bm="mr" value="${bm.mr}">
                </div>
                <div class="ee-bm-row"><input class="ee-bm-input" data-bm="mb" value="${bm.mb}"></div>
                <div class="ee-bm-label" style="text-align:center;margin-top:4px;">margin</div>
            </div>
            <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
                <button class="we47-btn we47-btn--small we47-btn--primary" id="ee-bm-apply">Apply Box Model</button>
                <button class="we47-btn we47-btn--small" id="ee-bm-reset">Reset</button>
            </div>
        </div>

        <!-- TYPOGRAPHY TAB -->
        <div class="ee-panel" id="ee-panel-typography">
            <div class="ee-section-label">Font Family</div>
            <div style="display:flex;gap:6px;margin-bottom:8px;">
                <select class="we47-select" id="ee-font-select" style="flex:1;">
                    <option value="">-- Google Font --</option>
                    ${gFonts.map(f=>`<option value="${f}">${f}</option>`).join('')}
                </select>
                <button class="we47-btn we47-btn--small we47-btn--primary" id="ee-font-load">Load</button>
            </div>
            <div class="we47-form-group"><label>Font Family (manual)</label><input class="we47-input" id="ee-fontfamily" value="${escapeHtml(computed.fontFamily || '')}"></div>
            <div id="ee-font-preview" style="padding:10px;background:rgba(0,0,0,0.2);border-radius:8px;margin-bottom:10px;font-size:20px;min-height:48px;">The quick brown fox</div>

            <div class="we47-form-row">
                <div class="we47-form-group"><label>Size</label><input class="we47-input" id="ee-fontsize" value="${escapeHtml(computed.fontSize || '')}"></div>
                <div class="we47-form-group">
                    <label>Weight</label>
                    <select class="we47-select" id="ee-fontweight">
                        ${['100','200','300','400','500','600','700','800','900','bold','normal'].map(w=>`<option${computed.fontWeight===w?' selected':''}>${w}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="we47-form-row">
                <div class="we47-form-group">
                    <label>Style</label>
                    <select class="we47-select" id="ee-fontstyle">
                        ${['normal','italic','oblique'].map(s=>`<option${computed.fontStyle===s?' selected':''}>${s}</option>`).join('')}
                    </select>
                </div>
                <div class="we47-form-group">
                    <label>Align</label>
                    <select class="we47-select" id="ee-textalign">
                        ${['left','center','right','justify'].map(a=>`<option${computed.textAlign===a?' selected':''}>${a}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="we47-form-row">
                <div class="we47-form-group"><label>Line Height</label><input class="we47-input" id="ee-lineheight" value="${escapeHtml(computed.lineHeight || '')}"></div>
                <div class="we47-form-group"><label>Letter Spacing</label><input class="we47-input" id="ee-letterspacing" value="${escapeHtml(computed.letterSpacing || '')}"></div>
            </div>
            <div class="we47-form-row">
                <div class="we47-form-group">
                    <label>Decoration</label>
                    <select class="we47-select" id="ee-textdecor">
                        ${['none','underline','overline','line-through'].map(d=>`<option${computed.textDecoration?.includes(d)?' selected':''}>${d}</option>`).join('')}
                    </select>
                </div>
                <div class="we47-form-group">
                    <label>Transform</label>
                    <select class="we47-select" id="ee-texttransform">
                        ${['none','uppercase','lowercase','capitalize'].map(t=>`<option${computed.textTransform===t?' selected':''}>${t}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="we47-overlay-actions" style="margin-top:14px;">
                <button class="we47-btn we47-btn--primary" id="ee-typo-apply">Apply Typography</button>
            </div>
        </div>

        <!-- ATTRIBUTES TAB -->
        <div class="ee-panel" id="ee-panel-attrs">
            <div id="ee-attrs-list">
                ${attrs.map((a,i)=>`
                <div class="ee-attr-row" data-attr-idx="${i}">
                    <input class="we47-input ee-attr-name-input" value="${a.name.replace(/"/g,'&quot;')}" style="width:110px;flex-shrink:0;font-family:monospace;font-size:11px;" placeholder="name">
                    <input class="we47-input" value="${escapeHtml(a.value)}" style="flex:1;font-family:monospace;font-size:11px;" placeholder="value">
                    <button class="we47-btn we47-btn--tiny we47-btn--danger ee-attr-del" data-idx="${i}">✕</button>
                </div>`).join('')}
            </div>
            <div style="margin-top:10px;display:flex;gap:8px;">
                <button class="we47-btn we47-btn--small we47-btn--primary" id="ee-attr-add">+ Add Attribute</button>
                <button class="we47-btn we47-btn--small we47-btn--primary" id="ee-attrs-apply">Apply All</button>
            </div>
            <div class="ee-section-label" style="margin-top:12px;">Class / ID quick edit</div>
            <div class="we47-form-row">
                <div class="we47-form-group"><label>id</label><input class="we47-input" id="ee-quick-id" value="${escapeHtml(el.id || '')}"></div>
                <div class="we47-form-group"><label>class</label><input class="we47-input" id="ee-quick-class" value="${escapeHtml(el.className || '')}"></div>
            </div>
            <div class="ee-section-label">Selector</div>
            <div style="display:flex;gap:6px;align-items:center;">
                <input class="we47-input" id="ee-selector-out" value="${genSelector(el)}" readonly style="flex:1;font-family:monospace;font-size:11px;">
                <button class="we47-btn we47-btn--small we47-btn--primary" id="ee-copy-selector">Copy</button>
            </div>
        </div>

        <!-- COMPUTED TAB -->
        <div class="ee-panel" id="ee-panel-computed">
            <input class="we47-input" id="ee-computed-search" placeholder="Search property..." style="margin-bottom:10px;">
            <div id="ee-computed-list" style="max-height:360px;overflow-y:auto;font-size:11px;">
                ${computedAll.map(c=>`<div class="ee-computed-row" data-prop="${c.prop}"><span class="ee-computed-prop">${c.prop}</span><span class="ee-computed-val">${c.val}</span></div>`).join('')}
            </div>
        </div>

        <!-- MOVE TAB -->
        <div class="ee-panel" id="ee-panel-move">
            <div style="font-size:11px;opacity:0.5;margin-bottom:12px;">Reorder this element in the DOM.</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
                <button class="we47-btn" id="ee-move-up">↑ Move Up (before previous sibling)</button>
                <button class="we47-btn" id="ee-move-down">↓ Move Down (after next sibling)</button>
                <button class="we47-btn" id="ee-move-first">⇈ Move to First Child of Parent</button>
                <button class="we47-btn" id="ee-move-last">⇊ Move to Last Child of Parent</button>
                <button class="we47-btn" id="ee-move-parent">↖ Move to Grandparent</button>
            </div>
            <div class="ee-section-label">Batch Visibility</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="we47-btn we47-btn--small" id="ee-vis-hide">Hide (display:none)</button>
                <button class="we47-btn we47-btn--small" id="ee-vis-show">Show</button>
                <button class="we47-btn we47-btn--small" id="ee-vis-invis">Invisible (visibility:hidden)</button>
                <button class="we47-btn we47-btn--small" id="ee-vis-vis">Visible</button>
                <button class="we47-btn we47-btn--small" id="ee-vis-siblings-hide">Hide All Siblings</button>
                <button class="we47-btn we47-btn--small" id="ee-vis-siblings-show">Show All Siblings</button>
            </div>
        </div>
        `;

        body.querySelectorAll('.ee-tab').forEach(btn => {
            btn.addEventListener('click', function() {
                body.querySelectorAll('.ee-tab').forEach(b => b.classList.remove('active'));
                body.querySelectorAll('.ee-panel').forEach(p => p.classList.remove('active'));
                this.classList.add('active');
                body.querySelector('#ee-panel-' + this.dataset.eeTab)?.classList.add('active');
            });
        });

        body.querySelectorAll('.we47-crumb').forEach((crumb, i) => {
            if (i < crumbs.length - 1) {
                crumb.addEventListener('click', () => {
                    overlay.remove();
                    if (crumbs[i].node && crumbs[i].node.nodeType === 1) openElementEditor(crumbs[i].node);
                });
            }
        });

        const syncColor = (colorId, textId) => {
            body.querySelector('#' + colorId)?.addEventListener('input', function() {
                body.querySelector('#' + textId).value = this.value;
            });
            body.querySelector('#' + textId)?.addEventListener('input', function() {
                try { body.querySelector('#' + colorId).value = this.value; } catch(_){}
            });
        };
        syncColor('ee-bg', 'ee-bg-text');
        syncColor('ee-color', 'ee-color-text');

        const updateShadow = () => {
            const x = body.querySelector('#ee-sh-x')?.value || 0;
            const y = body.querySelector('#ee-sh-y')?.value || 0;
            const blur = body.querySelector('#ee-sh-blur')?.value || 0;
            const spread = body.querySelector('#ee-sh-spread')?.value || 0;
            const color = body.querySelector('#ee-sh-color')?.value || '#000000';
            const inset = body.querySelector('#ee-sh-inset')?.checked ? 'inset ' : '';
            const val = `${inset}${x}px ${y}px ${blur}px ${spread}px ${color}`;
            body.querySelector('#ee-sh-raw').value = val;
            body.querySelector('#ee-shadow-preview').style.boxShadow = val;
        };
        ['#ee-sh-x','#ee-sh-y','#ee-sh-blur','#ee-sh-spread','#ee-sh-color','#ee-sh-inset'].forEach(id => {
            body.querySelector(id)?.addEventListener('input', updateShadow);
        });
        body.querySelector('#ee-sh-raw')?.addEventListener('input', function() {
            body.querySelector('#ee-shadow-preview').style.boxShadow = this.value;
        });

        const applyTransform = () => {
            const rot = body.querySelector('#ee-rotate')?.value || 0;
            const sc = body.querySelector('#ee-scale')?.value || 1;
            const tx = body.querySelector('#ee-tx')?.value || 0;
            const ty = body.querySelector('#ee-ty')?.value || 0;
            el.style.transform = `rotate(${rot}deg) scale(${sc}) translate(${tx}px,${ty}px)`;
        };
        [['#ee-rotate','#ee-rotate-val','°'],['#ee-scale','#ee-scale-val','×'],['#ee-tx','#ee-tx-val','px'],['#ee-ty','#ee-ty-val','px']].forEach(([rid,vid,unit]) => {
            body.querySelector(rid)?.addEventListener('input', function() {
                body.querySelector(vid).textContent = this.value + unit;
                applyTransform();
            });
        });

        const bmMap = {
            mt:'marginTop',mr:'marginRight',mb:'marginBottom',ml:'marginLeft',
            pt:'paddingTop',pr:'paddingRight',pb:'paddingBottom',pl:'paddingLeft',
            bt:'borderTopWidth',br:'borderRightWidth',bb:'borderBottomWidth',bl:'borderLeftWidth',
        };
        body.querySelectorAll('[data-bm]').forEach(input => {
            input.addEventListener('input', function() {
                const prop = bmMap[this.dataset.bm];
                if (prop) el.style[prop] = this.value + 'px';
            });
        });
        body.querySelector('#ee-bm-reset')?.addEventListener('click', () => {
            Object.keys(bmMap).forEach(k => { el.style[bmMap[k]] = ''; });
            notify('Box model reset');
        });
        body.querySelector('#ee-bm-apply')?.addEventListener('click', () => { notify(t('notify','saved')); });

        body.querySelector('#ee-font-load')?.addEventListener('click', () => {
            const font = body.querySelector('#ee-font-select')?.value;
            if (!font) return;
            const linkId = 'we47-gfont-' + font.replace(/\s/g,'-');
            if (!document.getElementById(linkId)) {
                const link = document.createElement('link');
                link.id = linkId;
                link.rel = 'stylesheet';
                link.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(font) + ':wght@400;700&display=swap';
                document.head.appendChild(link);
            }
            body.querySelector('#ee-fontfamily').value = "'" + font + "', sans-serif";
            body.querySelector('#ee-font-preview').style.fontFamily = "'" + font + "', sans-serif";
            notify('Font loaded: ' + font, 'success', 2000);
        });
        body.querySelector('#ee-fontfamily')?.addEventListener('input', function() {
            body.querySelector('#ee-font-preview').style.fontFamily = this.value;
        });
        body.querySelector('#ee-fontsize')?.addEventListener('input', function() {
            body.querySelector('#ee-font-preview').style.fontSize = this.value;
        });

        body.querySelector('#ee-typo-apply')?.addEventListener('click', () => {
            const get = id => body.querySelector('#' + id)?.value;
            el.style.fontFamily = get('ee-fontfamily');
            el.style.fontSize = get('ee-fontsize');
            el.style.fontWeight = get('ee-fontweight');
            el.style.fontStyle = get('ee-fontstyle');
            el.style.textAlign = get('ee-textalign');
            el.style.lineHeight = get('ee-lineheight');
            el.style.letterSpacing = get('ee-letterspacing');
            el.style.textDecoration = get('ee-textdecor');
            el.style.textTransform = get('ee-texttransform');
            notify(t('notify','saved'));
        });

        body.querySelector('#ee-attr-add')?.addEventListener('click', () => {
            const list = body.querySelector('#ee-attrs-list');
            const div = document.createElement('div');
            div.className = 'ee-attr-row';
            div.innerHTML = `
                <input class="we47-input ee-attr-name-input" style="width:110px;flex-shrink:0;font-family:monospace;font-size:11px;" placeholder="name">
                <input class="we47-input" style="flex:1;font-family:monospace;font-size:11px;" placeholder="value">
                <button class="we47-btn we47-btn--tiny we47-btn--danger ee-attr-del">✕</button>
            `;
            div.querySelector('.ee-attr-del').addEventListener('click', () => div.remove());
            list.appendChild(div);
        });
        body.querySelectorAll('.ee-attr-del').forEach(btn => {
            btn.addEventListener('click', function() { this.closest('.ee-attr-row').remove(); });
        });
        body.querySelector('#ee-attrs-apply')?.addEventListener('click', () => {
            body.querySelectorAll('.ee-attr-row').forEach(row => {
                const nameInput = row.querySelector('.ee-attr-name-input');
                const valInput = row.querySelectorAll('input')[1];
                if (nameInput && valInput && nameInput.value.trim()) {
                    try { el.setAttribute(nameInput.value.trim(), valInput.value); } catch(_){}
                }
            });
            const qid = body.querySelector('#ee-quick-id')?.value;
            const qcls = body.querySelector('#ee-quick-class')?.value;
            if (qid !== undefined) el.id = qid;
            if (qcls !== undefined) el.className = qcls;
            notify(t('notify','saved'));
        });

        body.querySelector('#ee-computed-search')?.addEventListener('input', function() {
            const q = this.value.toLowerCase();
            body.querySelectorAll('#ee-computed-list .ee-computed-row').forEach(row => {
                row.style.display = row.dataset.prop?.includes(q) ? '' : 'none';
            });
        });

        body.querySelector('#ee-copy-selector')?.addEventListener('click', () => {
            navigator.clipboard.writeText(body.querySelector('#ee-selector-out')?.value || '').then(() => notify(t('notify','copied')));
        });

        body.querySelector('#ee-move-up')?.addEventListener('click', () => {
            const prev = el.previousElementSibling;
            if (prev) { el.parentNode.insertBefore(el, prev); notify('Moved up'); }
            else notify('Already first', 'warning');
        });
        body.querySelector('#ee-move-down')?.addEventListener('click', () => {
            const next = el.nextElementSibling;
            if (next) { el.parentNode.insertBefore(next, el); notify('Moved down'); }
            else notify('Already last', 'warning');
        });
        body.querySelector('#ee-move-first')?.addEventListener('click', () => {
            const par = el.parentNode;
            if (par) { par.insertBefore(el, par.firstElementChild); notify('Moved to first'); }
        });
        body.querySelector('#ee-move-last')?.addEventListener('click', () => {
            const par = el.parentNode;
            if (par) { par.appendChild(el); notify('Moved to last'); }
        });
        body.querySelector('#ee-move-parent')?.addEventListener('click', () => {
            const grandpar = el.parentNode?.parentNode;
            if (grandpar) { grandpar.appendChild(el); notify('Moved to grandparent'); }
            else notify('No grandparent', 'warning');
        });

        body.querySelector('#ee-vis-hide')?.addEventListener('click', () => { el.style.display = 'none'; notify('Hidden'); });
        body.querySelector('#ee-vis-show')?.addEventListener('click', () => { el.style.display = ''; notify('Shown'); });
        body.querySelector('#ee-vis-invis')?.addEventListener('click', () => { el.style.visibility = 'hidden'; notify('Invisible'); });
        body.querySelector('#ee-vis-vis')?.addEventListener('click', () => { el.style.visibility = 'visible'; notify('Visible'); });
        body.querySelector('#ee-vis-siblings-hide')?.addEventListener('click', () => {
            Array.from(el.parentNode?.children || []).forEach(s => { if (s !== el) s.style.display = 'none'; });
            notify('Siblings hidden');
        });
        body.querySelector('#ee-vis-siblings-show')?.addEventListener('click', () => {
            Array.from(el.parentNode?.children || []).forEach(s => { s.style.display = ''; });
            notify('Siblings shown');
        });

        body.querySelector('#ee-apply')?.addEventListener('click', () => {
            const get = id => body.querySelector('#' + id)?.value;
            el.style.width          = get('ee-width');
            el.style.height         = get('ee-height');
            el.style.backgroundColor= get('ee-bg');
            el.style.color          = get('ee-color');
            el.style.opacity        = get('ee-opacity');
            el.style.display        = get('ee-display');
            el.style.position       = get('ee-position');
            el.style.borderRadius   = get('ee-radius');
            el.style.boxShadow      = get('ee-sh-raw');
            el.style.borderWidth    = get('ee-bd-width');
            el.style.borderStyle    = get('ee-bd-style');
            el.style.borderColor    = get('ee-bd-color');
            el.style.transition     = `${get('ee-tr-prop')} ${get('ee-tr-dur')} ${get('ee-tr-ease')}`;
            const customCSS = get('ee-customcss');
            if (customCSS) el.style.cssText += '; ' + customCSS;
            if (isImg) { el.src = get('ee-src'); el.alt = get('ee-alt'); el.style.objectFit = get('ee-objfit'); }
            if (isInput) { el.placeholder = get('ee-placeholder'); el.value = get('ee-value'); }
            if (isButton) el.textContent = get('ee-btntext');
            notify(t('notify','saved'));
        });

        body.querySelector('#ee-clone')?.addEventListener('click', () => {
            if (el) { el.parentNode?.insertBefore(el.cloneNode(true), el.nextSibling); notify(t('notify','saved')); }
        });
        body.querySelector('#ee-hide')?.addEventListener('click', () => {
            if (el) { el.style.display = 'none'; notify(t('notify','saved')); overlay.remove(); }
        });
        body.querySelector('#ee-copy-html')?.addEventListener('click', () => {
            if (el) navigator.clipboard.writeText(el.outerHTML).then(() => notify(t('notify','copied')));
        });
        body.querySelector('#ee-copy-sel')?.addEventListener('click', () => {
            navigator.clipboard.writeText(genSelector(el)).then(() => notify(t('notify','copied')));
        });
        body.querySelector('#ee-delete')?.addEventListener('click', () => {
            if (el) { el.remove(); notify(t('notify','deleted')); } overlay.remove();
        });
        body.querySelector('#ee-close')?.addEventListener('click', () => overlay.remove());

        weRoot().appendChild(overlay);
    }

    // Opens the editor for the selected code type and applies the edited content when requested.
    function openCodeEditor(type, el) {
        const overlay = createOverlay('we47-code-editor-overlay');
        let current = '';
        if (type === 'html') current = el ? el.outerHTML : '';
        if (type === 'css') current = el ? (el.getAttribute('style') || '') : '';
        if (type === 'js') current = '';
        overlay.querySelector('.we47-overlay-body').innerHTML = `
            <div class="we47-code-header">
                <span class="we47-code-badge we47-code-badge--${type}">${type.toUpperCase()} Editor</span>
                ${el ? `<span class="we47-el-tag-badge">&lt;${el.tagName.toLowerCase()}&gt;</span>` : ''}
            </div>
            <textarea class="we47-textarea we47-code" id="ce-code" rows="12" spellcheck="false">${current}</textarea>
            <div class="we47-overlay-actions">
                <button class="we47-btn we47-btn--primary" id="ce-apply">${t('quickedit','apply')}</button>
                <button class="we47-btn" id="ce-close">${t('quickedit','close')}</button>
            </div>
        `;
        overlay.querySelector('#ce-apply').addEventListener('click', () => {
            const code = overlay.querySelector('#ce-code').value;
            if (type === 'html' && el) { try { el.outerHTML = code; notify(t('notify','htmlApplied')); } catch(e) { notify('Error: ' + e.message, 'error'); } }
            else if (type === 'css' && el) { el.setAttribute('style', code); notify(t('notify','cssApplied')); }
            else if (type === 'js') { try { (0, eval)(code); notify(t('notify','jsExecuted')); } catch(e) { notify('Error: ' + e.message, 'error'); } }
        });
        overlay.querySelector('#ce-close').addEventListener('click', () => overlay.remove());
        weRoot().appendChild(overlay);
    }

    // Opens the dialog used to configure a new DOM element before insertion.
    function openCreateConfig() {
        const overlay = createOverlay('we47-create-config-overlay');
        const tags = ['div','button','input','a','h1','h2','h3','h4','h5','h6','p','span','img','section','article','nav'];
        overlay.querySelector('.we47-overlay-body').innerHTML = `
            <div class="we47-form-group">
                <label>Element Type</label>
                <select class="we47-select" id="cc-tag">${tags.map(t => `<option>${t}</option>`).join('')}</select>
            </div>
            <div class="we47-form-group">
                <label>Text Content</label>
                <input class="we47-input" id="cc-text" placeholder="Hello World">
            </div>
            <div class="we47-form-group">
                <label>CSS Style</label>
                <input class="we47-input" id="cc-css" placeholder="background: #4af; padding: 10px; border-radius: 6px;">
            </div>
            <div class="we47-form-group">
                <label>Attributes (key=value, comma separated)</label>
                <input class="we47-input" id="cc-attrs" placeholder="href=https://example.com, target=_blank">
            </div>
            <div class="we47-overlay-actions">
                <button class="we47-btn we47-btn--primary" id="cc-save">${t('quickedit','save')}</button>
                <button class="we47-btn" id="cc-cancel">${t('quickedit','cancel')}</button>
            </div>
        `;
        overlay.querySelector('#cc-save').addEventListener('click', () => {
            const attrsRaw = overlay.querySelector('#cc-attrs').value;
            const attrs = {};
            // Bug #38: splitting on ',' broke values containing ',' (e.g. style values),
            // and splitting on first '=' broke values containing '=' (e.g. data-x=a=b).
            // Use ';' as the pair separator and only split on the FIRST '=' per pair.
            attrsRaw.split(';').forEach(pair => {
                const eq = pair.indexOf('=');
                if (eq < 0) return;
                const k = pair.slice(0, eq).trim(), v = pair.slice(eq + 1).trim();
                if (k) attrs[k] = v;
            });
            state.createConfig = {
                tag: overlay.querySelector('#cc-tag').value,
                text: overlay.querySelector('#cc-text').value,
                css: overlay.querySelector('#cc-css').value,
                attrs,
            };
            notify(t('notify','createConfigured')); overlay.remove();
            renderQuickEdit(weRoot().querySelector('#we47-content'));
        });
        overlay.querySelector('#cc-cancel').addEventListener('click', () => overlay.remove());
        weRoot().appendChild(overlay);
    }

    // Renders the HTTP monitor and its request inspection and rule controls.
    function renderHTTP(c) {
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-http-toolbar">
                    <div class="we47-btn-group we47-btn-group--row">
                        <button class="we47-btn we47-btn--small ${state.interceptType === 'both' ? 'we47-btn--active' : ''}" data-type="both">${t('http','filterAll')}</button>
                        <button class="we47-btn we47-btn--small ${state.interceptType === 'xhr' ? 'we47-btn--active' : ''}" data-type="xhr">${t('http','filterXHR')}</button>
                        <button class="we47-btn we47-btn--small ${state.interceptType === 'fetch' ? 'we47-btn--active' : ''}" data-type="fetch">${t('http','filterFetch')}</button>
                    </div>
                    <div class="we47-btn-group we47-btn-group--row">
                        <button class="we47-btn we47-btn--small" id="http-clear">${t('http','clearAll')}</button>
                        <button class="we47-btn we47-btn--small" id="http-export">${t('http','exportJSON')}</button>
                    </div>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🔴 ${t('http','blockList')}</div>
                <div class="we47-http-block-add">
                    <input class="we47-input" id="http-block-url" placeholder="${t('http','addBlock')}">
                    <button class="we47-btn we47-btn--danger we47-btn--small" id="http-block-add">${t('http','block')}</button>
                </div>
                <div class="we47-http-blocked" id="http-blocked-list">
                    ${state.blockedURLs.size === 0 ? `<div class="we47-empty">${t('http','noBlocked')}</div>` :
                    Array.from(state.blockedURLs).map(url => `
                        <div class="we47-http-blocked-item">
                            <span>${url}</span>
                            <button class="we47-btn we47-btn--small we47-btn--danger" data-unblock="${url}">✕</button>
                        </div>
                    `).join('')}
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📡 ${t('http','monitor')}</div>
                <div class="we47-http-monitor" id="http-monitor">${renderHTTPList()}</div>
            </div>
            <div id="http-request-sender"></div>
        `;

        c.querySelectorAll('[data-type]').forEach(btn => { btn.addEventListener('click', function() { state.interceptType = this.dataset.type; renderHTTP(c); }); });
        c.querySelector('#http-clear').addEventListener('click', () => { state.httpRequests = []; renderHTTP(c); });
        c.querySelector('#http-export').addEventListener('click', () => { downloadJSON({ requests: state.httpRequests, blocked: Array.from(state.blockedURLs) }, 'webedit-http.json'); });
        c.querySelector('#http-block-add').addEventListener('click', () => {
            const url = c.querySelector('#http-block-url').value.trim();
            if (url) { state.blockedURLs.add(url); notify(t('notify','blocked')); renderHTTP(c); }
        });
        c.querySelectorAll('[data-unblock]').forEach(btn => {
            btn.addEventListener('click', function() { state.blockedURLs.delete(this.dataset.unblock); notify(t('notify','unblocked'), 'info'); renderHTTP(c); });
        });
        c.querySelector('#http-monitor').addEventListener('click', function(e) {
            const btn = e.target.closest('[data-req-action]');
            if (!btn) return;
            const reqId = btn.dataset.reqId;
            const req = state.httpRequests.find(r => r._id === reqId);
            if (!req) return;
            const action = btn.dataset.reqAction;
            if (action === 'block') { state.blockedURLs.add(req.url); notify(t('notify','blocked')); renderHTTP(c); }
            if (action === 'repeat') { fetch(req.url, { method: req.method, headers: req.headers, body: req.body }).then(() => notify('Repeated!')).catch(e => notify('Error: ' + e.message, 'error')); }
            if (action === 'curl') { const curl = `curl -X ${req.method} "${req.url}"`; navigator.clipboard.writeText(curl).then(() => notify(t('notify','copied'))); }
        });
        renderRequestSender(c.querySelector('#http-request-sender'));
    }

    const antiReloadKey = 'we47_antireload';

    // Stores a rule or record used by the anti-reload feature.
    function saveAntiReloadEntry(type, data) {
        const entries = load('antireload', []);
        entries.push({ id: Date.now(), type, data, enabled: true, time: new Date().toISOString() });
        save('antireload', entries);
    }

    // Applies the saved anti-reload behavior after the document becomes available.
    function applyAntiReload() {
        const entries = load('antireload', []);
        const _apply = () => {
            entries.filter(e => e.enabled).forEach(e => {
                try {
                    if (e.type === 'css') {
                        const s = document.createElement('style');
                        s.textContent = e.data;
                        (document.head || document.documentElement).appendChild(s);
                    } else if (e.type === 'js') {
                        const _jsStart = Date.now();
                        try {
                            (0, eval)(e.data);
                            if (Date.now() - _jsStart > 5000) notify('[AntiReload] JS took >5s — possible infinite loop', 'warning', 5000);
                        } catch(jsErr) {
                            notify('[AntiReload] JS error: ' + jsErr.message, 'error', 4000);
                        }
                    } else if (e.type === 'block') {
                        state.blockedURLs.add(e.data);
                    }
                } catch(_) {}
            });
        };
        entries.filter(e => e.enabled && e.type === 'block').forEach(e => {
            try { state.blockedURLs.add(e.data); } catch(_) {}
        });
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', _apply, { once: true });
        } else {
            _apply();
        }
    }

    // Renders the backend tools, including storage, cookie, permission, and request utilities.
    function renderBackend(c) {
        const permissionsBasic    = ['geolocation','notifications','microphone','camera','clipboard-read','clipboard-write'];
        const permissionsExtended = ['payment-handler','persistent-storage','midi','usb','serial','bluetooth','screen-wake-lock','idle-detection','accelerometer','gyroscope','magnetometer','ambient-light-sensor'];
        const permissionsList = cfg.tools?.extendedPermissions ? [...permissionsBasic, ...permissionsExtended] : permissionsBasic;

        const _permMeta = {
            'geolocation':        { icon: '📍', desc: 'GPS / location access' },
            'notifications':      { icon: '🔔', desc: 'Push notifications' },
            'microphone':         { icon: '🎙️', desc: 'Microphone recording' },
            'camera':             { icon: '📷', desc: 'Camera access' },
            'clipboard-read':     { icon: '📋', desc: 'Read clipboard' },
            'clipboard-write':    { icon: '✏️', desc: 'Write to clipboard' },
            'payment-handler':    { icon: '💳', desc: 'Payment API' },
            'persistent-storage': { icon: '💾', desc: 'Persistent storage quota' },
            'midi':               { icon: '🎹', desc: 'MIDI devices' },
            'usb':                { icon: '🔌', desc: 'USB devices' },
            'serial':             { icon: '🖧',  desc: 'Serial port' },
            'bluetooth':          { icon: '📡', desc: 'Bluetooth devices' },
            'screen-wake-lock':   { icon: '🔆', desc: 'Prevent screen sleep' },
            'idle-detection':     { icon: '💤', desc: 'Detect user idle' },
            'accelerometer':      { icon: '📐', desc: 'Motion sensor' },
            'gyroscope':          { icon: '🌀', desc: 'Rotation sensor' },
            'magnetometer':       { icon: '🧭', desc: 'Compass sensor' },
            'ambient-light-sensor':{ icon: '🌤️', desc: 'Ambient light sensor' },
        };
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-section-title">🗄️ Storage Editor</div>
                <div style="display:flex;gap:4px;margin-bottom:10px;flex-wrap:wrap;" id="be-stor-tabs">
                    <button class="we47-btn we47-btn--small we47-btn--active" data-stor-tab="ls">localStorage</button>
                    <button class="we47-btn we47-btn--small" data-stor-tab="ss">sessionStorage</button>
                    <button class="we47-btn we47-btn--small" data-stor-tab="ck">Cookies</button>
                    <button class="we47-btn we47-btn--small" data-stor-tab="idb">IndexedDB</button>
                    <button class="we47-btn we47-btn--small" data-stor-tab="cache">Cache</button>
                </div>
                <div id="be-stor-content"></div>
            </div>
            <!-- WebEdit API removed in 4.7.11 (no-API build) -->
            <div class="we47-section">
                <div class="we47-section-title">⚡ GPU Offload</div>
                <div class="we47-toggle-row">
                    <div>
                        <span style="font-size:13px;">GPU Acceleration</span>
                        <div style="font-size:11px;opacity:0.55;margin-top:2px;">Promote heavy elements to GPU layers (translateZ, will-change)</div>
                    </div>
                    <button class="we47-toggle ${cfg.tools?.gpuOffload ? 'we47-toggle--on' : ''}" id="be-gpu-offload"><span class="we47-toggle-knob"></span></button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">💾 Memory Monitor</div>
                <div class="we47-toggle-row">
                    <div>
                        <span style="font-size:13px;">Memory Monitor</span>
                        <div style="font-size:11px;opacity:0.55;margin-top:2px;">JS heap widget with sparkline graph (Chrome only)</div>
                    </div>
                    <button class="we47-toggle ${state.memoryElement ? 'we47-toggle--on' : ''}" id="be-mem-monitor"><span class="we47-toggle-knob"></span></button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🛡️ Anti-Block 3.4 Report</div>
                <div id="be-ab-report"></div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🔐 Permission Editor</div>
                <div style="font-size:11px;opacity:0.55;margin-bottom:10px;line-height:1.6;">
                    <b>real</b> — pass-through &nbsp;·&nbsp; <b>🔴 block</b> — cuts the API call, returns error &nbsp;·&nbsp; <b>spoof</b> — fakes what the site sees via <code>permissions.query</code>
                </div>
                <div style="display:flex;flex-direction:column;gap:5px;" id="be-perm-list">
                    ${permissionsList.map(p => {
                        const meta = _permMeta[p] || { icon: '🔒', desc: p };
                        const saved = (_permState && _permState[p]) || '';
                        return `<div style="display:grid;grid-template-columns:28px 1fr auto auto;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.07);background:rgba(255,255,255,0.03);">
                            <span style="font-size:16px;text-align:center;">${meta.icon}</span>
                            <div>
                                <div style="font-size:12px;font-weight:600;font-family:monospace;">${p}</div>
                                <div style="font-size:10px;opacity:0.45;">${meta.desc}</div>
                            </div>
                            <span class="we47-perm-state" data-perm="${p}" style="font-size:11px;min-width:54px;text-align:center;padding:2px 6px;border-radius:5px;background:rgba(255,255,255,0.05);">…</span>
                            <select class="we47-select" data-perm-spoof="${p}" style="width:105px;padding:3px 5px;font-size:11px;">
                                <option value="" ${!saved ? 'selected' : ''}>real</option>
                                <option value="block" ${saved==='block' ? 'selected' : ''}>🔴 block</option>
                                <option value="granted" ${saved==='granted' ? 'selected' : ''}>✅ granted</option>
                                <option value="denied" ${saved==='denied' ? 'selected' : ''}>❌ denied</option>
                                <option value="prompt" ${saved==='prompt' ? 'selected' : ''}>🟡 prompt</option>
                            </select>
                        </div>`;
                    }).join('')}
                </div>
                <div style="display:flex;gap:6px;margin-top:10px;align-items:center;">
                    <button class="we47-btn we47-btn--primary we47-btn--small" id="be-perm-apply">⚡ Apply</button>
                    <button class="we47-btn we47-btn--small" id="be-perm-reset">↩ Reset</button>
                    <div style="flex:1;"></div>
                    <label style="font-size:11px;opacity:0.6;display:flex;align-items:center;gap:6px;cursor:pointer;">
                        <button class="we47-toggle ${cfg.tools?.extendedPermissions ? 'we47-toggle--on' : ''}" id="be-perm-extended" style="transform:scale(0.8);"><span class="we47-toggle-knob"></span></button>
                        Extended
                    </label>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🔄 Anti-Reload</div>
                <div style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);font-size:12px;opacity:0.65;margin-bottom:10px;line-height:1.6;">
                    Changes saved here will be re-applied automatically after page reload.
                </div>
                <div class="we47-btn-group we47-btn-group--row">
                    <button class="we47-btn we47-btn--small" id="be-ar-save-css">💾 Save CSS inject</button>
                    <button class="we47-btn we47-btn--small" id="be-ar-save-js">💾 Save JS inject</button>
                </div>
                <div id="be-ar-list" style="margin-top:10px;display:flex;flex-direction:column;gap:4px;max-height:160px;overflow-y:auto;"></div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">💉 Code Inject</div>
                <div class="we47-form-group">
                    <label>Target</label>
                    <select class="we47-select" id="be-inj-target">
                        <option value="page">Eval</option>
                        <option value="body">Body</option>
                        <option value="iframe">iFrame</option>
                        ${DEV_MODE === 1 ? '<option value="dev_mode">Dev Mode</option>' : ''}
                    </select>
                </div>
                <textarea class="we47-textarea we47-code" id="be-inj-code" rows="6" spellcheck="false" placeholder="// JS code here"></textarea>
                <div style="display:flex;gap:6px;margin-top:8px;">
                    <button class="we47-btn we47-btn--primary" id="be-inj-run">▶ Run</button>
                    <button class="we47-btn we47-btn--small" id="be-inj-antireload">+ Anti-Reload</button>
                </div>
                <div id="be-inj-result" style="display:none;margin-top:8px;padding:8px 10px;border-radius:8px;font-family:monospace;font-size:12px;border:1px solid rgba(255,255,255,0.1);word-break:break-all;max-height:80px;overflow-y:auto;"></div>
            </div>
            ${DEV_MODE === 1 ? `
            <div class="we47-section">
                <div class="we47-section-title">🔧 CSP Meta Editor <span class="we47-badge-beta">Dev Mode</span></div>
                <div style="padding:8px 10px;border-radius:8px;border:1px solid rgba(245,158,11,0.25);background:rgba(245,158,11,0.06);font-size:11px;opacity:0.8;margin-bottom:10px;line-height:1.6;">
                    Only WebEdit-safe CSP directives can be toggled here — changes that would break the whole page are not exposed.
                </div>
                <div id="be-csp-list" style="display:flex;flex-direction:column;gap:6px;"></div>
                <button class="we47-btn we47-btn--primary we47-btn--small we47-btn--full" id="be-csp-apply" style="margin-top:8px;">⚡ Apply CSP changes</button>
            </div>
            ` : ''}
            <div class="we47-section">
                <div class="we47-section-title">💼 Project</div>
                <div style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);font-size:11px;opacity:0.7;margin-bottom:10px;line-height:1.6;">
                    Save everything WebEdit knows about this session — changes log, HTTP logs, deleted elements, anti-reload CSS/JS — into one file, and restore it later (even after a reload, even in a fresh browser).
                </div>
                <div style="display:flex;gap:6px;">
                    <button class="we47-btn we47-btn--primary we47-btn--small" id="be-proj-export">📤 Export Project</button>
                    <button class="we47-btn we47-btn--small" id="be-proj-import">📥 Import Project</button>
                </div>
                <input type="file" id="be-proj-file" accept="application/json" style="display:none;">
                <div id="be-proj-status" style="margin-top:8px;font-size:11px;opacity:0.6;"></div>
            </div>
        `;

        state._storTab = state._storTab || 'ls';

        // Renders the selected browser storage view.
        function renderStorTab() {
            const sc = c.querySelector('#be-stor-content');
            if (!sc) return;
            c.querySelectorAll('[data-stor-tab]').forEach(b => b.classList.toggle('we47-btn--active', b.dataset.storTab === state._storTab));

            if (state._storTab === 'ls' || state._storTab === 'ss') {
                const store = state._storTab === 'ls' ? localStorage : sessionStorage;
                const pfx = state._storTab;
                const keys = Object.keys(store);
                sc.innerHTML = `
                    <div style="display:flex;gap:6px;margin-bottom:8px;">
                        <input class="we47-input we47-input--small" id="be-stor-search" placeholder="🔍 Search keys..." style="flex:1;">
                        <button class="we47-btn we47-btn--small we47-btn--danger" id="be-stor-clear">🗑 Clear All</button>
                    </div>
                    <div class="we47-ls-editor" id="be-stor-list" style="max-height:200px;overflow-y:auto;"></div>
                    <div style="display:flex;gap:6px;margin-top:8px;">
                        <input class="we47-input we47-input--small" id="be-stor-new-key" placeholder="key" style="flex:1;">
                        <input class="we47-input we47-input--small" id="be-stor-new-val" placeholder="value" style="flex:2;">
                        <button class="we47-btn we47-btn--small we47-btn--primary" id="be-stor-add">+</button>
                    </div>`;

                // Displays key-value storage entries and attaches handlers for filtering and editing them.
                function renderKV(filter='') {
                    const list = sc.querySelector('#be-stor-list');
                    const filtered = keys.filter(k => !filter || k.toLowerCase().includes(filter.toLowerCase()));
                    list.innerHTML = filtered.length === 0 ? '<div class="we47-empty">Empty</div>' :
                        filtered.map(k => {
                            const val = store.getItem(k) || '';
                            const isJSON = val.startsWith('{') || val.startsWith('[');
                            return `<div class="we47-ls-item" style="flex-direction:column;align-items:stretch;gap:4px;padding:6px 8px;">
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <span class="we47-ls-key" title="${k}" style="flex:1;font-weight:600;">${k.substring(0,30)}${k.length>30?'…':''}</span>
                                    ${isJSON ? `<span style="font-size:9px;padding:1px 5px;border-radius:4px;background:rgba(99,102,241,0.2);color:#a5b4fc;">JSON</span>` : ''}
                                    <button class="we47-btn we47-btn--tiny" data-stor-copy="${k}" title="Copy value">📋</button>
                                    <button class="we47-btn we47-btn--tiny we47-btn--danger" data-stor-del="${k}">✕</button>
                                </div>
                                <div style="display:flex;gap:4px;">
                                    <textarea class="we47-input we47-input--small we47-code" data-stor-k="${k}" rows="${isJSON ? 3 : 1}" style="flex:1;font-size:11px;resize:vertical;">${val.substring(0,500)}</textarea>
                                    <button class="we47-btn we47-btn--tiny we47-btn--primary" data-stor-save="${k}" style="align-self:flex-start;">💾</button>
                                </div>
                            </div>`;
                        }).join('');

                    list.querySelectorAll('[data-stor-save]').forEach(btn => btn.addEventListener('click', function() {
                        const ta = list.querySelector('[data-stor-k="'+this.dataset.storSave+'"]');
                        store.setItem(this.dataset.storSave, ta.value); notify('Saved!', 'success');
                    }));
                    list.querySelectorAll('[data-stor-del]').forEach(btn => btn.addEventListener('click', function() {
                        store.removeItem(this.dataset.storDel); renderStorTab(); notify('Deleted', 'warning');
                    }));
                    list.querySelectorAll('[data-stor-copy]').forEach(btn => btn.addEventListener('click', function() {
                        navigator.clipboard?.writeText(store.getItem(this.dataset.storCopy) || '').then(() => notify('Copied!'));
                    }));
                }
                renderKV();
                sc.querySelector('#be-stor-search').addEventListener('input', function() { renderKV(this.value); });
                sc.querySelector('#be-stor-clear').addEventListener('click', () => { store.clear(); renderStorTab(); notify((pfx==='ls'?'localStorage':'sessionStorage') + ' cleared', 'warning'); });
                sc.querySelector('#be-stor-add').addEventListener('click', () => {
                    const k = sc.querySelector('#be-stor-new-key').value.trim();
                    const v = sc.querySelector('#be-stor-new-val').value;
                    if (!k) { notify('Enter key', 'warning'); return; }
                    store.setItem(k, v); renderStorTab(); notify('Added!', 'success');
                });

            } else if (state._storTab === 'ck') {
                // Parses document.cookie into name/value records that can be displayed in the UI.
                function parseCookies() {
                    return document.cookie.split(';').map(ck => {
                        const idx = ck.indexOf('=');
                        return idx < 0 ? null : { name: ck.substring(0,idx).trim(), value: decodeURIComponent(ck.substring(idx+1).trim()) };
                    }).filter(Boolean);
                }
                // Writes a cookie with the supplied name, value, expiry, and path.
                function setCookie(name, value, days, path) {
                    let exp = '';
                    if (days > 0) { const d = new Date(); d.setTime(d.getTime() + days*86400000); exp = '; expires=' + d.toUTCString(); }
                    document.cookie = name + '=' + encodeURIComponent(value) + exp + '; path=' + (path||'/');
                }
                // Expires the named cookie on the root path.
                function deleteCookie(name) { document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;'; }

                const cookies = parseCookies();
                sc.innerHTML = `
                    <div style="display:flex;gap:6px;margin-bottom:8px;">
                        <input class="we47-input we47-input--small" id="be-ck-search" placeholder="🔍 Search cookies..." style="flex:1;">
                        <button class="we47-btn we47-btn--small we47-btn--danger" id="be-ck-clear-all">🗑 Clear All</button>
                    </div>
                    <div class="we47-ls-editor" id="be-ck-list" style="max-height:180px;overflow-y:auto;"></div>
                    <div style="margin-top:10px;padding:10px;border:1px solid rgba(255,255,255,0.08);border-radius:10px;background:rgba(255,255,255,0.02);">
                        <div style="font-size:11px;font-weight:600;opacity:0.6;margin-bottom:8px;">Add Cookie</div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">
                            <input class="we47-input we47-input--small" id="be-ck-name" placeholder="name">
                            <input class="we47-input we47-input--small" id="be-ck-value" placeholder="value">
                            <input class="we47-input we47-input--small" id="be-ck-path" placeholder="path" value="/">
                            <input class="we47-input we47-input--small" id="be-ck-expires" placeholder="days (0=session)" value="0">
                        </div>
                        <button class="we47-btn we47-btn--primary we47-btn--small we47-btn--full" id="be-ck-add">Add Cookie</button>
                    </div>`;

                // Renders the cookie list and its edit, add, and delete controls.
                function renderCK(filter='') {
                    const list = sc.querySelector('#be-ck-list');
                    const filtered = cookies.filter(ck => !filter || ck.name.toLowerCase().includes(filter.toLowerCase()));
                    list.innerHTML = filtered.length === 0 ? '<div class="we47-empty">No cookies</div>' :
                        filtered.map(ck => `<div class="we47-ls-item" style="gap:4px;">
                            <span class="we47-ls-key" title="${ck.name}">${ck.name.substring(0,18)}</span>
                            <input class="we47-input we47-input--small" data-ck-k="${ck.name}" value="${ck.value.substring(0,60)}" style="flex:1;">
                            <button class="we47-btn we47-btn--tiny we47-btn--primary" data-ck-save="${ck.name}">💾</button>
                            <button class="we47-btn we47-btn--tiny" data-ck-copy="${ck.name}">📋</button>
                            <button class="we47-btn we47-btn--tiny we47-btn--danger" data-ck-del="${ck.name}">✕</button>
                        </div>`).join('');
                    list.querySelectorAll('[data-ck-save]').forEach(btn => btn.addEventListener('click', function() {
                        const val = list.querySelector('[data-ck-k="'+this.dataset.ckSave+'"]').value;
                        setCookie(this.dataset.ckSave, val, 30, '/'); notify('Cookie saved!', 'success');
                    }));
                    list.querySelectorAll('[data-ck-del]').forEach(btn => btn.addEventListener('click', function() {
                        deleteCookie(this.dataset.ckDel); renderStorTab(); notify('Cookie deleted', 'warning');
                    }));
                    list.querySelectorAll('[data-ck-copy]').forEach(btn => btn.addEventListener('click', function() {
                        navigator.clipboard?.writeText(cookies.find(ck=>ck.name===this.dataset.ckCopy)?.value||'').then(()=>notify('Copied!'));
                    }));
                }
                renderCK();
                sc.querySelector('#be-ck-search').addEventListener('input', function() { renderCK(this.value); });
                sc.querySelector('#be-ck-clear-all').addEventListener('click', () => {
                    parseCookies().forEach(ck => deleteCookie(ck.name)); renderStorTab(); notify('All cookies cleared', 'warning');
                });
                sc.querySelector('#be-ck-add').addEventListener('click', () => {
                    const name = sc.querySelector('#be-ck-name').value.trim();
                    const value = sc.querySelector('#be-ck-value').value;
                    const path  = sc.querySelector('#be-ck-path').value || '/';
                    const days  = parseInt(sc.querySelector('#be-ck-expires').value) || 0;
                    if (!name) { notify('Enter cookie name', 'warning'); return; }
                    setCookie(name, value, days, path); renderStorTab(); notify('Cookie added!', 'success');
                });

            } else if (state._storTab === 'idb') {
                sc.innerHTML = `
                    <div style="font-size:11px;opacity:0.55;margin-bottom:8px;">IndexedDB databases on this origin</div>
                    <div id="be-idb-dbs" style="font-size:12px;"></div>
                    <div id="be-idb-content" style="margin-top:8px;"></div>`;

                const idbEl = sc.querySelector('#be-idb-dbs');
                const idbContent = sc.querySelector('#be-idb-content');
                idbEl.innerHTML = '<div style="opacity:0.4;font-size:11px;">Loading...</div>';

                indexedDB.databases().then(dbs => {
                    if (!dbs.length) { idbEl.innerHTML = '<div class="we47-empty">No IndexedDB databases</div>'; return; }
                    idbEl.innerHTML = dbs.map(db => `
                        <div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);margin-bottom:4px;cursor:pointer;background:rgba(255,255,255,0.02);" data-idb-open="${db.name}">
                            <span style="flex:1;font-family:monospace;">🗃 ${db.name}</span>
                            <span style="font-size:10px;opacity:0.4;">v${db.version}</span>
                            <button class="we47-btn we47-btn--tiny">▶ Browse</button>
                            <button class="we47-btn we47-btn--tiny we47-btn--danger" data-idb-del="${db.name}">🗑</button>
                        </div>`).join('');

                    idbEl.querySelectorAll('[data-idb-open]').forEach(row => {
                        row.addEventListener('click', (e) => {
                            if (e.target.dataset.idbDel) return;
                            const dbName = row.dataset.idbOpen;
                            const req = indexedDB.open(dbName);
                            req.onsuccess = () => {
                                const db = req.result;
                                const stores = Array.from(db.objectStoreNames);
                                idbContent.innerHTML = `
                                    <div style="font-weight:600;font-size:12px;margin-bottom:6px;">📂 ${dbName}</div>
                                    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;">
                                        ${stores.map(s => `<button class="we47-btn we47-btn--small" data-idb-store="${s}" data-idb-db="${dbName}">${s}</button>`).join('')}
                                    </div>
                                    <div id="be-idb-store-data" style="max-height:180px;overflow-y:auto;"></div>`;

                                idbContent.querySelectorAll('[data-idb-store]').forEach(btn => {
                                    btn.addEventListener('click', function() {
                                        idbContent.querySelectorAll('[data-idb-store]').forEach(b=>b.classList.remove('we47-btn--active'));
                                        this.classList.add('we47-btn--active');
                                        const tx = db.transaction(this.dataset.idbStore, 'readonly');
                                        const store = tx.objectStore(this.dataset.idbStore);
                                        const all = store.getAll();
                                        const allKeys = store.getAllKeys();
                                        Promise.all([
                                            new Promise(r => { all.onsuccess = () => r(all.result); }),
                                            new Promise(r => { allKeys.onsuccess = () => r(allKeys.result); })
                                        ]).then(([vals, keys]) => {
                                            const dataEl = idbContent.querySelector('#be-idb-store-data');
                                            if (!vals.length) { dataEl.innerHTML = '<div class="we47-empty">Empty store</div>'; return; }
                                            dataEl.innerHTML = vals.map((v, i) => `
                                                <div style="padding:6px 8px;border-bottom:1px solid rgba(255,255,255,0.05);font-size:11px;">
                                                    <div style="font-family:monospace;opacity:0.5;font-size:10px;">key: ${JSON.stringify(keys[i])}</div>
                                                    <pre style="margin:2px 0 0;font-size:10px;white-space:pre-wrap;word-break:break-all;max-height:60px;overflow:hidden;">${JSON.stringify(v, null, 2).substring(0,300)}</pre>
                                                </div>`).join('');
                                        });
                                    });
                                });
                                db.close();
                            };
                        });
                    });

                    idbEl.querySelectorAll('[data-idb-del]').forEach(btn => {
                        btn.addEventListener('click', function(e) {
                            e.stopPropagation();
                            const name = this.dataset.idbDel;
                            const req = indexedDB.deleteDatabase(name);
                            req.onsuccess = () => { renderStorTab(); notify('Database deleted', 'warning'); };
                        });
                    });
                }).catch(() => { idbEl.innerHTML = '<div class="we47-empty">IndexedDB not available</div>'; });

            } else if (state._storTab === 'cache') {
                sc.innerHTML = `
                    <div style="display:flex;gap:6px;margin-bottom:8px;">
                        <button class="we47-btn we47-btn--small we47-btn--danger" id="be-cache-clear-all">🗑 Clear All Caches</button>
                    </div>
                    <div id="be-cache-list" style="max-height:220px;overflow-y:auto;"></div>`;

                const cacheList = sc.querySelector('#be-cache-list');
                cacheList.innerHTML = '<div style="opacity:0.4;font-size:11px;padding:4px;">Loading...</div>';

                caches.keys().then(names => {
                    if (!names.length) { cacheList.innerHTML = '<div class="we47-empty">No caches</div>'; return; }
                    Promise.all(names.map(name => caches.open(name).then(c => c.keys().then(keys => ({ name, count: keys.length, keys }))))).then(cacheData => {
                        cacheList.innerHTML = cacheData.map(cd => `
                            <div style="border:1px solid rgba(255,255,255,0.08);border-radius:8px;margin-bottom:6px;overflow:hidden;">
                                <div style="display:flex;align-items:center;gap:8px;padding:7px 10px;background:rgba(255,255,255,0.03);">
                                    <span style="flex:1;font-family:monospace;font-size:12px;">🗃 ${cd.name}</span>
                                    <span style="font-size:10px;opacity:0.4;">${cd.count} entries</span>
                                    <button class="we47-btn we47-btn--tiny" data-cache-toggle="${cd.name}">▼</button>
                                    <button class="we47-btn we47-btn--tiny we47-btn--danger" data-cache-del="${cd.name}">🗑</button>
                                </div>
                                <div id="cache-entries-${cd.name.replace(/[^a-z0-9]/gi,'_')}" style="display:none;padding:6px;max-height:120px;overflow-y:auto;">
                                    ${cd.keys.map(req => `<div style="font-size:10px;font-family:monospace;padding:2px 0;border-bottom:1px solid rgba(255,255,255,0.04);opacity:0.7;">${req.url.substring(0,80)}</div>`).join('')}
                                </div>
                            </div>`).join('');

                        cacheList.querySelectorAll('[data-cache-toggle]').forEach(btn => {
                            btn.addEventListener('click', function() {
                                const el = cacheList.querySelector('#cache-entries-' + this.dataset.cacheToggle.replace(/[^a-z0-9]/gi,'_'));
                                if (el) { const show = el.style.display === 'none'; el.style.display = show ? 'block' : 'none'; this.textContent = show ? '▲' : '▼'; }
                            });
                        });
                        cacheList.querySelectorAll('[data-cache-del]').forEach(btn => {
                            btn.addEventListener('click', function() {
                                caches.delete(this.dataset.cacheDel).then(() => { renderStorTab(); notify('Cache deleted', 'warning'); });
                            });
                        });
                    });
                }).catch(() => { cacheList.innerHTML = '<div class="we47-empty">Cache API not available</div>'; });

                sc.querySelector('#be-cache-clear-all').addEventListener('click', async () => {
                    try { const keys = await caches.keys(); await Promise.all(keys.map(k => caches.delete(k))); renderStorTab(); notify('All caches cleared', 'warning'); }
                    catch(e) { notify('Error: ' + e.message, 'error'); }
                });
            }
        }

        c.querySelectorAll('[data-stor-tab]').forEach(btn => {
            btn.addEventListener('click', function() { state._storTab = this.dataset.storTab; renderStorTab(); });
        });
        renderStorTab();

        c.querySelector('#be-gpu-offload')?.addEventListener('click', function() {
            cfg.tools = cfg.tools || {};
            cfg.tools.gpuOffload = !cfg.tools.gpuOffload;
            saveConfig();
            this.classList.toggle('we47-toggle--on', cfg.tools.gpuOffload);
            if (cfg.tools.gpuOffload) applyGPUOffload();
            else removeGPUOffload();
        });

        c.querySelector('#be-mem-monitor')?.addEventListener('click', function() {
            if (state.memoryElement) {
                removeMemoryMonitor();
                cfg.tools.memoryMonitor = false;
                this.classList.remove('we47-toggle--on');
            } else {
                initMemoryMonitor();
                cfg.tools.memoryMonitor = true;
                this.classList.add('we47-toggle--on');
            }
            saveConfig();
        });

        (function renderABReport() {
            const report = c.querySelector('#be-ab-report');
            if (!report) return;
            const checks = [
                { label: 'navigator.webdriver spoof',     ok: () => navigator.webdriver === undefined },
                { label: 'navigator.plugins spoof',       ok: () => navigator.plugins && navigator.plugins.length > 0 },
                { label: 'navigator.languages spoof',     ok: () => Array.isArray(navigator.languages) && navigator.languages.includes('en-US') },
                { label: 'navigator.platform spoof',      ok: () => navigator.platform === 'Win32' },
                { label: 'navigator.hardwareConcurrency', ok: () => navigator.hardwareConcurrency === 8 },
                { label: 'window.chrome present',         ok: () => !!window.chrome },
                { label: 'ServiceWorker blocked',         ok: () => { try { navigator.serviceWorker.register('/x').catch(()=>{}); return true; } catch(_){ return false; } } },
                { label: 'Canvas toDataURL patched',      ok: () => HTMLCanvasElement.prototype.toDataURL.toString().indexOf('[native code]') < 0 },
                { label: 'Function.toString patched',     ok: () => Function.prototype.toString.toString().indexOf('[native code]') < 0 },
                { label: 'rAF timing patched',            ok: () => window.requestAnimationFrame.toString().indexOf('[native code]') < 0 },
                { label: 'MutationObserver patched',      ok: () => !!window.MutationObserver._we_patched },
                { label: 'localStorage tracker block',    ok: () => Storage.prototype.setItem.toString().indexOf('[native code]') < 0 },
                { label: 'WebGL vendor spoof',            ok: () => { try { const cv = document.createElement('canvas'); const gl = cv.getContext('webgl'); return gl && gl.getParameter(37446) === 'Intel Iris OpenGL Engine'; } catch(_){ return false; } } },
                { label: 'Battery API spoofed',           ok: () => typeof navigator.getBattery === 'function' },
            ];
            const hostile = _isHostile ? '<div style="margin-bottom:8px;padding:8px 12px;background:rgba(245,158,11,0.15);border:1px solid rgba(245,158,11,0.3);border-radius:8px;font-size:12px;color:#fbbf24;">⚠️ Hostile: ' + location.hostname + '</div>' : '';
            report.innerHTML = hostile + checks.map(ch => {
                let ok = false; try { ok = ch.ok(); } catch(_) {}
                return '<div style="display:flex;align-items:center;gap:8px;padding:5px 2px;border-bottom:1px solid rgba(255,255,255,0.05);">'
                    + '<span style="font-size:13px;">' + (ok ? '✅' : '❌') + '</span>'
                    + '<span style="font-size:12px;flex:1;">' + ch.label + '</span>'
                    + '<span style="font-size:11px;font-weight:700;' + (ok ? 'color:#4ade80' : 'color:#f87171') + '">' + (ok ? 'OK' : 'FAIL') + '</span>'
                    + '</div>';
            }).join('');
        })();

        const _stateLabel = { granted: '✅ granted', denied: '❌ denied', prompt: '🟡 prompt' };
        const _stateColor = { granted: '#4ade80', denied: '#f87171', prompt: '#fbbf24' };

        // Refreshes the displayed state of supported browser permissions.
        function refreshPermStates() {
            permissionsList.forEach(perm => {
                const el = weRoot().querySelector(`.we47-perm-state[data-perm="${perm}"]`);
                if (!el) return;
                if (_permState[perm] && _permState[perm] !== 'real') {
                    const v = _permState[perm];
                    el.textContent = v === 'block' ? '🔴 blocked' : (_stateLabel[v] || v);
                    el.style.color = v === 'block' ? '#f87171' : (_stateColor[v] || '#fff');
                    return;
                }
                navigator.permissions.query({ name: perm })
                    .then(r => {
                        el.textContent = _stateLabel[r.state] || r.state;
                        el.style.color  = _stateColor[r.state] || '#fff';
                        r.onchange = () => { if (!_permState[perm]) { el.textContent = _stateLabel[r.state] || r.state; el.style.color = _stateColor[r.state] || '#fff'; } };
                    })
                    .catch(() => { el.textContent = 'N/A'; el.style.color = 'rgba(255,255,255,0.3)'; });
            });
        }
        refreshPermStates();

        const _origGUM       = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
        const _origGUMD      = navigator.mediaDevices?.getDisplayMedia?.bind(navigator.mediaDevices);
        const _origGEO       = navigator.geolocation?.getCurrentPosition?.bind(navigator.geolocation);
        const _origWATCH     = navigator.geolocation?.watchPosition?.bind(navigator.geolocation);
        const _origNOTIF     = Notification.requestPermission?.bind(Notification);
        const _origCBRead    = navigator.clipboard?.readText?.bind(navigator.clipboard);
        const _origCBReadAll = navigator.clipboard?.read?.bind(navigator.clipboard);
        const _origCBWrite   = navigator.clipboard?.writeText?.bind(navigator.clipboard);
        const _origCBWriteAll= navigator.clipboard?.write?.bind(navigator.clipboard);
        const _origQuery     = navigator.permissions?.query?.bind(navigator.permissions);
        const _origUSB       = navigator.usb?.requestDevice?.bind(navigator.usb);
        const _origBT        = navigator.bluetooth?.requestDevice?.bind(navigator.bluetooth);
        const _origSerial    = navigator.serial?.requestPort?.bind(navigator.serial);
        const _origMIDI      = navigator.requestMIDIAccess?.bind(navigator);
        const _origWakeLock  = navigator.wakeLock?.request?.bind(navigator.wakeLock);

        // Requests or applies the selected permission-related actions where browser APIs allow them.
        function applyPermissions() {
            const actions = {};
            weRoot().querySelectorAll('[data-perm-spoof]').forEach(sel => {
                actions[sel.dataset.permSpoof] = sel.value || 'real';
            });
            Object.assign(_permState, actions);

            try {
                navigator.permissions.query = (p) => {
                    const action = _permState[p.name];
                    if (!action || action === 'real') return _origQuery(p);
                    if (action === 'block' || action === 'denied') return Promise.resolve({ state: 'denied', onchange: null });
                    return Promise.resolve({ state: action, onchange: null });
                };
            } catch(_) {}

            if (_permState['geolocation'] === 'block' && navigator.geolocation) {
                const _geoErr = { code: 1, message: 'Permission denied by WebEdit', PERMISSION_DENIED: 1 };
                navigator.geolocation.getCurrentPosition = (s, f) => f && f(_geoErr);
                navigator.geolocation.watchPosition = (s, f) => { f && f(_geoErr); return 0; };
            } else if (_origGEO) { navigator.geolocation.getCurrentPosition = _origGEO; navigator.geolocation.watchPosition = _origWATCH; }

            const blockCam = _permState['camera'] === 'block';
            const blockMic = _permState['microphone'] === 'block';
            if (navigator.mediaDevices) {
                if (blockCam || blockMic) {
                    navigator.mediaDevices.getUserMedia = (constraints) => {
                        if (blockCam && constraints?.video) return Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
                        if (blockMic && constraints?.audio) return Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
                        return _origGUM ? _origGUM(constraints) : Promise.reject(new DOMException('N/A', 'NotAllowedError'));
                    };
                    if (blockCam && _origGUMD) navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
                } else {
                    if (_origGUM)  navigator.mediaDevices.getUserMedia    = _origGUM;
                    if (_origGUMD) navigator.mediaDevices.getDisplayMedia = _origGUMD;
                }
            }

            if (_permState['notifications'] === 'block') {
                Notification.requestPermission = () => Promise.resolve('denied');
                try { Object.defineProperty(Notification, 'permission', { get: () => 'denied', configurable: true }); } catch(_) {}
            } else if (_origNOTIF) { Notification.requestPermission = _origNOTIF; }

            if (navigator.clipboard) {
                if (_permState['clipboard-read'] === 'block') {
                    navigator.clipboard.readText = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
                    navigator.clipboard.read     = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
                } else { if (_origCBRead) navigator.clipboard.readText = _origCBRead; if (_origCBReadAll) navigator.clipboard.read = _origCBReadAll; }
                if (_permState['clipboard-write'] === 'block') {
                    navigator.clipboard.writeText = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
                    navigator.clipboard.write     = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
                } else { if (_origCBWrite) navigator.clipboard.writeText = _origCBWrite; if (_origCBWriteAll) navigator.clipboard.write = _origCBWriteAll; }
            }

            if (_permState['usb'] === 'block' && navigator.usb) navigator.usb.requestDevice = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
            else if (_origUSB && navigator.usb) navigator.usb.requestDevice = _origUSB;

            if (_permState['bluetooth'] === 'block' && navigator.bluetooth) navigator.bluetooth.requestDevice = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
            else if (_origBT && navigator.bluetooth) navigator.bluetooth.requestDevice = _origBT;

            if (_permState['serial'] === 'block' && navigator.serial) navigator.serial.requestPort = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
            else if (_origSerial && navigator.serial) navigator.serial.requestPort = _origSerial;

            if (_permState['midi'] === 'block' && navigator.requestMIDIAccess) navigator.requestMIDIAccess = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
            else if (_origMIDI) navigator.requestMIDIAccess = _origMIDI;

            if (_permState['screen-wake-lock'] === 'block' && navigator.wakeLock) navigator.wakeLock.request = () => Promise.reject(new DOMException('Permission denied by WebEdit', 'NotAllowedError'));
            else if (_origWakeLock && navigator.wakeLock) navigator.wakeLock.request = _origWakeLock;

            ['Accelerometer','Gyroscope','Magnetometer','AmbientLightSensor'].forEach(cls => {
                const perm = cls.replace(/([A-Z])/g, (m,l,i) => i ? '-'+l.toLowerCase() : l.toLowerCase());
                if (_permState[perm] === 'block' && typeof window[cls] !== 'undefined') {
                    window[cls].prototype.start = function() { throw new DOMException('Permission denied by WebEdit', 'NotAllowedError'); };
                }
            });

            const blocked = Object.entries(actions).filter(([,v]) => v === 'block').map(([k]) => k);
            const spoofed = Object.entries(actions).filter(([,v]) => v !== 'block' && v !== 'real' && v !== '').map(([k]) => `${k}:${v}`);
            if (blocked.length) notify('🔴 Blocked: ' + blocked.join(', '), 'warning');
            if (spoofed.length) notify('✅ Spoofed: ' + spoofed.join(', '), 'success');
            if (!blocked.length && !spoofed.length) notify('All permissions set to real', 'info');
            refreshPermStates();
        }

        // Resets the UI’s saved permission state and related toggles.
        function resetPermissions() {
            Object.keys(_permState).forEach(k => delete _permState[k]);
            try { if (_origQuery) navigator.permissions.query = _origQuery; } catch(_) {}
            if (_origGEO && navigator.geolocation) { navigator.geolocation.getCurrentPosition = _origGEO; navigator.geolocation.watchPosition = _origWATCH; }
            if (_origGUM  && navigator.mediaDevices) navigator.mediaDevices.getUserMedia = _origGUM;
            if (_origGUMD && navigator.mediaDevices) navigator.mediaDevices.getDisplayMedia = _origGUMD;
            if (_origNOTIF) Notification.requestPermission = _origNOTIF;
            if (navigator.clipboard) {
                if (_origCBRead)     navigator.clipboard.readText  = _origCBRead;
                if (_origCBReadAll)  navigator.clipboard.read      = _origCBReadAll;
                if (_origCBWrite)    navigator.clipboard.writeText = _origCBWrite;
                if (_origCBWriteAll) navigator.clipboard.write     = _origCBWriteAll;
            }
            if (_origUSB    && navigator.usb)       navigator.usb.requestDevice       = _origUSB;
            if (_origBT     && navigator.bluetooth) navigator.bluetooth.requestDevice = _origBT;
            if (_origSerial && navigator.serial)    navigator.serial.requestPort      = _origSerial;
            if (_origMIDI)  navigator.requestMIDIAccess = _origMIDI;
            if (_origWakeLock && navigator.wakeLock) navigator.wakeLock.request = _origWakeLock;
            weRoot().querySelectorAll('[data-perm-spoof]').forEach(sel => sel.value = '');
            notify('All permissions restored to real', 'info');
            refreshPermStates();
        }

        weRoot().querySelector('#be-perm-apply').addEventListener('click', applyPermissions);
        weRoot().querySelector('#be-perm-reset').addEventListener('click', resetPermissions);
        weRoot().querySelector('#be-perm-extended')?.addEventListener('click', function() {
            cfg.tools = cfg.tools || {};
            cfg.tools.extendedPermissions = !cfg.tools.extendedPermissions;
            saveConfig();
            this.classList.toggle('we47-toggle--on', !!cfg.tools.extendedPermissions);
            renderBackend(c);
        });

        // Renders the saved anti-reload entries.
        function renderARList() {
            const entries = load('antireload', []);
            const list = c.querySelector('#be-ar-list');
            if (!list) return;
            list.innerHTML = entries.length === 0
                ? '<div class="we47-empty">No saved entries</div>'
                : entries.map((e, i) => `
                    <div style="display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);">
                        <span style="font-size:10px;padding:2px 7px;border-radius:4px;font-weight:700;background:${e.type==='css'?'rgba(37,99,235,0.2)':'rgba(234,179,8,0.2)'};color:${e.type==='css'?'#60a5fa':'#fbbf24'};">${e.type.toUpperCase()}</span>
                        <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:monospace;opacity:0.65;">${String(e.data).substring(0,40)}</span>
                        <button class="we47-toggle ${e.enabled ? 'we47-toggle--on' : ''}" data-ar-toggle="${i}" style="width:36px;height:20px;"><span class="we47-toggle-knob" style="width:14px;height:14px;top:3px;left:3px;"></span></button>
                        <button class="we47-btn we47-btn--tiny we47-btn--danger" data-ar-del="${i}">✕</button>
                    </div>`).join('');
            list.querySelectorAll('[data-ar-toggle]').forEach(btn => {
                btn.addEventListener('click', function() {
                    const entries2 = load('antireload', []);
                    entries2[parseInt(this.dataset.arToggle)].enabled = !entries2[parseInt(this.dataset.arToggle)].enabled;
                    save('antireload', entries2); renderARList();
                });
            });
            list.querySelectorAll('[data-ar-del]').forEach(btn => {
                btn.addEventListener('click', function() {
                    const entries2 = load('antireload', []);
                    entries2.splice(parseInt(this.dataset.arDel), 1);
                    save('antireload', entries2); renderARList();
                });
            });
        }
        renderARList();

        c.querySelector('#be-ar-save-css').addEventListener('click', () => {
            const code = c.querySelector('#be-inj-code').value.trim();
            if (!code) { notify('Enter CSS/JS in Code Inject first', 'warning'); return; }
            saveAntiReloadEntry('css', code); renderARList(); notify('CSS saved to Anti-Reload');
        });
        c.querySelector('#be-ar-save-js').addEventListener('click', () => {
            const code = c.querySelector('#be-inj-code').value.trim();
            if (!code) { notify('Enter JS in Code Inject first', 'warning'); return; }
            saveAntiReloadEntry('js', code); renderARList(); notify('JS saved to Anti-Reload');
        });

        // Runs the code supplied in the backend injection panel in the selected execution context.
        function runBEInject(code) {
            const target = c.querySelector('#be-inj-target').value;
            const resultEl = c.querySelector('#be-inj-result');
            resultEl.style.display = 'block';
            try {
                let result;
                if (target === 'page') {
                    result = (0, eval)(code);
                } else if (target === 'body') {
                    const s = document.createElement('script'); s.textContent = code;
                    document.body.appendChild(s);
                    result = 'Injected into <body>';
                } else if (target === 'iframe') {
                    const frame = document.querySelector('iframe');
                    if (!frame) { notify('No iFrame on this page', 'warning'); return; }
                    try {
                        result = frame.contentWindow.eval(code);
                    } catch(_) {
                        try {
                            const bridge = frame.contentWindow.__webEditFrameBridge;
                            if (bridge) { result = bridge.eval(code); }
                            else throw new Error('no bridge');
                        } catch(__) {
                            const doc = frame.contentDocument;
                            if (!doc) throw new Error('iFrame is cross-origin — cannot inject');
                            const s = doc.createElement('script'); s.textContent = code;
                            (doc.head || doc.documentElement).appendChild(s);
                            result = 'Injected into iFrame';
                        }
                    }
                } else if (target === 'dev_mode') {
                    const fn = new Function('GM_setValue','GM_getValue','GM_xmlhttpRequest','GM_addStyle','GM_addElement','unsafeWindow', code);
                    result = fn.call(null, GM_setValue, GM_getValue, GM_xmlhttpRequest, GM_addStyle, GM_addElement, unsafeWindow);
                    result = '⚡ ' + (result !== undefined ? String(result).substring(0,500) : 'executed');
                }
                resultEl.style.color = '#4ade80'; resultEl.style.borderColor = 'rgba(34,197,94,0.3)';
                resultEl.textContent = '✅ ' + (result !== undefined ? String(result).substring(0,300) : 'executed');
                notify('Injected!', 'success');
                state.changes.push({ time: new Date().toISOString(), action: 'BE Inject (' + target + '): ' + code.substring(0,40) });
            } catch(e) {
                resultEl.style.color = '#f87171'; resultEl.style.borderColor = 'rgba(239,68,68,0.3)';
                resultEl.textContent = '❌ ' + e.message;
                notify('Error: ' + e.message, 'error');
            }
        }
        c.querySelector('#be-inj-run').addEventListener('click', () => {
            const code = c.querySelector('#be-inj-code').value.trim();
            if (!code) { notify('Enter code', 'warning'); return; }
            runBEInject(code);
        });
        c.querySelector('#be-inj-antireload').addEventListener('click', () => {
            const code = c.querySelector('#be-inj-code').value.trim();
            if (!code) { notify('Enter code', 'warning'); return; }
            saveAntiReloadEntry('js', code); renderARList(); notify('Saved to Anti-Reload');
        });

        if (DEV_MODE === 1) {
            const SAFE_CSP_DIRECTIVES = Object.freeze([
                { key: 'script-src', label: 'script-src (allow unsafe-eval/inline)' },
                { key: 'style-src', label: 'style-src (allow unsafe-inline)' },
                { key: 'frame-src', label: 'frame-src (allow *)' },
                { key: 'img-src', label: 'img-src (allow *)' },
            ]);
            const cspList = c.querySelector('#be-csp-list');
            const cspState = load('cspOverrides', {});
            if (cspList) {
                cspList.innerHTML = SAFE_CSP_DIRECTIVES.map(d => `
                    <div class="we47-toggle-row" style="padding:6px 10px;border:1px solid rgba(255,255,255,0.07);border-radius:8px;">
                        <span style="font-size:12px;font-family:monospace;">${d.label}</span>
                        <button class="we47-toggle ${cspState[d.key] ? 'we47-toggle--on' : ''}" data-csp="${d.key}"><span class="we47-toggle-knob"></span></button>
                    </div>
                `).join('');
                cspList.querySelectorAll('[data-csp]').forEach(btn => {
                    btn.addEventListener('click', function() {
                        cspState[this.dataset.csp] = !cspState[this.dataset.csp];
                        this.classList.toggle('we47-toggle--on', cspState[this.dataset.csp]);
                    });
                });
            }
            c.querySelector('#be-csp-apply')?.addEventListener('click', () => {
                save('cspOverrides', cspState);
                let patched = 0;
                document.querySelectorAll('meta[http-equiv="Content-Security-Policy"]').forEach(meta => {
                    let content = meta.getAttribute('content') || '';
                    SAFE_CSP_DIRECTIVES.forEach(d => {
                        if (!cspState[d.key]) return;
                        const addition = d.key === 'script-src' ? "'unsafe-eval' 'unsafe-inline'"
                            : d.key === 'style-src' ? "'unsafe-inline'" : '*';
                        const re = new RegExp('(' + d.key + '\\s+)([^;]*)', 'i');
                        if (re.test(content)) content = content.replace(re, (m, p1, p2) => p1 + p2 + ' ' + addition);
                        else content += '; ' + d.key + ' ' + addition;
                    });
                    meta.setAttribute('content', content);
                    patched++;
                });
                notify(patched ? ('CSP patched on ' + patched + ' meta tag(s)') : 'No CSP meta tag found on this page', patched ? 'success' : 'warning');
                state.changes.push({ time: new Date().toISOString(), action: 'CSP override applied' });
            });
        }

        c.querySelector('#be-proj-export')?.addEventListener('click', () => {
            const project = {
                webEditVersion: VERSION,
                exportedAt: new Date().toISOString(),
                url: location.href,
                config: cfg,
                changes: state.changes,
                httpLogs: state.httpRequests,
                deletedElements: state.recycleBin,
                antiReload: load('antireload', []),
                cspOverrides: load('cspOverrides', {}),
            };
            downloadJSON(project, 'webedit-project-' + Date.now() + '.json');
            notify('Project exported!');
            state.changes.push({ time: new Date().toISOString(), action: 'Export project' });
        });
        c.querySelector('#be-proj-import')?.addEventListener('click', () => {
            c.querySelector('#be-proj-file').click();
        });
        c.querySelector('#be-proj-file')?.addEventListener('change', function() {
            const file = this.files[0];
            if (!file) return;
            const statusEl = c.querySelector('#be-proj-status');
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const data = JSON.parse(reader.result);
                    if (data.config) {
                        const _safe = Object.assign({}, data.config);
                        delete _safe.customPresets;
                        Object.assign(cfg, _safe); saveConfig();
                    }
                    if (Array.isArray(data.changes)) state.changes = data.changes;
                    if (Array.isArray(data.httpLogs)) state.httpRequests = data.httpLogs;
                    if (Array.isArray(data.deletedElements)) state.recycleBin = data.deletedElements;
                    if (Array.isArray(data.antiReload)) save('antireload', data.antiReload);
                    if (data.cspOverrides) save('cspOverrides', data.cspOverrides);
                    statusEl.textContent = '✅ Project imported (from ' + (data.exportedAt || 'unknown date') + ')';
                    notify('Project imported! Reopen a tab to see restored data.', 'success');
                    state.changes.push({ time: new Date().toISOString(), action: 'Import project' });
                } catch (e) {
                    statusEl.textContent = '❌ Invalid project file: ' + e.message;
                    notify('Import failed: ' + e.message, 'error');
                }
            };
            reader.readAsText(file);
        });
    }

    // Renders the manual HTTP request sender and response display.
    function renderRequestSender(c) {
        const rs = state._rsForm;
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-section-title">📤 Request Sender</div>
                <div class="we47-form-group">
                    <label>Method</label>
                    <select class="we47-select" id="rs-method">
                        ${['GET','POST','PUT','DELETE','PATCH','HEAD'].map(m => `<option${rs.method===m?' selected':''}>${m}</option>`).join('')}
                    </select>
                </div>
                <div class="we47-form-group">
                    <label>URL</label>
                    <input class="we47-input" id="rs-url" placeholder="https://example.com/api" value="${escapeHtml(rs.url)}">
                </div>
                <div class="we47-form-group">
                    <label>Headers (JSON)</label>
                    <textarea class="we47-textarea" id="rs-headers" rows="2" placeholder='{"Content-Type":"application/json"}'>${escapeHtml(rs.headers)}</textarea>
                </div>
                <div class="we47-form-group">
                    <label>Body</label>
                    <textarea class="we47-textarea" id="rs-body" rows="3" placeholder='{"key":"value"}'>${escapeHtml(rs.body)}</textarea>
                </div>
                <button class="we47-btn we47-btn--primary we47-btn--full" id="rs-send">📤 Send Request</button>
                <div id="rs-response" style="margin-top:12px;"></div>
            </div>`;

        ['rs-method','rs-url','rs-headers','rs-body'].forEach(id => {
            c.querySelector('#' + id)?.addEventListener('input', function() {
                state._rsForm[id.replace('rs-', '')] = this.value;
            });
        });
        c.querySelector('#rs-method')?.addEventListener('change', function() {
            state._rsForm.method = this.value;
        });

        c.querySelector('#rs-send').addEventListener('click', async () => {
            const method = c.querySelector('#rs-method').value;
            const url = c.querySelector('#rs-url').value.trim();
            if (!url) { notify('Enter URL', 'warning'); return; }
            let headers = {};
            try { headers = JSON.parse(c.querySelector('#rs-headers').value || '{}'); } catch(_) {}
            const bodyVal = c.querySelector('#rs-body').value;
            const respEl = c.querySelector('#rs-response');
            respEl.innerHTML = '<div class="we47-empty">Sending...</div>';
            try {
                const resp = await fetch(url, { method, headers, body: ['GET','HEAD'].includes(method) ? undefined : bodyVal });
                const text = await resp.text();
                respEl.innerHTML = `<div class="we47-section-title">Response — ${resp.status} ${resp.statusText}</div>
                    <textarea class="we47-textarea" rows="6" readonly style="font-family:monospace;font-size:11px;">${text.substring(0,3000)}</textarea>`;
                notify('Request sent!');
            } catch(e) { respEl.innerHTML = `<div class="we47-empty" style="color:#f87171;">Error: ${e.message}</div>`; }
        });
    }

    // Renders the saved or captured HTTP request list.
    function renderHTTPList() {
        const list = state.httpRequests.filter(r => {
            if (state.interceptType === 'xhr') return r.type === 'xhr';
            if (state.interceptType === 'fetch') return r.type === 'fetch';
            return true;
        }).slice(0, 100);
        if (list.length === 0) return `<div class="we47-empty">${t('http','noRequests')}</div>`;
        return list.map((req, i) => `
            <div class="we47-http-req">
                <div class="we47-http-req-top">
                    <span class="we47-http-method we47-http-method--${req.method.toLowerCase()}">${req.method}</span>
                    <span class="we47-http-type">${req.type.toUpperCase()}</span>
                    <span class="we47-http-status ${parseInt(req.status) >= 400 ? 'we47-http-status--err' : ''}">${req.status}</span>
                    <span class="we47-http-time">${req.time}</span>
                </div>
                <div class="we47-http-url" title="${req.url}">${req.url.substring(0, 60)}${req.url.length > 60 ? '…' : ''}</div>
                <div class="we47-http-actions">
                    <button class="we47-btn we47-btn--tiny" data-req-action="block" data-req-id="${req._id}">🔴 Block</button>
                    <button class="we47-btn we47-btn--tiny" data-req-action="repeat" data-req-id="${req._id}">🔁 Repeat</button>
                    <button class="we47-btn we47-btn--tiny" data-req-action="curl" data-req-id="${req._id}">📋 cURL</button>
                </div>
            </div>
        `).join('');
    }

    // Renders the live HTTP monitoring view.
    function renderHTTPMonitor() {
        const monitor = weRoot().querySelector('#http-monitor');
        if (monitor) monitor.innerHTML = renderHTTPList();
    }

    const drState = { brightness: 100, contrast: 100, sepia: 0, saturation: 100, invert: false };

    // Applies a visual filter intended to improve readability on light or dark pages.
    function applyDarkReaderFilter() {
        if (!drStyleEl) { drStyleEl = document.createElement('style'); drStyleEl.id = 'we47-dr-filter'; document.head.appendChild(drStyleEl); }
        const { brightness, contrast, sepia, saturation, invert } = drState;
        const inv = invert ? 'invert(100%) hue-rotate(180deg)' : '';
        const _hostIdDR = _weShadowHost ? _weShadowHost.id : 'we47-host';
        drStyleEl.textContent = `html { filter: brightness(${brightness}%) contrast(${contrast}%) sepia(${sepia}%) saturate(${saturation}%) ${inv} !important; } img,video,canvas,picture,svg { filter: brightness(${100/brightness*100}%) contrast(${100/contrast*100}%) sepia(0%) saturate(${100/saturation*100}%) ${invert ? 'invert(100%) hue-rotate(180deg)' : ''} !important; } [id="${_hostIdDR}"] { filter: brightness(${100/brightness*100}%) contrast(${100/contrast*100}%) sepia(0%) saturate(${100/saturation*100}%) ${inv} !important; }`;
    }

    // Renders visual controls for page appearance and element styling.
    function renderVisual(c) {
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-section-title">🎨 Theme</div>
                <div class="we47-btn-group">
                    <button class="we47-btn" id="v-dark">🌙 ${t('visual','darkMode')}</button>
                    <button class="we47-btn" id="v-light">☀️ ${t('visual','lightMode')}</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🌗 Display Filter</div>
                <div style="display:flex;flex-direction:column;gap:10px;">
                    <div class="we47-timescale-row">
                        <span style="font-size:12px;width:90px;opacity:0.7;">Brightness</span>
                        <input type="range" class="we47-range" id="v-brightness" min="0" max="200" value="${drState.brightness}">
                        <span class="we47-range-val" id="v-brightness-val">${drState.brightness}%</span>
                    </div>
                    <div class="we47-timescale-row">
                        <span style="font-size:12px;width:90px;opacity:0.7;">Contrast</span>
                        <input type="range" class="we47-range" id="v-contrast" min="0" max="200" value="${drState.contrast}">
                        <span class="we47-range-val" id="v-contrast-val">${drState.contrast}%</span>
                    </div>
                    <div class="we47-timescale-row">
                        <span style="font-size:12px;width:90px;opacity:0.7;">Sepia</span>
                        <input type="range" class="we47-range" id="v-sepia" min="0" max="100" value="${drState.sepia}">
                        <span class="we47-range-val" id="v-sepia-val">${drState.sepia}%</span>
                    </div>
                    <div class="we47-timescale-row">
                        <span style="font-size:12px;width:90px;opacity:0.7;">Saturation</span>
                        <input type="range" class="we47-range" id="v-saturation" min="0" max="200" value="${drState.saturation}">
                        <span class="we47-range-val" id="v-saturation-val">${drState.saturation}%</span>
                    </div>
                    <div class="we47-toggle-row">
                        <span style="font-size:13px;">Invert colors</span>
                        <button class="we47-toggle ${drState.invert ? 'we47-toggle--on' : ''}" id="v-invert"><span class="we47-toggle-knob"></span></button>
                    </div>
                    <div style="display:flex;gap:6px;">
                        <button class="we47-btn we47-btn--primary we47-btn--small" id="v-dr-apply">Apply</button>
                        <button class="we47-btn we47-btn--small" id="v-dr-reset">Reset</button>
                    </div>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🔡 Font</div>
                <div class="we47-btn-group we47-btn-group--row">
                    <button class="we47-btn" id="v-font-up">A+ ${t('visual','fontIncrease')}</button>
                    <button class="we47-btn" id="v-font-down">A- ${t('visual','fontDecrease')}</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🧹 Clean</div>
                <button class="we47-btn we47-btn--full" id="v-remove-ads">🚫 ${t('visual','removeAds')}</button>
                <button class="we47-btn we47-btn--full" id="v-remove-media">🎬 Remove all media</button>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">✨ Effects</div>
                <div class="we47-btn-group">
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">♻️ Recycle Bin (${state.recycleBin.length})</div>
                ${state.recycleBin.length === 0
                    ? '<div class="we47-empty">Recycle bin is empty</div>'
                    : `<div style="display:flex;flex-direction:column;gap:4px;max-height:200px;overflow-y:auto;">
                        ${state.recycleBin.map((item, i) => `
                            <div style="display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">
                                <span style="font-family:monospace;font-size:11px;color:#60a5fa;flex-shrink:0;">${item.tag}</span>
                                ${item.id ? `<span style="font-size:11px;color:#fbbf24;">#${item.id}</span>` : ''}
                                ${item.cls ? `<span style="font-size:11px;color:#4ade80;">.${item.cls}</span>` : ''}
                                <span style="font-size:11px;opacity:0.4;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.text}</span>
                                <span style="font-size:10px;opacity:0.3;">${item.time}</span>
                                ${item.tooLarge
                                    ? `<span class="we47-btn we47-btn--tiny" title="Too large to restore" style="opacity:0.4;cursor:not-allowed;">↩</span>`
                                    : `<button class="we47-btn we47-btn--tiny we47-btn--primary" data-restore="${i}">↩</button>`}
                                <button class="we47-btn we47-btn--tiny we47-btn--danger" data-perma-del="${i}">✕</button>
                            </div>`).join('')}
                       </div>
                       <button class="we47-btn we47-btn--danger we47-btn--small" id="v-recycle-clear" style="margin-top:8px;">🗑 Empty Bin</button>`
                }
            </div>
        `;
        c.querySelector('#v-dark').addEventListener('click', applyDarkMode);
        c.querySelector('#v-light').addEventListener('click', applyLightMode);
        c.querySelector('#v-font-up').addEventListener('click', increaseFonts);
        c.querySelector('#v-font-down').addEventListener('click', decreaseFonts);
        c.querySelector('#v-remove-ads').addEventListener('click', removeAds);
        c.querySelector('#v-remove-media').addEventListener('click', removeAllMedia);

        ['brightness','contrast','sepia','saturation'].forEach(prop => {
            const slider = c.querySelector(`#v-${prop}`);
            const val = c.querySelector(`#v-${prop}-val`);
            slider?.addEventListener('input', function() { drState[prop] = parseInt(this.value); val.textContent = this.value + '%'; });
        });
        c.querySelector('#v-invert')?.addEventListener('click', function() {
            drState.invert = !drState.invert; this.classList.toggle('we47-toggle--on', drState.invert);
        });
        c.querySelector('#v-dr-apply')?.addEventListener('click', () => { applyDarkReaderFilter(); notify('Filter applied'); });
        c.querySelector('#v-dr-reset')?.addEventListener('click', () => {
            drState.brightness = 100; drState.contrast = 100; drState.sepia = 0; drState.saturation = 100; drState.invert = false;
            if (drStyleEl) { drStyleEl.remove(); drStyleEl = null; }
            renderVisual(c); notify('Filter reset', 'info');
        });

        c.querySelectorAll('[data-restore]').forEach(btn => {
            btn.addEventListener('click', function() {
                const item = state.recycleBin[parseInt(this.dataset.restore)];
                if (!item || !item.outerHTML) return;
                try {
                    const tpl = document.createElement('template');
                    tpl.innerHTML = item.outerHTML.trim();
                    const el = tpl.content.firstElementChild;
                    if (!el) { notify('Restore failed: empty element', 'error'); return; }
                    const parent = item.parentSel ? document.querySelector(item.parentSel) : null;
                    if (parent) {
                        const ref = item.nextSibHtml
                            ? Array.from(parent.children).find(ch => ch.outerHTML.startsWith(item.nextSibHtml.substring(0, 40)))
                            : null;
                        parent.insertBefore(el, ref || null);
                    } else {
                        document.body.appendChild(el);
                    }
                    state.recycleBin.splice(parseInt(this.dataset.restore), 1);
                    notify('Element restored ↩');
                    renderVisual(c);
                } catch(err) { notify('Restore failed: ' + err.message, 'error'); }
            });
        });
        c.querySelectorAll('[data-perma-del]').forEach(btn => {
            btn.addEventListener('click', function() {
                state.recycleBin.splice(parseInt(this.dataset.permaDel), 1);
                renderVisual(c);
            });
        });
        c.querySelector('#v-recycle-clear')?.addEventListener('click', () => { state.recycleBin = []; renderVisual(c); notify('Recycle bin cleared', 'info'); });
    }

    // Renders the tools tab, including presets, performance widgets, and page utilities.
    function renderTools(c) {
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-section-title">⏱️ ${t('tools','timeScale')}</div>
                <div class="we47-timescale-row">
                    <input type="range" class="we47-range" id="t-timescale" min="0.1" max="5" step="0.1" value="${state.timeScaleValue}">
                    <span class="we47-range-val" id="t-timescale-val">${state.timeScaleValue}x</span>
                </div>
                <div class="we47-btn-group we47-btn-group--row">
                    <button class="we47-btn we47-btn--small" data-ts="0.25">0.25x</button>
                    <button class="we47-btn we47-btn--small" data-ts="0.5">0.5x</button>
                    <button class="we47-btn we47-btn--small" data-ts="1">1x</button>
                    <button class="we47-btn we47-btn--small" data-ts="2">2x</button>
                    <button class="we47-btn we47-btn--small" data-ts="5">5x</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🔗 ${t('tools','links')}</div>
                <button class="we47-btn ${state.linksDisabled ? 'we47-btn--active' : ''} we47-btn--full" id="t-links">
                    ${state.linksDisabled ? t('tools','enableLinks') : t('tools','disableLinks')}
                </button>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">👁️ Hidden Elements</div>
                <button class="we47-btn ${state.hiddenVisible ? 'we47-btn--active' : ''} we47-btn--full" id="t-hidden">
                    ${state.hiddenVisible ? t('tools','hideHidden') : t('tools','showHidden')}
                </button>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📊 ${t('tools','fpsCounter')} / ${t('tools','fpsLimiter')}</div>
                <div class="we47-btn-group we47-btn-group--row">
                    <button class="we47-btn ${state.fpsElement ? 'we47-btn--active' : ''}" id="t-fps">
                        ${state.fpsElement ? 'Hide FPS' : t('tools','fpsCounter')}
                    </button>
                </div>
                <div class="we47-form-row">
                    <label>FPS Limit</label>
                    <select class="we47-select" id="t-fpslimit">
                        ${[0,30,60,90,120,144].map(v => `<option value="${v}" ${cfg.tools.fpsLimit === v ? 'selected' : ''}>${v === 0 ? 'Unlimited' : v}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📶 ${t('tools','pingCounter')}</div>
                <div class="we47-form-row">
                    <input class="we47-input" id="t-pingurl" placeholder="${t('tools','pingURL')}">
                    <button class="we47-btn ${pingEl ? 'we47-btn--active' : ''}" id="t-ping">
                        ${pingEl ? t('tools','stop') : t('tools','start')}
                    </button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📜 ${t('tools','scriptLoader')}</div>
                <textarea class="we47-textarea" id="t-script" rows="3" placeholder="${t('tools','scriptURL')}"></textarea>
                <button class="we47-btn we47-btn--full" id="t-script-load">${t('tools','loadScript')}</button>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📚 ${t('tools','bibliothek')}</div>
                <div class="we47-btn-group">
                    ${Object.keys(LIBRARIES).map(lib => `<button class="we47-btn we47-btn--small" data-lib="${lib}">${lib}</button>`).join('')}
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🎛️ Presets</div>
                <div style="display:flex;flex-direction:column;gap:6px;">
                    ${Object.entries(BUILTIN_PRESETS).map(([name, p]) => {
                        const active = load('activePresets', []).includes(name);
                        return `
                        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">
                            <div><b style="font-size:13px;">${name}</b><div style="font-size:11px;opacity:0.55;">${p.desc}</div></div>
                            <button class="we47-toggle ${active ? 'we47-toggle--on' : ''}" data-preset="${name}"><span class="we47-toggle-knob"></span></button>
                        </div>`;
                    }).join('')}
                </div>
                <div style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08);">
                    <div style="font-size:12px;opacity:0.6;margin-bottom:6px;">Custom preset</div>
                    <div class="we47-form-row">
                        <input class="we47-input we47-input--small" id="t-preset-name" placeholder="Name">
                    </div>
                    <textarea class="we47-textarea we47-code" id="t-preset-code" rows="3" spellcheck="false" placeholder="// runs when toggled on" style="margin-top:6px;"></textarea>
                    <button class="we47-btn we47-btn--small we47-btn--full" id="t-preset-save" style="margin-top:6px;">💾 Save as Preset</button>
                    <div id="t-preset-custom-list" style="display:flex;flex-direction:column;gap:6px;margin-top:8px;"></div>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🌐 Ping Simulator</div>
                <div style="display:flex;flex-direction:column;gap:8px;">
                    <div class="we47-form-row">
                        <label style="white-space:nowrap;font-size:12px;">Latency ms</label>
                        <input type="range" class="we47-range" id="t-ping-sim-ms" min="0" max="5000" step="50" value="0">
                        <span class="we47-range-val" id="t-ping-sim-val">0ms</span>
                    </div>
                    <div class="we47-toggle-row">
                        <span>Enable Ping Simulation</span>
                        <button class="we47-toggle" id="t-ping-sim-toggle"><span class="we47-toggle-knob"></span></button>
                    </div>
                    <div id="t-ping-sim-status" style="font-size:11px;opacity:0.55;display:none;">⚡ All fetch/XHR delayed by <span id="t-ping-sim-ms-label">0</span>ms</div>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🔋 Battery Simulator</div>
                <div style="display:flex;flex-direction:column;gap:8px;">
                    <div class="we47-form-row">
                        <label style="white-space:nowrap;font-size:12px;">Level</label>
                        <input type="range" class="we47-range" id="t-bat-level" min="0" max="100" value="100">
                        <span class="we47-range-val" id="t-bat-level-val">100%</span>
                    </div>
                    <div class="we47-toggle-row">
                        <span>Charging</span>
                        <button class="we47-toggle we47-toggle--on" id="t-bat-charging"><span class="we47-toggle-knob"></span></button>
                    </div>
                    <button class="we47-btn we47-btn--primary we47-btn--small" id="t-bat-apply">Apply Battery Spoof</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📈 Performance</div>
                <div style="display:flex;flex-direction:column;gap:8px;">
                    <div class="we47-perf-row" style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">
                        <span style="font-size:12px;">🧠 CPU (est. main-thread load)</span>
                        <span id="t-perf-cpu" style="font-family:monospace;font-size:12px;font-weight:600;">--%</span>
                    </div>
                    <div class="we47-perf-row" style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">
                        <span style="font-size:12px;">💾 RAM (JS heap)</span>
                        <span id="t-perf-ram" style="font-family:monospace;font-size:12px;font-weight:600;">--</span>
                    </div>
                    <div class="we47-perf-row" style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">
                        <span style="font-size:12px;">🎮 GPU (renderer)</span>
                        <span id="t-perf-gpu" style="font-family:monospace;font-size:11px;font-weight:600;max-width:220px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">--</span>
                    </div>
                    <div class="we47-perf-row" style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">
                        <span style="font-size:12px;">🖼️ FPS</span>
                        <span id="t-perf-fps" style="font-family:monospace;font-size:12px;font-weight:600;">--</span>
                    </div>
                    <div class="we47-toggle-row">
                        <span>Live monitoring</span>
                        <button class="we47-toggle" id="t-perf-toggle"><span class="we47-toggle-knob"></span></button>
                    </div>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">📦 Export</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                    <button class="we47-btn we47-btn--small" id="t-exp-html">📄 HTML</button>
                    <button class="we47-btn we47-btn--small" id="t-exp-css">🎨 CSS</button>
                    <button class="we47-btn we47-btn--small" id="t-exp-js">⚙️ JS</button>
                    <button class="we47-btn we47-btn--small" id="t-exp-imgs">🖼️ Images</button>
                    <button class="we47-btn we47-btn--small" id="t-exp-site">🌐 Full Site</button>
                    <button class="we47-btn we47-btn--small" id="t-exp-logs">📋 HTTP Logs</button>
                </div>
            <div class="we47-section">
                <div class="we47-section-title">🛡️ Anti-Block <span style="font-size:10px;opacity:0.45;font-weight:400;letter-spacing:0;">3.5.5 stable</span></div>
                <div style="display:flex;flex-direction:column;gap:8px;">
                    <div style="padding:10px 12px;border:1px solid rgba(255,255,255,0.1);border-radius:10px;display:flex;flex-direction:column;gap:8px;">
                        <div class="we47-toggle-row">
                            <div>
                                <b style="font-size:13px;">🔒 Force Mode</b>
                                <div style="font-size:11px;opacity:0.55;margin-top:2px;">CSP bypass · TrustedTypes · Smart SW Manager · Source hiding</div>
                            </div>
                            <button class="we47-toggle ${cfg.antiBlock?.force !== false ? 'we47-toggle--on' : ''}" id="t-ab-force"><span class="we47-toggle-knob"></span></button>
                        </div>
                        </div>
                        <div class="we47-toggle-row">
                            <div>
                                <b style="font-size:13px;">🥷 Stealth Mode</b>
                                <div style="font-size:11px;opacity:0.55;margin-top:2px;">Shadow DOM · MutationObserver filter · Captcha neutralizer · RAF noise</div>
                            </div>
                            <button class="we47-toggle ${cfg.antiBlock?.stealth !== false ? 'we47-toggle--on' : ''}" id="t-ab-stealth"><span class="we47-toggle-knob"></span></button>
                        </div>
                    </div>
                    <div style="padding:10px 12px;border:1px solid rgba(255,255,255,0.1);border-radius:10px;display:flex;flex-direction:column;gap:8px;">
                        <div class="we47-toggle-row">
                            <div>
                                <b style="font-size:13px;">🚫 AdBlock</b>
                                <div style="font-size:11px;opacity:0.55;margin-top:2px;">Network-level ad blocking · DOM removal · Popup blocker</div>
                            </div>
                            <button class="we47-toggle ${cfg.antiBlock?.adBlock ? 'we47-toggle--on' : ''}" id="t-ab-adblock"><span class="we47-toggle-knob"></span></button>
                        </div>
                        <div class="we47-toggle-row">
                            <div>
                                <b style="font-size:13px;">👁️ Anti-Tracking</b>
                                <div style="font-size:11px;opacity:0.55;margin-top:2px;">Canvas/Audio/WebGL noise · Navigator spoof · Analytics block</div>
                            </div>
                            <button class="we47-toggle ${cfg.antiBlock?.tracking ? 'we47-toggle--on' : ''}" id="t-ab-tracking"><span class="we47-toggle-knob"></span></button>
                        </div>
                    </div>
                    <div style="padding:10px 12px;border:1px solid rgba(255,255,255,0.1);border-radius:10px;">
                        <div style="font-size:12px;font-weight:600;margin-bottom:8px;">🌐 Domain Profiles</div>
                        <div style="font-size:11px;opacity:0.55;margin-bottom:8px;">Current: <b>${location.hostname}</b></div>
                        <div id="t-dp-list" style="display:flex;flex-direction:column;gap:4px;max-height:120px;overflow-y:auto;margin-bottom:8px;"></div>
                        <button class="we47-btn we47-btn--small we47-btn--full" id="t-dp-save">💾 Save profile for this domain</button>
                    </div>
                    ${_isHostile ? `<div style="padding:8px 12px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.3);border-radius:8px;font-size:12px;color:#fbbf24;">⚠️ Hostile site detected: ${location.hostname}</div>` : ''}
                    <div style="font-size:11px;opacity:0.4;padding:2px 4px;">Force Mode и Stealth Mode вступают в силу после перезагрузки страницы.</div>
                </div>
            </div>
        `;

        const slider = c.querySelector('#t-timescale');
        const sliderVal = c.querySelector('#t-timescale-val');
        slider.addEventListener('input', function() { sliderVal.textContent = this.value + 'x'; setTimeScale(parseFloat(this.value)); });
        c.querySelectorAll('[data-ts]').forEach(btn => {
            btn.addEventListener('click', function() { const v = parseFloat(this.dataset.ts); slider.value = v; sliderVal.textContent = v + 'x'; setTimeScale(v); });
        });

        c.querySelector('#t-links').addEventListener('click', () => { toggleLinks(); renderTools(c); });
        c.querySelector('#t-hidden').addEventListener('click', () => { toggleHiddenElements(); renderTools(c); });
        c.querySelector('#t-fps').addEventListener('click', () => { if (state.fpsElement) removeFPSCounter(); else initFPSCounter(); renderTools(c); });
        c.querySelector('#t-fpslimit').addEventListener('change', function() {
            cfg.tools.fpsLimit = parseInt(this.value); saveConfig();
            if (state.fpsElement) { removeFPSCounter(); initFPSCounter(); }
        });
        c.querySelector('#t-ping').addEventListener('click', () => { if (pingEl) stopPing(); else startPing(c.querySelector('#t-pingurl').value.trim()); renderTools(c); });
        c.querySelector('#t-script-load').addEventListener('click', () => { loadScript(c.querySelector('#t-script').value.trim()); });
        c.querySelectorAll('[data-lib]').forEach(btn => { btn.addEventListener('click', function() { const url = LIBRARIES[this.dataset.lib]; if (url) { loadScript(url); notify(this.dataset.lib + ' loaded!'); } }); });

        c.querySelectorAll('[data-preset]').forEach(btn => {
            btn.addEventListener('click', function() {
                togglePreset(this.dataset.preset);
                this.classList.toggle('we47-toggle--on');
            });
        });

        // Renders user-defined presets and their activation controls.
        function renderCustomPresets() {
            const list = c.querySelector('#t-preset-custom-list');
            if (!list) return;
            const customs = load('customPresets', {});
            const activeList = load('activePresets', []);
            list.innerHTML = Object.keys(customs).map(name => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">
                    <b style="font-size:12px;">${name}</b>
                    <div style="display:flex;gap:6px;align-items:center;">
                        <button class="we47-toggle ${activeList.includes('custom:' + name) ? 'we47-toggle--on' : ''}" data-custom-toggle="${name}"><span class="we47-toggle-knob"></span></button>
                        <button class="we47-btn-icon" data-custom-del="${name}" title="Delete">×</button>
                    </div>
                </div>
            `).join('') || '<div class="we47-empty" style="font-size:11px;">No custom presets yet</div>';

            list.querySelectorAll('[data-custom-toggle]').forEach(btn => {
                btn.addEventListener('click', function() {
                    const name = this.dataset.customToggle;
                    const key = 'custom:' + name;
                    const activeList2 = load('activePresets', []);
                    const idx = activeList2.indexOf(key);
                    const code = customs[name];
                    try {
                        if (idx === -1) {
                            (0, eval)(code);
                            activeList2.push(key);
                            notify(name + ' enabled', 'success');
                        } else {
                            activeList2.splice(idx, 1);
                            notify(name + " disabled (custom presets don't auto-revert — reload if needed)", 'info', 4000);
                        }
                        save('activePresets', activeList2);
                        this.classList.toggle('we47-toggle--on');
                    } catch (e) { notify('Preset error: ' + e.message, 'error'); }
                });
            });
            list.querySelectorAll('[data-custom-del]').forEach(btn => {
                btn.addEventListener('click', function() {
                    const customs2 = load('customPresets', {});
                    delete customs2[this.dataset.customDel];
                    save('customPresets', customs2);
                    renderCustomPresets();
                });
            });
        }
        renderCustomPresets();

        c.querySelector('#t-preset-save')?.addEventListener('click', () => {
            const name = c.querySelector('#t-preset-name').value.trim();
            const code = c.querySelector('#t-preset-code').value.trim();
            if (!name || !code) { notify('Enter both name and code', 'warning'); return; }
            const customs = load('customPresets', {});
            customs[name] = code;
            save('customPresets', customs);
            c.querySelector('#t-preset-name').value = '';
            c.querySelector('#t-preset-code').value = '';
            notify('Preset "' + name + '" saved');
            renderCustomPresets();
        });

        // Bug #27/#28: pingSimEnabled was local — tab rebuild reset it to false visually
        // while window.fetch stayed patched. Now persisted in state so re-renders sync correctly.
        if (!state._origFetchForSim) state._origFetchForSim = window.fetch;
        const _pingSimOrigFetch = state._origFetchForSim;
        if (state._pingSimEnabled === undefined) state._pingSimEnabled = false;
        if (state._pingSimMs === undefined) state._pingSimMs = 0;

        // Restore visual state on re-render
        const _psToggleBtn = c.querySelector('#t-ping-sim-toggle');
        if (_psToggleBtn && state._pingSimEnabled) _psToggleBtn.classList.add('we47-toggle--on');
        if (c.querySelector('#t-ping-sim-status')) c.querySelector('#t-ping-sim-status').style.display = state._pingSimEnabled ? 'block' : 'none';

        c.querySelector('#t-ping-sim-ms').addEventListener('input', function() {
            state._pingSimMs = parseInt(this.value);
            c.querySelector('#t-ping-sim-val').textContent = state._pingSimMs + 'ms';
            c.querySelector('#t-ping-sim-ms-label').textContent = state._pingSimMs;
        });
        c.querySelector('#t-ping-sim-toggle').addEventListener('click', function() {
            state._pingSimEnabled = !state._pingSimEnabled;
            this.classList.toggle('we47-toggle--on', state._pingSimEnabled);
            c.querySelector('#t-ping-sim-status').style.display = state._pingSimEnabled ? 'block' : 'none';
            if (state._pingSimEnabled) {
                window.fetch = function(...args) {
                    return new Promise((res, rej) => setTimeout(() => _pingSimOrigFetch.apply(window, args).then(res).catch(rej), state._pingSimMs));
                };
                notify('Ping simulation: ' + state._pingSimMs + 'ms', 'warning');
            } else {
                window.fetch = _pingSimOrigFetch;
                notify('Ping simulation disabled', 'info');
            }
        });

        let batCharging = true;
        c.querySelector('#t-bat-level').addEventListener('input', function() {
            c.querySelector('#t-bat-level-val').textContent = this.value + '%';
        });
        c.querySelector('#t-bat-charging').addEventListener('click', function() {
            batCharging = !batCharging;
            this.classList.toggle('we47-toggle--on', batCharging);
        });
        c.querySelector('#t-bat-apply').addEventListener('click', () => {
            const level = parseInt(c.querySelector('#t-bat-level').value) / 100;
            try {
                navigator.getBattery = () => Promise.resolve({
                    charging: batCharging, chargingTime: batCharging ? 0 : Infinity,
                    dischargingTime: batCharging ? Infinity : 3600,
                    level, addEventListener: () => {}, removeEventListener: () => {}
                });
                notify('Battery spoofed: ' + Math.round(level*100) + '% ' + (batCharging ? '⚡' : '🔋'));
            } catch(e) { notify('Error: ' + e.message, 'error'); }
        });

        c.querySelector('#t-exp-html')?.addEventListener('click', exportHTML);
        c.querySelector('#t-exp-css')?.addEventListener('click', exportCSS);
        c.querySelector('#t-exp-js')?.addEventListener('click', exportJS);
        c.querySelector('#t-exp-imgs')?.addEventListener('click', exportImages);
        c.querySelector('#t-exp-site')?.addEventListener('click', exportSite);
        c.querySelector('#t-exp-logs')?.addEventListener('click', exportLogs);

        // Bug #26: perfRAF was local — switching tabs left the RAF running against
        // a destroyed DOM. Persist in state so it survives tab rebuilds and can be cancelled.
        if (state._perfRAF) { cancelAnimationFrame(state._perfRAF); state._perfRAF = null; }
        let perfRAF = null, perfLastTime = performance.now(), perfFrames = 0, perfInterval = null;
        // Reads available WebGL renderer information for the performance panel.
        function updateGPUInfo() {
            const gpuEl = c.querySelector('#t-perf-gpu');
            if (!gpuEl) return;
            try {
                const canvas = document.createElement('canvas');
                const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
                if (!gl) { gpuEl.textContent = 'WebGL unavailable'; return; }
                const dbg = gl.getExtension('WEBGL_debug_renderer_info');
                gpuEl.textContent = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : (gl.getParameter(gl.RENDERER) || 'Unknown');
            } catch(_) { gpuEl.textContent = 'Unavailable'; }
        }
        // Updates the tools panel’s live FPS and memory readings.
        function perfLoop(now) {
            perfFrames++;
            const elapsed = now - perfLastTime;
            if (elapsed >= 1000) {
                const fps = Math.round((perfFrames * 1000) / elapsed);
                const fpsEl = c.querySelector('#t-perf-fps');
                const cpuEl = c.querySelector('#t-perf-cpu');
                if (fpsEl) fpsEl.textContent = fps + ' fps';
                if (cpuEl) {
                    const load = Math.max(0, Math.min(100, Math.round(100 - (fps / 60) * 100)));
                    cpuEl.textContent = load + '%';
                    cpuEl.style.color = load > 60 ? '#f87171' : load > 30 ? '#fbbf24' : '#4ade80';
                }
                perfFrames = 0; perfLastTime = now;
            }
            const ramEl = c.querySelector('#t-perf-ram');
            if (ramEl && performance.memory) {
                const used = (performance.memory.usedJSHeapSize / 1048576).toFixed(1);
                const total = (performance.memory.jsHeapSizeLimit / 1048576).toFixed(0);
                ramEl.textContent = used + ' / ' + total + ' MB';
            } else if (ramEl) {
                ramEl.textContent = 'N/A (Chrome only)';
            }
            perfRAF = requestAnimationFrame(perfLoop);
            state._perfRAF = perfRAF;
        }
        c.querySelector('#t-perf-toggle')?.addEventListener('click', function() {
            const on = this.classList.toggle('we47-toggle--on');
            if (on) {
                updateGPUInfo();
                perfLastTime = performance.now(); perfFrames = 0;
                perfRAF = requestAnimationFrame(perfLoop);
                state._perfRAF = perfRAF;
                notify('Performance monitoring on', 'info');
            } else {
                if (perfRAF) { cancelAnimationFrame(perfRAF); perfRAF = null; state._perfRAF = null; }
                notify('Performance monitoring off', 'info');
            }
        });

        c.querySelector('#t-ab-force')?.addEventListener('click', function() {
            cfg.antiBlock = cfg.antiBlock || {};
            cfg.antiBlock.force = !cfg.antiBlock.force;
            saveConfig();
            const on = !!cfg.antiBlock.force;
            this.classList.toggle('we47-toggle--on', on);
            notify('Force Mode ' + (on ? 'ON' : 'OFF') + ' — reload to apply', 'info', 3000);
        });

        c.querySelector('#t-ab-stealth')?.addEventListener('click', function() {
            cfg.antiBlock = cfg.antiBlock || {};
            cfg.antiBlock.stealth = (cfg.antiBlock.stealth === false) ? true : false;
            saveConfig();
            const on = cfg.antiBlock.stealth !== false;
            this.classList.toggle('we47-toggle--on', on);
            notify('Stealth Mode ' + (on ? 'ON (Shadow DOM: closed)' : 'OFF (Shadow DOM: open)') + ' — reload to apply', 'info', 3500);
        });

        c.querySelector('#t-ab-adblock')?.addEventListener('click', function() {
            cfg.antiBlock = cfg.antiBlock || {};
            cfg.antiBlock.adBlock = !cfg.antiBlock.adBlock;
            saveConfig();
            if (cfg.antiBlock.adBlock) initAdBlock();
            else { stopAdBlock(); notify('AdBlock OFF', 'info'); }
            this.classList.toggle('we47-toggle--on', cfg.antiBlock.adBlock);
        });

        c.querySelector('#t-ab-tracking')?.addEventListener('click', function() {
            cfg.antiBlock = cfg.antiBlock || {};
            cfg.antiBlock.tracking = !cfg.antiBlock.tracking;
            saveConfig();
            if (cfg.antiBlock.tracking) initAntiTracking();
            else stopAntiTracking();
            this.classList.toggle('we47-toggle--on', cfg.antiBlock.tracking);
        });

        // Renders saved per-domain profiles and controls for editing or applying them.
        function renderDomainProfiles() {
            const list = c.querySelector('#t-dp-list');
            if (!list) return;
            const profiles = cfg.antiBlock.domainProfiles || {};
            const keys = Object.keys(profiles);
            if (keys.length === 0) { list.innerHTML = '<div class="we47-empty" style="font-size:11px;padding:8px 0;">No profiles saved</div>'; return; }
            const profileKeys = ['force','stealth','adBlock','tracking'];
            list.innerHTML = keys.map(host => {
                const p = profiles[host];
                const active = Object.entries(p).filter(([,v])=>v===true).map(([k])=>k).join(', ') || 'none';
                const isEditing = state._dpEditing === host;
                return `<div style="border:1px solid rgba(255,255,255,0.08);border-radius:10px;overflow:hidden;margin-bottom:4px;">
                    <div style="display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px;padding:7px 10px;">
                        <div>
                            <div style="font-family:monospace;font-size:12px;">${host}</div>
                            <div style="font-size:10px;opacity:0.45;margin-top:2px;">${active}</div>
                        </div>
                        <div style="display:flex;gap:4px;">
                            <button class="we47-btn we47-btn--tiny" data-dp-link="${host}" title="Open site">🔗</button>
                            <button class="we47-btn we47-btn--tiny ${isEditing ? 'we47-btn--active' : ''}" data-dp-toggle-edit="${host}" title="Edit">✏️</button>
                            <button class="we47-btn we47-btn--tiny we47-btn--primary" data-dp-apply="${host}" title="Apply">▶</button>
                            <button class="we47-btn we47-btn--tiny we47-btn--danger" data-dp-del="${host}" title="Delete">✕</button>
                        </div>
                    </div>
                    ${isEditing ? `
                    <div style="padding:8px 10px;border-top:1px solid rgba(255,255,255,0.06);background:rgba(255,255,255,0.02);">
                        ${profileKeys.map(k => `
                        <div class="we47-toggle-row" style="padding:4px 0;">
                            <span style="font-size:12px;font-family:monospace;">${k}</span>
                            <button class="we47-toggle ${p[k] ? 'we47-toggle--on' : ''}" data-dp-key="${k}" data-dp-host="${host}" style="transform:scale(0.8);"><span class="we47-toggle-knob"></span></button>
                        </div>`).join('')}
                        <button class="we47-btn we47-btn--primary we47-btn--small we47-btn--full" data-dp-save="${host}" style="margin-top:6px;">💾 Save</button>
                    </div>` : ''}
                </div>`;
            }).join('');

            // state._dpEditing preserved across re-renders

            list.querySelectorAll('[data-dp-link]').forEach(btn => {
                btn.addEventListener('click', () => window.open('https://' + btn.dataset.dpLink, '_blank'));
            });
            list.querySelectorAll('[data-dp-toggle-edit]').forEach(btn => {
                btn.addEventListener('click', () => {
                    state._dpEditing = state._dpEditing === btn.dataset.dpToggleEdit ? null : btn.dataset.dpToggleEdit;
                    renderDomainProfiles();
                });
            });
            list.querySelectorAll('[data-dp-apply]').forEach(btn => btn.addEventListener('click', function() {
                const p = profiles[this.dataset.dpApply];
                if (p) { Object.assign(cfg.antiBlock, p); saveConfig(); notify('Profile applied: ' + this.dataset.dpApply, 'success'); }
            }));
            list.querySelectorAll('[data-dp-del]').forEach(btn => btn.addEventListener('click', function() {
                deleteDomainProfile(this.dataset.dpDel); renderDomainProfiles();
            }));
            list.querySelectorAll('[data-dp-key]').forEach(btn => {
                btn.addEventListener('click', function() {
                    const host = this.dataset.dpHost;
                    const key = this.dataset.dpKey;
                    profiles[host] = profiles[host] || {};
                    profiles[host][key] = !profiles[host][key];
                    this.classList.toggle('we47-toggle--on', !!profiles[host][key]);
                });
            });
            list.querySelectorAll('[data-dp-save]').forEach(btn => btn.addEventListener('click', function() {
                const host = this.dataset.dpSave;
                saveDomainProfile(host, profiles[host]);
                state._dpEditing = null;
                renderDomainProfiles();
            }));
        }
        renderDomainProfiles();
        c.querySelector('#t-dp-save')?.addEventListener('click', () => {
            const profile = {
                adBlock:  cfg.antiBlock.adBlock  || false,
                tracking: cfg.antiBlock.tracking || false,
                force:    cfg.antiBlock.force    !== false,
                stealth:  cfg.antiBlock.stealth  !== false,
            };
            saveDomainProfile(location.hostname, profile);
            renderDomainProfiles();
        });

    }

    // Builds the DOM explorer tree and connects its selection, editing, and drag-and-drop actions.
    function renderExplorer(c) {
        c.innerHTML = `
            <div class="we47-section" style="margin-bottom:0;">
                <div class="we47-section-title">🗂️ DOM Explorer 2.0</div>
                <div class="we47-form-row" style="margin-bottom:6px;">
                    <input class="we47-input we47-input--small" id="ex-filter" placeholder="tag / #id / .class">
                    <button class="we47-btn we47-btn--small" id="ex-refresh">🔄</button>
                    <button class="we47-btn we47-btn--small" id="ex-collapse-all">⊟</button>
                </div>
                <div id="ex-tree" style="max-height:240px;overflow-y:auto;font-family:monospace;font-size:12px;line-height:1.5;border:1px solid rgba(255,255,255,0.08);border-radius:8px;padding:6px;"></div>
            </div>
            <div class="we47-section" style="margin-top:6px;">
                <div class="we47-section-title">🔎 Properties</div>
                <div id="ex-props" style="font-size:12px;">
                    <div class="we47-empty">Select an element above</div>
                </div>
            </div>
        `;

        const tree  = c.querySelector('#ex-tree');
        const props = c.querySelector('#ex-props');
        let exSelected = null;
        let exNodeMap  = [];
        let dragSrc    = null;

        // Creates the readable label used for a node in the DOM tree.
        function nodeLabel(el) {
            let s = `<span style="color:#60a5fa;">${el.tagName.toLowerCase()}</span>`;
            if (el.id)     s += `<span style="color:#fbbf24;">#${escapeHtml(el.id)}</span>`;
            if (typeof el.className === 'string' && el.className.trim())
                s += `<span style="color:#4ade80;">.${escapeHtml(el.className.trim().split(/\s+/).slice(0,2).join('.'))}</span>`;
            const txt = (el.childNodes.length === 1 && el.firstChild.nodeType === 3)
                ? (el.textContent || '').trim().substring(0, 24) : '';
            if (txt) s += `<span style="opacity:0.35;margin-left:4px;">"${txt}"</span>`;
            return s;
        }

        // Recursively builds DOM-tree markup, applying the current filter and tracking node indices.
        function buildTree(el, depth, filter) {
            if ((depth || 0) > 50) return '';
            // Bug #13: no total node cap — pages with 10k+ elements caused full freeze.
            // Bail out early once the map exceeds 2000 nodes.
            if (exNodeMap.length > 2000) return '';
            if (el.id === _WE_HOST_ID) return '';
            if (['SCRIPT','STYLE','META','LINK'].includes(el.tagName)) return '';
            const plainLabel = el.tagName.toLowerCase() + (el.id ? '#'+el.id : '') +
                (typeof el.className === 'string' && el.className.trim() ? '.'+el.className.trim().split(/\s+/)[0] : '');
            const matches = !filter || plainLabel.toLowerCase().includes(filter.toLowerCase());
            const childrenHTML = Array.from(el.children).map(ch => buildTree(ch, depth+1, filter)).join('');
            if (!matches && !childrenHTML) return '';
            const idx = exNodeMap.length;
            exNodeMap.push(el);
            const hasKids = el.children.length > 0;
            const highlight = matches && filter ? 'background:rgba(74,175,255,0.15);border-radius:3px;' : '';
            return `<div class="we47-ex-node" data-idx="${idx}" draggable="true"
                style="padding-left:${depth*12}px;padding:2px 4px 2px ${depth*12+4}px;border-radius:5px;cursor:pointer;display:flex;align-items:center;gap:4px;">
                <span class="we47-ex-toggle" data-idx="${idx}"
                    style="display:inline-block;width:14px;text-align:center;cursor:pointer;opacity:${hasKids?'0.7':'0.2'};flex-shrink:0;">${hasKids?'▸':'·'}</span>
                <span class="we47-ex-label" data-idx="${idx}" style="${highlight}flex:1;">${nodeLabel(el)}</span>
            </div>
            <div class="we47-ex-children" data-parent="${idx}" style="display:none;">${childrenHTML}</div>`;
        }

        // Rebuilds the current list or view from its latest state.
        function render() {
            exNodeMap = [];
            const filter = (c.querySelector('#ex-filter')?.value || '').trim();
            tree.innerHTML = buildTree(document.documentElement, 0, filter) ||
                '<div class="we47-empty">No matches</div>';
            bindTreeEvents();
        }

        // Connects event handlers for expanding, selecting, editing, and moving nodes in the DOM tree.
        function bindTreeEvents() {
            tree.querySelectorAll('.we47-ex-toggle').forEach(tog => {
                tog.addEventListener('click', function(e) {
                    e.stopPropagation();
                    const idx = this.dataset.idx;
                    const kids = tree.querySelector(`.we47-ex-children[data-parent="${idx}"]`);
                    if (!kids || !kids.innerHTML.trim()) return;
                    const open = kids.style.display !== 'none';
                    kids.style.display = open ? 'none' : 'block';
                    this.textContent = open ? '▸' : '▾';
                });
            });

            tree.querySelectorAll('.we47-ex-label').forEach(lbl => {
                lbl.addEventListener('click', function(e) {
                    e.stopPropagation();
                    const el = exNodeMap[parseInt(this.dataset.idx)];
                    if (el) selectNode(el, this);
                });
            });

            tree.querySelectorAll('.we47-ex-label').forEach(lbl => {
                lbl.addEventListener('dblclick', function(e) {
                    e.stopPropagation();
                    const el = exNodeMap[parseInt(this.dataset.idx)];
                    if (!el) return;
                    inlineEditAttr(el, this);
                });
            });

            tree.querySelectorAll('.we47-ex-node').forEach(node => {
                node.addEventListener('dragstart', function(e) {
                    dragSrc = exNodeMap[parseInt(this.dataset.idx)];
                    e.dataTransfer.effectAllowed = 'move';
                    this.style.opacity = '0.5';
                });
                node.addEventListener('dragend', function() {
                    this.style.opacity = '';
                });
                node.addEventListener('dragover', function(e) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    this.style.outline = '1px dashed #4af';
                });
                node.addEventListener('dragleave', function() {
                    this.style.outline = '';
                });
                node.addEventListener('drop', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.style.outline = '';
                    const dropTarget = exNodeMap[parseInt(this.dataset.idx)];
                    if (!dragSrc || !dropTarget || dragSrc === dropTarget) return;
                    if (dropTarget.contains(dragSrc)) return;
                    const cmd = WECommands.moveElement(dragSrc, dropTarget, null);
                    weExecute(cmd);
                    render();
                    notify('Element moved', 'success', 1500);
                });
            });
        }

        // Opens an inline editor for the selected element’s attributes.
        function inlineEditAttr(el, labelSpan) {
            const attrs = Array.from(el.attributes || []);
            const overlay = createOverlay('we47-ex-inline-edit', false);
            const body = overlay.querySelector('.we47-overlay-body');
            overlay.querySelector('.we47-overlay-title').textContent = 'Edit <' + el.tagName.toLowerCase() + '>';
            body.innerHTML = `
                <div class="we47-form-group">
                    <label>Attributes</label>
                    <div id="ex-attr-list" style="display:flex;flex-direction:column;gap:4px;margin-bottom:10px;">
                        ${attrs.map((a,i) => `
                        <div style="display:flex;gap:6px;align-items:center;">
                            <input class="we47-input we47-input--small" style="width:90px;" value="${a.name}" data-attr-name="${i}">
                            <input class="we47-input we47-input--small" style="flex:1;" value="${escapeHtml(a.value)}" data-attr-val="${i}">
                            <button class="we47-btn we47-btn--tiny we47-btn--danger" data-attr-del="${a.name}">✕</button>
                        </div>`).join('')}
                    </div>
                    <div style="display:flex;gap:6px;">
                        <input class="we47-input we47-input--small" id="ex-new-attr-name" placeholder="attr" style="width:90px;">
                        <input class="we47-input we47-input--small" id="ex-new-attr-val" placeholder="value" style="flex:1;">
                        <button class="we47-btn we47-btn--small" id="ex-attr-add">+</button>
                    </div>
                </div>
                <div class="we47-form-group">
                    <label>Text Content</label>
                    <input class="we47-input" id="ex-text-content" value="${(el.children.length === 0 ? (el.textContent||'') : '').substring(0,200)}">
                </div>
                <div class="we47-overlay-actions">
                    <button class="we47-btn we47-btn--primary" id="ex-attr-apply">✓ Apply</button>
                    <button class="we47-btn we47-overlay-close">Cancel</button>
                </div>`;

            body.querySelectorAll('[data-attr-del]').forEach(btn => {
                btn.addEventListener('click', function() {
                    const cmd = WECommands.removeAttribute(el, this.dataset.attrDel);
                    weExecute(cmd);
                    overlay.remove(); render();
                });
            });

            body.querySelector('#ex-attr-add')?.addEventListener('click', () => {
                const name = body.querySelector('#ex-new-attr-name').value.trim();
                const val  = body.querySelector('#ex-new-attr-val').value;
                if (!name) return;
                weExecute(WECommands.setAttribute(el, name, val));
                overlay.remove(); render();
            });

            body.querySelector('#ex-attr-apply')?.addEventListener('click', () => {
                // Bug #36: `attrs` was a snapshot from overlay open time — a second Apply
                // after a delete/add left attrs stale and indices mismatched. Re-read from
                // the live DOM so each Apply works on the current attribute set.
                const liveAttrs = Array.from(el.attributes || []);
                liveAttrs.forEach((a, i) => {
                    const nameEl = body.querySelector(`[data-attr-name="${i}"]`);
                    const valEl  = body.querySelector(`[data-attr-val="${i}"]`);
                    if (!nameEl || !valEl) return;
                    const newName = nameEl.value.trim();
                    const newVal  = valEl.value;
                    if (newName !== a.name) {
                        weExecute(WECommands.removeAttribute(el, a.name));
                        weExecute(WECommands.setAttribute(el, newName, newVal));
                    } else if (newVal !== a.value) {
                        weExecute(WECommands.setAttribute(el, a.name, newVal));
                    }
                });
                const newText = body.querySelector('#ex-text-content')?.value;
                if (el.children.length === 0 && newText !== undefined && newText !== el.textContent) {
                    weExecute(WECommands.setText(el, newText));
                }
                overlay.remove(); render(); notify('Attributes updated', 'success');
            });

            weRoot().appendChild(overlay);
        }

        // Selects a DOM node and refreshes the property details shown in the explorer.
        function selectNode(el, labelEl) {
            if (exSelected) {
                exSelected.style.outline = '';
                exSelected.style.outlineOffset = '';
            }
            tree.querySelectorAll('.we47-ex-label').forEach(l => l.style.background = '');

            exSelected = el;
            el.style.outline = '2px solid #4af';
            el.style.outlineOffset = '2px';
            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            if (labelEl) labelEl.style.background = 'rgba(74,175,255,0.18)';

            const rect    = el.getBoundingClientRect();
            const cs      = getComputedStyle(el);
            const attrs   = Array.from(el.attributes || []);

            const keyStyles = ['display','position','width','height','margin','padding','color','background','font-size','z-index','overflow'];

            props.innerHTML = `
                <div style="font-family:monospace;font-weight:700;font-size:13px;margin-bottom:8px;color:#60a5fa;">&lt;${el.tagName.toLowerCase()}&gt;</div>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:10px;">
                    <div style="padding:5px 8px;border:1px solid rgba(255,255,255,0.08);border-radius:6px;">
                        <div style="font-size:10px;opacity:0.5;margin-bottom:2px;">SIZE</div>
                        <div style="font-family:monospace;font-size:12px;">${Math.round(rect.width)} × ${Math.round(rect.height)}</div>
                    </div>
                    <div style="padding:5px 8px;border:1px solid rgba(255,255,255,0.08);border-radius:6px;">
                        <div style="font-size:10px;opacity:0.5;margin-bottom:2px;">POSITION</div>
                        <div style="font-family:monospace;font-size:12px;">${Math.round(rect.left)}, ${Math.round(rect.top)}</div>
                    </div>
                </div>

                ${attrs.length > 0 ? `
                <div style="margin-bottom:10px;">
                    <div style="font-size:10px;opacity:0.5;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:5px;">ATTRIBUTES</div>
                    <div style="display:flex;flex-direction:column;gap:3px;">
                        ${attrs.map(a => `
                        <div style="display:flex;gap:6px;align-items:center;padding:3px 0;border-bottom:1px solid rgba(255,255,255,0.05);">
                            <span style="font-family:monospace;font-size:11px;color:#fbbf24;flex-shrink:0;min-width:60px;">${a.name}</span>
                            <input class="we47-input we47-input--small" style="flex:1;font-size:11px;" value="${escapeHtml(a.value)}" data-inline-attr="${a.name}">
                        </div>`).join('')}
                    </div>
                </div>` : ''}

                <div style="margin-bottom:10px;">
                    <div style="font-size:10px;opacity:0.5;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:5px;">COMPUTED STYLES</div>
                    <div style="display:flex;flex-direction:column;gap:2px;max-height:100px;overflow-y:auto;">
                        ${keyStyles.map(prop => `
                        <div style="display:flex;gap:6px;align-items:center;padding:2px 0;border-bottom:1px solid rgba(255,255,255,0.04);">
                            <span style="font-family:monospace;font-size:10px;color:#60a5fa;flex-shrink:0;min-width:80px;">${prop}</span>
                            <span style="font-family:monospace;font-size:10px;opacity:0.65;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${cs[prop]||'—'}</span>
                        </div>`).join('')}
                    </div>
                </div>

                <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;">
                    <button class="we47-btn we47-btn--small" id="ex-edit-attr">⚙️ Edit Attrs</button>
                    <button class="we47-btn we47-btn--small" id="ex-edit-text">✏️ Text</button>
                    <button class="we47-btn we47-btn--small" id="ex-edit-css">🎨 CSS</button>
                    <button class="we47-btn we47-btn--small" id="ex-edit-html">📝 HTML</button>
                    <button class="we47-btn we47-btn--small" id="ex-clone">📋 Clone</button>
                    <button class="we47-btn we47-btn--small we47-btn--danger" id="ex-delete">🗑</button>
                </div>

                <div style="margin-top:6px;">
                    <div style="font-size:10px;opacity:0.5;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:5px;">ADD ATTRIBUTE</div>
                    <div style="display:flex;gap:5px;">
                        <input class="we47-input we47-input--small" id="ex-add-attr-name" placeholder="attr" style="width:80px;">
                        <input class="we47-input we47-input--small" id="ex-add-attr-val" placeholder="value" style="flex:1;">
                        <button class="we47-btn we47-btn--small" id="ex-add-attr">+</button>
                    </div>
                </div>
            `;

            props.querySelectorAll('[data-inline-attr]').forEach(inp => {
                inp.addEventListener('change', function() {
                    weExecute(WECommands.setAttribute(el, this.dataset.inlineAttr, this.value));
                    notify('Attr updated', 'success', 1200);
                });
            });

            props.querySelector('#ex-add-attr')?.addEventListener('click', () => {
                const name = props.querySelector('#ex-add-attr-name').value.trim();
                const val  = props.querySelector('#ex-add-attr-val').value;
                if (!name) return;
                weExecute(WECommands.setAttribute(el, name, val));
                selectNode(el, labelEl);
                notify('Attr added', 'success', 1200);
            });

            props.querySelector('#ex-edit-attr')?.addEventListener('click', () => inlineEditAttr(el, labelEl));
            props.querySelector('#ex-edit-css')?.addEventListener('click', () => openCodeEditor('css', el));
            props.querySelector('#ex-edit-html')?.addEventListener('click', () => openCodeEditor('html', el));
            props.querySelector('#ex-clone')?.addEventListener('click', () => {
                const clone = el.cloneNode(true);
                weExecute(WECommands.createElement(clone, el.parentNode));
                render(); notify('Cloned', 'success', 1500);
            });
            props.querySelector('#ex-delete')?.addEventListener('click', () => {
                weExecute(WECommands.removeElement(el));
                exSelected = null;
                props.innerHTML = '<div class="we47-empty">Select an element above</div>';
                render();
                notify(t('notify','deleted'));
            });
        }

        c.querySelector('#ex-refresh').addEventListener('click', render);
        c.querySelector('#ex-collapse-all')?.addEventListener('click', () => {
            tree.querySelectorAll('.we47-ex-children').forEach(ch => { ch.style.display = 'none'; });
            tree.querySelectorAll('.we47-ex-toggle').forEach(tog => {
                if (tog.textContent === '▾') tog.textContent = '▸';
            });
        });
        c.querySelector('#ex-filter').addEventListener('input', render);
        render();
    }

    // Renders the advanced or potentially disruptive actions panel.
    function renderDanger(c) {
        c.innerHTML = `
            <div class="we47-danger-warning">${t('danger','dangerWarning')}</div>
            <div class="we47-section">
                <div class="we47-section-title">💥 ${t('danger','dangerZone') || 'Danger Zone'}</div>
                <div class="we47-btn-group">
                    <button class="we47-btn we47-btn--danger we47-btn--full" id="d-nuke">${t('danger','nuke')}</button>
                    <button class="we47-btn we47-btn--danger we47-btn--full" id="d-delete">${t('danger','deleteContent')}</button>
                    <button class="we47-btn we47-btn--danger we47-btn--full" id="d-scripts">${t('danger','removeScripts')}</button>
                    <button class="we47-btn we47-btn--danger we47-btn--full ${frozen ? 'we47-btn--active' : ''}" id="d-freeze">
                        ${frozen ? t('danger','unfreeze') : t('danger','freeze')}
                    </button>
                    <button class="we47-btn we47-btn--full" id="d-clean">${t('danger','cleanSite')}</button>
                </div>
            </div>
        `;
        c.querySelector('#d-nuke').addEventListener('click', function() {
            if (this.dataset.confirm) {
                // Second click — execute
                document.documentElement.innerHTML = '<h1 style="font:bold 48px/1.2 sans-serif;text-align:center;margin-top:20vh;color:#f87171">💀 Page nuked by WebEdit</h1>';
                return;
            }
            this.textContent = t('danger','nukeConfirm'); this.dataset.confirm = '1';
            setTimeout(() => { if (this) { this.textContent = t('danger','nuke'); delete this.dataset.confirm; } }, 3000);
        });
        c.querySelector('#d-delete').addEventListener('click', function() {
            if (this.dataset.confirm) {
                // Second click — execute
                try { document.body.innerHTML = ''; } catch(_) {}
                notify('Site content deleted', 'success');
                delete this.dataset.confirm;
                this.textContent = t('danger','deleteContent');
                return;
            }
            this.textContent = '⚠️ ' + t('danger','confirmAction') + '?'; this.dataset.confirm = '1';
            setTimeout(() => { if (this) { this.textContent = t('danger','deleteContent'); delete this.dataset.confirm; } }, 3000);
        });
        c.querySelector('#d-scripts').addEventListener('click', () => { removeAllScripts(); });
        c.querySelector('#d-freeze').addEventListener('click', () => { toggleFreeze(); renderDanger(c); });
        c.querySelector('#d-clean').addEventListener('click', () => { cleanSite(); });
    }

    // Renders the compatibility, privacy, and anti-block settings, including warnings for settings that modify browser-visible behavior.
    function renderAntiBlock(c) {
        const ab = cfg.antiBlock || {};
        const isHostileNow = isHostileRuntime();
        const expanded = c._abExpanded || false;

        if (!cfg.antiBlock.fpProfile) {
            const seed = Math.random().toString(36).substring(2, 10);
            const UAs = [
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15',
                'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0',
            ];
            const WGLVendors   = ['Intel Inc.','NVIDIA Corporation','AMD','Apple Inc.','Google Inc. (NVIDIA)'];
            const WGLRenderers = ['Intel Iris OpenGL Engine','NVIDIA GeForce RTX 3060','AMD Radeon RX 6700 XT','Apple M2','ANGLE (NVIDIA GeForce GTX 1080 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)'];
            const h = s => { let v = 0; for (const ch of s) v = (Math.imul(31, v) + ch.charCodeAt(0)) | 0; return Math.abs(v); };
            const pick = (arr, salt) => arr[h(seed + salt) % arr.length];
            cfg.antiBlock.fpProfile = { seed, ua: pick(UAs,'ua'), wglVendor: pick(WGLVendors,'wglv'), wglRenderer: pick(WGLRenderers,'wglr'), canvasNoise: ((h(seed+'cn')%8)+1) };
            saveConfig();
        }
        const fp = cfg.antiBlock.fpProfile;

        const DEFAULT_HOSTILE = [
            'meet.google.com','teams.microsoft.com','zoom.us','webex.com','whereby.com','skype.com',
            'discord.com','slack.com','notion.so','figma.com','miro.com','monday.com','asana.com',
            'jira.atlassian.com','confluence.atlassian.com','salesforce.com','hubspot.com',
            'banking.','online.sberbank.ru','online.tinkoff.ru','gosuslugi.ru',
            'mail.google.com','outlook.live.com','office.com','sharepoint.com',
        ];
        if (!ab.hostileList) { ab.hostileList = [...DEFAULT_HOSTILE]; cfg.antiBlock.hostileList = ab.hostileList; saveConfig(); }

        const tog = (id, on) => `<button class="we47-toggle ${on ? 'we47-toggle--on' : ''}" id="${id}"><span class="we47-toggle-knob"></span></button>`;
        const row = (label, desc, id, on, disabled, warn) => `
            <div class="we47-toggle-row" style="${disabled ? 'opacity:0.35;pointer-events:none;' : ''}">
                <div>
                    <b style="font-size:12px;">${label}${warn ? ' <span style="font-size:10px;color:#f87171;">⚠️</span>' : ''}</b>
                    ${desc ? `<div style="font-size:10px;opacity:0.5;margin-top:2px;">${desc}</div>` : ''}
                </div>
                ${tog(id, on)}
            </div>`;

        c.innerHTML = `
            <div class="we47-section">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                    <div class="we47-section-title" style="margin:0;">🛡 Anti-Block</div>
                    <span style="font-size:10px;padding:2px 8px;border-radius:5px;background:rgba(99,102,241,0.2);color:#a5b4fc;">v${ab.version || '3.5.5'}</span>
                </div>
                ${isHostileNow && !ab.alwaysHostile && !ab.disableHostileList ? `
                <div style="margin-top:8px;padding:7px 10px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.3);border-radius:8px;font-size:11px;color:#fbbf24;">
                    Hostile site: <b>${location.hostname}</b> — щадящий режим активен
                </div>` : ''}
            </div>

            <div class="we47-section">
                ${row('Force Mode', 'Нонс-инжект в CSP · SRI strip · GM_webRequest', 'ab-force', ab.force !== false)}
                ${row('Stealth Mode', 'MO фильтр · PerformanceObserver · HoneypotShield · Gap Patches', 'ab-stealth', ab.stealth !== false)}
                ${row('AdBlock', 'Блокировка рекламных сетей на уровне fetch/XHR', 'ab-adblock', !!ab.adBlock)}
                ${row('Anti-Tracking', 'Strip UTM · spoof referrer · block Beacon API', 'ab-tracking', !!ab.tracking)}

                <button class="we47-btn we47-btn--small" id="ab-advanced-toggle" style="width:100%;margin-top:10px;">
                    ${expanded ? '▲ Свернуть' : '▼ Расширенные настройки'}
                </button>
            </div>

            ${expanded ? `
            <div class="we47-section" id="ab-advanced">
                <div class="we47-section-title">🔧 Расширенные</div>
                ${row('Anti-Bot', 'Нейтрализация DataDome · Akamai · PerimeterX · CF Challenge', 'ab-antibot', !!ab.antiBot)}
                ${row('WebRTC Protection', 'Блок утечки IP через RTCPeerConnection', 'ab-webrtc', !!ab.webrtcProtect)}
                <div style="height:1px;background:rgba(255,255,255,0.06);margin:10px 0;"></div>
                ${row('Always Hostile', 'Щадящий режим на всех сайтах', 'ab-always-hostile', !!ab.alwaysHostile, !!ab.disableHostileList)}
                ${row('Disable Hostile List', 'Полная сила везде — без щадения', 'ab-disable-hostile', !!ab.disableHostileList, !!ab.alwaysHostile, true)}
                ${ab.disableHostileList ? `<div style="margin-top:6px;padding:6px 10px;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);border-radius:8px;font-size:11px;color:#fca5a5;">Reload to apply</div>` : ''}

                <div style="margin-top:12px;">
                    <div class="we47-toggle-row" style="margin-bottom:${ab.fingerprintProtect ? '10px' : '0'};">
                        <div>
                            <b style="font-size:12px;">Fingerprint Protection</b>
                            <div style="font-size:10px;opacity:0.5;margin-top:2px;">Canvas · WebGL · UA — уникальный профиль на инстанс</div>
                        </div>
                        ${tog('ab-fp', !!ab.fingerprintProtect)}
                    </div>
                    ${ab.fingerprintProtect ? `
                    <div style="font-size:10px;padding:8px 10px;background:rgba(99,102,241,0.08);border-radius:8px;line-height:2;">
                        <div style="display:flex;align-items:center;gap:8px;">
                            <span>Seed: <code style="color:#a5b4fc;font-size:11px;">${fp.seed}</code></span>
                            <button class="we47-btn we47-btn--tiny" id="ab-fp-regen">🔄 Regen</button>
                            <button class="we47-btn we47-btn--tiny we47-btn--danger" id="ab-restore-all" title="Restore all Anti-Block patches to native">↩ Restore All</button>
                        </div>
                        <div style="opacity:0.6;font-size:9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">UA: ${fp.ua.substring(0,60)}…</div>
                        <div>WebGL: <span style="opacity:0.6;">${fp.wglVendor}</span></div>
                        <div>Canvas noise: <span style="opacity:0.6;">level ${fp.canvasNoise}/8</span></div>
                    </div>` : ''}
                </div>

                <div style="margin-top:12px;font-size:11px;font-weight:600;opacity:0.5;margin-bottom:6px;">Hostile List</div>
                <div id="ab-hostile-list" style="display:flex;flex-direction:column;gap:3px;max-height:150px;overflow-y:auto;margin-bottom:8px;"></div>
                <div style="display:flex;gap:6px;">
                    <input class="we47-input we47-input--small" id="ab-hostile-new" placeholder="example.com" style="flex:1;">
                    <button class="we47-btn we47-btn--small we47-btn--primary" id="ab-hostile-add">+ Add</button>
                </div>
                <button class="we47-btn we47-btn--small" id="ab-hostile-reset" style="margin-top:6px;width:100%;">Reset to defaults</button>
            </div>` : ''}

            <div class="we47-section">
                <div style="font-size:10px;opacity:0.3;text-align:center;line-height:1.7;">
                    Force / Stealth — reload to apply · остальное применяется сразу
                </div>
            </div>
        `;

        const abToggle = (id, key, needsReload, warn, onCb) => {
            c.querySelector('#' + id)?.addEventListener('click', function() {
                cfg.antiBlock[key] = !cfg.antiBlock[key];
                saveConfig();
                this.classList.toggle('we47-toggle--on', !!cfg.antiBlock[key]);
                const on = !!cfg.antiBlock[key];
                if (warn && on) notify(warn, 'warning', 3500);
                else notify(key + (on ? ' ON' : ' OFF') + (needsReload ? ' — reload to apply' : ''), on ? 'success' : 'info', 2000);
                if (onCb) onCb(on);
                if (['alwaysHostile','disableHostileList','fingerprintProtect'].includes(key)) renderAntiBlock(c);
            });
        };

        abToggle('ab-force',   'force',   true);
        abToggle('ab-stealth', 'stealth', true);
        abToggle('ab-adblock', 'adBlock', false, null, on => { if (on) initAdBlock?.(); else stopAdBlock?.(); });
        abToggle('ab-tracking','tracking', false, null, on => { if (on) initAntiTracking?.(); else stopAntiTracking?.(); });

        c.querySelector('#ab-advanced-toggle')?.addEventListener('click', () => {
            c._abExpanded = !expanded;
            renderAntiBlock(c);
        });

        if (expanded) {
            abToggle('ab-antibot',        'antiBot',           false, null, on => { if (on) initAntiBot?.(); else { if (initAntiBot._mouseSpoofer) { clearInterval(initAntiBot._mouseSpoofer); initAntiBot._mouseSpoofer = null; } initAntiBot._done = false; } });
            abToggle('ab-webrtc',         'webrtcProtect',     false, null, on => { if (on) initWebRTCProtect?.(); });
            abToggle('ab-always-hostile', 'alwaysHostile',     true);
            abToggle('ab-disable-hostile','disableHostileList',true, 'Hostile List DISABLED — Anti-Block без щадения везде');
            abToggle('ab-fp',             'fingerprintProtect',false, null, on => { if (on) initFingerprintProtect?.(); });

            c.querySelector('#ab-fp-regen')?.addEventListener('click', () => {
                delete cfg.antiBlock.fpProfile;
                saveConfig(); renderAntiBlock(c);
                notify('New fingerprint profile generated', 'success');
            });

            c.querySelector('#ab-restore-all')?.addEventListener('click', () => {
                if (!confirm('Restore all Anti-Block patches to native? Page may need reload for some patches to fully reset.')) return;
                try { _weAB._restoreAll?.(); } catch(_) {}
                notify('↩ All patches restored to native', 'success', 3500);
            });

            // Renders and updates the configurable list of hosts treated as restricted or sensitive.
            function renderHostileListAB() {
                const list = c.querySelector('#ab-hostile-list');
                if (!list) return;
                if (!ab.hostileList.length) { list.innerHTML = '<div style="font-size:11px;opacity:0.4;padding:4px 0;">Список пуст</div>'; return; }
                list.innerHTML = ab.hostileList.map((domain, i) => `
                    <div style="display:flex;align-items:center;gap:6px;padding:3px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.07);">
                        <span style="flex:1;font-size:11px;font-family:monospace;">${domain}</span>
                        <button class="we47-btn we47-btn--tiny we47-btn--danger" data-ab-hostile-remove="${i}">x</button>
                    </div>`).join('');
                list.querySelectorAll('[data-ab-hostile-remove]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        ab.hostileList.splice(parseInt(btn.dataset.abHostileRemove), 1);
                        cfg.antiBlock.hostileList = ab.hostileList;
                        saveConfig(); renderHostileListAB();
                    });
                });
            }
            renderHostileListAB();

            c.querySelector('#ab-hostile-add')?.addEventListener('click', () => {
                const inp = c.querySelector('#ab-hostile-new');
                const val = inp?.value.trim();
                if (val && !ab.hostileList.includes(val)) {
                    ab.hostileList.push(val);
                    cfg.antiBlock.hostileList = ab.hostileList;
                    saveConfig(); inp.value = ''; renderHostileListAB();
                }
            });
            c.querySelector('#ab-hostile-reset')?.addEventListener('click', () => {
                cfg.antiBlock.hostileList = [...DEFAULT_HOSTILE];
                ab.hostileList = cfg.antiBlock.hostileList;
                saveConfig(); renderHostileListAB();
                notify('Hostile list reset', 'info');
            });
        }
    }

    // Renders the main settings panel and connects its controls to the saved configuration.
    function renderSettings(c) {
        c.innerHTML = `
            <div class="we47-section">
                <div class="we47-section-title">🌍 ${t('settings','language')}</div>
                <div class="we47-btn-group we47-btn-group--row">
                    <button class="we47-btn ${cfg.lang === 'en' ? 'we47-btn--active' : ''}" data-lang="en">EN</button>
                    <button class="we47-btn ${cfg.lang === 'ru' ? 'we47-btn--active' : ''}" data-lang="ru">RU</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🎨 ${t('settings','theme')}</div>
                <div class="we47-btn-group we47-btn-group--row">
                    <button class="we47-btn ${cfg.theme === 'dark' ? 'we47-btn--active' : ''}" data-theme="dark">🌙 Dark</button>
                    <button class="we47-btn ${cfg.theme === 'light' ? 'we47-btn--active' : ''}" data-theme="light">☀️ Light</button>
                    <button class="we47-btn ${cfg.theme === 'glass' ? 'we47-btn--active' : ''}" data-theme="glass">💎 Glass</button>
                    <button class="we47-btn ${cfg.theme === 'neon' ? 'we47-btn--active' : ''}" data-theme="neon">⚡ Neon</button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🖱️ ${t('settings','draggable')}</div>
                <div class="we47-toggle-row">
                    <span>${t('settings','draggable')}</span>
                    <button class="we47-toggle ${cfg.draggable ? 'we47-toggle--on' : ''}" id="s-draggable"><span class="we47-toggle-knob"></span></button>
                </div>
                <div class="we47-toggle-row">
                    <span>⛶ Fullscreen mode</span>
                    <button class="we47-toggle ${cfg.fullscreen ? 'we47-toggle--on' : ''}" id="s-fullscreen"><span class="we47-toggle-knob"></span></button>
                </div>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">⌨️ ${t('settings','hotkeys')}</div>
                <div class="we47-form-group">
                    <label>${t('settings','hotkeyToggle')}</label>
                    <input class="we47-input" id="s-hk-toggle" value="${cfg.hotkeys.toggle}">
                </div>
                <button class="we47-btn we47-btn--full" id="s-hk-save">${t('settings','save')}</button>
            </div>
            <div class="we47-section">
                <div class="we47-section-title">🧪 ${t('settings','beta')}</div>
                <div style="font-size:11px;opacity:0.55;margin-bottom:10px;">CSS Create, JS Advanced, Syntax Highlight, Preview Changes — enabled automatically.</div>
                <div style="padding:10px 12px;border:1px solid rgba(99,220,130,0.25);border-radius:10px;background:rgba(99,220,130,0.06);">
                    <div style="margin-bottom:4px;">
                        <b style="font-size:13px;">🛡️ Anti-Block 3.5.5 <span style="font-size:10px;background:rgba(99,220,130,0.2);color:#4ade80;padding:1px 6px;border-radius:4px;font-weight:600;">STABLE</span></b>
                        <div style="font-size:11px;opacity:0.55;margin-top:2px;">GM_webRequest (nonce inject) · Nonce Chain (1→2→3→4) · Fetch Proxy · SRI Filter · CSP Report Spoof · Stealth · HoneypotShield · Gap Patches</div>
                    </div>
                    <div style="font-size:10px;padding:5px 8px;background:rgba(99,220,130,0.08);border:1px solid rgba(99,220,130,0.2);border-radius:6px;color:#86efac;line-height:1.5;">
                        ✅ Все подсистемы стабильны. Враждебные домены (Meet, Teams, Zoom) автоматически исключены из fetch-proxy.
                    </div>
                </div>
            </div>


            <div class="we47-section">
                <button class="we47-btn we47-btn--danger we47-btn--full" id="s-reset">${t('settings','resetAll')}</button>
            </div>
            </div>
        `;

        c.querySelectorAll('[data-lang]').forEach(btn => { btn.addEventListener('click', function() { cfg.lang = this.dataset.lang; saveConfig(); switchTab('settings'); }); });

        c.querySelectorAll('[data-theme]').forEach(btn => {
            btn.addEventListener('click', function() {
                cfg.theme = this.dataset.theme; saveConfig();
                const panel = weRoot().querySelector('#we47-container');
                if (panel) panel.className = 'we47 we47--' + cfg.theme;
                renderSettings(c);
            });
        });

        c.querySelector('#s-draggable').addEventListener('click', function() {
            cfg.draggable = !cfg.draggable; saveConfig();
            this.classList.toggle('we47-toggle--on', cfg.draggable);
            const container = weRoot().querySelector('#we47-container');
            let header = weRoot().querySelector('#we47-header');
            if (container && header) {
                const newHeader = header.cloneNode(true);
                header.parentNode.replaceChild(newHeader, header);
                header = newHeader;
                header.querySelector('#we47-close')?.addEventListener('click', toggleUI);
                header.querySelector('#we47-minimize')?.addEventListener('click', () => {
                    const content2 = weRoot().querySelector('#we47-content');
                    const tabs2 = weRoot().querySelector('#we47-tabs');
                    const minimized = content2.style.display === 'none';
                    content2.style.display = minimized ? '' : 'none';
                    tabs2.style.display = minimized ? '' : 'none';
                });
                if (cfg.draggable && !cfg.fullscreen) {
                    makeDraggable(container, header);
                    header.style.cursor = 'move';
                } else {
                    header.style.cursor = 'default';
                }
            }
            notify(cfg.draggable ? 'Drag enabled' : 'Drag disabled', 'info');
        });

        c.querySelector('#s-fullscreen')?.addEventListener('click', function() {
            cfg.fullscreen = !cfg.fullscreen; saveConfig();
            const container = weRoot().querySelector('#we47-container');
            const header = weRoot().querySelector('#we47-header');
            if (container) {
                if (cfg.fullscreen) {
                    if (header) { header.style.cursor = 'default'; header.style.pointerEvents = 'none'; header.style.userSelect = 'none'; }
                    container.style.cssText = 'position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;width:100vw!important;height:100vh!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(0,0,0,0.6)!important;backdrop-filter:blur(4px)!important;z-index:2147483645!important;';
                    const panel = container.querySelector('.we47-panel');
                    if (panel) { panel.style.width = 'calc(100vw - 80px)'; panel.style.maxWidth = '1200px'; panel.style.height = 'calc(100vh - 80px)'; panel.style.maxHeight = 'none'; panel.style.borderRadius = '20px'; }
                    setTimeout(() => { if (header) header.style.pointerEvents = 'auto'; }, 50);
                } else {
                    if (header) { header.style.cursor = cfg.draggable ? 'move' : 'default'; header.style.pointerEvents = ''; header.style.userSelect = ''; }
                    container.style.cssText = 'position:fixed;top:20px;right:20px;z-index:2147483645;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.5;';
                    const panel = container.querySelector('.we47-panel');
                    if (panel) { panel.style.width = ''; panel.style.maxWidth = ''; panel.style.height = ''; panel.style.maxHeight = ''; panel.style.borderRadius = ''; }
                    if (cfg.draggable) makeDraggable(container, header);
                }
            }
            this.classList.toggle('we47-toggle--on', cfg.fullscreen);
        });

        c.querySelector('#s-hk-save').addEventListener('click', () => { cfg.hotkeys.toggle = c.querySelector('#s-hk-toggle').value.trim() || 'F7'; saveConfig(); notify(t('notify','saved')); });

        c.querySelector('#s-reset').addEventListener('click', function() {
            if (this.dataset.confirm) {
                Object.assign(cfg, JSON.parse(JSON.stringify(DEFAULT_CONFIG))); saveConfig(); notify(t('notify','reset')); renderSettings(c);
            } else {
                this.textContent = '⚠️ Confirm reset?'; this.dataset.confirm = '1';
                setTimeout(() => { if (this) { this.textContent = t('settings','resetAll'); delete this.dataset.confirm; } }, 3000);
            }
        });
    }

    // Creates a reusable modal overlay for editors and secondary dialogs.
    function createOverlay(id, wide) {
        const overlay = document.createElement('div');
        overlay.className = 'we47-overlay we47--' + (cfg.theme || 'dark');
        overlay.id = id;
        overlay.innerHTML = `
            <div class="we47-overlay-panel" ${wide ? 'style="width:min(900px,96vw);"' : ''}>
                <div class="we47-overlay-header">
                    <span class="we47-overlay-title">WebEdit ${VERSION}</span>
                    <button class="we47-btn-icon we47-overlay-close">×</button>
                </div>
                <div class="we47-overlay-body"></div>
            </div>
        `;
        overlay.querySelector('.we47-overlay-close').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', function(e) { if (e.target === overlay) overlay.remove(); });
        return overlay;
    }

    // Escapes HTML-sensitive characters before text is inserted into markup.
    function escapeHtml(s) {
        return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }

    // Serializes data as formatted JSON and downloads it as a file.
    function downloadJSON(data, filename) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    }

    // Converts an rgb()/rgba()-style color string to a hexadecimal color value.
    function rgbToHex(rgb) {
        if (!rgb) return null;
        // Bug #12: 'transparent' and rgba(...,0) both resolve to #000000 which,
        // if applied, turns a transparent background black. Return null so callers
        // can skip the colour input or leave it at its default.
        if (rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return null;
        const match = rgb.match(/\d+/g);
        if (!match || match.length < 3) return null;
        return '#' + match.slice(0, 3).map(n => parseInt(n).toString(16).padStart(2, '0')).join('');
    }

    // Registers the configured keyboard shortcuts for common WebEdit actions.
    function initHotkeys() {
        document.addEventListener('keydown', function(e) {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            const key = (e.altKey ? 'Alt+' : '') + (e.ctrlKey ? 'Ctrl+' : '') + (e.shiftKey ? 'Shift+' : '') + e.key;

            if ((key === 'Ctrl+z' || key === 'Ctrl+Z') && !e.altKey) {
                e.preventDefault();
                weUndo();
                return;
            }
            if (key === 'Ctrl+y' || key === 'Ctrl+Y' || key === 'Ctrl+Shift+z' || key === 'Ctrl+Shift+Z') {
                e.preventDefault();
                weRedo();
                return;
            }

            if (key === cfg.hotkeys.toggle || e.key === 'F7') {
                e.preventDefault();
                if (!state.consoleUnlocked) { notify('Type WebEdit in console first!', 'warning'); return; }
                toggleUI();
            }
            if (e.key === 'F7' && !state.consoleUnlocked) { e.preventDefault(); notify('Type WebEdit in console first!', 'warning'); }
            if (key === 'Alt+w' || key === 'Alt+W') {
                e.preventDefault();
                if (!state.consoleUnlocked) { notify('Type WebEdit in console first!', 'warning'); return; }
                toggleUI();
            }

            if (key === 'Alt+z' || key === 'Alt+Z') {
                e.preventDefault();
                if (!state.consoleUnlocked) { notify('Type WebEdit in console first!', 'warning'); return; }
                const container = weRoot().querySelector('#we47-container');
                if (container) {
                    container.style.top = '20px';
                    container.style.left = 'auto';
                    container.style.right = '20px';
                    container.style.bottom = 'auto';
                    notify('WebEdit position reset ↖', 'info');
                }
            }

            if (key === 'Alt+x' || key === 'Alt+X') {
                e.preventDefault();
                if (!state.consoleUnlocked) { notify('Type WebEdit in console first!', 'warning'); return; }
                notify('WebEdit restarting...', 'warning', 1500);
                setTimeout(() => {
                    resetPageEffects();
                    weDestroyShadowRoot();
                    state.isOpen = false;
                    state.deleteMode = false;
                    state.createActive = false;
                    stopDeleteMode();
                    stopPicker();
                    if (createClickHandler) deactivateCreate();
                    createUI();
                    injectStyles();
                    const container = weRoot().querySelector('#we47-container');
                    if (container) {
                        container.style.top = '20px';
                        container.style.right = '20px';
                        container.style.left = 'auto';
                        container.style.display = 'block';
                        state.isOpen = true;
                    }
                    notify('WebEdit restarted ✓', 'success');
                }, 300);
            }

            if (e.key === 'Escape') {
                if (state.deleteMode) stopDeleteMode();
                if (pickerCallback) stopPicker();
                if (state.createActive) deactivateCreate();
            }
        });
    }

    // Registers the console-facing WebEdit API and checks how its setup was invoked.
    function setupConsoleCommand() {
        const _isFromConsole = () => {
            try {
                const stack = new Error().stack || '';
                const lines = stack.split('\n').filter(l =>
                    l.trim() &&
                    !l.includes('setupConsoleCommand') &&
                    !l.includes('_isFromConsole') &&
                    !l.includes('get WebEdit') &&
                    !l.includes('at Object.get')
                );
                // Bug #43: '\0' never appears in a real stack trace, so the old check
                // always passed — meaning any page script in the stack would block access.
                // Instead, exclude lines that contain the userscript manager URL or the
                // current page origin, so only a pure-console call (no page-script frame)
                // passes. We consider a line "from the page" if it has an http(s) URL that
                // is NOT a browser-extension URL and NOT the userscript itself.
                const _scriptSrc = (() => { try { return document.currentScript?.src || ''; } catch(_) { return ''; } })();
                const hasPageScript = lines.some(l =>
                    /https?:\/\//.test(l) &&
                    !/moz-extension:\/\/|chrome-extension:\/\//.test(l) &&
                    (_scriptSrc ? !l.includes(_scriptSrc) : !l.includes('userscript'))
                );
                if (hasPageScript) return false;
                return true;
            } catch(_) {
                return false;
            }
        };

        const _decoy = Object.freeze({
            toString: () => '[object WebEdit]',
            valueOf:  () => 0,
        });

        Object.defineProperty(unsafeWindow, 'WebEdit', {
            get() {
                if (!_isFromConsole()) {
                    return _decoy;
                }

                if (state.consoleUnlocked) return '✅ Already unlocked — press F7 or Alt+W';
                state.consoleUnlocked = true;

                const api = Object.freeze({
                    toggle:        toggleUI,
                    version:       VERSION,
                    codename:      CODENAME,
                    cfg,
                    state,
                    WRC,
                    notify:        (msg, type, dur) => notify(msg, type, dur),
                    switchTab:     (tab) => switchTab(tab),
                    exportProject: () => ({
                        webEditVersion: VERSION, exportedAt: new Date().toISOString(), url: location.href,
                        config: cfg, changes: state.changes, httpLogs: state.httpRequests,
                    }),
                });
                try {
                    Object.defineProperty(unsafeWindow, 'webEdit', {
                        value: api, writable: true, configurable: false, enumerable: false
                    });
                } catch(_) { unsafeWindow.webEdit = api; }

                const lang = cfg.lang === 'ru' ? 'ru' : 'en';
                const messages = {
                    en: [
                        '%c⚡ WebEdit ' + VERSION,
                        `%c━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
                        `%c✅ Loaded & Ready`,
                        `%c🎮 Press F7 or Alt+W to open the menu`,
                        `%c🛡️ Anti-Block ${CODENAME} | 🔗 WebRequestChain | ✏️ DOM Editor`,
                        `%c━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
                    ],
                    ru: [
                        '%c⚡ WebEdit ' + VERSION,
                        `%c━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
                        `%c✅ Загружен и готов к работе`,
                        `%c🎮 Нажми F7 или Alt+W для открытия меню`,
                        `%c🛡️ Anti-Block ${CODENAME} | 🔗 WebRequestChain | ✏️ DOM Editor`,
                        `%c━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
                    ]
                };
                const styles = [
                    'background:linear-gradient(135deg,#667eea,#764ba2);color:#fff;padding:10px 24px;font-size:22px;font-weight:bold;border-radius:8px;',
                    'color:#555;font-size:12px;',
                    'color:#4caf50;font-size:14px;font-weight:bold;',
                    'color:#667eea;font-size:14px;',
                    'color:#888;font-size:12px;',
                    'color:#555;font-size:12px;',
                ];
                messages[lang].forEach((msg, i) => _weAB.console.log(msg, styles[i]));

                const _managerLines = {
                    full: {
                        en: [`%c✅ ${_manager.name} detected — WebEdit running at 100%`, 'color:#4caf50;font-weight:bold;font-size:13px;'],
                        ru: [`%c✅ Обнаружен ${_manager.name} — WebEdit работает на 100%`, 'color:#4caf50;font-weight:bold;font-size:13px;'],
                    },
                    partial: {
                        en: [`%c⚠️ ${_manager.name} detected — For full functionality use Tampermonkey (GM_webRequest not supported, network-level CSP bypass disabled)`, 'color:#f59e0b;font-weight:bold;font-size:12px;'],
                        ru: [`%c⚠️ Обнаружен ${_manager.name} — Для полного использования установите Tampermonkey (GM_webRequest недоступен, обход CSP на уровне сети отключён)`, 'color:#f59e0b;font-weight:bold;font-size:12px;'],
                    },
                    limited: {
                        en: [`%c❌ ${_manager.name} detected — Most features will not work. Please install Tampermonkey`, 'color:#ef4444;font-weight:bold;font-size:13px;'],
                        ru: [`%c❌ Обнаружен ${_manager.name} — Большинство функций не будет работать. Установите Tampermonkey`, 'color:#ef4444;font-weight:bold;font-size:13px;'],
                    },
                };
                const _ml = _managerLines[_manager.level][lang];
                _weAB.console.log(_ml[0], _ml[1]);
                if (_manager.level === 'limited') {
                    _weAB.console.log('%c→ https://www.tampermonkey.net/', 'color:#667eea;font-size:12px;text-decoration:underline;');
                }

                return '✅ Unlocked! Press F7 or Alt+W';
            },
            configurable: false, enumerable: false,
        });
    }

    const _isTopFrame = (window.self === window.top);

    let _inited = false;
    // Application entry point: perform setup in dependency order, then expose the interface.
    // Initializes configuration, UI, monitors, interceptors, and event handlers according to the saved settings.
    function init() {
        if (_inited) return;
        if (!_isTopFrame) {
            return;
        }

        createUI();
        initHTTPInterceptor();
        initHotkeys();
        setupConsoleCommand();

        if (cfg.tools?.fpsCounter)    initFPSCounter();
        if (cfg.tools?.memoryMonitor) initMemoryMonitor();

        cfg.antiBlock = cfg.antiBlock || {};
        if (cfg.antiBlock.force           === undefined) cfg.antiBlock.force           = true;
        if (cfg.antiBlock.stealth         === undefined) cfg.antiBlock.stealth         = true;
        if (cfg.antiBlock.networkHooks    === undefined) cfg.antiBlock.networkHooks    = true;
        if (cfg.antiBlock.adBlock         === undefined) cfg.antiBlock.adBlock         = false;
        if (cfg.antiBlock.tracking        === undefined) cfg.antiBlock.tracking        = false;
        if (cfg.antiBlock.antiBot         === undefined) cfg.antiBlock.antiBot         = false;
        if (cfg.antiBlock.webrtcProtect   === undefined) cfg.antiBlock.webrtcProtect   = false;
        if (cfg.antiBlock.fingerprintProtect === undefined) cfg.antiBlock.fingerprintProtect = false;
        if (cfg.antiBlock.domainProfiles  === undefined) cfg.antiBlock.domainProfiles  = {};
        if (cfg.antiBlock.alwaysHostile   === undefined) cfg.antiBlock.alwaysHostile   = false;
        if (cfg.antiBlock.disableHostileList === undefined) cfg.antiBlock.disableHostileList = false;
        if (cfg.tools.gpuOffload === undefined) cfg.tools.gpuOffload = false;
        saveConfig();

        applyDomainProfile();

        if (cfg.antiBlock.adBlock)             initAdBlock?.();
        if (cfg.antiBlock.tracking) initAntiTracking?.();
        if (cfg.antiBlock.antiBot)             initAntiBot?.();
        if (cfg.antiBlock.webrtcProtect)       initWebRTCProtect?.();
        if (cfg.antiBlock.fingerprintProtect)  initFingerprintProtect?.();

        if (cfg.tools.gpuOffload)    applyGPUOffload();

        applyAntiReload();

        _weAB.console.log(
            '%c⚡ WebEdit ' + VERSION,
            'background:linear-gradient(135deg,#667eea,#764ba2);color:#fff;padding:6px 16px;border-radius:6px;font-weight:bold;',
            '— Type WebEdit in console to unlock | v' + VERSION
        );
        _inited = true;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
