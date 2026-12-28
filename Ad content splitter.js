// ==UserScript==
// @name         Ad/Content Selector Splitter Helper
// @namespace    local.helper
// @version      0.1
// @description  Bantu cari selector spesifik & cek apakah blok mengandung video/iframe sebelum diblokir
// @match        *://*/*
// @grant        GM_setClipboard
// ==/UserScript==

(function () {
  'use strict';

  let active = false;
  let lastEl = null;

  const box = document.createElement('div');
  box.style.cssText = `
    position: fixed; z-index: 2147483647; right: 10px; bottom: 10px;
    background: #111827; color: #f9fafb; font: 12px/1.4 monospace;
    padding: 10px 12px; border-radius: 8px; max-width: 92vw;
    box-shadow: 0 8px 24px rgba(0,0,0,.35); border: 1px solid #374151;
  `;

  const toggleBtn = document.createElement('button');
  toggleBtn.textContent = 'Inspect: OFF';
  toggleBtn.style.cssText = 'cursor:pointer;padding:4px 8px;margin-bottom:6px;';

  const info = document.createElement('div');
  info.textContent = 'Klik Inspect untuk cek elemen (hindari blokir class utility seperti .-mx-2).';

  box.append(toggleBtn, info);
  document.documentElement.appendChild(box);

  function buildCandidates(el) {
    const out = [];
    if (el.id) out.push(`#${CSS.escape(el.id)}`);

    const classes = [...el.classList].filter(c => !/^-?m[xytrbl]?-|^-?p[xytrbl]?-|^flex|^grid|^w-|^h-/.test(c));
    if (classes.length) {
      out.push(`${el.tagName.toLowerCase()}.${classes.slice(0, 2).map(c => CSS.escape(c)).join('.')}`);
    }

    const attrs = ['data-ad', 'data-slot', 'data-testid', 'aria-label'];
    for (const a of attrs) {
      if (el.hasAttribute(a)) out.push(`${el.tagName.toLowerCase()}[${a}="${el.getAttribute(a)}"]`);
    }
    return [...new Set(out)];
  }

  function summarizeMedia(el) {
    const videos = el.querySelectorAll('video').length;
    const iframes = el.querySelectorAll('iframe').length;
    return `video=${videos}, iframe=${iframes}`;
  }

  function clearOutline() {
    if (lastEl) {
      lastEl.style.outline = '';
      lastEl.style.outlineOffset = '';
      lastEl = null;
    }
  }

  toggleBtn.addEventListener('click', () => {
    active = !active;
    toggleBtn.textContent = active ? 'Inspect: ON (tap target)' : 'Inspect: OFF';
    if (!active) clearOutline();
  });

  document.addEventListener('click', (e) => {
    if (!active || box.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();

    clearOutline();
    lastEl = e.target;
    lastEl.style.outline = '2px solid #ef4444';
    lastEl.style.outlineOffset = '-2px';

    const host = location.hostname;
    const candidates = buildCandidates(lastEl);
    const rules = candidates.map(sel => `${host}##${sel}`);

    info.innerHTML = `
      <div><b>Tag:</b> ${lastEl.tagName.toLowerCase()} | <b>${summarizeMedia(lastEl)}</b></div>
      <div><b>Classes:</b> ${[...lastEl.classList].join(' ') || '-'}</div>
      <div style="margin-top:6px;"><b>Kandidat rule:</b><br>${rules.join('<br>') || '(tidak ada selector spesifik)'}</div>
    `;

    if (rules[0] && typeof GM_setClipboard === 'function') {
      GM_setClipboard(rules[0]);
    }
  }, true);
})();
