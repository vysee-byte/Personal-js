// ==UserScript==
// @name         Force Premium Element (is_subscribed + CSS Override)
// @namespace    http://tampermonkey.net/
// @version      1.1
// @description  Memaksa is_subscribed = true dan memunculkan semua elemen premium dengan CSS !important
// @author       You
// @match        *://*.komiku.to/*
// @match        *://komiku.to/*
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // 1. Paksa nilai is_subscribed menjadi true di seluruh scope window & document
    Object.defineProperty(window, 'is_subscribed', {
        get: function() { return true; },
        set: function(val) {}, 
        configurable: true
    });

    if (typeof document !== 'undefined') {
        Object.defineProperty(document, 'is_subscribed', {
            get: function() { return true; },
            configurable: true
        });
    }

    // 2. Injek CSS untuk memaksa tampilan elemen
    const style = document.createElement('style');
    style.id = 'premium-force-style';
    style.innerHTML = `
        /* Hapus semua class yang umum digunakan untuk menyembunyikan konten */
        .hidden, .d-none, .invisible, .sr-only, [aria-hidden="true"] {
            display: block !important;
            visibility: visible !important;
            opacity: 1 !important;
            clip: auto !important;
            white-space: normal !important;
            height: auto !important;
            width: auto !important;
            overflow: visible !important;
        }

        /* Target spesifik kelas/konten premium yang sering dipakai */
        .premium-element, 
        .premium-content, 
        .is-premium-hidden, 
        .locked-content, 
        [data-premium="true"],
        .vip-badge,
        .pro-feature {
            display: flex !important; /* atau block/flex tergantung layout aslinya */
            visibility: visible !important;
            opacity: 1 !important;
            pointer-events: auto !important;
        }

        /* Jika ada elemen yang di-set display:none secara inline oleh JS */
        *[style*="display: none"] {
            display: flex !important;
        }
        
        /* Pastikan tidak ada z-index negatif yang membuatnya hilang */
        .premium-element, .premium-content {
            z-index: 999999 !important;
        }
    `;
    document.head.appendChild(style);

    // 3. Fungsi pembersihan DOM tambahan
    function revealPremiumElements() {
        // Seleksi umum
        const selectors = [
            '.premium-element',
            '.premium-content',
            '.is-premium-hidden',
            '.locked-content',
            '[data-premium="true"]'
        ];

        selectors.forEach(selector => {
            const elements = document.querySelectorAll(selector);
            elements.forEach(el => {
                // Bersihkan atribut tersembunyi
                el.classList.remove('hidden');
                el.classList.remove('d-none');
                el.classList.remove('invisible');
                el.removeAttribute('aria-hidden');
                
                // Reset style inline dasar (kecuali jika ada logic khusus lain)
                el.style.display = ''; 
                el.style.visibility = '';
                el.style.opacity = '';
            });
        });
    }

    // Jalankan saat load pertama kali
    window.addEventListener('load', revealPremiumElements);

    // Observer untuk SPA (Single Page Application) agar elemen baru yang muncul langsung terbuka
    const observer = new MutationObserver((mutations) => {
        let shouldReveal = false;
        mutations.forEach((mutation) => {
            if (mutation.addedNodes.length) shouldReveal = true;
        });
        if (shouldReveal) {
            revealPremiumElements();
        }
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    console.log('[PremiumForce] is_subscribed paksa true & CSS override aktif.');
})();
