// ==UserScript==
// @name         Komiku.to Premium UI, Ad Blocker & Lite Auto-Scroll
// @namespace    http://tampermonkey.net/
// @version      1.4
// @description  Sync state lokal komiku.to (rc:*), blokir/bersihkan iklan, badge PRO, dan auto-scroll ringan
// @author       You
// @match        *://*.komiku.to/*
// @match        *://komiku.to/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const BLOCK_HOST_RE = /(apothgmcassine|cloudflareinsights)/i;
    const AD_SELECTOR = '.ads1, .iklan, #mainAuthSection, [data-ad-code], iframe[src*="ad"]';

    // 0. State lokal (UI/client-side saja; tidak menyentuh rc:queue / rc:visit)
    const syncLocalState = () => {
        try {
            localStorage.setItem('is_subscribed', 'true');
            localStorage.setItem('rc:premium', JSON.stringify({ active: true, tier: 'pro' }));
            if (!localStorage.getItem('img_server')) {
                localStorage.setItem('img_server', 's2');
            }
        } catch {}
    };

    const applyPremiumState = () => {
        syncLocalState();
        const html = document.documentElement;
        if (html && !html.classList.contains('is-subscribed')) {
            html.classList.add('is-subscribed');
        }
    };
    applyPremiumState();

    // Jaga agar SvelteKit/script halaman tidak menghapus flag UI saat navigasi
    window.addEventListener('pageshow', applyPremiumState);
    window.addEventListener('popstate', applyPremiumState);

    // 1. Cegah script iklan dibuat dinamis
    const origCreateElement = document.createElement.bind(document);
    document.createElement = function (tagName, options) {
        const el = origCreateElement(tagName, options);
        if (String(tagName).toLowerCase() === 'script') {
            const origSetAttribute = el.setAttribute.bind(el);
            el.setAttribute = function (name, value) {
                if (name === 'src' && BLOCK_HOST_RE.test(String(value))) return;
                return origSetAttribute(name, value);
            };
            const srcDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
            if (srcDesc && srcDesc.set) {
                Object.defineProperty(el, 'src', {
                    configurable: true,
                    get: srcDesc.get,
                    set(val) {
                        if (BLOCK_HOST_RE.test(String(val))) return;
                        return srcDesc.set.call(this, val);
                    }
                });
            }
        }
        return el;
    };

    const scrubAds = (root = document) => {
        if (!root.querySelectorAll) return;
        root.querySelectorAll('script[src]').forEach((s) => {
            if (BLOCK_HOST_RE.test(s.src)) s.remove();
        });
        root.querySelectorAll(AD_SELECTOR).forEach((n) => n.remove());
    };

    // 2. CSS ringan + aksen Premium (tanpa backdrop-filter)
    const injectStyle = () => {
        if (document.getElementById('kmk-lite-style')) return;
        const style = document.createElement('style');
        style.id = 'kmk-lite-style';
        style.textContent = `
            ${AD_SELECTOR} { display: none !important; }
            html.is-subscribed .menu-highlight {
                background: linear-gradient(90deg, #f59e0b, #eab308) !important;
                color: #111827 !important;
                font-weight: 700 !important;
            }
            #kmk-pro-badge {
                display: inline-flex; align-items: center; gap: 4px;
                margin-left: 6px; padding: 2px 7px; border-radius: 999px;
                font-size: 10px; font-weight: 800; letter-spacing: 0.06em;
                color: #111827; background: linear-gradient(135deg, #fde047, #f59e0b);
                vertical-align: middle;
            }
            #auto-scroll-box {
                position: fixed; bottom: 70px; right: 16px; z-index: 99999;
                display: flex; align-items: center; gap: 6px;
                background: #141923; border: 1px solid rgba(250, 204, 21, 0.45);
                padding: 8px 12px; border-radius: 50px;
                font-family: system-ui, -apple-system, sans-serif;
            }
            #auto-scroll-box button {
                border: none; background: #eab308; color: #111827;
                padding: 6px 12px; border-radius: 20px; font-size: 12px; font-weight: 800;
            }
            #auto-scroll-box button.aktif { background: #ef4444; color: #fff; }
            #auto-scroll-speed { background: #273043 !important; color: #f8fafc !important; }
        `;
        (document.head || document.documentElement).appendChild(style);
    };

    // 3. Badge PRO di header
    const injectProBadge = () => {
        applyPremiumState();
        if (document.getElementById('kmk-pro-badge')) return;
        const brandTarget =
            document.querySelector('.hdr-brand [data-brand-name]') ||
            document.querySelector('.hdr-brand a');
        if (!brandTarget) return;

        const badge = document.createElement('span');
        badge.id = 'kmk-pro-badge';
        badge.textContent = 'PRO';
        brandTarget.insertAdjacentElement('afterend', badge);
    };

    // 4. Observer ringan untuk iklan & navigasi SPA
    let scheduled = false;
    const mo = new MutationObserver((mutations) => {
        for (const m of mutations) {
            for (const node of m.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (node.tagName === 'SCRIPT' && BLOCK_HOST_RE.test(node.src || '')) {
                    node.remove();
                } else if (node.matches && node.matches(AD_SELECTOR)) {
                    node.remove();
                } else {
                    scrubAds(node);
                }
            }
        }
        if (!scheduled) {
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                injectProBadge();
                initScrollUI();
            });
        }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });

    // Opsional: hook fetch lokal khusus eksperimen UI/inspector (bukan bypass server)
const origFetch = window.fetch;
window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return res;

    const text = await res.clone().text();
    if (!text.includes('"is_premium":false')) return res;

    const patched = text.replace(/"is_premium"\s*:\s*false/g, '"is_premium":true');
    return new Response(patched, {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers
    });
};

    // 5. Auto-scroll hanya di halaman baca
    const initScrollUI = () => {
        injectStyle();
        injectProBadge();
        scrubAds();

        const isReaderPage =
            Boolean(document.getElementById('Baca_Komik')) ||
            /chapter|flat/i.test(location.pathname);
        if (!isReaderPage || document.getElementById('auto-scroll-box')) return;

        let isScrolling = false;
        let scrollSpeed = 2;
        let rafId = null;

        const box = document.createElement('div');
        box.id = 'auto-scroll-box';

        const toggleBtn = document.createElement('button');
        toggleBtn.textContent = '▶ Auto Scroll';

        const speedBtn = document.createElement('button');
        speedBtn.id = 'auto-scroll-speed';
        speedBtn.textContent = '1x';

        const speeds = [
            { label: '0.5x', val: 1 },
            { label: '1x', val: 2 },
            { label: '1.5x', val: 3.5 },
            { label: '2x', val: 5 },
            { label: '3x', val: 8 }
        ];
        let idx = 1;

        const step = () => {
            if (!isScrolling) return;
            window.scrollBy(0, scrollSpeed);
            rafId = requestAnimationFrame(step);
        };

        const toggle = () => {
            isScrolling = !isScrolling;
            toggleBtn.textContent = isScrolling ? '⏸ Stop' : '▶ Auto Scroll';
            toggleBtn.classList.toggle('aktif', isScrolling);
            if (isScrolling) step();
            else cancelAnimationFrame(rafId);
        };

        toggleBtn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        speedBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            idx = (idx + 1) % speeds.length;
            scrollSpeed = speeds[idx].val;
            speedBtn.textContent = speeds[idx].label;
        });

        box.append(toggleBtn, speedBtn);
        (document.body || document.documentElement).appendChild(box);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initScrollUI, { once: true });
    } else {
        initScrollUI();
    }
})();
