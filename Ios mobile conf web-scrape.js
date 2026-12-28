// ==UserScript==
// @name         Mobileconfig Floating Menu & Sandbox Viewer
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  Floating menu untuk salin link halaman dan membuka sandbox viewer/parser .mobileconfig
// @match        *://*/*
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// ==/UserScript==

(function () {
    'use strict';

    if (window.top !== window.self) return;

    const copyText = (text) => {
        if (typeof GM_setClipboard === 'function') {
            GM_setClipboard(text);
        } else if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
        } else {
            fallbackCopy(text);
        }
    };

    const fallbackCopy = (text) => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
    };

    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));

    function parseConfigText(raw) {
        const out = { urls: [], labels: [], bundleIds: [], isSignedOrBinary: false, rawLen: raw.length };
        const plistMatch = raw.match(/<plist[\s\S]*<\/plist>/i);
        const xmlSource = plistMatch ? plistMatch[0] : raw;

        if (!/<plist|<dict/i.test(xmlSource)) {
            out.isSignedOrBinary = true;
        }

        // Ekstrak URL & string yang tampak seperti endpoint/manifest
        const urlRegex = /https?:\/\/[^\s"'<>\\]+/gi;
        const foundUrls = raw.match(urlRegex) || [];
        out.urls = [...new Set(foundUrls)];

        if (/<plist/i.test(xmlSource)) {
            try {
                const doc = new DOMParser().parseFromString(xmlSource, 'text/xml');
                const keys = Array.from(doc.querySelectorAll('key'));
                for (const k of keys) {
                    const name = k.textContent.trim();
                    const next = k.nextElementSibling;
                    if (!next) continue;
                    const val = next.textContent.trim();
                    if (/label|displayname|name/i.test(name) && val && out.labels.length < 8) {
                        out.labels.push(`${name}: ${val}`);
                    }
                    if (/identifier|bundle/i.test(name) && val && out.bundleIds.length < 8) {
                        out.bundleIds.push(`${name}: ${val}`);
                    }
                    if (/url/i.test(name) && /^https?:\/\//i.test(val) && !out.urls.includes(val)) {
                        out.urls.unshift(val);
                    }
                }
            } catch (_) {}
        }

        return out;
    }

    function openSandboxModal() {
        if (document.getElementById('mc-sandbox-modal')) return;

        const modal = document.createElement('div');
        modal.id = 'mc-sandbox-modal';
        modal.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:14px;font-family:system-ui,sans-serif;';

        modal.innerHTML = `
            <div style="width:100%;max-width:520px;max-height:88vh;overflow:auto;background:#16181d;color:#f3f4f6;border:1px solid #2d323b;border-radius:14px;padding:16px;box-shadow:0 16px 40px rgba(0,0,0,.6);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                    <strong style="font-size:15px;">Mobileconfig Sandbox Viewer</strong>
                    <button id="mc-close-modal" style="background:#2b303a;color:#fff;border:0;border-radius:8px;padding:6px 10px;">Tutup</button>
                </div>
                <div style="font-size:12px;color:#9ca3af;margin-bottom:8px;">
                    Tempel link (.mobileconfig / .plist) atau isi teks/file yang sudah diunduh untuk diperiksa di sandbox.
                </div>
                <input id="mc-url-input" type="text" value="${esc(location.href)}" placeholder="Tempel URL..." style="width:100%;box-sizing:border-box;padding:9px 10px;border-radius:8px;border:1px solid #374151;background:#0f1115;color:#fff;margin-bottom:8px;font-size:12px;">
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                    <button id="mc-fetch-btn" style="padding:8px 12px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-size:12px;">Ambil URL</button>
                    <label style="padding:8px 12px;border-radius:8px;background:#374151;color:#fff;font-size:12px;cursor:pointer;">
                        Pilih File
                        <input id="mc-file-input" type="file" style="display:none;">
                    </label>
                    <button id="mc-parse-btn" style="padding:8px 12px;border:0;border-radius:8px;background:#059669;color:#fff;font-size:12px;">Parse Isi</button>
                </div>
                <textarea id="mc-raw-input" rows="6" placeholder="Tempel isi XML/plist atau hasil ekstrak di sini..." style="width:100%;box-sizing:border-box;padding:9px 10px;border-radius:8px;border:1px solid #374151;background:#0f1115;color:#e5e7eb;font-family:monospace;font-size:11px;margin-bottom:10px;"></textarea>
                <div id="mc-result" style="background:#0f1115;border:1px solid #262b34;border-radius:10px;padding:10px;font-size:12px;line-height:1.45;">
                    Belum ada data yang di-parse.
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        const rawEl = modal.querySelector('#mc-raw-input');
        const urlEl = modal.querySelector('#mc-url-input');
        const resEl = modal.querySelector('#mc-result');

        modal.querySelector('#mc-close-modal').onclick = () => modal.remove();

        modal.querySelector('#mc-file-input').onchange = (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                rawEl.value = String(reader.result || '');
                runParse();
            };
            reader.readAsText(file);
        };

        modal.querySelector('#mc-fetch-btn').onclick = () => {
            const target = urlEl.value.trim();
            if (!target) return;
            resEl.textContent = 'Mengambil respons...';
            GM_xmlhttpRequest({
                method: 'GET',
                url: target,
                onload: (r) => {
                    rawEl.value = r.responseText || '';
                    resEl.innerHTML = `HTTP <b>${r.status}</b> — panjang ${rawEl.value.length} karakter.`;
                    runParse();
                },
                onerror: () => {
                    resEl.textContent = 'Gagal fetch (kemungkinan diblokir CORS/redirect/header attachment). Pakai "Pilih File" atau tempel manual.';
                }
            });
        };

        const runParse = () => {
            const info = parseConfigText(rawEl.value || '');
            const urlItems = info.urls.length
                ? info.urls.map(u => `<div style="margin:4px 0;word-break:break-all;"><a href="${esc(u)}" target="_blank" rel="noopener" style="color:#60a5fa;">${esc(u)}</a></div>`).join('')
                : '<div style="color:#9ca3af;">Tidak ada URL ditemukan.</div>';

            resEl.innerHTML = `
                <div><b>Status:</b> ${info.isSignedOrBinary ? 'Signed/Binary/Kosong (bukan XML plist polos)' : 'XML/Plist terdeteksi'} (${info.rawLen} chars)</div>
                <div style="margin-top:6px;"><b>Metadata:</b> ${esc([...info.labels, ...info.bundleIds].join(' | ') || '-')}</div>
                <div style="margin-top:8px;"><b>Link di dalam isi:</b>${urlItems}</div>
            `;
        };

        modal.querySelector('#mc-parse-btn').onclick = runParse;
    }

    // Floating Menu
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;right:12px;bottom:84px;z-index:2147483646;font-family:system-ui,sans-serif;';
    wrap.innerHTML = `
        <div id="mc-panel" style="display:none;margin-bottom:8px;background:#16181d;border:1px solid #303640;border-radius:12px;padding:8px;box-shadow:0 10px 28px rgba(0,0,0,.55);min-width:168px;">
            <button id="mc-copy-page" style="display:block;width:100%;text-align:left;padding:8px 10px;margin-bottom:6px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-size:12px;">Salin Link</button>
            <button id="mc-open-sandbox" style="display:block;width:100%;text-align:left;padding:8px 10px;border:0;border-radius:8px;background:#059669;color:#fff;font-size:12px;">Sandbox Viewer</button>
        </div>
        <button id="mc-fab" style="width:48px;height:48px;border-radius:999px;border:1px solid #3b4252;background:#111318;color:#fff;font-size:18px;box-shadow:0 8px 20px rgba(0,0,0,.5);">⚙</button>
    `;
    document.body.appendChild(wrap);

    const panel = wrap.querySelector('#mc-panel');
    wrap.querySelector('#mc-fab').onclick = () => {
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    };
    wrap.querySelector('#mc-copy-page').onclick = () => {
        copyText(location.href);
        panel.style.display = 'none';
    };
    wrap.querySelector('#mc-open-sandbox').onclick = () => {
        panel.style.display = 'none';
        openSandboxModal();
    };
})();
