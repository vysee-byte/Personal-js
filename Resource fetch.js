// ==UserScript==
// @name         Resource Fetcher
// @namespace    http://tampermonkey.net/
// @version      1.1
// @description  JS/JSON Editor (.plist + Search), Storage Live Patch (Blink Fix), Clear Tab Cookie/Cache, Live Log Edit & Apply
// @author       godsfx
// @match        *://*/*
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      *
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    const STORAGE_KEY_API = 'tm_m3u8_custom_apis_v3';
    const STORAGE_KEY_POS = 'tm_m3u8_panel_pos_v1';
    const STORAGE_KEY_JS_POS = 'tm_m3u8_js_panel_pos_v1';
    const STORAGE_KEY_JSON_POS = 'tm_m3u8_json_panel_pos_v1';
    const STORAGE_KEY_STORAGE_POS = 'tm_m3u8_storage_panel_pos_v1';
    const STORAGE_KEY_LOG_POS = 'tm_m3u8_log_panel_pos_v1';
    const STORAGE_KEY_TOKENS = 'tm_m3u8_custom_tokens_v3';
    const STORAGE_KEY_BUILDER = 'tm_m3u8_builder_v3';
    const STORAGE_KEY_JS_PATCHES = 'tm_m3u8_js_patches_v1';
    const STORAGE_KEY_JSON_PATCHES = 'tm_m3u8_json_patches_v1';
    const STORAGE_KEY_EXP_FLAGS = 'tm_m3u8_exp_flags_v1';

    const DEFAULT_HINTS = ['/api/app/vid/m3u8', '.m3u8', '.mp4', '.js', '.json'];
    const TOKEN_KEY_HINTS = [
        'token', 'auth', 'jwt', 'bearer', 'session', 'user', 'login', 'sign', 'access', 'vid',
        'secret', 'key', 'sid', 'ticket', 'hash', 'nonce', 'csrf', 'xsrf', 'pass', 'acct', 'account', 'member', 'vip'
    ];
    const MAX_ITEMS = 150;
    const MAX_SCAN_TEXT_LEN = 40000;
    const MAX_LIVE_LOGS = 200;

    const found = new Map();
    const detectedTokens = new Map();
    const capturedTemplates = new Map();
    const testedPairs = new Set();
    const capturedJsonBodies = new Map();
    const liveLogs = [];

    window.__TM_JSON_PATCH_REGISTRY__ = window.__TM_JSON_PATCH_REGISTRY__ || {};

    function loadList(key) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed)
                ? parsed.map(s => String(s).trim()).filter(Boolean)
                : [];
        } catch (_) {
            return [];
        }
    }

    function saveList(key, list) {
        try {
            localStorage.setItem(key, JSON.stringify(list));
        } catch (_) {}
    }

    function loadJsonObj(key) {
        try {
            const raw = localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    function saveJsonObj(key, obj) {
        try {
            localStorage.setItem(key, JSON.stringify(obj));
        } catch (_) {}
    }

    let customApis = loadList(STORAGE_KEY_API);
    let customTokens = loadList(STORAGE_KEY_TOKENS);
    let builderState = loadJsonObj(STORAGE_KEY_BUILDER);
    let savedJsPatches = loadJsonObj(STORAGE_KEY_JS_PATCHES);
    let savedJsonPatches = loadJsonObj(STORAGE_KEY_JSON_PATCHES);
    let expFlags = loadJsonObj(STORAGE_KEY_EXP_FLAGS);

    function syncJsonRegistryFromSaved() {
        const reg = {};
        for (const [k, entry] of Object.entries(savedJsonPatches)) {
            if (entry && entry.enabled && entry.targetPattern && entry.code) {
                reg[k] = {
                    name: entry.name || k,
                    targetPattern: entry.targetPattern,
                    code: entry.code
                };
            }
        }
        window.__TM_JSON_PATCH_REGISTRY__ = reg;
    }
    syncJsonRegistryFromSaved();

    let activeFilter = 'ALL';
    let autoMatchEnabled = builderState.autoMatch !== false;
    let openInNewTab = builderState.openTab !== false;
    let stopServerPollingExp = Boolean(expFlags.stopServerPolling);

    let inStorageHook = false;
    let isPanelDragging = false;

    // =========================================================================
    // LIVE LOG SYSTEM (JS / JSON / STORAGE / HOOKS + EDIT & DIRECT APPLY)
    // =========================================================================
    let logPanelEl, logListEl, logFilterSelect, logSearchInput;
    let logEditBoxEl, logEditKeyInput, logEditArea, logEditMetaEl;
    let logEditContext = null;
    let renderLogScheduled = false;

    function pushLiveLog(category, fnName, detail = '', meta = null) {
        const entry = {
            time: new Date().toLocaleTimeString(),
            category: category || 'JS',
            fnName: fnName || 'anonymous',
            detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
            meta: meta || null
        };
        liveLogs.push(entry);
        if (liveLogs.length > MAX_LIVE_LOGS) {
            liveLogs.shift();
        }
        if (!renderLogScheduled) {
            renderLogScheduled = true;
            setTimeout(() => {
                renderLogScheduled = false;
                renderLiveLogs();
            }, 160);
        }
    }

    function openLogEditorForEntry(item) {
        if (!logEditBoxEl || !logEditKeyInput || !logEditArea || !logEditMetaEl) return;
        logEditContext = item;
        logEditBoxEl.style.display = 'flex';

        if (item.category === 'STORAGE') {
            const area = item.meta?.area || 'localStorage';
            const key = item.meta?.key || '';
            const st = area === 'sessionStorage' ? window.sessionStorage : window.localStorage;
            let curVal = item.meta?.value ?? '';
            if (key) {
                try {
                    const liveVal = st.getItem(key);
                    if (liveVal !== null) curVal = liveVal;
                } catch (_) {}
            }
            logEditMetaEl.textContent = `Edit & Apply STORAGE (${area})`;
            logEditKeyInput.value = key;
            logEditKeyInput.placeholder = 'Storage key...';
            logEditArea.value = curVal;
        } else if (item.category === 'JSON') {
            const url = item.meta?.url || '';
            const cached = url ? capturedJsonBodies.get(url) : null;
            const patchEntry = url ? findMatchingJsonOverride(url) : null;
            logEditMetaEl.textContent = 'Edit & Apply JSON Hook (tanpa reload)';
            logEditKeyInput.value = patchEntry?.targetPattern || url || '';
            logEditKeyInput.placeholder = 'Target URL / endpoint pattern...';
            logEditArea.value = patchEntry?.code || cached?.rawText || item.detail || '{}';
        } else {
            logEditMetaEl.textContent = `Edit ${item.category} log (copy/apply as JS patch)`;
            logEditKeyInput.value = item.fnName || 'log-patch.js';
            logEditArea.value = item.detail || '';
        }
    }

    function applyEditedLogEntry() {
        if (!logEditContext || !logEditArea) return;
        const target = (logEditKeyInput?.value || '').trim();
        const rawVal = logEditArea.value || '';

        if (logEditContext.category === 'STORAGE') {
            if (!target) return;
            const area = logEditContext.meta?.area || 'localStorage';
            let finalVal = rawVal;
            const trimmed = rawVal.trim();
            if (trimmed.startsWith('<?xml') || trimmed.startsWith('<plist')) {
                try {
                    const parsed = plistXmlToJsonObj(trimmed);
                    finalVal = typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
                } catch (e) {
                    logEditMetaEl.textContent = `Plist error: ${e.message}`;
                    return;
                }
            }
            inStorageHook = true;
            try {
                const setter = area === 'sessionStorage' ? origSessionSetItem : origLocalSetItem;
                setter(target, finalVal);
                pushLiveLog('STORAGE', `applyLogEdit.${area}`, `${target} = ${finalVal.slice(0, 120)}`, {
                    area, key: target, value: finalVal
                });
                logEditMetaEl.textContent = `Applied ke ${area}: ${target}`;
                if (storageKeyInput && storageKeyInput.value.trim() === target) {
                    loadStorageKeyIntoEditor(target);
                }
            } finally {
                inStorageHook = false;
            }
            return;
        }

        if (logEditContext.category === 'JSON') {
            if (!target) return;
            let normalized = rawVal.trim();
            try {
                const obj = parseJsonOrPlistText(normalized);
                normalized = JSON.stringify(obj, null, 2);
            } catch (e) {
                logEditMetaEl.textContent = `JSON/Plist error: ${e.message}`;
                return;
            }
            const patchName = `log-${Date.now().toString(36)}.json`;
            savedJsonPatches[patchName] = {
                name: patchName,
                targetPattern: target,
                code: normalized,
                enabled: true,
                updatedAt: new Date().toISOString()
            };
            saveJsonObj(STORAGE_KEY_JSON_PATCHES, savedJsonPatches);
            syncJsonRegistryFromSaved();
            applyJsonPatchLiveInMemory(target, normalized);
            pushLiveLog('JSON', `applyLogEdit (${patchName})`, target, { url: target });
            logEditMetaEl.textContent = `JSON Hook aktif (tanpa reload): ${target}`;
            return;
        }

        executeLiveJsCode(rawVal, target || 'log-edit.js');
        logEditMetaEl.textContent = 'JS dieksekusi.';
    }

    function renderLiveLogs() {
        if (!logListEl) return;
        const cat = logFilterSelect ? logFilterSelect.value : 'ALL';
        const q = (logSearchInput ? logSearchInput.value : '').trim().toLowerCase();

        logListEl.innerHTML = '';
        const filtered = liveLogs.slice().reverse().filter(item => {
            if (cat !== 'ALL' && item.category !== cat) return false;
            if (!q) return true;
            return (
                item.fnName.toLowerCase().includes(q) ||
                item.detail.toLowerCase().includes(q) ||
                item.category.toLowerCase().includes(q)
            );
        });

        if (filtered.length === 0) {
            const empty = document.createElement('div');
            empty.textContent = 'Belum ada log fungsi JS/JSON/Storage yang cocok.';
            empty.style.cssText = 'color:#94a3b8;text-align:center;padding:12px 4px;font-size:11px;';
            logListEl.appendChild(empty);
            return;
        }

        filtered.slice(0, 100).forEach(item => {
            const row = document.createElement('div');
            row.style.cssText = 'background:#020617;border:1px solid #1e293b;border-radius:6px;padding:5px 7px;display:flex;flex-direction:column;gap:3px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;';

            const top = document.createElement('div');
            top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:6px;';

            const badge = document.createElement('span');
            const colorMap = {
                JS: '#c084fc',
                JSON: '#fbbf24',
                STORAGE: '#38bdf8',
                POLL: '#f87171',
                SYS: '#86efac'
            };
            badge.style.color = colorMap[item.category] || '#e2e8f0';
            badge.style.fontWeight = '700';
            badge.textContent = `[${item.category}] ${item.fnName}`;

            const rightWrap = document.createElement('div');
            rightWrap.style.cssText = 'display:flex;align-items:center;gap:4px;flex-shrink:0;';

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.textContent = 'Edit & Apply';
            editBtn.style.cssText = 'background:#0f766e;color:#fff;border:none;border-radius:4px;padding:1px 6px;cursor:pointer;font-size:9px;font-weight:700;';
            editBtn.onclick = () => openLogEditorForEntry(item);

            const tm = document.createElement('span');
            tm.style.color = '#64748b';
            tm.textContent = item.time;

            rightWrap.appendChild(editBtn);
            rightWrap.appendChild(tm);

            top.appendChild(badge);
            top.appendChild(rightWrap);

            const det = document.createElement('div');
            det.style.cssText = 'color:#cbd5e1;word-break:break-all;white-space:pre-wrap;max-height:54px;overflow:hidden;';
            det.textContent = item.detail;

            row.appendChild(top);
            if (item.detail) row.appendChild(det);
            logListEl.appendChild(row);
        });
    }

    function ensureLogFloatingPanel() {
        if (logPanelEl && document.getElementById('m3u8-live-log-panel')) return;

        logPanelEl = document.createElement('div');
        logPanelEl.id = 'm3u8-live-log-panel';
        logPanelEl.style.cssText = [
            'position:fixed',
            'left:24px',
            'top:120px',
            'z-index:2147483647',
            'width:375px',
            'max-width:calc(100vw - 24px)',
            'max-height:80vh',
            'background:#0f172a',
            'color:#f8fafc',
            'border:1px solid #22c55e',
            'border-radius:10px',
            'box-shadow:0 10px 28px rgba(0,0,0,.65)',
            'font-family:system-ui,-apple-system,sans-serif',
            'font-size:12px',
            'display:none',
            'flex-direction:column',
            'overflow:hidden'
        ].join(';');

        const header = document.createElement('div');
        header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#1e293b;border-bottom:1px solid #334155;font-weight:700;color:#86efac;cursor:move;touch-action:none;user-select:none;';

        const title = document.createElement('span');
        title.textContent = '⠿ Live Function Log (Edit & Apply)';

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = 'background:#475569;color:#fff;border:none;border-radius:5px;padding:2px 8px;cursor:pointer;font-size:11px;';
        closeBtn.onclick = () => { logPanelEl.style.display = 'none'; };

        header.appendChild(title);
        header.appendChild(closeBtn);

        const bar = document.createElement('div');
        bar.style.cssText = 'padding:7px 8px;display:flex;gap:5px;background:#111827;border-bottom:1px solid #1e293b;';

        logFilterSelect = document.createElement('select');
        logFilterSelect.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 6px;font-size:11px;';
        ['ALL', 'JS', 'JSON', 'STORAGE', 'POLL', 'SYS'].forEach(c => {
            const o = document.createElement('option');
            o.value = c;
            o.textContent = c;
            logFilterSelect.appendChild(o);
        });
        logFilterSelect.onchange = renderLiveLogs;

        logSearchInput = document.createElement('input');
        logSearchInput.type = 'text';
        logSearchInput.placeholder = 'Cari fungsi / key / URL...';
        logSearchInput.style.cssText = 'flex:1;min-width:0;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 7px;font-size:11px;outline:none;';
        logSearchInput.oninput = renderLiveLogs;

        const clrBtn = document.createElement('button');
        clrBtn.type = 'button';
        clrBtn.textContent = 'Clear';
        clrBtn.style.cssText = 'background:#334155;color:#fff;border:none;border-radius:5px;padding:4px 8px;cursor:pointer;font-size:11px;';
        clrBtn.onclick = () => {
            liveLogs.length = 0;
            if (logEditBoxEl) logEditBoxEl.style.display = 'none';
            renderLiveLogs();
        };

        bar.appendChild(logFilterSelect);
        bar.appendChild(logSearchInput);
        bar.appendChild(clrBtn);

        logEditBoxEl = document.createElement('div');
        logEditBoxEl.style.cssText = 'display:none;flex-direction:column;gap:5px;padding:7px 8px;background:#091120;border-bottom:1px solid #22c55e;';

        logEditMetaEl = document.createElement('div');
        logEditMetaEl.style.cssText = 'font-size:10px;color:#86efac;font-weight:700;';

        logEditKeyInput = document.createElement('input');
        logEditKeyInput.type = 'text';
        logEditKeyInput.style.cssText = 'width:100%;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 6px;font-size:11px;outline:none;';

        logEditArea = document.createElement('textarea');
        logEditArea.spellcheck = false;
        logEditArea.style.cssText = 'width:100%;height:110px;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:5px;padding:6px;font-family:ui-monospace,monospace;font-size:10px;outline:none;';

        const logEditBtns = document.createElement('div');
        logEditBtns.style.cssText = 'display:flex;gap:5px;';

        const applyLogBtn = document.createElement('button');
        applyLogBtn.type = 'button';
        applyLogBtn.textContent = 'Apply Live';
        applyLogBtn.style.cssText = 'background:#16a34a;color:#fff;border:none;border-radius:4px;padding:4px 10px;cursor:pointer;font-size:10px;font-weight:700;';
        applyLogBtn.onclick = applyEditedLogEntry;

        const cancelLogBtn = document.createElement('button');
        cancelLogBtn.type = 'button';
        cancelLogBtn.textContent = 'Cancel';
        cancelLogBtn.style.cssText = 'background:#334155;color:#fff;border:none;border-radius:4px;padding:4px 8px;cursor:pointer;font-size:10px;';
        cancelLogBtn.onclick = () => {
            logEditBoxEl.style.display = 'none';
            logEditContext = null;
        };

        logEditBtns.appendChild(applyLogBtn);
        logEditBtns.appendChild(cancelLogBtn);

        logEditBoxEl.appendChild(logEditMetaEl);
        logEditBoxEl.appendChild(logEditKeyInput);
        logEditBoxEl.appendChild(logEditArea);
        logEditBoxEl.appendChild(logEditBtns);

        logListEl = document.createElement('div');
        logListEl.style.cssText = 'padding:8px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;-webkit-overflow-scrolling:touch;';

        logPanelEl.appendChild(header);
        logPanelEl.appendChild(bar);
        logPanelEl.appendChild(logEditBoxEl);
        logPanelEl.appendChild(logListEl);
        document.documentElement.appendChild(logPanelEl);

        applySavedPosition(logPanelEl, STORAGE_KEY_LOG_POS);
        enableDrag(header, logPanelEl, STORAGE_KEY_LOG_POS);
        renderLiveLogs();
    }

    function openLogFloatingPanel() {
        ensureLogFloatingPanel();
        logPanelEl.style.display = 'flex';
        renderLiveLogs();
    }

    // =========================================================================
    // SEARCH & REPLACE HELPER FOR JS & JSON EDITORS
    // =========================================================================
    function buildSearchBar(textarea, statusSetter) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;gap:4px;align-items:center;flex-wrap:wrap;background:#111827;padding:5px;border-radius:6px;border:1px solid #1e293b;';

        const findInput = document.createElement('input');
        findInput.type = 'text';
        findInput.placeholder = 'Search (/regex/ ok)...';
        findInput.style.cssText = 'flex:1;min-width:95px;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:4px;padding:3px 6px;font-size:10px;outline:none;';

        const replaceInput = document.createElement('input');
        replaceInput.type = 'text';
        replaceInput.placeholder = 'Replace...';
        replaceInput.style.cssText = 'width:85px;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:4px;padding:3px 6px;font-size:10px;outline:none;';

        let lastIndex = -1;

        const compileMatcher = (query) => {
            if (!query) return null;
            if (query.startsWith('/') && query.lastIndexOf('/') > 0) {
                const lastSlash = query.lastIndexOf('/');
                const pat = query.slice(1, lastSlash);
                const flags = (query.slice(lastSlash + 1) || 'g').replace(/g/g, '');
                return new RegExp(pat, flags + 'g');
            }
            const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return new RegExp(escaped, 'gi');
        };

        const findNext = () => {
            const q = findInput.value;
            const text = textarea.value || '';
            if (!q || !text) return;
            try {
                const re = compileMatcher(q);
                const matches = [];
                let m;
                while ((m = re.exec(text)) !== null) {
                    matches.push({ start: m.index, end: m.index + m[0].length });
                    if (m[0].length === 0) re.lastIndex++;
                }
                if (!matches.length) {
                    statusSetter(`Tidak ditemukan: "${q}"`, true);
                    return;
                }
                lastIndex = (lastIndex + 1) % matches.length;
                const hit = matches[lastIndex];
                textarea.focus();
                textarea.setSelectionRange(hit.start, hit.end);

                const linesBefore = text.slice(0, hit.start).split('\n').length - 1;
                textarea.scrollTop = Math.max(0, linesBefore * 15 - 40);
                statusSetter(`Match ${lastIndex + 1}/${matches.length}`);
            } catch (e) {
                statusSetter(`Search error: ${e.message}`, true);
            }
        };

        const replaceAll = () => {
            const q = findInput.value;
            const rep = replaceInput.value;
            const text = textarea.value || '';
            if (!q || !text) return;
            try {
                const re = compileMatcher(q);
                let count = 0;
                const nextText = text.replace(re, () => {
                    count++;
                    return rep;
                });
                textarea.value = nextText;
                lastIndex = -1;
                statusSetter(`Replace All: ${count} diubah.`);
            } catch (e) {
                statusSetter(`Replace error: ${e.message}`, true);
            }
        };

        findInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                findNext();
            }
        });

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.textContent = 'Find';
        nextBtn.style.cssText = 'background:#334155;color:#fff;border:none;border-radius:4px;padding:3px 7px;cursor:pointer;font-size:10px;';
        nextBtn.onclick = findNext;

        const repBtn = document.createElement('button');
        repBtn.type = 'button';
        repBtn.textContent = 'Rep All';
        repBtn.style.cssText = 'background:#475569;color:#fff;border:none;border-radius:4px;padding:3px 7px;cursor:pointer;font-size:10px;';
        repBtn.onclick = replaceAll;

        wrap.appendChild(findInput);
        wrap.appendChild(replaceInput);
        wrap.appendChild(nextBtn);
        wrap.appendChild(repBtn);
        return wrap;
    }

    // =========================================================================
    // PLIST FORMATTER / PARSER (FOR JSON & STORAGE)
    // =========================================================================
    function escapeXml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function valueToPlistNode(val, indent = 2) {
        const pad = ' '.repeat(indent);
        if (val === null || val === undefined) return `${pad}<string/>`;
        if (typeof val === 'boolean') return `${pad}${val ? '<true/>' : '<false/>'}`;
        if (typeof val === 'number') {
            return Number.isInteger(val) ? `${pad}<integer>${val}</integer>` : `${pad}<real>${val}</real>`;
        }
        if (typeof val === 'string') return `${pad}<string>${escapeXml(val)}</string>`;
        if (Array.isArray(val)) {
            if (!val.length) return `${pad}<array/>`;
            const inner = val.map(v => valueToPlistNode(v, indent + 2)).join('\n');
            return `${pad}<array>\n${inner}\n${pad}</array>`;
        }
        if (typeof val === 'object') {
            const entries = Object.entries(val);
            if (!entries.length) return `${pad}<dict/>`;
            const inner = entries.map(([k, v]) => `${pad}  <key>${escapeXml(k)}</key>\n${valueToPlistNode(v, indent + 2)}`).join('\n');
            return `${pad}<dict>\n${inner}\n${pad}</dict>`;
        }
        return `${pad}<string>${escapeXml(String(val))}</string>`;
    }

    function jsonToPlistXml(rawJsonStr) {
        const parsed = JSON.parse(rawJsonStr);
        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
            '<plist version="1.0">',
            valueToPlistNode(parsed, 2),
            '</plist>'
        ].join('\n');
    }

    function parsePlistNode(el) {
        if (!el || !el.nodeType) return null;
        const tag = el.tagName ? el.tagName.toLowerCase() : '';
        if (tag === 'plist') {
            const firstChild = [...el.children].find(c => c.tagName && c.tagName.toLowerCase() !== 'key');
            return firstChild ? parsePlistNode(firstChild) : {};
        }
        if (tag === 'dict') {
            const obj = {};
            const children = [...el.children];
            let i = 0;
            while (i < children.length) {
                const cTag = children[i].tagName.toLowerCase();
                if (cTag === 'key' && i + 1 < children.length) {
                    obj[children[i].textContent || ''] = parsePlistNode(children[i + 1]);
                    i += 2;
                } else {
                    i += 1;
                }
            }
            return obj;
        }
        if (tag === 'array') return [...el.children].map(child => parsePlistNode(child));
        if (tag === 'string') return el.textContent || '';
        if (tag === 'integer' || tag === 'real') {
            const n = Number(el.textContent);
            return Number.isNaN(n) ? 0 : n;
        }
        if (tag === 'true') return true;
        if (tag === 'false') return false;
        if (tag === 'null') return null;
        return el.textContent || '';
    }

    function plistXmlToJsonObj(plistStr) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(plistStr, 'text/xml');
        const parseErr = doc.querySelector('parsererror');
        if (parseErr) throw new Error(parseErr.textContent || 'Invalid Plist XML');
        const plistRoot = doc.querySelector('plist') || doc.documentElement;
        return parsePlistNode(plistRoot);
    }

    function jsCodeToPlistOutline(jsCode) {
        const lines = (jsCode || '').split('\n');
        const functions = [];
        const fnDeclRe = /(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)/;
        const arrowFnRe = /(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/;
        lines.forEach((line, idx) => {
            const trimmed = line.trim();
            const m = trimmed.match(fnDeclRe) || trimmed.match(arrowFnRe);
            if (m) functions.push({ line: idx + 1, name: m[1], params: m[2].trim() });
        });
        return valueToPlistNode({ totalLines: lines.length, functions: functions.slice(0, 80) }, 2);
    }

    function wrapJsInPlistDocument(jsCode) {
        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
            '<plist version="1.0">',
            '<dict>',
            '  <key>scriptSource</key>',
            `  <string>${escapeXml(jsCode || '')}</string>`,
            '  <key>structureIndex</key>',
            jsCodeToPlistOutline(jsCode || ''),
            '</dict>',
            '</plist>'
        ].join('\n');
    }

    function extractJsFromPlistOrRaw(text) {
        const trimmed = (text || '').trim();
        if (trimmed.startsWith('<?xml') || trimmed.includes('<plist')) {
            const obj = plistXmlToJsonObj(trimmed);
            if (obj && typeof obj === 'object' && typeof obj.scriptSource === 'string') {
                return obj.scriptSource;
            }
        }
        return text;
    }

    // =========================================================================
    // CLEAR COOKIE & CACHE
    // =========================================================================
    async function clearActiveTabCookiesAndCache() {
        const summary = [];
        try {
            const cookies = document.cookie ? document.cookie.split(';') : [];
            let cleared = 0;
            for (const rawC of cookies) {
                const name = rawC.split('=')[0].trim();
                if (!name) continue;
                cleared++;
                document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
            }
            summary.push(`${cleared} cookie`);
        } catch (_) {}
        try {
            if (window.caches?.keys) {
                const names = await window.caches.keys();
                await Promise.all(names.map(n => window.caches.delete(n)));
                summary.push(`${names.length} CacheStorage`);
            }
        } catch (_) {}
        setQuickStatus(`Tab dibersihkan: ${summary.join(', ')}.`);
    }

    // =========================================================================
    // POLLING GUARD
    // =========================================================================
    const activeIntervals = new Set();
    const activeTimeouts = new Set();
    const origSetInterval = window.setInterval;
    const origClearInterval = window.clearInterval;
    const origSetTimeout = window.setTimeout;
    const origClearTimeout = window.clearTimeout;

    function applyServerPollingToggle(enabled) {
        stopServerPollingExp = Boolean(enabled);
        expFlags.stopServerPolling = stopServerPollingExp;
        saveJsonObj(STORAGE_KEY_EXP_FLAGS, expFlags);
        if (stopServerPollingExp) {
            for (const id of activeIntervals) { try { origClearInterval(id); } catch (_) {} }
            for (const id of activeTimeouts) { try { origClearTimeout(id); } catch (_) {} }
        }
        setQuickStatus(stopServerPollingExp ? 'EXP ON: Server polling diblokir.' : 'EXP OFF: Polling normal.');
    }

    window.setInterval = function (handler, delay, ...args) {
        if (stopServerPollingExp) {
            pushLiveLog('POLL', 'blocked.setInterval', `delay=${delay}ms`);
            return -1;
        }
        const id = origSetInterval.call(window, handler, delay, ...args);
        activeIntervals.add(id);
        return id;
    };
    window.clearInterval = function (id) {
        activeIntervals.delete(id);
        return origClearInterval.call(window, id);
    };
    window.setTimeout = function (handler, delay, ...args) {
        if (stopServerPollingExp && Number(delay) >= 1500) {
            pushLiveLog('POLL', 'blocked.setTimeout', `delay=${delay}ms`);
            return -1;
        }
        const id = origSetTimeout.call(window, handler, delay, ...args);
        activeTimeouts.add(id);
        return id;
    };
    window.clearTimeout = function (id) {
        activeTimeouts.delete(id);
        return origClearTimeout.call(window, id);
    };

    // =========================================================================
    // STORAGE HOOKS (BLINK-SAFE FOR ANDROID)
    // =========================================================================
    const origLocalSetItem = window.localStorage.setItem.bind(window.localStorage);
    const origSessionSetItem = window.sessionStorage.setItem.bind(window.sessionStorage);

    function hookStorageSetItem(storageObj, origFn, label) {
        if (!storageObj || typeof origFn !== 'function') return;
        storageObj.setItem = function (key, value) {
            const kStr = String(key);
            const vStr = String(value);
            const result = origFn(kStr, vStr);
            if (inStorageHook || kStr.startsWith('tm_m3u8_')) return result;

            inStorageHook = true;
            try {
                pushLiveLog('STORAGE', `${label}.setItem`, `${kStr} = ${vStr.slice(0, 120)}`, {
                    area: label, key: kStr, value: vStr
                });
                if (extractTokensFromStorageEntry(label, kStr, vStr)) {
                    onNewTokenDiscovered();
                }
            } finally {
                inStorageHook = false;
            }
            return result;
        };
    }

    hookStorageSetItem(window.localStorage, origLocalSetItem, 'localStorage');
    hookStorageSetItem(window.sessionStorage, origSessionSetItem, 'sessionStorage');

    window.addEventListener('storage', (e) => {
        if (inStorageHook || isPanelDragging) return;
        const area = e.storageArea === window.sessionStorage ? 'sessionStorage' : 'localStorage';
        if (e.key && !e.key.startsWith('tm_m3u8_')) {
            pushLiveLog('STORAGE', `window.storage (${area})`, `key="${e.key}"`, {
                area, key: e.key, value: e.newValue || ''
            });
        }
    });

    // =========================================================================
    // JSON PATCH MATCHING & INSTANT IN-MEMORY APPLY (NO RELOAD)
    // =========================================================================
    function matchPatternToUrl(pattern, url) {
        const pat = (pattern || '').trim();
        if (!pat || !url) return false;
        if (url === pat || url.includes(pat)) return true;
        try {
            const u = new URL(url, location.href);
            const baseNoQuery = `${u.origin}${u.pathname}`;
            if (baseNoQuery === pat || u.pathname === pat) return true;
            if (pat.includes('*')) {
                const re = new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
                return re.test(url) || re.test(baseNoQuery) || re.test(u.pathname);
            }
        } catch (_) {}
        return false;
    }

    function findMatchingJsonOverride(url) {
        if (!url) return null;
        for (const entry of Object.values(savedJsonPatches)) {
            if (!entry || !entry.enabled || !entry.code) continue;
            if (matchPatternToUrl(entry.targetPattern, url)) {
                return entry;
            }
        }
        return null;
    }

    function applyJsonPatchLiveInMemory(targetPattern, normalizedJson) {
        let updatedCount = 0;
        for (const [cachedUrl, info] of capturedJsonBodies.entries()) {
            if (matchPatternToUrl(targetPattern, cachedUrl)) {
                capturedJsonBodies.set(cachedUrl, {
                    ...info,
                    rawText: normalizedJson,
                    time: new Date().toLocaleTimeString(),
                    source: 'live-patch'
                });
                updatedCount++;
            }
        }
        try {
            window.dispatchEvent(new CustomEvent('tm-json-patched', {
                detail: { targetPattern, data: JSON.parse(normalizedJson), updatedCachedCount: updatedCount }
            }));
        } catch (_) {}
        return updatedCount;
    }

    function tryStoreJsonResponse(url, text, source = 'fetch') {
        if (!url || typeof text !== 'string') return false;
        const override = findMatchingJsonOverride(url);
        const finalText = override ? override.code : text;
        const trimmed = finalText.trim();
        if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return false;
        try {
            JSON.parse(trimmed);
            capturedJsonBodies.set(url, {
                url,
                rawText: trimmed,
                time: new Date().toLocaleTimeString(),
                source: override ? 'json-patch' : source
            });
            pushLiveLog('JSON', `${override ? 'override' : 'capture'} (${source})`, `${url} (${trimmed.length} chars)`, { url });
            return true;
        } catch (_) {
            return false;
        }
    }

    // =========================================================================
    // TOKEN & MEDIA HELPERS
    // =========================================================================
    function getAllHints() { return [...DEFAULT_HINTS, ...customApis, ...capturedTemplates.keys()]; }
    function getActiveTokens() { return [...new Set([...customTokens, ...detectedTokens.keys()])]; }

    function isLikelyTokenValue(val) {
        if (typeof val !== 'string') return false;
        const s = val.trim().replace(/^["']|["']$/g, '');
        if (s.length < 8 || s.length > 1024 || /^https?:\/\//i.test(s) || /\s/.test(s)) return false;
        return /^[A-Za-z0-9._~+/=-]{8,}$/.test(s);
    }

    function addDetectedToken(tok, source, note = '') {
        if (typeof tok !== 'string') return false;
        const clean = tok.replace(/^Bearer\s+/i, '').trim().replace(/^["']|["']$/g, '');
        if (clean.length < 10 || clean.length > 512) return false;
        if (!detectedTokens.has(clean)) {
            detectedTokens.set(clean, { token: clean, source, note, time: new Date().toLocaleTimeString() });
            return true;
        }
        return false;
    }

    function extractTokensFromText(text, source = 'auto', note = '') {
        if (typeof text !== 'string' || !text) return false;
        const sample = text.length > MAX_SCAN_TEXT_LEN ? text.slice(0, MAX_SCAN_TEXT_LEN) : text;
        let added = false;
        const jwtMatches = sample.match(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g) || [];
        jwtMatches.forEach(m => { if (addDetectedToken(m, source, note || 'JWT')) added = true; });
        return added;
    }

    function extractTokensFromStorageEntry(storageName, key, rawVal) {
        if (!key || key.startsWith('tm_m3u8_') || typeof rawVal !== 'string' || rawVal.length > 25000) return false;
        const lowerKey = key.toLowerCase();
        const keyLooksAuth = TOKEN_KEY_HINTS.some(h => lowerKey.includes(h));
        if (extractTokensFromText(rawVal, storageName, key)) return true;
        if (keyLooksAuth && isLikelyTokenValue(rawVal)) return addDetectedToken(rawVal, storageName, key);
        return false;
    }

    function onNewTokenDiscovered() {
        if (autoMatchEnabled) scheduleAutoMatch();
    }

    function scanLocalAndSessionStorage() {
        [
            [window.localStorage, 'localStorage'],
            [window.sessionStorage, 'sessionStorage']
        ].forEach(([st, label]) => {
            try {
                for (let i = 0; i < st.length; i++) {
                    const k = st.key(i);
                    if (!k || k.startsWith('tm_m3u8_')) continue;
                    extractTokensFromStorageEntry(label, k, st.getItem(k) || '');
                }
            } catch (_) {}
        });
    }

    function captureRequestTemplate(rawUrl, method = 'GET', headers = {}, body = null) {
        if (!rawUrl || typeof rawUrl !== 'string') return;
        try {
            const u = new URL(rawUrl, location.href);
            if (!u.pathname.includes('/api/') && !customApis.some(c => rawUrl.includes(c))) return;
            const cleanBase = `${u.origin}${u.pathname}`;
            capturedTemplates.set(cleanBase, {
                fullUrl: u.toString(),
                method: (method || 'GET').toUpperCase(),
                headers: { ...headers },
                body: typeof body === 'string' ? body : null,
                time: new Date().toLocaleTimeString()
            });
        } catch (_) {}
    }

    function detectFormat(url, source = '') {
        try {
            const u = new URL(url, location.href);
            const path = u.pathname.toLowerCase();
            const m = path.match(/\.([a-z0-9]{2,5})$/i);
            if (m) return `.${m[1].toLowerCase()}`;
            if (url.includes('.m3u8')) return '.m3u8';
            if (capturedJsonBodies.has(url) || source.includes('json')) return '.json';
            if (path.includes('/api/') || source.startsWith('fetch') || source.startsWith('xhr')) return 'API';
        } catch (_) {}
        return 'OTHER';
    }

    function looksInteresting(str) {
        if (!str || typeof str !== 'string') return false;
        const lower = str.toLowerCase();
        if (/\.(m3u8|mp4|webm|mpd|ts|js|json)(\?|#|$)/i.test(lower)) return true;
        return getAllHints().some(h => lower.includes(h.toLowerCase()));
    }

    function extractUrlsFromText(text, baseUrl = location.href) {
        const urls = new Set();
        if (!text || typeof text !== 'string') return urls;
        const sample = text.length > MAX_SCAN_TEXT_LEN ? text.slice(0, MAX_SCAN_TEXT_LEN) : text;
        const matches = sample.match(/https?:\/\/[^\s"'<>\\)\]]+\.(?:m3u8|mp4|webm|mpd|js|json)(?:[?#][^\s"'<>\\)\]]*)?/gi) || [];
        matches.forEach(m => {
            try { urls.add(new URL(m, baseUrl).href); } catch (_) { urls.add(m); }
        });
        return urls;
    }

    let renderScheduled = false;
    function scheduleRender() {
        if (renderScheduled) return;
        renderScheduled = true;
        setTimeout(() => {
            renderScheduled = false;
            renderFilterBar();
            renderList();
        }, 180);
    }

    function recordItem(url, source, note = '') {
        if (!url || typeof url !== 'string') return;
        const cleanUrl = url.replace(/\\+$/, '');
        captureRequestTemplate(cleanUrl);
        if (found.has(cleanUrl)) return;
        if (found.size >= MAX_ITEMS) found.delete(found.keys().next().value);
        found.set(cleanUrl, {
            url: cleanUrl,
            ext: detectFormat(cleanUrl, source),
            source,
            note,
            time: new Date().toLocaleTimeString()
        });
        scheduleRender();
    }

    function copyText(text) {
        if (typeof GM_setClipboard === 'function') GM_setClipboard(text);
        else navigator.clipboard?.writeText?.(text).catch(() => {});
    }

    function safeOpenUrl(url, forceNewTab = openInNewTab) {
        if (!url) return;
        if (forceNewTab) {
            const win = window.open(url, '_blank');
            if (win) { try { win.opener = null; } catch (_) {} return; }
        }
        window.location.assign(url);
    }

    let autoMatchTimer = null;
    function scheduleAutoMatch() {
        if (autoMatchTimer) clearTimeout(autoMatchTimer);
        autoMatchTimer = setTimeout(() => runAutoMatchApisAndTokens(false), 600);
    }

    async function runAutoMatchApisAndTokens(forceReset = false) {
        if (forceReset) testedPairs.clear();
        const tokens = getActiveTokens();
        if (!tokens.length || !origFetch) return;
        for (const tpl of [...capturedTemplates.values()].slice(0, 4)) {
            for (const tok of tokens.slice(0, 4)) {
                const testUrl = tpl.fullUrl.includes('token=')
                    ? tpl.fullUrl.replace(/token=[^&]*/i, `token=${encodeURIComponent(tok)}`)
                    : `${tpl.fullUrl}${tpl.fullUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(tok)}`;
                if (testedPairs.has(testUrl)) continue;
                testedPairs.add(testUrl);
                try {
                    const res = await origFetch.call(window, testUrl);
                    if (!res.ok) continue;
                    const body = await res.text();
                    tryStoreJsonResponse(testUrl, body, 'auto-match');
                    extractUrlsFromText(body, testUrl).forEach(u => recordItem(u, 'auto-match', 'M3U8'));
                    return;
                } catch (_) {}
            }
        }
    }

    // =========================================================================
    // FETCH & XHR HOOKS WITH LIVE JSON OVERRIDE
    // =========================================================================
    const origFetch = window.fetch;
    if (origFetch) {
        window.fetch = async function (...args) {
            const input = args[0];
            const init = args[1] || {};
            const reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
            const method = init.method || 'GET';

            if (stopServerPollingExp && /(poll|heartbeat|ping|check_status|sync)/i.test(reqUrl)) {
                pushLiveLog('POLL', 'blocked.fetch', reqUrl);
                return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
            }

            if (reqUrl) captureRequestTemplate(reqUrl, method);
            if (looksInteresting(reqUrl)) recordItem(reqUrl, 'fetch-req', method);

            const jsonOverride = findMatchingJsonOverride(reqUrl);
            if (jsonOverride) {
                pushLiveLog('JSON', `override.fetch (${jsonOverride.name})`, reqUrl, { url: reqUrl });
                recordItem(reqUrl, 'json-patch', jsonOverride.name);
                tryStoreJsonResponse(reqUrl, jsonOverride.code, 'json-patch');
                return new Response(jsonOverride.code, {
                    status: 200,
                    statusText: 'OK',
                    headers: { 'Content-Type': 'application/json; charset=utf-8' }
                });
            }

            const res = await origFetch.apply(this, args);
            try {
                const finalUrl = res.url || reqUrl;
                const clone = res.clone();
                const bodyText = await clone.text();
                const isJson = tryStoreJsonResponse(finalUrl, bodyText, 'fetch');
                if (isJson || looksInteresting(finalUrl)) recordItem(finalUrl, 'fetch-res', `${res.status}`);
                extractUrlsFromText(bodyText, finalUrl).forEach(u => recordItem(u, 'fetch-body', 'Media'));
            } catch (_) {}
            return res;
        };
    }

    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        this._m3u8Method = method || 'GET';
        this._m3u8Url = typeof url === 'string' ? url : String(url || '');
        if (looksInteresting(this._m3u8Url)) recordItem(this._m3u8Url, 'xhr-req', method);
        return origOpen.call(this, method, url, ...rest);
    };

    XMLHttpRequest.prototype.send = function (body) {
        if (this._m3u8Url) captureRequestTemplate(this._m3u8Url, this._m3u8Method, {}, body);
        if (stopServerPollingExp && /(poll|heartbeat|ping|check_status|sync)/i.test(this._m3u8Url || '')) {
            pushLiveLog('POLL', 'blocked.xhr', this._m3u8Url);
            return;
        }

        const jsonOverride = findMatchingJsonOverride(this._m3u8Url);
        if (jsonOverride) {
            const mockText = jsonOverride.code;
            let parsedObj = null;
            try { parsedObj = JSON.parse(mockText); } catch (_) {}

            Object.defineProperty(this, 'readyState', { configurable: true, get: () => 4 });
            Object.defineProperty(this, 'status', { configurable: true, get: () => 200 });
            Object.defineProperty(this, 'statusText', { configurable: true, get: () => 'OK' });
            Object.defineProperty(this, 'responseText', { configurable: true, get: () => mockText });
            Object.defineProperty(this, 'response', {
                configurable: true,
                get: () => (this.responseType === 'json' ? parsedObj : mockText)
            });

            pushLiveLog('JSON', `override.xhr (${jsonOverride.name})`, this._m3u8Url, { url: this._m3u8Url });
            recordItem(this._m3u8Url, 'xhr-json-patch', jsonOverride.name);
            tryStoreJsonResponse(this._m3u8Url, mockText, 'xhr-json-patch');

            setTimeout(() => {
                this.dispatchEvent(new Event('readystatechange'));
                this.dispatchEvent(new Event('load'));
                this.dispatchEvent(new Event('loadend'));
            }, 10);
            return;
        }

        this.addEventListener('load', function () {
            try {
                const respUrl = this.responseURL || this._m3u8Url || '';
                if (typeof this.responseText === 'string' && this.responseText) {
                    const isJson = tryStoreJsonResponse(respUrl, this.responseText, 'xhr');
                    if (isJson || looksInteresting(respUrl)) recordItem(respUrl, 'xhr-res', `${this.status}`);
                    extractUrlsFromText(this.responseText, respUrl).forEach(u => recordItem(u, 'xhr-body', 'XHR'));
                }
            } catch (_) {}
        });
        return origSend.apply(this, arguments);
    };

    // =========================================================================
    // JS EDITOR (.PLIST + SEARCH + LIVE PATCH)
    // =========================================================================
    let jsPanelEl, jsSourceSelect, jsSavedSelect, jsNameInput, jsEditorArea, jsStatusEl, jsAutoRunCheck, jsPlistModeCheck;
    let rawJsBuffer = '';
    let jsInPlistMode = false;
    const jsSourceCache = new Map();

    function setJsStatus(msg, isError = false) {
        if (!jsStatusEl) return;
        jsStatusEl.textContent = msg;
        jsStatusEl.style.color = isError ? '#fca5a5' : '#86efac';
    }

    function executeLiveJsCode(code, label = 'live-patch') {
        let actualJs = code || '';
        try { actualJs = extractJsFromPlistOrRaw(actualJs); } catch (e) { setJsStatus(`Plist err: ${e.message}`, true); return false; }
        if (!actualJs.trim()) return false;
        try {
            const s = document.createElement('script');
            s.type = 'text/javascript';
            s.textContent = `\n//# sourceURL=tm-live-patch-${encodeURIComponent(label)}.js\n${actualJs}`;
            (document.head || document.documentElement).appendChild(s);
            pushLiveLog('JS', `executeLiveJsCode (${label})`, `${actualJs.length} chars`);
            setJsStatus(`Dijalankan (${actualJs.length} chars)`);
            return true;
        } catch (err) {
            setJsStatus(`Error: ${err.message}`, true);
            return false;
        }
    }

    function loadJsContentIntoEditor(jsUrl) {
        if (!jsUrl) return;
        ensureJsFloatingPanel();
        jsPanelEl.style.display = 'flex';
        if (jsSourceSelect) jsSourceSelect.value = jsUrl;
        const applyText = (txt) => {
            rawJsBuffer = txt;
            jsEditorArea.value = jsPlistModeCheck?.checked ? wrapJsInPlistDocument(txt) : txt;
            setJsStatus(`Loaded (${txt.length} chars).`);
        };
        if (jsSourceCache.has(jsUrl)) { applyText(jsSourceCache.get(jsUrl)); return; }
        const onLoaded = (txt) => { jsSourceCache.set(jsUrl, txt); applyText(txt); };
        if (typeof GM_xmlhttpRequest === 'function') {
            GM_xmlhttpRequest({ method: 'GET', url: jsUrl, onload: r => onLoaded(r.responseText || '') });
        } else {
            fetch(jsUrl).then(r => r.text()).then(onLoaded).catch(e => setJsStatus(e.message, true));
        }
    }

    function syncJsSourceSelector() {
        if (!jsSourceSelect) return;
        const prev = jsSourceSelect.value;
        jsSourceSelect.innerHTML = '<option value="">-- Pilih File .JS --</option>';
        [...found.values()].filter(i => i.ext === '.js' || /\.js(\?|#|$)/i.test(i.url)).forEach(item => {
            const opt = document.createElement('option');
            opt.value = item.url;
            opt.textContent = item.url.split('/').pop()?.slice(0, 45) || item.url;
            if (item.url === prev) opt.selected = true;
            jsSourceSelect.appendChild(opt);
        });
    }

    function syncSavedPatchSelector() {
        if (!jsSavedSelect) return;
        const prev = jsSavedSelect.value;
        jsSavedSelect.innerHTML = '<option value="">-- Saved JS Patches --</option>';
        Object.keys(savedJsPatches).forEach(k => {
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = `${savedJsPatches[k].autoRun ? '[AUTO] ' : ''}${k}`;
            if (k === prev) opt.selected = true;
            jsSavedSelect.appendChild(opt);
        });
    }

    function ensureJsFloatingPanel() {
        if (jsPanelEl && document.getElementById('m3u8-js-patch-panel')) return;
        jsPanelEl = document.createElement('div');
        jsPanelEl.id = 'm3u8-js-patch-panel';
        jsPanelEl.style.cssText = 'position:fixed;left:12px;top:52px;z-index:2147483647;width:365px;max-width:calc(100vw - 24px);max-height:80vh;background:#0f172a;color:#f8fafc;border:1px solid #a855f7;border-radius:10px;box-shadow:0 10px 28px rgba(0,0,0,.6);font-family:system-ui,-apple-system,sans-serif;font-size:12px;display:none;flex-direction:column;overflow:hidden;';

        const hdr = document.createElement('div');
        hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#1e293b;border-bottom:1px solid #334155;font-weight:700;color:#d8b4fe;cursor:move;touch-action:none;user-select:none;';
        hdr.innerHTML = '<span>⠿ JS Viewer & Live Patch</span>';
        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = 'background:#475569;color:#fff;border:none;border-radius:5px;padding:2px 8px;cursor:pointer;';
        closeBtn.onclick = () => { jsPanelEl.style.display = 'none'; };
        hdr.appendChild(closeBtn);

        const body = document.createElement('div');
        body.style.cssText = 'padding:8px;display:flex;flex-direction:column;gap:6px;overflow-y:auto;';

        jsSourceSelect = document.createElement('select');
        jsSourceSelect.style.cssText = 'width:100%;background:#1e293b;color:#d8b4fe;border:1px solid #475569;border-radius:5px;padding:4px;font-size:11px;';
        jsSourceSelect.onchange = () => jsSourceSelect.value && loadJsContentIntoEditor(jsSourceSelect.value);

        jsSavedSelect = document.createElement('select');
        jsSavedSelect.style.cssText = 'width:100%;background:#1e293b;color:#e9d5ff;border:1px solid #475569;border-radius:5px;padding:4px;font-size:11px;';
        jsSavedSelect.onchange = () => {
            const p = savedJsPatches[jsSavedSelect.value];
            if (!p) return;
            jsNameInput.value = p.name;
            rawJsBuffer = p.code;
            jsEditorArea.value = jsPlistModeCheck.checked ? wrapJsInPlistDocument(p.code) : p.code;
            jsAutoRunCheck.checked = Boolean(p.autoRun);
        };

        const metaRow = document.createElement('div');
        metaRow.style.cssText = 'display:flex;gap:6px;align-items:center;';
        jsNameInput = document.createElement('input');
        jsNameInput.value = 'custom-patch.js';
        jsNameInput.style.cssText = 'flex:1;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 7px;font-size:11px;';

        jsPlistModeCheck = document.createElement('input');
        jsPlistModeCheck.type = 'checkbox';
        jsPlistModeCheck.onchange = () => {
            if (jsPlistModeCheck.checked && !jsInPlistMode) {
                rawJsBuffer = jsEditorArea.value;
                jsEditorArea.value = wrapJsInPlistDocument(rawJsBuffer);
                jsInPlistMode = true;
            } else if (!jsPlistModeCheck.checked && jsInPlistMode) {
                try { rawJsBuffer = extractJsFromPlistOrRaw(jsEditorArea.value); } catch (_) {}
                jsEditorArea.value = rawJsBuffer;
                jsInPlistMode = false;
            }
        };
        const pLbl = document.createElement('label');
        pLbl.style.cssText = 'font-size:10px;color:#f0abfc;display:inline-flex;align-items:center;gap:3px;';
        pLbl.append(jsPlistModeCheck, '.plist');

        jsAutoRunCheck = document.createElement('input');
        jsAutoRunCheck.type = 'checkbox';
        const aLbl = document.createElement('label');
        aLbl.style.cssText = 'font-size:10px;color:#cbd5e1;display:inline-flex;align-items:center;gap:3px;';
        aLbl.append(jsAutoRunCheck, 'Auto');

        metaRow.append(jsNameInput, pLbl, aLbl);

        jsEditorArea = document.createElement('textarea');
        jsEditorArea.spellcheck = false;
        jsEditorArea.style.cssText = 'width:100%;height:185px;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:7px;font-family:ui-monospace,monospace;font-size:11px;';

        const searchBar = buildSearchBar(jsEditorArea, setJsStatus);

        const actRow = document.createElement('div');
        actRow.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;';
        const saveRunBtn = document.createElement('button');
        saveRunBtn.textContent = 'Save & Run';
        saveRunBtn.style.cssText = 'background:#059669;color:#fff;border:none;border-radius:5px;padding:5px 10px;cursor:pointer;font-size:11px;font-weight:700;';
        saveRunBtn.onclick = () => {
            const name = (jsNameInput.value || '').trim() || `patch-${Date.now()}.js`;
            const code = extractJsFromPlistOrRaw(jsEditorArea.value || '');
            savedJsPatches[name] = { name, code, autoRun: jsAutoRunCheck.checked, updatedAt: new Date().toISOString() };
            saveJsonObj(STORAGE_KEY_JS_PATCHES, savedJsPatches);
            syncSavedPatchSelector();
            executeLiveJsCode(code, name);
        };

        const runOnlyBtn = document.createElement('button');
        runOnlyBtn.textContent = 'Run Only';
        runOnlyBtn.style.cssText = 'background:#2563eb;color:#fff;border:none;border-radius:5px;padding:5px 9px;cursor:pointer;font-size:11px;';
        runOnlyBtn.onclick = () => executeLiveJsCode(jsEditorArea.value || '', jsNameInput.value || 'temp.js');

        const logBtn = document.createElement('button');
        logBtn.textContent = 'Live Log';
        logBtn.style.cssText = 'background:#16a34a;color:#fff;border:none;border-radius:5px;padding:5px 8px;cursor:pointer;font-size:11px;';
        logBtn.onclick = openLogFloatingPanel;

        actRow.append(saveRunBtn, runOnlyBtn, logBtn);
        jsStatusEl = document.createElement('div');
        jsStatusEl.textContent = 'Siap live patch .js + search.';
        jsStatusEl.style.cssText = 'font-size:10px;color:#94a3b8;';

        body.append(jsSourceSelect, jsSavedSelect, metaRow, searchBar, jsEditorArea, actRow, jsStatusEl);
        jsPanelEl.append(hdr, body);
        document.documentElement.appendChild(jsPanelEl);
        applySavedPosition(jsPanelEl, STORAGE_KEY_JS_POS);
        enableDrag(hdr, jsPanelEl, STORAGE_KEY_JS_POS);
        syncJsSourceSelector();
        syncSavedPatchSelector();
    }

    function openJsFloatingPanel(initialUrl = '') {
        ensureJsFloatingPanel();
        syncJsSourceSelector();
        syncSavedPatchSelector();
        jsPanelEl.style.display = 'flex';
        if (initialUrl) loadJsContentIntoEditor(initialUrl);
    }

    // =========================================================================
    // JSON EDITOR (.PLIST + SEARCH + INSTANT LIVE APPLY WITHOUT RELOAD)
    // =========================================================================
    let jsonPanelEl, jsonSourceSelect, jsonSavedSelect, jsonNameInput, jsonPatternInput, jsonEditorArea, jsonStatusEl, jsonEnabledCheck, jsonPlistCheck;
    let jsonInPlistMode = false;

    function setJsonStatus(msg, isError = false) {
        if (!jsonStatusEl) return;
        jsonStatusEl.textContent = msg;
        jsonStatusEl.style.color = isError ? '#fca5a5' : '#fde047';
    }

    function parseJsonOrPlistText(rawText) {
        const trimmed = (rawText || '').trim();
        if (!trimmed) throw new Error('Kosong');
        if (trimmed.startsWith('<?xml') || trimmed.startsWith('<plist') || trimmed.startsWith('<dict') || trimmed.startsWith('<array')) {
            return plistXmlToJsonObj(trimmed);
        }
        return JSON.parse(trimmed);
    }

    function loadJsonIntoEditor(targetUrl) {
        if (!targetUrl) return;
        ensureJsonFloatingPanel();
        jsonPanelEl.style.display = 'flex';
        if (jsonSourceSelect) jsonSourceSelect.value = targetUrl;
        try {
            const u = new URL(targetUrl, location.href);
            jsonPatternInput.value = `${u.origin}${u.pathname}`;
            jsonNameInput.value = (u.pathname.split('/').pop() || 'api') + '.json';
        } catch (_) {
            jsonPatternInput.value = targetUrl;
        }
        const cached = capturedJsonBodies.get(targetUrl);
        if (cached?.rawText) {
            jsonEditorArea.value = jsonPlistCheck.checked ? jsonToPlistXml(cached.rawText) : JSON.stringify(JSON.parse(cached.rawText), null, 2);
            setJsonStatus(`Loaded (${cached.source}).`);
        }
    }

    function syncJsonSourceSelector() {
        if (!jsonSourceSelect) return;
        const prev = jsonSourceSelect.value;
        jsonSourceSelect.innerHTML = '<option value="">-- Pilih JSON / API --</option>';
        const urls = new Set([...capturedJsonBodies.keys(), ...[...found.values()].filter(i => i.ext === '.json' || i.ext === 'API').map(i => i.url)]);
        urls.forEach(uStr => {
            const opt = document.createElement('option');
            opt.value = uStr;
            opt.textContent = `${capturedJsonBodies.has(uStr) ? '[BODY] ' : ''}${uStr.slice(0, 50)}`;
            if (uStr === prev) opt.selected = true;
            jsonSourceSelect.appendChild(opt);
        });
    }

    function syncSavedJsonPatchSelector() {
        if (!jsonSavedSelect) return;
        const prev = jsonSavedSelect.value;
        jsonSavedSelect.innerHTML = '<option value="">-- Saved JSON Patches --</option>';
        Object.keys(savedJsonPatches).forEach(k => {
            const p = savedJsonPatches[k];
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = `${p.enabled ? '[ON] ' : '[OFF] '}${k}`;
            if (k === prev) opt.selected = true;
            jsonSavedSelect.appendChild(opt);
        });
    }

    function ensureJsonFloatingPanel() {
        if (jsonPanelEl && document.getElementById('m3u8-json-patch-panel')) return;
        jsonPanelEl = document.createElement('div');
        jsonPanelEl.id = 'm3u8-json-patch-panel';
        jsonPanelEl.style.cssText = 'position:fixed;left:24px;top:96px;z-index:2147483647;width:375px;max-width:calc(100vw - 24px);max-height:82vh;background:#0f172a;color:#f8fafc;border:1px solid #f59e0b;border-radius:10px;box-shadow:0 10px 28px rgba(0,0,0,.6);font-family:system-ui,-apple-system,sans-serif;font-size:12px;display:none;flex-direction:column;overflow:hidden;';

        const hdr = document.createElement('div');
        hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#1e293b;border-bottom:1px solid #334155;font-weight:700;color:#fbbf24;cursor:move;touch-action:none;user-select:none;';
        hdr.innerHTML = '<span>⠿ JSON Editor & Live Override</span>';
        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = 'background:#475569;color:#fff;border:none;border-radius:5px;padding:2px 8px;cursor:pointer;';
        closeBtn.onclick = () => { jsonPanelEl.style.display = 'none'; };
        hdr.appendChild(closeBtn);

        const body = document.createElement('div');
        body.style.cssText = 'padding:8px;display:flex;flex-direction:column;gap:6px;overflow-y:auto;';

        jsonSourceSelect = document.createElement('select');
        jsonSourceSelect.style.cssText = 'width:100%;background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:5px;padding:4px;font-size:11px;';
        jsonSourceSelect.onchange = () => jsonSourceSelect.value && loadJsonIntoEditor(jsonSourceSelect.value);

        jsonSavedSelect = document.createElement('select');
        jsonSavedSelect.style.cssText = 'width:100%;background:#1e293b;color:#fef08a;border:1px solid #475569;border-radius:5px;padding:4px;font-size:11px;';
        jsonSavedSelect.onchange = () => {
            const p = savedJsonPatches[jsonSavedSelect.value];
            if (!p) return;
            jsonNameInput.value = p.name;
            jsonPatternInput.value = p.targetPattern || '';
            jsonEnabledCheck.checked = Boolean(p.enabled);
            jsonEditorArea.value = jsonPlistCheck.checked ? jsonToPlistXml(p.code) : p.code;
        };

        const metaRow = document.createElement('div');
        metaRow.style.cssText = 'display:flex;gap:6px;align-items:center;';
        jsonNameInput = document.createElement('input');
        jsonNameInput.value = 'custom-response.json';
        jsonNameInput.style.cssText = 'flex:1;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 7px;font-size:11px;';

        jsonPlistCheck = document.createElement('input');
        jsonPlistCheck.type = 'checkbox';
        jsonPlistCheck.onchange = () => {
            try {
                if (jsonPlistCheck.checked && !jsonInPlistMode) {
                    jsonEditorArea.value = jsonToPlistXml(jsonEditorArea.value);
                    jsonInPlistMode = true;
                } else if (!jsonPlistCheck.checked && jsonInPlistMode) {
                    jsonEditorArea.value = JSON.stringify(plistXmlToJsonObj(jsonEditorArea.value), null, 2);
                    jsonInPlistMode = false;
                }
            } catch (e) { setJsonStatus(e.message, true); }
        };
        const pLbl = document.createElement('label');
        pLbl.style.cssText = 'font-size:10px;color:#fcd34d;display:inline-flex;align-items:center;gap:3px;';
        pLbl.append(jsonPlistCheck, '.plist');

        jsonEnabledCheck = document.createElement('input');
        jsonEnabledCheck.type = 'checkbox';
        jsonEnabledCheck.checked = true;
        const eLbl = document.createElement('label');
        eLbl.style.cssText = 'font-size:10px;color:#fde047;display:inline-flex;align-items:center;gap:3px;';
        eLbl.append(jsonEnabledCheck, 'Hook');

        metaRow.append(jsonNameInput, pLbl, eLbl);

        jsonPatternInput = document.createElement('input');
        jsonPatternInput.placeholder = 'Target URL / /api/... / *wildcard*';
        jsonPatternInput.style.cssText = 'width:100%;background:#1e293b;color:#7dd3fc;border:1px solid #475569;border-radius:5px;padding:4px 7px;font-size:11px;';

        jsonEditorArea = document.createElement('textarea');
        jsonEditorArea.spellcheck = false;
        jsonEditorArea.style.cssText = 'width:100%;height:180px;background:#020617;color:#fef3c7;border:1px solid #334155;border-radius:6px;padding:7px;font-family:ui-monospace,monospace;font-size:11px;';

        const searchBar = buildSearchBar(jsonEditorArea, setJsonStatus);

        const actRow = document.createElement('div');
        actRow.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;';
        const saveApplyBtn = document.createElement('button');
        saveApplyBtn.textContent = 'Save & Hook Live';
        saveApplyBtn.style.cssText = 'background:#d97706;color:#fff;border:none;border-radius:5px;padding:5px 10px;cursor:pointer;font-size:11px;font-weight:700;';
        saveApplyBtn.onclick = () => {
            const name = (jsonNameInput.value || '').trim() || `json-${Date.now()}.json`;
            const targetPattern = (jsonPatternInput.value || '').trim();
            let normalized = '';
            try {
                normalized = JSON.stringify(parseJsonOrPlistText(jsonEditorArea.value || ''), null, 2);
            } catch (e) {
                setJsonStatus(`Parse error: ${e.message}`, true);
                return;
            }
            savedJsonPatches[name] = {
                name, targetPattern, code: normalized, enabled: jsonEnabledCheck.checked, updatedAt: new Date().toISOString()
            };
            saveJsonObj(STORAGE_KEY_JSON_PATCHES, savedJsonPatches);
            syncJsonRegistryFromSaved();
            syncSavedJsonPatchSelector();
            const updated = jsonEnabledCheck.checked && targetPattern ? applyJsonPatchLiveInMemory(targetPattern, normalized) : 0;
            pushLiveLog('JSON', `saveAndHook (${name})`, `${targetPattern} (cache updated: ${updated})`, { url: targetPattern });
            setJsonStatus(`Hook aktif tanpa reload (cache updated: ${updated}).`);
        };

        const fmtBtn = document.createElement('button');
        fmtBtn.textContent = 'Format';
        fmtBtn.style.cssText = 'background:#0284c7;color:#fff;border:none;border-radius:5px;padding:5px 8px;cursor:pointer;font-size:11px;';
        fmtBtn.onclick = () => {
            try {
                const obj = parseJsonOrPlistText(jsonEditorArea.value);
                jsonEditorArea.value = jsonPlistCheck.checked ? jsonToPlistXml(JSON.stringify(obj)) : JSON.stringify(obj, null, 2);
                setJsonStatus('Diformat rapi.');
            } catch (e) { setJsonStatus(e.message, true); }
        };

        actRow.append(saveApplyBtn, fmtBtn);
        jsonStatusEl = document.createElement('div');
        jsonStatusEl.textContent = 'Siap live patch JSON + search.';
        jsonStatusEl.style.cssText = 'font-size:10px;color:#94a3b8;';

        body.append(jsonSourceSelect, jsonSavedSelect, metaRow, jsonPatternInput, searchBar, jsonEditorArea, actRow, jsonStatusEl);
        jsonPanelEl.append(hdr, body);
        document.documentElement.appendChild(jsonPanelEl);
        applySavedPosition(jsonPanelEl, STORAGE_KEY_JSON_POS);
        enableDrag(hdr, jsonPanelEl, STORAGE_KEY_JSON_POS);
        syncJsonSourceSelector();
        syncSavedJsonPatchSelector();
    }

    function openJsonFloatingPanel(initialUrl = '') {
        ensureJsonFloatingPanel();
        syncJsonSourceSelector();
        syncSavedJsonPatchSelector();
        jsonPanelEl.style.display = 'flex';
        if (initialUrl) loadJsonIntoEditor(initialUrl);
    }

    // =========================================================================
    // STORAGE LIVE PATCH (BLINK-SAFE)
    // =========================================================================
    let storagePanelEl, storageAreaSelect, storageSearchInput, storageKeySelect, storageKeyInput, storageEditorArea, storagePlistCheck, storageStatusEl;
    let storageInPlistMode = false;

    function setStorageStatus(msg, isError = false) {
        if (!storageStatusEl) return;
        storageStatusEl.textContent = msg;
        storageStatusEl.style.color = isError ? '#fca5a5' : '#7dd3fc';
    }

    function renderStorageEditorList() {
        if (!storageKeySelect || isPanelDragging) return;
        const st = storageAreaSelect?.value === 'session' ? window.sessionStorage : window.localStorage;
        const q = (storageSearchInput?.value || '').trim().toLowerCase();
        const prev = storageKeySelect.value;
        storageKeySelect.innerHTML = '<option value="">-- Pilih Key --</option>';
        try {
            for (let i = 0; i < st.length; i++) {
                const k = st.key(i);
                if (!k || k.startsWith('tm_m3u8_')) continue;
                const v = st.getItem(k) || '';
                if (q && !k.toLowerCase().includes(q) && !v.toLowerCase().includes(q)) continue;
                const opt = document.createElement('option');
                opt.value = k;
                opt.textContent = `${k} (${v.length}c)`;
                if (k === prev) opt.selected = true;
                storageKeySelect.appendChild(opt);
            }
        } catch (_) {}
    }

    function loadStorageKeyIntoEditor(keyName) {
        if (!keyName) return;
        const st = storageAreaSelect?.value === 'session' ? window.sessionStorage : window.localStorage;
        const val = st.getItem(keyName) ?? '';
        storageKeyInput.value = keyName;
        storageKeySelect.value = keyName;
        let parsed = null;
        try { parsed = JSON.parse(val); } catch (_) {}
        storageInPlistMode = Boolean(storagePlistCheck?.checked);
        storageEditorArea.value = storageInPlistMode
            ? `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n${valueToPlistNode(parsed ?? val, 2)}\n</plist>`
            : (parsed ? JSON.stringify(parsed, null, 2) : val);
        setStorageStatus(`Key "${keyName}" dimuat.`);
    }

    function applyStorageLivePatch() {
        const keyName = (storageKeyInput?.value || '').trim();
        if (!keyName) return;
        let finalVal = storageEditorArea.value || '';
        const trimmed = finalVal.trim();
        if (trimmed.startsWith('<?xml') || trimmed.startsWith('<plist')) {
            try {
                const parsed = plistXmlToJsonObj(trimmed);
                finalVal = typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
            } catch (e) { setStorageStatus(e.message, true); return; }
        }
        const area = storageAreaSelect?.value === 'session' ? 'sessionStorage' : 'localStorage';
        inStorageHook = true;
        try {
            const setter = area === 'sessionStorage' ? origSessionSetItem : origLocalSetItem;
            setter(keyName, finalVal);
            pushLiveLog('STORAGE', `livePatch.${area}`, `${keyName} = ${finalVal.slice(0, 120)}`, { area, key: keyName, value: finalVal });
            setStorageStatus(`Applied ke ${area}: ${keyName}`);
        } finally {
            inStorageHook = false;
        }
    }

    function ensureStorageFloatingPanel() {
        if (storagePanelEl && document.getElementById('m3u8-storage-patch-panel')) return;
        storagePanelEl = document.createElement('div');
        storagePanelEl.id = 'm3u8-storage-patch-panel';
        storagePanelEl.style.cssText = 'position:fixed;left:20px;top:84px;z-index:2147483647;width:375px;max-width:calc(100vw - 24px);max-height:80vh;background:#0f172a;color:#f8fafc;border:1px solid #38bdf8;border-radius:10px;box-shadow:0 10px 28px rgba(0,0,0,.65);font-family:system-ui,-apple-system,sans-serif;font-size:12px;display:none;flex-direction:column;overflow:hidden;';

        const hdr = document.createElement('div');
        hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#1e293b;border-bottom:1px solid #334155;font-weight:700;color:#7dd3fc;cursor:move;touch-action:none;user-select:none;';
        hdr.innerHTML = '<span>⠿ Storage Live Patch (.plist)</span>';
        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = 'background:#475569;color:#fff;border:none;border-radius:5px;padding:2px 8px;cursor:pointer;';
        closeBtn.onclick = () => { storagePanelEl.style.display = 'none'; };
        hdr.appendChild(closeBtn);

        const body = document.createElement('div');
        body.style.cssText = 'padding:8px;display:flex;flex-direction:column;gap:6px;overflow-y:auto;';

        const row1 = document.createElement('div');
        row1.style.cssText = 'display:flex;gap:5px;';
        storageAreaSelect = document.createElement('select');
        storageAreaSelect.style.cssText = 'background:#1e293b;color:#7dd3fc;border:1px solid #475569;border-radius:5px;padding:4px;font-size:11px;';
        storageAreaSelect.innerHTML = '<option value="local">localStorage</option><option value="session">sessionStorage</option>';
        storageAreaSelect.onchange = renderStorageEditorList;

        storageSearchInput = document.createElement('input');
        storageSearchInput.placeholder = 'Search key/value...';
        storageSearchInput.style.cssText = 'flex:1;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 7px;font-size:11px;';
        storageSearchInput.oninput = renderStorageEditorList;
        row1.append(storageAreaSelect, storageSearchInput);

        storageKeySelect = document.createElement('select');
        storageKeySelect.style.cssText = 'width:100%;background:#1e293b;color:#e0f2fe;border:1px solid #475569;border-radius:5px;padding:4px;font-size:11px;';
        storageKeySelect.onchange = () => storageKeySelect.value && loadStorageKeyIntoEditor(storageKeySelect.value);

        const row2 = document.createElement('div');
        row2.style.cssText = 'display:flex;gap:6px;align-items:center;';
        storageKeyInput = document.createElement('input');
        storageKeyInput.placeholder = 'Key name...';
        storageKeyInput.style.cssText = 'flex:1;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 7px;font-size:11px;';
        storagePlistCheck = document.createElement('input');
        storagePlistCheck.type = 'checkbox';
        storagePlistCheck.checked = true;
        const pLbl = document.createElement('label');
        pLbl.style.cssText = 'font-size:10px;color:#7dd3fc;display:inline-flex;align-items:center;gap:3px;';
        pLbl.append(storagePlistCheck, '.plist');
        row2.append(storageKeyInput, pLbl);

        storageEditorArea = document.createElement('textarea');
        storageEditorArea.spellcheck = false;
        storageEditorArea.style.cssText = 'width:100%;height:185px;background:#020617;color:#bae6fd;border:1px solid #334155;border-radius:6px;padding:7px;font-family:ui-monospace,monospace;font-size:11px;';

        const actRow = document.createElement('div');
        actRow.style.cssText = 'display:flex;gap:5px;';
        const applyBtn = document.createElement('button');
        applyBtn.textContent = 'Live Patch';
        applyBtn.style.cssText = 'background:#0284c7;color:#fff;border:none;border-radius:5px;padding:5px 10px;cursor:pointer;font-size:11px;font-weight:700;';
        applyBtn.onclick = applyStorageLivePatch;

        const refBtn = document.createElement('button');
        refBtn.textContent = 'Refresh';
        refBtn.style.cssText = 'background:#334155;color:#fff;border:none;border-radius:5px;padding:5px 8px;cursor:pointer;font-size:11px;';
        refBtn.onclick = renderStorageEditorList;
        actRow.append(applyBtn, refBtn);

        storageStatusEl = document.createElement('div');
        storageStatusEl.textContent = 'Siap live patch storage.';
        storageStatusEl.style.cssText = 'font-size:10px;color:#94a3b8;';

        body.append(row1, storageKeySelect, row2, storageEditorArea, actRow, storageStatusEl);
        storagePanelEl.append(hdr, body);
        document.documentElement.appendChild(storagePanelEl);
        applySavedPosition(storagePanelEl, STORAGE_KEY_STORAGE_POS);
        enableDrag(hdr, storagePanelEl, STORAGE_KEY_STORAGE_POS);
        renderStorageEditorList();
    }

    function openStorageFloatingPanel() {
        ensureStorageFloatingPanel();
        renderStorageEditorList();
        storagePanelEl.style.display = 'flex';
    }

    // =========================================================================
    // MAIN FLOATING PANEL & DRAG (ANDROID CLAMPED)
    // =========================================================================
    let listEl, countEl, panelEl, filterBarEl, quickBarEl, statusLineEl;

    function setQuickStatus(msg, isError = false) {
        if (!statusLineEl) return;
        statusLineEl.textContent = msg;
        statusLineEl.style.color = isError ? '#fca5a5' : '#86efac';
    }

    function applySavedPosition(el, storageKey = STORAGE_KEY_POS) {
        try {
            const pos = JSON.parse(localStorage.getItem(storageKey) || 'null');
            if (!pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') return;
            const maxX = Math.max(0, (window.innerWidth || 360) - 80);
            const maxY = Math.max(0, (window.innerHeight || 640) - 60);
            el.style.left = `${Math.min(Math.max(0, pos.left), maxX)}px`;
            el.style.top = `${Math.min(Math.max(0, pos.top), maxY)}px`;
            el.style.right = 'auto';
            el.style.bottom = 'auto';
        } catch (_) {}
    }

    function enableDrag(handle, target, storageKey = STORAGE_KEY_POS) {
        let dragging = false, offsetX = 0, offsetY = 0;
        handle.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button, input, select, label, textarea')) return;
            dragging = true;
            isPanelDragging = true;
            const rect = target.getBoundingClientRect();
            offsetX = e.clientX - rect.left;
            offsetY = e.clientY - rect.top;
            handle.setPointerCapture?.(e.pointerId);
            e.preventDefault();
        });
        handle.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const maxX = Math.max(0, window.innerWidth - target.offsetWidth);
            const maxY = Math.max(0, window.innerHeight - target.offsetHeight);
            target.style.left = `${Math.min(Math.max(0, e.clientX - offsetX), maxX)}px`;
            target.style.top = `${Math.min(Math.max(0, e.clientY - offsetY), maxY)}px`;
            target.style.right = 'auto';
            target.style.bottom = 'auto';
        });
        const stop = () => {
            if (!dragging) return;
            dragging = false;
            isPanelDragging = false;
            const rect = target.getBoundingClientRect();
            try { localStorage.setItem(storageKey, JSON.stringify({ left: Math.round(rect.left), top: Math.round(rect.top) })); } catch (_) {}
        };
        handle.addEventListener('pointerup', stop);
        handle.addEventListener('pointercancel', stop);
    }

    function renderFilterBar() {
        if (!filterBarEl) return;
        filterBarEl.innerHTML = '';
        ['ALL', '.m3u8', '.mp4', '.js', '.json', 'API'].forEach(fmt => {
            const c = fmt === 'ALL' ? found.size : [...found.values()].filter(i => i.ext === fmt).length;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = `${fmt} (${c})`;
            btn.style.cssText = `border:none;border-radius:999px;padding:2px 8px;font-size:10px;cursor:pointer;${activeFilter === fmt ? 'background:#2563eb;color:#fff;font-weight:700;' : 'background:#1e293b;color:#cbd5e1;'}`;
            btn.onclick = () => { activeFilter = fmt; renderFilterBar(); renderList(); };
            filterBarEl.appendChild(btn);
        });
    }

    function renderList() {
        if (!listEl || !countEl) return;
        countEl.textContent = String(found.size);
        listEl.innerHTML = '';
        const items = [...found.values()].reverse().filter(i => activeFilter === 'ALL' || i.ext === activeFilter);
        items.slice(0, 60).forEach(item => {
            const card = document.createElement('div');
            card.style.cssText = 'background:#0f172a;border:1px solid #1e293b;border-radius:7px;padding:7px;display:flex;flex-direction:column;gap:5px;';
            const urlBox = document.createElement('div');
            urlBox.textContent = item.url;
            urlBox.style.cssText = 'word-break:break-all;color:#38bdf8;font-size:10px;';
            const actions = document.createElement('div');
            actions.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;';

            const copyBtn = document.createElement('button');
            copyBtn.textContent = 'Copy';
            copyBtn.style.cssText = 'background:#2563eb;color:#fff;border:none;border-radius:4px;padding:3px 8px;font-size:10px;';
            copyBtn.onclick = () => copyText(item.url);

            const openBtn = document.createElement('button');
            openBtn.textContent = 'Open';
            openBtn.style.cssText = 'background:#334155;color:#fff;border:none;border-radius:4px;padding:3px 8px;font-size:10px;';
            openBtn.onclick = () => safeOpenUrl(item.url);

            actions.append(copyBtn, openBtn);
            if (item.ext === '.js' || /\.js(\?|#|$)/i.test(item.url)) {
                const b = document.createElement('button');
                b.textContent = 'Patch .JS';
                b.style.cssText = 'background:#9333ea;color:#fff;border:none;border-radius:4px;padding:3px 8px;font-size:10px;';
                b.onclick = () => openJsFloatingPanel(item.url);
                actions.appendChild(b);
            }
            if (item.ext === '.json' || item.ext === 'API' || capturedJsonBodies.has(item.url)) {
                const b = document.createElement('button');
                b.textContent = 'Edit JSON';
                b.style.cssText = 'background:#d97706;color:#fff;border:none;border-radius:4px;padding:3px 8px;font-size:10px;';
                b.onclick = () => openJsonFloatingPanel(item.url);
                actions.appendChild(b);
            }
            card.append(urlBox, actions);
            listEl.appendChild(card);
        });
    }

    function createUI() {
        if (document.getElementById('m3u8-detector-panel')) return;
        panelEl = document.createElement('div');
        panelEl.id = 'm3u8-detector-panel';
        panelEl.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;width:365px;max-width:calc(100vw - 24px);max-height:78vh;background:#14161f;color:#f1f5f9;border:1px solid #334155;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.45);font-family:system-ui,-apple-system,sans-serif;font-size:12px;display:flex;flex-direction:column;overflow:hidden;';

        const hdr = document.createElement('div');
        hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#1e293b;border-bottom:1px solid #334155;font-weight:600;cursor:move;touch-action:none;user-select:none;';
        hdr.innerHTML = '<span>⠿ Media (<span id="m3u8-count">0</span>)</span>';
        const minBtn = document.createElement('button');
        minBtn.textContent = '−';
        minBtn.style.cssText = 'background:#475569;color:#fff;border:none;border-radius:5px;padding:2px 8px;';
        hdr.appendChild(minBtn);

        quickBarEl = document.createElement('div');
        quickBarEl.style.cssText = 'display:flex;flex-direction:column;gap:5px;padding:6px 8px;background:#111827;border-bottom:1px solid #1e293b;';
        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;';

        const mkBtn = (label, bg, fn) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.style.cssText = `background:${bg};color:#fff;border:none;border-radius:4px;padding:3px 7px;font-size:10px;font-weight:700;`;
            b.onclick = fn;
            return b;
        };
        btnRow.append(
            mkBtn('JS Editor', '#9333ea', () => openJsFloatingPanel('')),
            mkBtn('JSON Editor', '#d97706', () => openJsonFloatingPanel('')),
            mkBtn('Storage Patch', '#0284c7', openStorageFloatingPanel),
            mkBtn('Live Log', '#16a34a', openLogFloatingPanel),
            mkBtn('Clear Cookie/Cache', '#b91c1c', clearActiveTabCookiesAndCache)
        );

        const expLbl = document.createElement('label');
        expLbl.style.cssText = 'font-size:10px;color:#fca5a5;display:inline-flex;align-items:center;gap:4px;';
        const expChk = document.createElement('input');
        expChk.type = 'checkbox';
        expChk.checked = stopServerPollingExp;
        expChk.onchange = () => applyServerPollingToggle(expChk.checked);
        expLbl.append(expChk, '[EXP] Stop Server Poll');

        statusLineEl = document.createElement('div');
        statusLineEl.textContent = 'Siap v1.1 (Blink-safe, Live Log Edit, JSON Hook).';
        statusLineEl.style.cssText = 'font-size:10px;color:#94a3b8;';
        quickBarEl.append(btnRow, expLbl, statusLineEl);

        filterBarEl = document.createElement('div');
        filterBarEl.style.cssText = 'display:flex;gap:5px;padding:6px 8px;background:#0f172a;overflow-x:auto;';

        listEl = document.createElement('div');
        listEl.style.cssText = 'padding:8px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;-webkit-overflow-scrolling:touch;';

        let minimized = false;
        minBtn.onclick = () => {
            minimized = !minimized;
            quickBarEl.style.display = minimized ? 'none' : 'flex';
            filterBarEl.style.display = minimized ? 'none' : 'flex';
            listEl.style.display = minimized ? 'none' : 'flex';
            minBtn.textContent = minimized ? '+' : '−';
        };

        panelEl.append(hdr, quickBarEl, filterBarEl, listEl);
        document.documentElement.appendChild(panelEl);
        applySavedPosition(panelEl, STORAGE_KEY_POS);
        enableDrag(hdr, panelEl, STORAGE_KEY_POS);
        countEl = document.getElementById('m3u8-count');
        renderFilterBar();
        renderList();
    }

    scanLocalAndSessionStorage();

    function init() {
        createUI();
        ensureJsFloatingPanel();
        ensureJsonFloatingPanel();
        ensureStorageFloatingPanel();
        ensureLogFloatingPanel();
    }

    window.addEventListener('DOMContentLoaded', init);
    if (document.readyState === 'interactive' || document.readyState === 'complete') init();
})();
