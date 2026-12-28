// ==UserScript==
// @name         Nvirya AdGuard Lite
// @license      MIT
// @namespace    https://nvirya.com/adguard-lite
// @version      2.2.0
// @description  Lightweight, zero-clutter ad, popup, redirect, and anti-adblock blocker with quiet redirect alerts for iOS, Android, and desktop.
// @author       Nvirya
// @homepageURL  https://nvirya.com/adguard
// @supportURL   https://nvirya.help/adguard
// @match        *://*/*
// @icon         https://raw.nvirya.com/assets/icon128x128.png
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @grant        GM.registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      raw.nvirya.com
// @connect      *
// @run-at       document-start
// @all-frames   true
// @changelog    v2.2.0: Synced full v12.1.5 protection engine (Turnstile/reCAPTCHA fix, fake bonus & in-page push blocking, class/style MutationObserver, deep vignette/click-shield sweeps, unified hooks, updated ad filters); added lazy-mounted theme-matched Redirect Alerts (Open, Allow domain, Mute site) and essential native GM_registerMenuCommand controls.
// @downloadURL https://update.greasyfork.org/scripts/606106/Nvirya%20AdGuard%20Lite.user.js
// @updateURL https://update.greasyfork.org/scripts/606106/Nvirya%20AdGuard%20Lite.meta.js
// ==/UserScript==
/* ==Changelog==
v2.2.0
- Synced the full v12.1.5 protection engine from main Nvirya AdGuard (zero drift):
  - Embedded Turnstile/reCAPTCHA widgets no longer disable adblocking globally; full-page Cloudflare challenges still stand down.
  - Blocks linkless fake bonus / in-page push popups (VN/EN, unread badge, confetti, srcdoc iframes, closed Shadow DOM).
  - Watches class/style mutations (throttled), deepens vignette & click-shield sweeps, keeps lightweight script observer alive, and unifies duplicate main-world hooks.
  - Quieter redirects: stops blocking trusted external clicks; tightens path heuristics.
  - Updated ad/popunder/VN-gambling domain lists, cosmetic selectors, and media-stream whitelist.
- Added lazy-mounted, CSS-isolated Redirect Alert card (follows system Light/Dark, zero DOM footprint until triggered) with Open, Allow domain (persistent), Mute site (persistent), and 4s auto-dismiss.
- Added minimal status toast and essential GM_registerMenuCommand controls: Pause/Resume, Allow/Block site, Fix scroll, Clean page, Copy clean URL, Toggle redirect alerts, Unmute site, Sync filter URL, and Clear allowed/muted hosts.
- Updated homepage (nvirya.com/adguard) and support URL (nvirya.help/adguard).
==/Changelog== */
(function() {
	'use strict';

	const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
	const D = W.document;
	if (W.__NVIRYA_ADGUARD_X__) return;
	try { Object.defineProperty(W, '__NVIRYA_ADGUARD_X__', { value: true }); } catch (e) { W.__NVIRYA_ADGUARD_X__ = true; }
	// Note: `@connect *` in userscript header is required so user-configured HTTPS filter-list sync URLs can be fetched via GM_xmlhttpRequest.
	const VERSION = '2.2.0';
	const RE_GOOGLE_CORE_HOST = /(?:^|\.)(?:gstatic\.com|googleusercontent\.com|google\.(?:com|ad|ae|al|am|as|at|az|ba|be|bf|bg|bi|bj|bs|bt|by|ca|cat|cd|cf|cg|ch|ci|cl|cm|cn|co|cv|cz|de|dj|dk|dm|dz|ee|es|fi|fm|fr|ga|ge|gg|gl|gm|gp|gr|gy|hn|hr|ht|hu|ie|im|iq|is|it|je|jo|kg|ki|kz|la|li|lk|lt|lu|lv|md|me|mg|mk|ml|mn|ms|mu|mv|mw|ne|nl|no|nr|nu|pl|pn|ps|pt|ro|rs|ru|rw|sc|se|sh|si|sk|sm|sn|so|sr|st|td|tg|tk|tl|tm|tn|to|tt|vg|vu|ws|(?:com|co|ac|net|org)\.[a-z]{2}))$/i;
	const RE_YOUTUBE_HOST = /(?:^|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/i;
	const RE_YOUTUBE_AD_ENDPOINT = /(?:youtube\.com\/(?:api\/stats\/ads|pagead\/(?!ad_status)|get_midroll_|pcs\/activeview|youtubei\/v1\/player\/ad_break)|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google)/i;
	const RE_YOUTUBE_CDN_WHITELIST = /(?:googlevideo\.com|ytimg\.com|yt3\.ggpht\.com|youtube-nocookie\.com|youtube\.com\/(?:videoplayback|s\/player|yts\/|ptracking|api\/stats\/(?:playback|watchtime|qoe|atr)|youtubei\/v1\/(?!player\/ad_break))|instream\/ad_status\.js)/i;
	const RE_TRANSLATOR_WHITELIST = /^(?:https?:)?\/\/(?:[a-z0-9-]+\.)*(?:translate\.google\.(?:com|(?:com|co)\.[a-z]{2}|[a-z]{2,3})|translate\.googleapis\.com|bing\.com\/(?:translator|ttranslatev3|tfetspktok)|play\.google\.com\/log|api\.cognitive\.microsofttranslator\.com)(?:[/?#]|$)/i;
	const TRUSTED_DOCS_DOMAINS = /(?:wikipedia\.org|wiktionary\.org|wikimedia\.org|github\.com|gitlab\.com|archive\.org)$/i;
	const RE_TIER_A_DOCS_HOST = /(?:^|\.)(?:wikipedia\.org|wikimedia\.org|wiktionary\.org|github\.com|github\.io|githubusercontent\.com)$/i;
	const RE_SEARCH_DEBOUNCE_HOST = /(?:^|\.)(?:google\.(?:com|(?:com|co)\.[a-z]{2}|[a-z]{2,3})|bing\.com)$/i;
	const SEARCH_ENGINES = /(?:^|\.)(?:google\.(?:com|(?:com|co)\.[a-z]{2}|[a-z]{2,3})|bing\.com|yandex\.(?:com|ru|by|kz|uz|tr|ua)|duckduckgo\.com|baidu\.com|coccoc\.com|yahoo\.com|ecosia\.org|brave\.com)$/i;

	function isSearchEngineDomain(host) {
		const h = String(host || (W.location && W.location.hostname) || (typeof hostname !== 'undefined' ? hostname : '') || '').toLowerCase().replace(/\.$/, '');
		if (!h) return false;
		return RE_SEARCH_DEBOUNCE_HOST.test(h) || isGoogleCoreHost(h) || SEARCH_ENGINES.test(h);
	}

	function isFastPathTierA(host) {
		const h = String(host || (W.location && W.location.hostname) || (typeof hostname !== 'undefined' ? hostname : '') || '').toLowerCase().replace(/\.$/, '');
		if (!h) return false;
		return isGoogleCoreHost(h) || RE_TIER_A_DOCS_HOST.test(h);
	}
	const isTierADomain = isFastPathTierA;

	const RE_SECURITY_CHALLENGE = /(?:challenges\.cloudflare\.com|turnstile\/v0\/api\.js|\bcdn-cgi\/(?:challenge-platform|images\/trace|l\/chk_)|cf-turnstile|cf_chl_|__cf_chl|cf-spinner|cf-please-wait|hcaptcha\.com|recaptcha\.net|google\.com\/recaptcha|ddos-guard|arkoselabs\.com|funcaptcha\.com|geetest\.com)/i;
	const RE_SECURITY_CHALLENGE_HOST = /(?:^|\.)(?:challenges\.cloudflare\.com|hcaptcha\.com|recaptcha\.net|ddos-guard\.net|arkoselabs\.com|funcaptcha\.com|geetest\.com)$/i;
	const SCRIPT_START_TIME = Date.now();
	const RE_BAIT_ELEMENT = /ads?[-_]?box|adsbygoogle|banner[-_]?ad|ad[-_]?slot|ad[-_]?unit|ad[-_]?placement|textads|banner-ads/i;

	const runIdleTask = (fn, timeout = 2000) => (typeof W.requestIdleCallback === 'function' ? W.requestIdleCallback(fn, { timeout: timeout || 2500 }) : setTimeout(fn, timeout));

	function processInChunks(items, handler, maxDurationMs = 8, onComplete) {
		if (!items || !items.length) {
			if (onComplete) onComplete();
			return;
		}
		let index = 0;

		function step() {
			const start = (W.performance && W.performance.now) ? W.performance.now() : Date.now();
			while (index < items.length && (((W.performance && W.performance.now) ? W.performance.now() : Date.now()) - start) < maxDurationMs) {
				handler(items[index], index);
				index++;
			}
			if (index < items.length) {
				if (typeof W.requestIdleCallback === 'function') {
					W.requestIdleCallback(step, { timeout: 60 });
				} else {
					setTimeout(step, 0);
				}
			} else if (onComplete) {
				onComplete();
			}
		}
		step();
	}

	function mainWorldShield(targetWin) {
		const W = targetWin || window;
		const D = W.document || document;
		if (W.__NVIRYA_MAIN_SHIELD__) return;
		try { Object.defineProperty(W, '__NVIRYA_MAIN_SHIELD__', { value: true }); } catch (e) { W.__NVIRYA_MAIN_SHIELD__ = true; }

		const mwHost = String((W.location && W.location.hostname) || '').toLowerCase().replace(/\.$/, '');
		const mwHref = String((W.location && W.location.href) || '');
		if (
			/(?:^|\.)(?:challenges\.cloudflare\.com|hcaptcha\.com|recaptcha\.net|ddos-guard\.net|arkoselabs\.com|funcaptcha\.com|geetest\.com|gstatic\.com|googleusercontent\.com|google\.(?:com|(?:com|co)\.[a-z]{2}|[a-z]{2,3})|bing\.com|wikipedia\.org|github\.com|gitlab\.com)$/i.test(mwHost) ||
			/(?:challenges\.cloudflare\.com|\bcdn-cgi\/(?:challenge-platform|l\/chk_)|cf_chl_|__cf_chl)/i.test(mwHref) ||
			Boolean(W._cf_chl_opt || W.__cf$cv$params)
		) {
			return;
		}
		try {
			if (D.querySelector && D.querySelector('#challenge-running, #challenge-stage, #challenge-form, #cf-wrapper, script[src*="/cdn-cgi/challenge-platform/"]')) {
				W.__nvirya_has_security_challenge = true;
				return;
			}
		} catch (e) {}
		const isYouTube = /(?:^|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(mwHost);
		const RE_YT_AD_BLOCK = /(?:youtube\.com\/(?:api\/stats\/ads|pagead\/(?!ad_status)|get_midroll_|pcs\/activeview|youtubei\/v1\/player\/ad_break)|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google)/i;
		const RE_YT_STREAM_SAFE = /(?:googlevideo\.com|ytimg\.com|yt3\.ggpht\.com|youtube-nocookie\.com|youtube\.com\/(?:videoplayback|s\/player|yts\/|ptracking|api\/stats\/(?:playback|watchtime|qoe|atr)|youtubei\/v1\/(?!player\/ad_break))|instream\/ad_status\.js|translate\.google\.(?:com|(?:com|co)\.[a-z]{2}|[a-z]{2,3})|translate\.googleapis\.com|bing\.com\/(?:translator|ttranslatev3|tfetspktok)|play\.google\.com\/log|api\.cognitive\.microsofttranslator\.com)/i;

		if (isYouTube) {
			const YT_PLAYER_ENDPOINT_RE = /youtubei\/v1\/(?:player|watch|next)(?:[/?#]|$)/i;
			const YT_AD_KEYS_FAST_RE = /"(?:adPlacements|playerAds|adSlots|adBreakHeartbeatParams|adBreakRenderer)"/;

			const cleanYoutubePlayerObj = (obj) => {
				if (!obj || typeof obj !== 'object') return false;
				let altered = false;
				const stripKeys = (target) => {
					if (!target || typeof target !== 'object') return;
					if (Array.isArray(target.adPlacements) && target.adPlacements.length > 0) {
						target.adPlacements = [];
						altered = true;
					}
					if (Array.isArray(target.playerAds) && target.playerAds.length > 0) {
						target.playerAds = [];
						altered = true;
					}
					if (Array.isArray(target.adSlots) && target.adSlots.length > 0) {
						target.adSlots = [];
						altered = true;
					}
					if ('adBreakHeartbeatParams' in target) {
						delete target.adBreakHeartbeatParams;
						altered = true;
					}
					if ('adBreakRenderer' in target) {
						delete target.adBreakRenderer;
						altered = true;
					}
				};
				stripKeys(obj);
				if (obj.playerResponse && typeof obj.playerResponse === 'object') {
					stripKeys(obj.playerResponse);
				}
				if (Array.isArray(obj.onResponseReceivedEndpoints)) {
					for (let i = 0; i < obj.onResponseReceivedEndpoints.length; i++) {
						const ep = obj.onResponseReceivedEndpoints[i];
						if (ep && typeof ep === 'object') stripKeys(ep);
					}
				}
				return altered;
			};

			try {
				W.google_ad_status = 1;
				let _ytInitialPlayerResponse = W.ytInitialPlayerResponse;
				if (_ytInitialPlayerResponse && typeof _ytInitialPlayerResponse === 'object') {
					cleanYoutubePlayerObj(_ytInitialPlayerResponse);
				}
				Object.defineProperty(W, 'ytInitialPlayerResponse', {
					configurable: true,
					get: () => _ytInitialPlayerResponse,
					set: (v) => {
						try { if (v && typeof v === 'object') cleanYoutubePlayerObj(v); } catch (e) {}
						_ytInitialPlayerResponse = v;
					}
				});
			} catch (e) {}

			try {
				if (typeof W.fetch === 'function' && !W.fetch.__nvirya_yt_mw) {
					const origYtFetch = W.fetch;
					const ytFetch = function(input, init) {
						let urlStr = '';
						try {
							urlStr = typeof input === 'string' ? input : (input && input.url) || String(input || '');
						} catch (e) {}
						if (urlStr && RE_YT_AD_BLOCK.test(urlStr)) {
							const isAdBreak = /youtubei\/v1\/player\/ad_break/i.test(urlStr);
							const body = isAdBreak ? '{}' : '';
							const ct = isAdBreak ? 'application/json' : 'text/plain';
							if (typeof Response === 'function') {
								return Promise.resolve(new Response(body, { status: 200, statusText: 'OK', headers: { 'Content-Type': ct } }));
							}
						}
						const p = origYtFetch.apply(this, arguments);
						if (!urlStr || !YT_PLAYER_ENDPOINT_RE.test(urlStr)) return p;
						return p.then((resp) => {
							try { if (resp) resp.__nvirya_yt_target = true; } catch (e) {}
							return resp;
						});
					};
					try { Object.defineProperty(ytFetch, '__nvirya_yt_mw', { value: true }); } catch (e) {}
					W.fetch = ytFetch;
				}
			} catch (e) {}

			try {
				const rProto = W.Response && W.Response.prototype;
				if (rProto && !rProto.__nvirya_yt_resp) {
					const origJson = rProto.json;
					const origText = rProto.text;
					if (typeof origJson === 'function') {
						rProto.json = function() {
							const p = origJson.call(this);
							if (!this.__nvirya_yt_target && !YT_PLAYER_ENDPOINT_RE.test(this.url || '')) return p;
							return p.then((d) => {
								try { cleanYoutubePlayerObj(d); } catch (e) {}
								return d;
							});
						};
					}
					if (typeof origText === 'function') {
						rProto.text = function() {
							const p = origText.call(this);
							if (!this.__nvirya_yt_target && !YT_PLAYER_ENDPOINT_RE.test(this.url || '')) return p;
							return p.then((tStr) => {
								if (typeof tStr !== 'string' || !YT_AD_KEYS_FAST_RE.test(tStr)) return tStr;
								try {
									const o = JSON.parse(tStr);
									if (cleanYoutubePlayerObj(o)) return JSON.stringify(o);
								} catch (e) {}
								return tStr;
							});
						};
					}
					try { Object.defineProperty(rProto, '__nvirya_yt_resp', { value: true }); } catch (e) {}
				}
			} catch (e) {}

			try {
				const XHRProto = W.XMLHttpRequest && W.XMLHttpRequest.prototype;
				if (XHRProto && !XHRProto.__nvirya_yt_xhr_proto) {
					const origOpen = XHRProto.open;
					const origSend = XHRProto.send;
					const origRespTextDesc = Object.getOwnPropertyDescriptor(XHRProto, 'responseText');
					const origRespDesc = Object.getOwnPropertyDescriptor(XHRProto, 'response');

					XHRProto.open = function(method, url) {
						const uStr = typeof url === 'string' ? url : String(url || '');
						this.__nvirya_yt_url = uStr;
						this.__nvirya_yt_cache = null;
						this.__nvirya_yt_ad_blocked = Boolean(uStr && RE_YT_AD_BLOCK.test(uStr));
						if (this.__nvirya_yt_ad_blocked) {
							try { return origOpen.call(this, method || 'GET', 'data:application/json,%7B%7D'); } catch (e) {}
						}
						return origOpen.apply(this, arguments);
					};

					XHRProto.send = function() {
						if (this.__nvirya_yt_ad_blocked) {
							const xhr = this;
							const emptyJson = '{}';
							const respVal = xhr.responseType === 'json' ? {} : emptyJson;
							try {
								Object.defineProperty(xhr, 'readyState', { configurable: true, get: () => 4 });
								Object.defineProperty(xhr, 'status', { configurable: true, get: () => 200 });
								Object.defineProperty(xhr, 'statusText', { configurable: true, get: () => 'OK' });
								Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => emptyJson });
								Object.defineProperty(xhr, 'response', { configurable: true, get: () => respVal });
							} catch (e) {}
							setTimeout(() => {
								try {
									if (typeof xhr.onreadystatechange === 'function') xhr.onreadystatechange(new Event('readystatechange'));
									xhr.dispatchEvent(new Event('readystatechange'));
									if (typeof xhr.onload === 'function') xhr.onload(new Event('load'));
									xhr.dispatchEvent(new Event('load'));
									if (typeof xhr.onloadend === 'function') xhr.onloadend(new Event('loadend'));
									xhr.dispatchEvent(new Event('loadend'));
								} catch (e) {}
							}, 1);
							return;
						}
						return origSend.apply(this, arguments);
					};

					const pruneRawPlayerText = (xhr, raw) => {
						if (typeof raw !== 'string' || !xhr.__nvirya_yt_url || !YT_PLAYER_ENDPOINT_RE.test(xhr.__nvirya_yt_url)) {
							return raw;
						}
						if (!YT_AD_KEYS_FAST_RE.test(raw)) return raw;
						if (xhr.__nvirya_yt_cache && xhr.__nvirya_yt_cache.raw === raw) {
							return xhr.__nvirya_yt_cache.out;
						}
						try {
							const obj = JSON.parse(raw);
							const out = cleanYoutubePlayerObj(obj) ? JSON.stringify(obj) : raw;
							xhr.__nvirya_yt_cache = { raw, out };
							return out;
						} catch (e) {
							return raw;
						}
					};

					if (origRespTextDesc && typeof origRespTextDesc.get === 'function') {
						Object.defineProperty(XHRProto, 'responseText', {
							configurable: true,
							enumerable: origRespTextDesc.enumerable,
							get: function() {
								if (this.__nvirya_yt_ad_blocked) return '{}';
								const raw = origRespTextDesc.get.call(this);
								if (this.responseType && this.responseType !== '' && this.responseType !== 'text') return raw;
								return pruneRawPlayerText(this, raw);
							}
						});
					}

					if (origRespDesc && typeof origRespDesc.get === 'function') {
						Object.defineProperty(XHRProto, 'response', {
							configurable: true,
							enumerable: origRespDesc.enumerable,
							get: function() {
								if (this.__nvirya_yt_ad_blocked) return this.responseType === 'json' ? {} : '{}';
								const res = origRespDesc.get.call(this);
								if (!this.__nvirya_yt_url || !YT_PLAYER_ENDPOINT_RE.test(this.__nvirya_yt_url)) return res;
								if (typeof res === 'string') return pruneRawPlayerText(this, res);
								if (res && typeof res === 'object' && this.responseType === 'json') {
									try { cleanYoutubePlayerObj(res); } catch (e) {}
								}
								return res;
							}
						});
					}

					try { Object.defineProperty(XHRProto, '__nvirya_yt_xhr_proto', { value: true }); } catch (e) {}
				}
			} catch (e) {}

			return;
		}

		const RE_SHIELD_EXPLICIT_AD = /(?:^|\.|\/\/)(?:doubleclick|googlesyndication|googleadservices|adservice\.google|pagead2?|googletagservices|adsystem\.amazon|amazon-adsystem|adnxs|adsrvr|criteo|taboola|outbrain|outbrainimg|zemanta|mgid|pubmatic|rubiconproject|openx|smartadserver|scorecardresearch|moatads|doubleverify|adsafeprotected|quantserve|quantcast|highrevenueformat|topcreativeformat|highperformanceformat|wayfarerorthodox|cloudiniry|p7jeusk9n|kettledroopingcontinuation|zoologyfibre|effectivegatecpm|profitablegatecpm|highcpmgate|topcpmgate|revenuecpmgate|cpmrevenuegate|al5sm|co5n|optimalcpm|formatcpm|creativecpm|richcpm|484r|bvtpk|genaalkyls|bebangcaromel|casherscamize|bocciesbinderstraced|feebhumour|flintsaruke|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|getadmiral|succeedscene|eventexistence|merequartz|nebulousgarden|functionalcrown|nucleindinkly|kirpankinky|rushloiters|urosomeentrec|pucksdopes|ay267|bblaa|405kk|luugy|a-ads|balauplease|monetag|propellerads|propu\.sh|admaven|ad-maven|adcash|popads|popcash|adsterra|exoclick|exosrv|realsrv|magsrv|onclickmax|wingsmob|clickadilla|clb-spot|clickadu|adspyglass|asg-cdn|twinred|trafficjunky|tjstatic|trafficfactory|trafficstars|tsyndicate|juicyads|jads\.co|hilltopads|adxpansion|plugrush|clickstar|popundertotal|popunderjs|acscdn|onclkds|oclasrv|pushame|pushwhy|notix|izooto|richpush|richads|rollerads|evadav|galaksion|clickaine|dolohen|midgerelish|alwingulla|tharbadir|glizauvo|vemtoutcheeg|whecloud|yomeno\.xyz|bnhtml|profitableratecpmnetwork|profitablecpmratenetwork|adsterratech|runative-syndicate|supersedeaccolade|popcashjs\.b-cdn\.net|evadavdsp|popcent|popclck|cpmstar|cpmterra|onclicktop|taboola-display|code\.poptm\.com|pop\.verplusonline\.com|caprofitx|bulletprofit|adprofits|adclickxpress|trafficoza|clickcanoe|adsbuyclick|bidforclicks|clickmeniaads|ctrtraffic|adsession|supertracker200|eagamerz|prtrackings|fuse-cloud|direct-push|outpush|pushpad|rexpush|controlpush|cdn\.pn\.vg|pushkite|sdk\.chirpyweb\.com|cdn\.pushloop\.io|app\.notirabbit\.com|app\.pushaja\.com|my-pu\.sh|puuush\.me|smbtnupsh|pushfilefind\.click|adtima|adtimaserver|adtima-static\.zadn\.vn|adtima-static\.zascdn\.me|yomedia\.vn|yodimedia|gammaplatform|blueseeddigital|bidgear-syndication|ad\.vidverto\.io|adcenter\.cx|adflycode|api\.adfly\.vn|advertnative|trvdp|contineljs|creative\.mnaspm\.com|cdn\.adop\.asia|adxcontent|cdnstoremedia|realclick\.vn|adconnect\.vn|v9banners|akadigital\.vn|lavamedia\.vn|iads\.staticscdn\.net|tpmedia\.online)(?:\.|\/|$)|(?:^|\/)(?:pagead\/show_ads\.js|pagead\/js\/adsbygoogle\.js|tag\/js\/gpt\.js|outbrain\.js|(?:apu|afu|cu|player_embed_cu|iprp|fb_hilltopads|pop_packcpm|bouncy)\.php|(?:btag|dynamic-pop-comb)\.min\.js|phantomPopunder\.js|dd\.interstitial\.ts\.js|smartpop|zcredirect|zp-redirect|zcvisitor|cgi-bin\/(?:dl|pop|jump|gate|out|tracker).*\.cgi|(?:\/|^)ad[_-]?(?:gate|jump|direct|click|pop\.php))(?:\/|\.|\?|$)|\/[0-9a-f]{32}\/invoke\.js(?:$|[?#])|\/(?:[a-z0-9]{2}\/){2,3}[a-f0-9]{32}\.js(?:$|[?#])|\/(?:\d{1,3}\/)?tag\.min\.js(?:$|[?#])|\/(?:mtn|gd)\/\d{4,}(?:\/|\?md=eyJ)|\/pfe\/current\/tag\.min\.js|\/[g-z][0-9a-z_-]{11,12}\/[0-9a-f]{10}(?:\.js)?(?:$|\?)/i;
		const RE_SHIELD_SUSPECT_TLD = /^https?:\/\/[^/?#\s]+\.(?:qpon|cfd|sbs|cyou|icu|buzz|monster|hair|skin|quest)(?:[/:?#]|$)/i;
		const RE_MW_NON_STREAM = /\.(?:m?js|php|html?|cgi)(?:$|[?#])|[?&](?:zoneid|zone_id|clickid|click_id|subid|sub_id|offer_id|popunder|aff_id|spot_id|idzone|rb|request_ab)=/i;
		const RE_MW_MEDIA_STREAM = /\.(?:m3u8|mpd|m4s|m4a|m4v|mp4|webm|mkv|ogg|ogv|opus|aac|flac|mp3|vtt|srt|ass|ssa)(?:$|[?#])|\.(?:ts)(?:$|\?(?!.*\b(?:zoneid|zone_id|clickid|subid|popunder|idzone|spot_id|rb=)\b))|\/(?:enc\.key)(?:$|[?#])|\/(?:hls|dash|manifest|playlist|chunk|chunks|segment|segments|seg-\d|frag-\d|videoplayback|transcode|media\/hls)(?:\/|\?|$|\.)/i;
		const isMwStreamSafe = (uStr) => {
			if (!uStr) return false;
			if (RE_YT_STREAM_SAFE.test(uStr)) return true;
			if (RE_MW_NON_STREAM.test(uStr)) return false;
			if (RE_SHIELD_SUSPECT_TLD.test(uStr)) return false;
			if (RE_MW_MEDIA_STREAM.test(uStr) && !RE_SHIELD_EXPLICIT_AD.test(uStr)) return true;
			return false;
		};
		const isMwBlockedUrl = (uStr) => {
			if (!uStr) return false;
			if (isMwStreamSafe(uStr)) return false;
			if (/(?:^|\/)(?:ww|v0|amp-[a-z0-9_.-]+)\.(?:m?js)(?:$|[?#])/i.test(uStr)) return false;
			return RE_SHIELD_EXPLICIT_AD.test(uStr) || RE_SHIELD_SUSPECT_TLD.test(uStr);
		};
		const RE_SHIELD_AD_URL = { test: (s) => isMwBlockedUrl(String(s || '')) };

		const scheduleAsyncTask = (fn) => {
			if (typeof queueMicrotask === 'function') queueMicrotask(fn);
			else setTimeout(fn, 0);
		};

		const markNativeFn = (fn, name) => {
			try {
				const nativeStr = `function ${name || ''}() { [native code] }`;
				Object.defineProperty(fn, 'toString', {
					configurable: true,
					writable: true,
					enumerable: false,
					value: () => nativeStr
				});
			} catch (e) {}
			return fn;
		};

		const createSelfHealingMock = (overrides = {}, nameHint = 'mock', depth = 0) => {
			const childCache = new Map();
			const baseFn = markNativeFn(function() {}, nameHint);
			let proxyRef = null;

			const handler = {
				get(target, prop, receiver) {
					if (prop === '__isNviryaMock') return true;
					if (prop === 'then') return undefined;
					if (overrides && Object.prototype.hasOwnProperty.call(overrides, prop)) {
						return overrides[prop];
					}
					if (prop === Symbol.toPrimitive) {
						return (hint) => (hint === 'number' ? 1 : (hint === 'string' ? '' : true));
					}
					if (prop === Symbol.iterator) {
						return function*() {};
					}
					if (prop === Symbol.toStringTag) return 'Object';
					if (prop === 'valueOf') return () => true;
					if (prop === 'toString') return () => `function ${String(nameHint || '')}() { [native code] }`;
					if (prop === 'prototype') return target.prototype || Object.prototype;
					if (prop === 'constructor') return Object;

					if (typeof prop === 'string') {
						if (/^(?:loaded|ready|apiReady|pubadsReady|isInitialized|enabled|isSupported|active)$/.test(prop)) return true;
						if (/^(?:isEmpty|isBlocked|adblock|detected|blocked|error)$/.test(prop)) return false;
						if (prop === 'version') return '2.16.0';
						if (prop === 'length') return 0;
						if (prop === 'push') {
							return markNativeFn(function(...items) {
								for (let i = 0; i < items.length; i++) {
									const item = items[i];
									if (typeof item === 'function') {
										scheduleAsyncTask(() => { try { item(); } catch (e) {} });
									}
								}
								return items.length;
							}, 'push');
						}
						if (prop === 'catch' || prop === 'finally') {
							return markNativeFn(() => Promise.resolve(proxyRef), prop);
						}
						if (/^(?:forEach|filter|slice|splice|map)$/.test(prop)) {
							return markNativeFn(() => [], prop);
						}
					}

					if (Reflect.has(target, prop)) {
						return Reflect.get(target, prop, receiver);
					}

					if (depth > 8) return markNativeFn(() => proxyRef, String(prop));
					if (!childCache.has(prop)) {
						childCache.set(prop, createSelfHealingMock({}, typeof prop === 'string' ? prop : 'mock', depth + 1));
					}
					return childCache.get(prop);
				},
				set(target, prop, value) {
					try {
						overrides[prop] = value;
						target[prop] = value;
					} catch (e) {}
					return true;
				},
				has() {
					return true;
				},
				apply(target, thisArg, args) {
					if (overrides && typeof overrides.__call === 'function') {
						try { return overrides.__call.apply(thisArg, args); } catch (e) {}
					}
					if (args && args.length > 0 && /^(?:cmd|ready|fetchBids|onNotDetected|onNotDetectedOnce|check|getAdserverTargeting)$/i.test(String(nameHint || ''))) {
						for (let i = 0; i < args.length; i++) {
							if (typeof args[i] === 'function') {
								const cb = args[i];
								scheduleAsyncTask(() => { try { cb([]); } catch (e) {} });
							}
						}
					}
					return proxyRef;
				},
				construct() {
					return proxyRef;
				},
				getOwnPropertyDescriptor(target, prop) {
					if (overrides && Object.prototype.hasOwnProperty.call(overrides, prop)) {
						return { configurable: true, enumerable: true, writable: true, value: overrides[prop] };
					}
					if (Reflect.has(target, prop)) {
						return Object.getOwnPropertyDescriptor(target, prop);
					}
					return { configurable: true, enumerable: true, writable: true, value: handler.get(target, prop, proxyRef) };
				}
			};

			proxyRef = new Proxy(baseFn, handler);
			return proxyRef;
		};

		const defineResilientGlobal = (prop, stubValue, mergeExisting = false) => {
			try {
				let currentVal = stubValue;
				const existing = W[prop];
				if (mergeExisting && existing && typeof existing === 'object' && !existing.__isNviryaMock) {
					try { Object.assign(currentVal, existing); } catch (e) {}
				}
				Object.defineProperty(W, prop, {
					configurable: true,
					enumerable: true,
					get: () => currentVal,
					set: (newVal) => {
						if (newVal && typeof newVal === 'object') {
							try {
								if (Array.isArray(newVal) && Array.isArray(currentVal.cmd)) {
									for (let i = 0; i < newVal.length; i++) currentVal.cmd.push(newVal[i]);
								}
							} catch (e) {}
						}
					}
				});
			} catch (e) {
				try { W[prop] = stubValue; } catch (e2) {}
			}
		};

		const ensureVendorGlobalsPopulated = () => {
			try {
				if (!W.OBR || !W.OBR.__isNviryaMock) {
					const obrExtern = createSelfHealingMock({
						researchWidget: markNativeFn(() => true, 'researchWidget'),
						reloadWidget: markNativeFn(() => true, 'reloadWidget'),
						refreshWidget: markNativeFn(() => true, 'refreshWidget'),
						renderSpaWidgets: markNativeFn(() => true, 'renderSpaWidgets'),
						cancelRecommendation: markNativeFn(() => true, 'cancelRecommendation'),
						onOdbReturn: markNativeFn(() => true, 'onOdbReturn'),
						getCountOfCells: markNativeFn(() => 4, 'getCountOfCells'),
						getStat: markNativeFn(() => ({}), 'getStat'),
						video: createSelfHealingMock({
							init: markNativeFn(() => true, 'init'),
							startPlayer: markNativeFn(() => true, 'startPlayer')
						}, 'video')
					}, 'extern');
					const obrStub = createSelfHealingMock({
						ready: true,
						isInitialized: true,
						version: '2.16.0',
						extern: obrExtern,
						controller: createSelfHealingMock({}, 'controller'),
						display: createSelfHealingMock({}, 'display')
					}, 'OBR');
					defineResilientGlobal('OBR', obrStub, true);
					defineResilientGlobal('outbrain', obrStub, false);
					defineResilientGlobal('outbrain_rater', createSelfHealingMock({}, 'outbrain_rater'), false);
					try { W.OB_releaseVer = '20260401'; } catch (e) {}
				}
			} catch (e) {}

			try {
				if (!W.admiral || !W.admiral.__isNviryaMock) {
					const admiralStub = createSelfHealingMock({
						loaded: true,
						ready: true,
						q: []
					}, 'admiral');
					defineResilientGlobal('admiral', admiralStub, false);
				}
				if (!W.btloader || !W.btloader.__isNviryaMock) {
					defineResilientGlobal('btloader', createSelfHealingMock({ loaded: true, ready: true }, 'btloader'), false);
				}
				if (!W.pbjs || !W.pbjs.__isNviryaMock) {
					const pbjsQue = (W.pbjs && Array.isArray(W.pbjs.que)) ? W.pbjs.que.slice() : [];
					const queProxy = [];
					queProxy.push = markNativeFn(function(...fns) {
						for (let i = 0; i < fns.length; i++) {
							if (typeof fns[i] === 'function') {
								scheduleAsyncTask(() => { try { fns[i](); } catch (err) {} });
							}
						}
						return Array.prototype.push.apply(this, fns);
					}, 'push');
					const pbjsStub = createSelfHealingMock({
						libLoaded: true,
						version: '8.52.0',
						que: queProxy,
						cmd: queProxy,
						adUnits: [],
						addAdUnits: markNativeFn(() => {}, 'addAdUnits'),
						requestBids: markNativeFn((opts) => {
							if (opts && typeof opts.bidsBackHandler === 'function') {
								scheduleAsyncTask(() => { try { opts.bidsBackHandler({}); } catch (err) {} });
							}
						}, 'requestBids'),
						setConfig: markNativeFn(() => {}, 'setConfig'),
						getHighestCpmBids: markNativeFn(() => [], 'getHighestCpmBids'),
						onEvent: markNativeFn(() => {}, 'onEvent'),
						renderAd: markNativeFn(() => {}, 'renderAd')
					}, 'pbjs');
					defineResilientGlobal('pbjs', pbjsStub, false);
					for (let i = 0; i < pbjsQue.length; i++) {
						if (typeof pbjsQue[i] === 'function') {
							scheduleAsyncTask(() => { try { pbjsQue[i](); } catch (err) {} });
						}
					}
				}
			} catch (e) {}

			try {
				defineResilientGlobal('admrlLoaded', true, true);
				defineResilientGlobal('canRunAds', true, true);
				defineResilientGlobal('isAdBlockActive', false, true);
				defineResilientGlobal('adBlockEnabled', false, true);
				defineResilientGlobal('adsBlocked', false, true);
				defineResilientGlobal('__adblocker', false, true);
				defineResilientGlobal('google_ad_status', 1, true);
				const noAdbDetector = createSelfHealingMock({
					check: markNativeFn(() => false, 'check'),
					on: markNativeFn(function(detected, fn) {
						if (detected === false && typeof fn === 'function') {
							scheduleAsyncTask(() => { try { fn(); } catch (err) {} });
						}
						return this;
					}, 'on'),
					onDetected: markNativeFn(function() { return this; }, 'onDetected'),
					onNotDetected: markNativeFn(function(fn) {
						if (typeof fn === 'function') scheduleAsyncTask(() => { try { fn(); } catch (err) {} });
						return this;
					}, 'onNotDetected'),
					setOption: markNativeFn(function() { return this; }, 'setOption')
				}, 'blockAdBlock');
				['blockAdBlock', 'fuckAdBlock', 'sniffAdBlock', 'adblockDetector'].forEach((k) => {
					if (!W[k] || !W[k].__isNviryaMock) defineResilientGlobal(k, noAdbDetector, false);
				});
			} catch (e) {}

			// Shared helpers hoisted so attachShadow, addEventListener, and W.open are each wrapped only once
			const mwIsChallengeActive = () => {
				try {
					if (W.__nvirya_has_security_challenge || W._cf_chl_opt || W.__cf$cv$params) return true;
					if (D.querySelector && D.querySelector('#challenge-running, #challenge-stage, #challenge-form, #cf-wrapper, #cf-please-wait, script[src*="/cdn-cgi/challenge-platform/"]')) {
						W.__nvirya_has_security_challenge = true;
						return true;
					}
				} catch (e) {}
				return false;
			};
			const mwReInline = /apu\.php\?zoneid|484r\.com|bvtpk\.com|rushloiters|kirpankinky|pucksdopes|bebangcaromel|casherscamize|bocciesbinderstraced|feebhumour|flintsaruke|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|getadmiral|succeedscene|eventexistence|merequartz|nebulousgarden|functionalcrown|nucleindinkly|genaalkyls|urosomeentrec|_vrx|atOptions|popunder|(?:[?&]zoneid=\d{5,}|['"]zoneid['"]\s*:\s*['"]?\d{5,})|dataset\.zone\s*=|createElement\(['"]script['"]\)[\s\S]{0,240}?https?:\/\/[a-z0-9.-]+\.(?:cfd|qpon|sbs|cyou|icu|rest|buzz|monster|cam|hair|skin|quest)(?:[\/:'"?#]|$)/i;
			const mwIsSecurityStack = () => {
				try {
					const cs = D.currentScript;
					if (cs) {
						const src = cs.src || (cs.getAttribute && cs.getAttribute('src')) || '';
						if (/challenge-platform|challenges\.cloudflare|turnstile|hcaptcha|recaptcha|ddos-guard|arkoselabs|funcaptcha|geetest/i.test(src)) return true;
					}
					const st = (new Error().stack) || '';
					return /challenge-platform|challenges\.cloudflare|turnstile|hcaptcha|recaptcha|ddos-guard|arkoselabs|funcaptcha|geetest/i.test(st);
				} catch (e) { return false; }
			};
			const mwIsAdStack = () => {
				try {
					if (mwIsChallengeActive()) return false;
					const cs = D.currentScript;
					if (!cs) return false;
					const src = cs.src || (cs.getAttribute && cs.getAttribute('src')) || '';
					if (src) return !/eruda|vconsole|chobitsu|challenge-platform|challenges\.cloudflare|turnstile|hcaptcha|recaptcha/i.test(src) && RE_SHIELD_AD_URL.test(src);
					if ((cs.dataset && cs.dataset.zone) || (cs.getAttribute && cs.getAttribute('data-zone'))) return true;
					const txt = cs.textContent || '';
					return Boolean(txt && txt.length <= 16384 && mwReInline.test(txt));
				} catch (e) { return false; }
			};

			// Unified Element.prototype.attachShadow Interceptor (Closed Shadow DOM anti-adblock + Ad-stack killer + Turnstile protection)
			try {
				const RE_SHADOW_ADB = /(?:disable\s+(?:your\s+|my\s+)?ad[-\s]?blocker|we\s+use\s+ads\s+to\s+keep\s+our\s+content\s+free|to\s+access\s+our\s+site,?\s+disable\s+your\s+ad[-\s]?blocker|continue\s+without\s+disabling|ad[-\s]?blocker\s+detected|adblock(?:er)?\s+detected|turn\s+off\s+(?:your\s+)?ad[-\s]?blocker|\be-captcha\b|nhấp\s+vào\s+cho\s+phép\s+nếu\s+bạn\s+không\s+phải\s+là\s+robot|vui\s+lòng\s+vượt\s+qua\s+captcha|xác\s+minh\s+bạn\s+là\s+người\s+thật|click\s+allow\s+if\s+you\s+are\s+not\s+a\s+robot|press\s+allow\s+to\s+continue|bạn\s+đã\s+nhận\s+được[\s\S]{0,80}(?:bonus|thưởng|tiền|₫|vnđ|vnd)|tài\s+khoản\s+bonus|trúng\s+thưởng|chúc\s+mừng\s+bạn\s+đã\s+(?:nhận|trúng)|you(?:'ve|\s+have)\s+received[\s\S]{0,80}(?:bonus|reward|prize)|bonus\s+account|claim\s+your\s+(?:bonus|prize|reward))/i;
				const proto = W.Element && W.Element.prototype;
				if (proto && typeof proto.attachShadow === 'function' && !proto.attachShadow.__nvirya_sh && !proto.attachShadow.__nvirya) {
					const origAttach = proto.attachShadow;
					const inspectClosedShadow = (hostEl, sr) => {
						try {
							if (!hostEl || !sr || hostEl.hasAttribute('data-nvirya-ui') || hostEl.hasAttribute('data-nvirya-hidden') || hostEl.hasAttribute('data-nvirya-safe')) return false;
							const txt = String(sr.textContent || '').replace(/\s+/g, ' ').trim();
							if (txt.length < 12 || txt.length > 2600 || !RE_SHADOW_ADB.test(txt)) return false;
							try {
								const btns = sr.querySelectorAll('button, a, [role="button"]');
								for (let i = 0; i < Math.min(btns.length, 14); i++) {
									const bt = String(btns[i].textContent || '').replace(/\s+/g, ' ').trim();
									if (/^(?:continue\s+without\s+disabling|continue\s+without\s+supporting|no\s+thanks|remind\s+me\s+later)$/i.test(bt)) {
										btns[i].click();
										break;
									}
								}
							} catch (e) {}
							hostEl.setAttribute('data-nvirya-hidden', 'closed-shadow-adb');
							hostEl.style.setProperty('display', 'none', 'important');
							hostEl.style.setProperty('visibility', 'hidden', 'important');
							hostEl.style.setProperty('pointer-events', 'none', 'important');
							// Also hide adjacent classless backdrop sibling (Admiral / AOL pattern)
							[hostEl.previousElementSibling, hostEl.nextElementSibling].forEach((sib) => {
								try {
									if (!sib || sib.hasAttribute('data-nvirya-ui') || sib.id || (sib.className && String(sib.className).trim())) return;
									const scs = W.getComputedStyle(sib);
									if (scs && (scs.position === 'fixed' || scs.position === 'absolute') && String(sib.textContent || '').trim().length < 20) {
										sib.setAttribute('data-nvirya-hidden', 'closed-shadow-backdrop');
										sib.style.setProperty('display', 'none', 'important');
									}
								} catch (e) {}
							});
							[D.documentElement, D.body].forEach((rn) => {
								try {
									if (!rn || !rn.style) return;
									const cs = W.getComputedStyle(rn);
									if (cs && (cs.overflow === 'hidden' || cs.overflowY === 'hidden' || cs.overflow === 'clip')) {
										rn.style.setProperty('overflow', 'auto', 'important');
										rn.style.setProperty('overflow-y', 'auto', 'important');
									}
									if (cs && cs.position === 'fixed') rn.style.setProperty('position', 'static', 'important');
								} catch (e) {}
							});
							return true;
						} catch (e) { return false; }
					};
					const wrappedAttach = markNativeFn(function(init) {
						try {
							const isOwnUi = this && this.hasAttribute && (this.hasAttribute('data-nvirya-ui') || this.hasAttribute('data-nvirya-picker'));
							if (this && !isOwnUi) {
								if (mwIsSecurityStack() || (this.classList && (this.classList.contains('cf-turnstile') || this.classList.contains('g-recaptcha') || this.classList.contains('h-captcha') || this.hasAttribute('data-sitekey')))) {
									try { this.setAttribute('data-nvirya-safe', 'captcha'); } catch (e) {}
									return origAttach.apply(this, arguments);
								}
								if (mwIsAdStack()) {
									try {
										this.style.setProperty('display', 'none', 'important');
										this.remove();
									} catch (e) {}
									const dummyHost = D.createElement('div');
									return origAttach.call(dummyHost, { mode: 'open' });
								}
							}
						} catch (e) {}
						const sr = origAttach.apply(this, arguments);
						try {
							if (this && !this.hasAttribute('data-nvirya-ui') && !this.hasAttribute('data-nvirya-safe')) {
								const hostEl = this;
								if (!inspectClosedShadow(hostEl, sr)) {
									const mo = new MutationObserver(() => {
										if (inspectClosedShadow(hostEl, sr)) {
											try { mo.disconnect(); } catch (e) {}
										}
									});
									mo.observe(sr, { childList: true, subtree: true, characterData: true });
									[180, 700, 1800, 4000].forEach((ms) => setTimeout(() => inspectClosedShadow(hostEl, sr), ms));
									setTimeout(() => { try { mo.disconnect(); } catch (e) {} }, 12000);
								}
							}
						} catch (e) {}
						return sr;
					}, 'attachShadow');
					try {
						Object.defineProperty(wrappedAttach, '__nvirya_sh', { value: true });
						Object.defineProperty(wrappedAttach, '__nvirya', { value: true });
					} catch (e) {}
					Object.defineProperty(proto, 'attachShadow', { configurable: true, writable: true, value: wrappedAttach });
				}
			} catch (e) {}

			// Unified EventTarget.prototype.addEventListener defuser (Admiral/Sentry error defuser + Monetag/Popunder + ad-stack trap events)
			try {
				const origAddEv = W.EventTarget && W.EventTarget.prototype && W.EventTarget.prototype.addEventListener;
				if (typeof origAddEv === 'function' && !origAddEv.__nvirya_err_defuse) {
					const RE_POP_EV = /^(?:click|mousedown|mouseup|pointerdown|pointerup|touchstart|touchend)$/;
					const RE_TRAP_EV = /^(?:click|mousedown|mouseup|pointerdown|pointerup|touchstart|touchend|contextmenu|blur|focus|beforeunload)$/i;
					const RE_POP_SIG = /(?:popunder|popUnder|underPop|monetag|propellerads|propu\.sh|profiton|shufflebox|data-shb|data-popunder|zoneId|zone_id|spot_id|casherscamize|flintsaruke|bebangcaromel|bocciesbinderstraced|feebhumour|worncalmy|kamahiporks|savantwaxwing|lackedta|clickadilla|clb-spot|clickadu|adspyglass|asg-|exoclick|exosrv|realsrv|magsrv|trafficstars|tsyndicate|trafficjunky|juicyads|hilltopads|adsterra|popads|popcash|admaven|adcash|galaksion|clickaine|richads|rollerads|evadav|popMagic|betterJsPop|aclib|popns|onclkds|oclasrv|\/mtn\/|\/gd\/|invoke_layer|triggerPop|openPop|ecaptcha|e-captcha|inpage[-_]?push|propush|data-ipp|ipp[-_]?zone|ipp[-_]?init|push[-_]?banner)/i;
					const RE_SHB_MSG_SIG = /(?:\$G\$|sbxH|sbxW|shufflebox|data-shb|\[\[OUT_URL\]\])/i;
					const wrappedAddEv = markNativeFn(function(type, listener, options) {
						const typeStr = String(type || '');
						if (D.currentScript && RE_TRAP_EV.test(typeStr) && mwIsAdStack()) {
							return;
						}
						if (typeof listener === 'function') {
							if (typeStr === 'error' && (this === W || this === D)) {
								try {
									const fnStr = Function.prototype.toString.call(listener);
									if (/(?:sentry|admiral|admrl|adblock|btloader)/i.test(fnStr)) {
										return;
									}
								} catch (e) {}
							} else if (typeStr === 'message' && this === W) {
								try {
									const fnStr = Function.prototype.toString.call(listener);
									if (RE_SHB_MSG_SIG.test(fnStr)) {
										return;
									}
								} catch (e) {}
							} else if (RE_POP_EV.test(typeStr) && (this === W || this === D || this === D.documentElement || this === D.body)) {
								try {
									const fnStr = Function.prototype.toString.call(listener);
									if (RE_POP_SIG.test(fnStr)) {
										return;
									}
									if (fnStr.length < 4500 && /(?:window\.open\s*\(|createElement\s*\(\s*['"]a['"]\s*\))/i.test(fnStr) && /(?:_blank|atob\s*\(|fromCharCode|dispatchEvent)/i.test(fnStr)) {
										return;
									}
								} catch (e) {}
							}
						}
						return origAddEv.apply(this, arguments);
					}, 'addEventListener');
					try { Object.defineProperty(wrappedAddEv, '__nvirya_err_defuse', { value: true }); } catch (e) {}
					W.EventTarget.prototype.addEventListener = wrappedAddEv;
				}
			} catch (e) {}

			// Push-Notification Fake CAPTCHA / E-CAPTCHA Trap Guard (blocks ad-triggered Notification.requestPermission)
			try {
				if (W.Notification && typeof W.Notification.requestPermission === 'function' && !W.Notification.requestPermission.__nvirya_np) {
					const origReqPerm = W.Notification.requestPermission.bind(W.Notification);
					const RE_TRUSTED_NOTIF = /(?:^|\.)(?:google\.com|youtube\.com|gmail\.com|discord\.com|slack\.com|whatsapp\.com|telegram\.org|messenger\.com|facebook\.com|github\.com|outlook\.com|live\.com|office\.com|teams\.microsoft\.com|zoom\.us|zalo\.me)$/i;
					const guardedReqPerm = markNativeFn(function(cb) {
						try {
							const h = String(W.location && W.location.hostname || '').toLowerCase();
							if (!RE_TRUSTED_NOTIF.test(h)) {
								const stack = String((new Error()).stack || '');
								const hasTrapOverlay = !!(D.querySelector && D.querySelector('[data-nvirya-hidden="fake-captcha"]'));
								const isAdStack = /(?:casherscamize|flintsaruke|bebangcaromel|bocciesbinderstraced|feebhumour|monetag|propeller|\/mtn\/|\/gd\/|\/pfe\/|blob:|eval|<anonymous>)/i.test(stack);
								if (hasTrapOverlay || isAdStack) {
									if (typeof cb === 'function') { try { cb('denied'); } catch (e) {} }
									return Promise.resolve('denied');
								}
							}
						} catch (e) {}
						return origReqPerm(cb);
					}, 'requestPermission');
					try { Object.defineProperty(guardedReqPerm, '__nvirya_np', { value: true }); } catch (e) {}
					Object.defineProperty(W.Notification, 'requestPermission', { configurable: true, writable: true, value: guardedReqPerm });
				}
			} catch (e) {}

			// Page-World window.open + detached <a>.click() Ad-Popunder Guard + Global Popunder Stubs (single unified W.open wrapper)
			try {
				const RE_MW_AD_POP = /(?:casherscamize|flintsaruke|bebangcaromel|bocciesbinderstraced|feebhumour|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|monetag|propellerads|propu\.sh|exoclick|exosrv|realsrv|magsrv|popads|popcash|juicyads|jads\.co|hilltopads|adsterra|doubleclick|clickadilla|clb-spot|clickadu|adspyglass|asg-cdn|twinred|trafficjunky|trafficstars|tsyndicate|admaven|ad-maven|adcash|galaksion|clickaine|richads|rollerads|evadav|acscdn|onclkds|oclasrv|popundertotal|popunderjs|topcreativeformat|highperformanceformat|wayfarerorthodox|dolohen|midgerelish|alwingulla|tharbadir|glizauvo|vemtoutcheeg|whecloud|yomeno\.xyz|profitableratecpmnetwork|profitablecpmratenetwork|adsterratech|runative-syndicate|supersedeaccolade|popcashjs\.b-cdn\.net|evadavdsp|popcent|popclck|cpmstar|cpmterra|onclicktop|caprofitx|bulletprofit|adprofits|direct-push|outpush|pushpad|rexpush|controlpush|pushkite|my-pu\.sh|puuush\.me|smbtnupsh|pushfilefind\.click|yomedia\.vn|yodimedia|adtima|adtimaserver|\/mtn\/\d{4,}|\/gd\/\d{4,}|[?&](?:zoneid|zone_id|popunder|clickid|click_id|offer_id|spot_id|idzone|subid|uclickhash|request_ab)=)/i;
				const RE_MW_MULTI_SUFFIX = /^(?:co|com|net|org|gov|edu|ac)\.[a-z]{2}$/i;
				const mwRootDomain = (hostStr) => {
					const h = String(hostStr || '').toLowerCase().replace(/\.$/, '');
					if (!h) return '';
					const parts = h.split('.');
					if (parts.length <= 2) return h;
					const s2 = parts.slice(-2).join('.');
					return RE_MW_MULTI_SUFFIX.test(s2) ? parts.slice(-3).join('.') : s2;
				};
				const isMwSameRoot = (rawUrl) => {
					try {
						const curHost = String((W.location && W.location.hostname) || '').toLowerCase().replace(/\.$/, '');
						if (!curHost) return false;
						const u = new URL(rawUrl, W.location.href);
						const tgtHost = String(u.hostname || '').toLowerCase().replace(/\.$/, '');
						if (!tgtHost) return false;
						if (tgtHost === curHost) return true;
						const rc = mwRootDomain(curHost);
						const rt = mwRootDomain(tgtHost);
						return Boolean(rc && rt && rc === rt);
					} catch (e) { return false; }
				};
				const isMwAdPopUrl = (raw) => {
					const s = String(raw || '').trim();
					if (!s || /^about:blank(?:[#?].*)?$/i.test(s)) return false;
					if (isMwStreamSafe(s)) return false;
					if (RE_MW_AD_POP.test(s) || RE_SHIELD_EXPLICIT_AD.test(s) || RE_SHIELD_SUSPECT_TLD.test(s)) return true;
					return false;
				};
				const RE_MW_DANGEROUS_ACTION = /(?:pay|buy|order|submit|checkout|confirm|send|delete|remove|post|transfer|donate|subscribe|purchase|place\s+order|mua|thanh\s*to[aá]n|g[uử]i|x[oó]a|[đd][aặ]t\s*h[aà]ng|x[aá]c\s*nh[aậ]n|chuy[eể]n\s*ti[eề]n)/i;
				const RE_MW_ADVANCE_CONTEXT = /(?:download|continue|direct|original|get\s*link|next\s*step|skip\s*ad|t[aả]i|ti[eế]p\s*t[uụ]c|l[aấ]y\s*link|b[oỏ]\s*qua)/i;
				let mwLastClickTarget = null;
				let mwLastClickTime = 0;
				const mwTrackClick = (e) => {
					if (e && e.isTrusted) {
						mwLastClickTarget = e.target;
						mwLastClickTime = Date.now();
					}
				};
				['click', 'pointerdown', 'touchstart', 'mousedown'].forEach((evt) => {
					D.addEventListener(evt, mwTrackClick, true);
				});
				const mwTriggerAdvance = () => {
					try {
						let active = D.activeElement;
						if (!active || active === D.body || active === D.documentElement) {
							if (Date.now() - mwLastClickTime < 1500 && mwLastClickTarget) active = mwLastClickTarget;
						}
						if (!active || active.nodeType !== 1) return;
						const target = active.closest ? active.closest('button, a, input[type="button"]') : active;
						if (!target || target.nodeType !== 1) return;
						if (target.closest && target.closest('form')) return;
						const tag = String(target.tagName || '').toLowerCase();
						const type = String((target.getAttribute && target.getAttribute('type')) || '').toLowerCase();
						if (tag === 'input' && type === 'submit') return;
						const label = (String(target.id || '') + ' ' + String(target.className || '') + ' ' + String((target.getAttribute && target.getAttribute('aria-label')) || '') + ' ' + String(target.textContent || '').trim()).slice(0, 200);
						if (RE_MW_DANGEROUS_ACTION.test(label)) return;
						const hasAdGateCtx = RE_MW_ADVANCE_CONTEXT.test(label) || (target.hasAttribute && (target.hasAttribute('data-popunder') || target.hasAttribute('data-ad-gate')));
						if (!hasAdGateCtx) return;
						const now = Date.now();
						if (target.__nvirya_retrying || (target.__nvirya_retried_ts && now - target.__nvirya_retried_ts < 5000)) return;
						target.__nvirya_retrying = true;
						target.__nvirya_retried_ts = now;
						setTimeout(() => {
							try {
								target.__nvirya_retrying = false;
								target.click();
							} catch (e) {}
						}, 60);
					} catch (e) {}
				};
				const makeMwDummy = () => {
					const loc = { href: 'about:blank', assign: () => {}, replace: () => {} };
					return {
						closed: true,
						opener: null,
						location: loc,
						document: { write: () => {}, writeln: () => {}, close: () => {}, open: () => {} },
						close: () => {},
						focus: () => {},
						blur: () => {},
						postMessage: () => {}
					};
				};
				if (typeof W.open === 'function' && !W.open.__nvirya_mw_open) {
					const origMwOpen = W.open.bind(W);
					const guardedMwOpen = markNativeFn(function(url, name, features) {
						try {
							if (W.__NVIRYA_PICKER_ACTIVE__) {
								return makeMwDummy();
							}
							const s = String(url == null ? '' : url).trim();
							if (isMwAdPopUrl(s)) {
								mwTriggerAdvance();
								return makeMwDummy();
							}
							if (!s || /^about:blank(?:[#?].*)?$/i.test(s)) {
								const nameStr = String(name || '').toLowerCase();
								const featStr = String(features || '').toLowerCase();
								const hasGesture = !!(W.navigator && W.navigator.userActivation && W.navigator.userActivation.isActive);
								const looksLikePrint = /(?:print|pdf|export|preview)/i.test(nameStr) && hasGesture && !mwIsAdStack();
								if (!looksLikePrint && (mwIsAdStack() || !hasGesture || nameStr === '_blank' || nameStr === '' || /(?:noopener|left=|top=)/i.test(featStr))) {
									return makeMwDummy();
								}
							}
						} catch (e) {}
						return origMwOpen.apply(W, arguments);
					}, 'open');
					try { Object.defineProperty(guardedMwOpen, '__nvirya_mw_open', { value: true }); } catch (e) {}
					Object.defineProperty(W, 'open', { configurable: true, writable: true, value: guardedMwOpen });
					if (W.Window && W.Window.prototype) {
						try {
							Object.defineProperty(W.Window.prototype, 'open', { configurable: true, writable: true, value: guardedMwOpen });
						} catch (e) {
							try { W.Window.prototype.open = guardedMwOpen; } catch (e2) {}
						}
					}
				}
				// Block detached <a target="_blank">.click() popunder bypass in main world (proper root-domain comparison)
				const aProto = W.HTMLAnchorElement && W.HTMLAnchorElement.prototype;
				if (aProto && typeof aProto.click === 'function' && !aProto.click.__nvirya_mw_aclick) {
					const origAClick = aProto.click;
					const guardedAClick = markNativeFn(function() {
						try {
							const href = String((this && (this.href || (this.getAttribute && this.getAttribute('href')))) || '').trim();
							const tgt = String((this && (this.target || (this.getAttribute && this.getAttribute('target')))) || '').toLowerCase();
							const isDetached = !(this && this.isConnected);
							if (href && (isMwAdPopUrl(href) || (isDetached && tgt === '_blank' && /^https?:\/\//i.test(href) && !isMwSameRoot(href)))) {
								return;
							}
						} catch (e) {}
						return origAClick.apply(this, arguments);
					}, 'click');
					try { Object.defineProperty(guardedAClick, '__nvirya_mw_aclick', { value: true }); } catch (e) {}
					aProto.click = guardedAClick;
				}
				// Inert stubs for common popunder loader globals
				const popStubNames = ['_pop', 'PopAds', 'popns', 'aclib', 'AdSpyglass', 'popMagic', 'betterJsPop', 'ClickaduPop', 'clbPop'];
				for (let pi = 0; pi < popStubNames.length; pi++) {
					const pn = popStubNames[pi];
					if (typeof W[pn] === 'undefined') {
						try {
							const stubObj = pn === '_pop' ? { push: markNativeFn(() => 0, 'push') } : createSelfHealingMock({}, pn);
							Object.defineProperty(W, pn, {
								configurable: true,
								enumerable: false,
								get: () => stubObj,
								set: () => {}
							});
						} catch (e) {}
					}
				}
			} catch (e) {}

			// Profiton ShuffleBox & Deceptive iframe[srcdoc] Interceptor (blocks Fake CAPTCHA, Fake 18+, Fake VPN overlays before render)
			try {
				const RE_SHB_SRCDOC = /(?:animation-shufflebox|sbxH|sbxW|\$G\$|\[\[OUT_URL\]\]|data-onopen|thêm\s+một\s+bước\s+nữa[\s\S]{0,160}captcha|vui\s+lòng\s+vượt\s+qua\s+captcha|xác\s+minh\s+bạn\s+là\s+người\s+thật|bạn\s+đã\s+đủ\s+18\s+tuổi\s+chưa|trang\s+này\s+chứa\s+nội\s+dung\s+giới\s+hạn\s+độ\s+tuổi|để\s+truy\s+cập\s+trang\s+này,?\s+bạn\s+cần\s+cài\s+đặt\s+ứng\s+dụng\s+vpn|cài\s+đặt\s+ứng\s+dụng\s+vpn|install\s+(?:a\s+|the\s+)?vpn\s+app\s+to\s+(?:continue|access)|are\s+you\s+18\s+(?:years\s+old|or\s+older)\s*\?|age[-\s]?restricted\s+content[\s\S]{0,120}confirm\s+your\s+age|\be-captcha\b|nhấp\s+vào\s+cho\s+phép\s+nếu\s+bạn\s+không\s+phải\s+là\s+robot|bạn\s+đã\s+nhận\s+được[\s\S]{0,80}(?:bonus|thưởng|tiền|₫|vnđ|vnd)|tài\s+khoản\s+bonus|trúng\s+thưởng|chúc\s+mừng\s+bạn\s+đã\s+(?:nhận|trúng)|you(?:'ve|\s+have)\s+received[\s\S]{0,80}(?:bonus|reward|prize)|bonus\s+account|claim\s+your\s+(?:bonus|prize|reward))/i;
				const RE_REAL_CAPTCHA_DOC = /(?:google\.com\/recaptcha|recaptcha\.net|challenges\.cloudflare\.com|hcaptcha\.com|arkoselabs\.com|funcaptcha\.com)/i;
				const hideShbRoot = (el) => {
					try {
						let cur = el;
						let root = el;
						for (let i = 0; i < 6 && cur && cur.parentElement; i++) {
							const p = cur.parentElement;
							if (p === D.body || p === D.documentElement) break;
							if (p.hasAttribute && p.hasAttribute('data-shb')) { root = p; break; }
							const pcs = W.getComputedStyle ? W.getComputedStyle(p) : null;
							if (pcs && pcs.position === 'fixed') root = p;
							cur = p;
						}
						if (root && root.style && !root.hasAttribute('data-nvirya-ui')) {
							root.setAttribute('data-nvirya-hidden', 'shufflebox-srcdoc');
							root.style.setProperty('display', 'none', 'important');
							root.style.setProperty('visibility', 'hidden', 'important');
							root.style.setProperty('pointer-events', 'none', 'important');
						}
					} catch (e) {}
				};
				const iframeProto = W.HTMLIFrameElement && W.HTMLIFrameElement.prototype;
				const sdDesc = iframeProto && Object.getOwnPropertyDescriptor(iframeProto, 'srcdoc');
				if (sdDesc && typeof sdDesc.set === 'function' && !sdDesc.set.__nvirya_shb) {
					const wrappedSetSrcdoc = markNativeFn(function(val) {
						const s = String(val || '');
						if (s && !RE_REAL_CAPTCHA_DOC.test(s) && RE_SHB_SRCDOC.test(s)) {
							hideShbRoot(this);
							return;
						}
						return sdDesc.set.call(this, val);
					}, 'set srcdoc');
					try { Object.defineProperty(wrappedSetSrcdoc, '__nvirya_shb', { value: true }); } catch (e) {}
					Object.defineProperty(iframeProto, 'srcdoc', {
						configurable: true,
						enumerable: sdDesc.enumerable,
						get: sdDesc.get,
						set: wrappedSetSrcdoc
					});
				}
				const elProto = W.Element && W.Element.prototype;
				if (elProto && typeof elProto.setAttribute === 'function' && !elProto.setAttribute.__nvirya_shb) {
					const origSetAttr = elProto.setAttribute;
					const wrappedSetAttr = markNativeFn(function(name, value) {
						const k = String(name || '').toLowerCase();
						if (k === 'data-shb' && !this.hasAttribute('data-nvirya-ui')) {
							hideShbRoot(this);
						} else if (k === 'srcdoc' && String(this.tagName || '').toLowerCase() === 'iframe') {
							const s = String(value || '');
							if (s && !RE_REAL_CAPTCHA_DOC.test(s) && RE_SHB_SRCDOC.test(s)) {
								hideShbRoot(this);
								return;
							}
						}
						return origSetAttr.call(this, name, value);
					}, 'setAttribute');
					try { Object.defineProperty(wrappedSetAttr, '__nvirya_shb', { value: true }); } catch (e) {}
					Object.defineProperty(elProto, 'setAttribute', { configurable: true, writable: true, value: wrappedSetAttr });
				}
			} catch (e) {}

			try {
				const existingGpt = W.googletag;
				const preQueuedCmds = (existingGpt && Array.isArray(existingGpt.cmd)) ? existingGpt.cmd.slice() : [];
				if (!existingGpt || !existingGpt.__isNviryaMock) {
					const cmdQueue = [];
					cmdQueue.push = markNativeFn(function(...fns) {
						for (let i = 0; i < fns.length; i++) {
							const fn = fns[i];
							if (typeof fn === 'function') {
								scheduleAsyncTask(() => { try { fn(); } catch (err) {} });
							}
						}
						return Array.prototype.push.apply(this, fns);
					}, 'push');

					const createGptSlot = (adUnitPath, size, optDiv) => {
						let slotMock = null;
						slotMock = createSelfHealingMock({
							addService: markNativeFn(() => slotMock, 'addService'),
							setTargeting: markNativeFn(() => slotMock, 'setTargeting'),
							updateTargetingFromMap: markNativeFn(() => slotMock, 'updateTargetingFromMap'),
							clearTargeting: markNativeFn(() => slotMock, 'clearTargeting'),
							defineSizeMapping: markNativeFn(() => slotMock, 'defineSizeMapping'),
							setCollapseEmptyDiv: markNativeFn(() => slotMock, 'setCollapseEmptyDiv'),
							setCategoryExclusion: markNativeFn(() => slotMock, 'setCategoryExclusion'),
							setClickUrl: markNativeFn(() => slotMock, 'setClickUrl'),
							getSlotElementId: markNativeFn(() => optDiv || 'div-gpt-ad-1', 'getSlotElementId'),
							getAdUnitPath: markNativeFn(() => adUnitPath || '/0/adunit', 'getAdUnitPath'),
							getTargeting: markNativeFn(() => [], 'getTargeting'),
							getTargetingKeys: markNativeFn(() => [], 'getTargetingKeys'),
							getSizes: markNativeFn(() => Array.isArray(size) ? size : [
								[300, 250]
							], 'getSizes'),
							getResponseInformation: markNativeFn(() => ({
								advertiserId: 1,
								campaignId: 1,
								creativeId: 1,
								lineItemId: 1,
								sourceAgnosticCreativeId: 1,
								sourceAgnosticLineItemId: 1
							}), 'getResponseInformation')
						}, 'Slot');
						return slotMock;
					};

					const slotsList = [createGptSlot('/1/main', [300, 250], 'div-gpt-ad-1')];
					let pubadsService = null;
					pubadsService = createSelfHealingMock({
						addEventListener: markNativeFn((type, listener) => {
							if (typeof listener === 'function') {
								const tStr = String(type || '');
								if (tStr === 'slotRenderEnded' || tStr === 'slotOnload' || tStr === 'impressionViewable' || tStr === 'slotRequested') {
									setTimeout(() => {
										try {
											listener({
												isEmpty: false,
												slot: slotsList[0] || createGptSlot(),
												creativeId: 1001,
												lineItemId: 2001,
												serviceName: 'publisher_ads',
												size: [300, 250],
												sourceAgnosticCreativeId: 1001,
												sourceAgnosticLineItemId: 2001
											});
										} catch (e) {}
									}, 15);
								}
							}
							return pubadsService;
						}, 'addEventListener'),
						removeEventListener: markNativeFn(() => true, 'removeEventListener'),
						enableSingleRequest: markNativeFn(() => true, 'enableSingleRequest'),
						enableAsyncRendering: markNativeFn(() => true, 'enableAsyncRendering'),
						enableSyncRendering: markNativeFn(() => true, 'enableSyncRendering'),
						enableLazyLoad: markNativeFn(() => true, 'enableLazyLoad'),
						collapseEmptyDivs: markNativeFn(() => true, 'collapseEmptyDivs'),
						disableInitialLoad: markNativeFn(() => true, 'disableInitialLoad'),
						setTargeting: markNativeFn(() => pubadsService, 'setTargeting'),
						clearTargeting: markNativeFn(() => pubadsService, 'clearTargeting'),
						getTargeting: markNativeFn(() => [], 'getTargeting'),
						getTargetingKeys: markNativeFn(() => [], 'getTargetingKeys'),
						setCentering: markNativeFn(() => undefined, 'setCentering'),
						setLocation: markNativeFn(() => pubadsService, 'setLocation'),
						setPublisherProvidedId: markNativeFn(() => pubadsService, 'setPublisherProvidedId'),
						setPrivacySettings: markNativeFn(() => pubadsService, 'setPrivacySettings'),
						setRequestNonPersonalizedAds: markNativeFn(() => pubadsService, 'setRequestNonPersonalizedAds'),
						getSlots: markNativeFn(() => slotsList, 'getSlots'),
						getSlotIdMap: markNativeFn(() => ({}), 'getSlotIdMap'),
						refresh: markNativeFn(() => true, 'refresh'),
						clear: markNativeFn(() => true, 'clear'),
						display: markNativeFn(() => true, 'display'),
						isInitialLoadDisabled: markNativeFn(() => false, 'isInitialLoadDisabled')
					}, 'PubAdsService');

					const createSizeMappingBuilder = () => {
						let builder = null;
						builder = createSelfHealingMock({
							addSize: markNativeFn(() => builder, 'addSize'),
							build: markNativeFn(() => [], 'build')
						}, 'SizeMappingBuilder');
						return builder;
					};

					const gptStub = createSelfHealingMock({
						apiReady: true,
						pubadsReady: true,
						cmd: cmdQueue,
						pubads: markNativeFn(() => pubadsService, 'pubads'),
						companionAds: markNativeFn(() => createSelfHealingMock({}, 'CompanionAdsService'), 'companionAds'),
						content: markNativeFn(() => createSelfHealingMock({}, 'ContentService'), 'content'),
						defineSlot: markNativeFn((adUnitPath, size, optDiv) => {
							const s = createGptSlot(adUnitPath, size, optDiv);
							slotsList.push(s);
							return s;
						}, 'defineSlot'),
						defineOutOfPageSlot: markNativeFn((adUnitPath, optDiv) => {
							const s = createGptSlot(adUnitPath, [1, 1], optDiv);
							slotsList.push(s);
							return s;
						}, 'defineOutOfPageSlot'),
						defineUnit: markNativeFn((adUnitPath, size, optDiv) => createGptSlot(adUnitPath, size, optDiv), 'defineUnit'),
						sizeMapping: markNativeFn(createSizeMappingBuilder, 'sizeMapping'),
						enableServices: markNativeFn(() => true, 'enableServices'),
						display: markNativeFn(() => true, 'display'),
						destroySlots: markNativeFn(() => true, 'destroySlots'),
						openConsole: markNativeFn(() => undefined, 'openConsole'),
						getVersion: markNativeFn(() => '2026040101', 'getVersion'),
						enums: createSelfHealingMock({ OutOfPageFormat: { INTERSTITIAL: 1, TOP_ANCHOR: 2, BOTTOM_ANCHOR: 3 } }, 'enums')
					}, 'googletag');

					defineResilientGlobal('googletag', gptStub, false);
					for (let i = 0; i < preQueuedCmds.length; i++) {
						if (typeof preQueuedCmds[i] === 'function') {
							scheduleAsyncTask(() => { try { preQueuedCmds[i](); } catch (err) {} });
						}
					}
				}
			} catch (e) {}

			try {
				if (!W.Criteo || !W.Criteo.__isNviryaMock) {
					defineResilientGlobal('Criteo', createSelfHealingMock({
						events: {
							push: markNativeFn((fn) => {
								if (typeof fn === 'function') scheduleAsyncTask(() => { try { fn(); } catch (e) {} });
								return 1;
							}, 'push')
						},
						DisplayAd: markNativeFn(() => true, 'DisplayAd'),
						DisplayAcceptableAdIfAdblocked: markNativeFn(() => true, 'DisplayAcceptableAdIfAdblocked'),
						CallRTA: markNativeFn(() => true, 'CallRTA'),
						ComputeStandalone: markNativeFn(() => true, 'ComputeStandalone'),
						Passback: createSelfHealingMock({}, 'Passback'),
						pubTag: createSelfHealingMock({}, 'pubTag')
					}, 'Criteo'), false);
				}
				if (!W._taboola || !W._taboola.__isNviryaMock) {
					const taboolaArr = [];
					taboolaArr.__isNviryaMock = true;
					taboolaArr.push = markNativeFn(function() { return this.length; }, 'push');
					defineResilientGlobal('_taboola', taboolaArr, false);
					defineResilientGlobal('TRC', createSelfHealingMock({ ready: true }, 'TRC'), false);
				}
				if (!W.apstag || !W.apstag.__isNviryaMock) {
					defineResilientGlobal('apstag', createSelfHealingMock({
						init: markNativeFn(() => true, 'init'),
						fetchBids: markNativeFn((cfg, cb) => {
							if (typeof cb === 'function') scheduleAsyncTask(() => { try { cb([]); } catch (e) {} });
							return Promise.resolve([]);
						}, 'fetchBids'),
						setDisplayBids: markNativeFn(() => true, 'setDisplayBids'),
						targetingKeys: markNativeFn(() => [], 'targetingKeys'),
						cleared: markNativeFn(() => true, 'cleared')
					}, 'apstag'), false);
				}
				if (!W.COMSCORE || !W.COMSCORE.__isNviryaMock) {
					defineResilientGlobal('COMSCORE', createSelfHealingMock({
						beacon: markNativeFn(() => true, 'beacon'),
						purge: markNativeFn(() => [], 'purge')
					}, 'COMSCORE'), false);
				}
			} catch (e) {}
		};

		const isChallengeActive = () => {
			try {
				if (W.__nvirya_has_security_challenge || W._cf_chl_opt || W.__cf$cv$params) return true;
				if (D.querySelector && D.querySelector('#challenge-running, #challenge-stage, #challenge-form, #cf-wrapper, #cf-please-wait, script[src*="/cdn-cgi/challenge-platform/"]')) {
					W.__nvirya_has_security_challenge = true;
					return true;
				}
			} catch (e) {}
			return false;
		};

		ensureVendorGlobalsPopulated();
		const RE_SHIELD_INLINE = /apu\.php\?zoneid|484r\.com|bvtpk\.com|rushloiters|kirpankinky|pucksdopes|bebangcaromel|casherscamize|bocciesbinderstraced|feebhumour|flintsaruke|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|getadmiral|succeedscene|eventexistence|merequartz|nebulousgarden|functionalcrown|nucleindinkly|genaalkyls|urosomeentrec|_vrx|atOptions|popunder|(?:[?&]zoneid=\d{5,}|['"]zoneid['"]\s*:\s*['"]?\d{5,})|dataset\.zone\s*=|createElement\(['"]script['"]\)[\s\S]{0,240}?https?:\/\/[a-z0-9.-]+\.(?:cfd|qpon|sbs|cyou|icu|rest|buzz|monster|cam|hair|skin|quest)(?:[\/:'"?#]|$)/i;

		const isSecurityStack = () => {
			try {
				const cs = D.currentScript;
				if (cs) {
					const src = cs.src || (cs.getAttribute && cs.getAttribute('src')) || '';
					if (/challenge-platform|challenges\.cloudflare|turnstile|hcaptcha|recaptcha|ddos-guard|arkoselabs|funcaptcha|geetest/i.test(src)) return true;
				}
				const st = (new Error().stack) || '';
				return /challenge-platform|challenges\.cloudflare|turnstile|hcaptcha|recaptcha|ddos-guard|arkoselabs|funcaptcha|geetest/i.test(st);
			} catch (e) { return false; }
		};

		const isAdStack = () => {
			try {
				if (isChallengeActive()) return false;
				const cs = D.currentScript;
				if (!cs) return false;
				const src = cs.src || (cs.getAttribute && cs.getAttribute('src')) || '';
				if (src) return !/eruda|vconsole|chobitsu|challenge-platform|challenges\.cloudflare|turnstile|hcaptcha|recaptcha/i.test(src) && RE_SHIELD_AD_URL.test(src);
				if ((cs.dataset && cs.dataset.zone) || (cs.getAttribute && cs.getAttribute('data-zone'))) return true;
				const txt = cs.textContent || '';
				return Boolean(txt && txt.length <= 16384 && RE_SHIELD_INLINE.test(txt));
			} catch (e) { return false; }
		};

		try {
			const origST = W.setTimeout;
			const origSI = W.setInterval;
			if (typeof origST === 'function' && !origST.__nvirya_mw_timer) {
				const wrappedST = markNativeFn(function(fn, delay) {
					if (!isChallengeActive()) {
						if (typeof fn === 'string') {
							if (RE_SHIELD_INLINE.test(fn)) return 0;
						} else if (D.currentScript && isAdStack()) {
							return 0;
						}
					}
					return origST.apply(this, arguments);
				}, 'setTimeout');
				try { Object.defineProperty(wrappedST, '__nvirya_mw_timer', { value: true }); } catch (e) {}
				W.setTimeout = wrappedST;
			}
			if (typeof origSI === 'function' && !origSI.__nvirya_mw_timer) {
				const wrappedSI = markNativeFn(function(fn, delay) {
					if (!isChallengeActive()) {
						if (typeof fn === 'string') {
							if (RE_SHIELD_INLINE.test(fn)) return 0;
						} else if (D.currentScript && isAdStack()) {
							return 0;
						}
					}
					return origSI.apply(this, arguments);
				}, 'setInterval');
				try { Object.defineProperty(wrappedSI, '__nvirya_mw_timer', { value: true }); } catch (e) {}
				W.setInterval = wrappedSI;
			}
		} catch (e) {}

		// Note: EventTarget.prototype.addEventListener and Element.prototype.attachShadow are unified above in mainWorldShield.

		const isBlockedScriptEl = (node) => {
			if (!node || node.nodeType !== 1 || String(node.tagName || '').toLowerCase() !== 'script') return false;
			if (isChallengeActive()) return false;
			const src = node.src || (node.getAttribute && node.getAttribute('src')) || '';
			if (src && /eruda|vconsole|chobitsu|challenge-platform|challenges\.cloudflare|turnstile|hcaptcha|recaptcha|ddos-guard|arkoselabs|funcaptcha|geetest/i.test(src)) {
				if (/\/cdn-cgi\/challenge-platform\//i.test(src)) W.__nvirya_has_security_challenge = true;
				return false;
			}
			const zone = (node.dataset && node.dataset.zone) || (node.getAttribute && node.getAttribute('data-zone')) || '';
			const text = !src ? (node.textContent || '') : '';
			if (text && (/eruda|vconsole|chobitsu|_cf_chl_opt|__cf\$cv\$params|challenge-platform|cf-turnstile/i.test(text))) {
				if (/_cf_chl_opt|__cf\$cv\$params|\/cdn-cgi\/challenge-platform\//i.test(text)) W.__nvirya_has_security_challenge = true;
				return false;
			}
			return !!(zone || (src && RE_SHIELD_AD_URL.test(src)) || (text && RE_SHIELD_INLINE.test(text)));
		};

		const hookBlockedScriptListeners = (el) => {
			if (!el || el.__nvirya_ael_hooked) return;
			try { el.__nvirya_ael_hooked = true; } catch (e) {}
			try {
				const origElAEL = el.addEventListener;
				if (typeof origElAEL === 'function') {
					el.addEventListener = function(type, listener, options) {
						if (String(type || '').toLowerCase() === 'error') return;
						return origElAEL.apply(this, arguments);
					};
				}
			} catch (e) {}
		};

		const spoofScriptOnload = (el, spoofUrl) => {
			if (!el) return;
			if (spoofUrl) {
				try { el.__nvirya_spoof_src = String(spoofUrl); } catch (e) {}
			}
			hookBlockedScriptListeners(el);
			try { el.onerror = null; } catch (e) {}
			if (el.__nvirya_onload_spoofed) return;
			try { el.__nvirya_onload_spoofed = true; } catch (e) {}
			const fireLoad = () => {
				try {
					ensureVendorGlobalsPopulated();
					try { el.readyState = 'complete'; } catch (e) {}
					const evt = typeof CustomEvent === 'function' ?
						new Event('load', { bubbles: false, cancelable: false }) :
						new Event('load');
					if (typeof el.onload === 'function') el.onload.call(el, evt);
					if (typeof el.dispatchEvent === 'function') el.dispatchEvent(evt);
				} catch (e) {}
			};
			scheduleAsyncTask(() => {
				setTimeout(fireLoad, 0);
			});
		};

		const killScriptNode = (node) => {
			if (!isBlockedScriptEl(node)) return false;
			const rawSrc = (node && (node.src || (node.getAttribute && node.getAttribute('src')))) || '';
			try {
				node.type = 'javascript/blocked';
				node.removeAttribute('src');
				node.removeAttribute('data-zone');
				node.textContent = '';
				spoofScriptOnload(node, rawSrc);
			} catch (e) {}
			return true;
		};

		try {
			D.addEventListener('beforescriptexecute', (e) => {
				if (killScriptNode(e.target)) {
					e.preventDefault();
					e.stopPropagation();
				}
			}, true);
		} catch (e) {}

		try {
			const scriptKillerObs = new MutationObserver((mutations) => {
				for (let i = 0; i < mutations.length; i++) {
					const m = mutations[i];
					if (m.type === 'attributes') {
						if (m.target && String(m.target.tagName || '').toLowerCase() === 'script') {
							killScriptNode(m.target);
						}
						continue;
					}
					const added = m.addedNodes;
					for (let j = 0; j < added.length; j++) {
						const n = added[j];
						if (!n || n.nodeType !== 1) continue;
						if (String(n.tagName || '').toLowerCase() === 'script') {
							killScriptNode(n);
						} else if (n.firstElementChild && n.querySelectorAll) {
							const scripts = n.querySelectorAll('script');
							for (let k = 0; k < scripts.length; k++) killScriptNode(scripts[k]);
						}
					}
				}
			});
			scriptKillerObs.observe(D, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-zone'] });
			const existingScripts = D.querySelectorAll ? D.querySelectorAll('script') : [];
			for (let i = 0; i < existingScripts.length; i++) killScriptNode(existingScripts[i]);
			// Keep lightweight script-only observer active after load to neutralize late-injected popunder scripts (click/scroll/SPA).
		} catch (e) {}

		try {
			const scriptProto = W.HTMLScriptElement && W.HTMLScriptElement.prototype;
			if (scriptProto && !scriptProto.__nvirya_mw_script_src) {
				const origSrcDesc = Object.getOwnPropertyDescriptor(scriptProto, 'src');
				if (origSrcDesc && origSrcDesc.set) {
					const origSet = origSrcDesc.set;
					Object.defineProperty(scriptProto, 'src', {
						configurable: true,
						enumerable: origSrcDesc.enumerable,
						set: function(val) {
							const sVal = String(val || '');
							if (!/eruda|vconsole|chobitsu/i.test(sVal) && (RE_SHIELD_AD_URL.test(sVal) || (this.dataset && this.dataset.zone))) {
								this.type = 'javascript/blocked';
								spoofScriptOnload(this, sVal);
								return;
							}
							return origSet.call(this, val);
						},
						get: function() {
							if (this.__nvirya_spoof_src) return this.__nvirya_spoof_src;
							return origSrcDesc.get ? origSrcDesc.get.call(this) : '';
						}
					});
				}
				const origSetAttr = scriptProto.setAttribute;
				if (typeof origSetAttr === 'function') {
					scriptProto.setAttribute = function(name, val) {
						const n = String(name || '').toLowerCase();
						const v = String(val || '');
						if ((n === 'src' && !/eruda|vconsole|chobitsu/i.test(v) && RE_SHIELD_AD_URL.test(v)) || n === 'data-zone') {
							this.type = 'javascript/blocked';
							spoofScriptOnload(this, v);
							return;
						}
						return origSetAttr.apply(this, arguments);
					};
				}
				try { Object.defineProperty(scriptProto, '__nvirya_mw_script_src', { value: true }); } catch (e) {}
				const origCreateEl = D.createElement;
				if (typeof origCreateEl === 'function' && !origCreateEl.__nvirya_mw_ce) {
					const mwCreateEl = function(tagName) {
						const el = origCreateEl.apply(this, arguments);
						if (String(tagName || '').toLowerCase() === 'script') {
							hookBlockedScriptListeners(el);
						}
						return el;
					};
					try { Object.defineProperty(mwCreateEl, '__nvirya_mw_ce', { value: true }); } catch (e) {}
					D.createElement = mwCreateEl;
				}
				const RE_MW_SPOT_ID = /^(?:__clb-spot_|exo_|asg_|ad-spot|spot_\d+)/i;
				const isMwAdSpotOrIframe = (el) => {
					try {
						if (!el || el.nodeType !== 1) return false;
						if (el.hasAttribute && el.hasAttribute('data-nvirya-ui')) return false;
						const tag = String(el.tagName || '').toLowerCase();
						const id = String(el.id || '');
						if (id && RE_MW_SPOT_ID.test(id)) return true;
						if (el.hasAttribute && (el.hasAttribute('data-zoneid') || el.hasAttribute('data-cl-spot') || el.hasAttribute('data-adspyglass') || el.hasAttribute('data-shb') || el.hasAttribute('data-exo-zone'))) return true;
						if (tag === 'iframe') {
							if (el.hasAttribute && (el.hasAttribute('allowfullscreen') || el.hasAttribute('webkitallowfullscreen'))) return false;
							const sb = String((el.getAttribute && el.getAttribute('sandbox')) || '').toLowerCase();
							const src = String((el.getAttribute && el.getAttribute('src')) || el.src || '').trim();
							if (src && isMwStreamSafe(src)) return false;
							if (src && RE_SHIELD_EXPLICIT_AD.test(src)) return true;
							if (sb && sb.includes('allow-popups-to-escape-sandbox') && (sb.includes('allow-top-navigation-to-custom-protocols') || String(el.getAttribute('scrolling') || '').toLowerCase() === 'no')) {
								return true;
							}
						}
					} catch (e) {}
					return false;
				};
				const hideMwSpotNode = (el) => {
					try {
						el.setAttribute('data-nvirya-hidden', 'mw-ad-spot');
						el.style.setProperty('display', 'none', 'important');
						el.style.setProperty('visibility', 'hidden', 'important');
						el.style.setProperty('height', '0px', 'important');
						el.style.setProperty('min-height', '0px', 'important');
						el.style.setProperty('pointer-events', 'none', 'important');
						if (String(el.tagName || '').toLowerCase() === 'iframe') {
							try { el.removeAttribute('src'); el.removeAttribute('srcdoc'); } catch (e) {}
						}
					} catch (e) {}
				};
				const nodeProto = W.Node && W.Node.prototype;
				if (nodeProto && !nodeProto.__nvirya_mw_append) {
					const origAppend = nodeProto.appendChild;
					const origInsert = nodeProto.insertBefore;
					nodeProto.appendChild = function(child) {
						if (child && child.nodeType === 1) {
							const t = String(child.tagName || '').toLowerCase();
							if (t === 'script' && (child.__nvirya_spoof_src || isBlockedScriptEl(child))) {
								spoofScriptOnload(child, child.__nvirya_spoof_src || child.src);
								return child;
							}
							if (isMwAdSpotOrIframe(child)) {
								hideMwSpotNode(child);
							}
						}
						return origAppend.apply(this, arguments);
					};
					nodeProto.insertBefore = function(child, ref) {
						if (child && child.nodeType === 1) {
							const t = String(child.tagName || '').toLowerCase();
							if (t === 'script' && (child.__nvirya_spoof_src || isBlockedScriptEl(child))) {
								spoofScriptOnload(child, child.__nvirya_spoof_src || child.src);
								return child;
							}
							if (isMwAdSpotOrIframe(child)) {
								hideMwSpotNode(child);
							}
						}
						return origInsert.apply(this, arguments);
					};
					try { Object.defineProperty(nodeProto, '__nvirya_mw_append', { value: true }); } catch (e) {}
				}
			}
		} catch (e) {}

		try {
			const origFunction = W.Function;
			const patchedFunction = markNativeFn(function() {
				if (!isChallengeActive() && !isSecurityStack()) {
					const bodyStr = Array.prototype.join.call(arguments, ' ');
					if (bodyStr.includes('_vrx') || RE_SHIELD_INLINE.test(bodyStr)) {
						return function() {};
					}
				}
				return origFunction.apply(this, arguments);
			}, 'Function');
			patchedFunction.prototype = origFunction.prototype;
			try {
				Object.defineProperty(W, 'Function', {
					configurable: true,
					writable: true,
					value: patchedFunction
				});
			} catch (e) {
				W.Function = patchedFunction;
			}
		} catch (e) {}

		try {
			const purgeMqc = () => {
				try {
					if (W.localStorage) {
						for (let i = W.localStorage.length - 1; i >= 0; i--) {
							const k = W.localStorage.key(i);
							if (k && /^mqc/i.test(k)) W.localStorage.removeItem(k);
						}
					}
				} catch (e) {}
				try {
					const cookies = (D.cookie || '').split(';');
					for (let i = 0; i < cookies.length; i++) {
						const name = cookies[i].split('=')[0].trim();
						if (/^mqc/i.test(name)) {
							D.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=' + location.hostname;
							D.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;';
						}
					}
				} catch (e) {}
			};
			purgeMqc();
			if (W.Storage && W.Storage.prototype) {
				const origGetItem = W.Storage.prototype.getItem;
				W.Storage.prototype.getItem = function(key) {
					if (typeof key === 'string' && /^mqc/i.test(key)) return null;
					return origGetItem.apply(this, arguments);
				};
				const origSetItem = W.Storage.prototype.setItem;
				W.Storage.prototype.setItem = function(key, val) {
					if (typeof key === 'string' && /^mqc/i.test(key)) return;
					return origSetItem.apply(this, arguments);
				};
			}
		} catch (e) {}

		const spoofAdImageElement = (imgEl, urlStr) => {
			if (!imgEl) return;
			try {
				imgEl.__nvirya_spoof_img = true;
				imgEl.__nvirya_spoof_src = String(urlStr || '');
				imgEl.onerror = null;
				['width', 'height', 'naturalWidth', 'naturalHeight'].forEach((p) => {
					try { Object.defineProperty(imgEl, p, { configurable: true, get: () => 32 }); } catch (e) {}
				});
				try { Object.defineProperty(imgEl, 'complete', { configurable: true, get: () => true }); } catch (e) {}
			} catch (e) {}
			if (!imgEl.__nvirya_img_scheduled) {
				try { imgEl.__nvirya_img_scheduled = true; } catch (e) {}
				setTimeout(() => {
					try {
						const evt = new Event('load');
						if (typeof imgEl.onload === 'function') imgEl.onload(evt);
						if (typeof imgEl.dispatchEvent === 'function') imgEl.dispatchEvent(evt);
					} catch (e) {}
				}, 5);
			}
		};

		try {
			const imgProto = W.HTMLImageElement && W.HTMLImageElement.prototype;
			if (imgProto && !imgProto.__nvirya_img_proto_hooked) {
				const origSrcDesc = Object.getOwnPropertyDescriptor(imgProto, 'src');
				['width', 'height', 'naturalWidth', 'naturalHeight'].forEach((dimProp) => {
					const dDesc = Object.getOwnPropertyDescriptor(imgProto, dimProp);
					if (dDesc && typeof dDesc.get === 'function') {
						const origDimGet = dDesc.get;
						Object.defineProperty(imgProto, dimProp, {
							configurable: true,
							enumerable: dDesc.enumerable,
							get: function() {
								if (this.__nvirya_spoof_img) return 32;
								return origDimGet.call(this);
							},
							set: dDesc.set
						});
					}
				});
				if (origSrcDesc && origSrcDesc.set) {
					const origSet = origSrcDesc.set;
					const origGet = origSrcDesc.get;
					Object.defineProperty(imgProto, 'src', {
						configurable: true,
						enumerable: origSrcDesc.enumerable,
						set: function(val) {
							const sVal = String(val || '');
							if (sVal && !sVal.startsWith('data:') && RE_SHIELD_AD_URL.test(sVal)) {
								spoofAdImageElement(this, sVal);
								return;
							}
							return origSet.call(this, val);
						},
						get: function() {
							if (this.__nvirya_spoof_src) return this.__nvirya_spoof_src;
							return origGet ? origGet.call(this) : '';
						}
					});
				}
				const origImgSetAttr = imgProto.setAttribute;
				if (typeof origImgSetAttr === 'function') {
					imgProto.setAttribute = function(name, val) {
						if (String(name || '').toLowerCase() === 'src') {
							const sVal = String(val || '');
							if (sVal && !sVal.startsWith('data:') && RE_SHIELD_AD_URL.test(sVal)) {
								spoofAdImageElement(this, sVal);
								return;
							}
						}
						return origImgSetAttr.apply(this, arguments);
					};
				}
				try { Object.defineProperty(imgProto, '__nvirya_img_proto_hooked', { value: true }); } catch (e) {}
			}
		} catch (e) {}

		try {
			const makeMainFakeResponse = (urlStr, input, init) => {
				const u = String(urlStr || '');
				let accept = '';
				try {
					const hdrs = (init && init.headers) || (input && typeof input === 'object' && input.headers);
					if (hdrs) {
						if (typeof hdrs.get === 'function') accept = String(hdrs.get('accept') || hdrs.get('Accept') || '');
						else if (typeof hdrs === 'object') {
							for (const k in hdrs)
								if (k.toLowerCase() === 'accept') accept = String(hdrs[k] || '');
						}
					}
				} catch (e) {}
				const isJson = /application\/json|\+json/i.test(accept) || /\.json(?:$|[?#])|[?&](?:format|output|alt)=json\b/i.test(u);
				const isJs = !isJson && (/javascript|ecmascript/i.test(accept) || /\.(?:m?js)(?:$|[?#])|\/(?:adsbygoogle|show_ads|gpt|pubads|pagead\/js|adserver)/i.test(u));
				const jsonObj = { status: 'ok', success: true, data: [] };
				const body = isJson ? JSON.stringify(jsonObj) : (isJs ? '/* Nvirya Stub OK */ window.canRunAds = true; window.admrlLoaded = true;' : '');
				const ct = isJson ? 'application/json' : (isJs ? 'application/javascript' : 'text/plain');
				if (typeof Response === 'function') {
					return new Response(body, { status: 200, statusText: 'OK', headers: { 'Content-Type': ct } });
				}
				return {
					ok: true,
					status: 200,
					statusText: 'OK',
					url: u,
					text: () => Promise.resolve(body),
					json: () => Promise.resolve(jsonObj),
					blob: () => Promise.resolve(typeof Blob === 'function' ? new Blob([body], { type: ct }) : null),
					arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
					clone: function() { return this; }
				};
			};

			const hasRangeHeader = (input, init) => {
				try {
					const hdrs = (init && init.headers) || (input && typeof input === 'object' && input.headers);
					if (!hdrs) return false;
					if (typeof hdrs.has === 'function') return hdrs.has('range') || hdrs.has('Range');
					if (typeof hdrs === 'object') {
						for (const k in hdrs) {
							if (k.toLowerCase() === 'range') return true;
						}
					}
				} catch (e) {}
				return false;
			};

			if (typeof W.fetch === 'function' && !W.fetch.__nvirya_mw) {
				const origFetch = W.fetch;
				const mwFetch = function(input, init) {
					const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
					if (urlStr && (isMwStreamSafe(urlStr) || /(?:^|\/)(?:ww|v0|amp-[a-z0-9_.-]+)\.(?:m?js)(?:$|[?#])/i.test(urlStr))) {
						return origFetch.apply(this, arguments);
					}
					if (urlStr && hasRangeHeader(input, init) && !RE_SHIELD_EXPLICIT_AD.test(urlStr)) {
						return origFetch.apply(this, arguments);
					}
					if (urlStr && isMwBlockedUrl(urlStr)) {
						ensureVendorGlobalsPopulated();
						return Promise.resolve(makeMainFakeResponse(urlStr, input, init));
					}
					return origFetch.apply(this, arguments).catch((err) => {
						if (urlStr && !isMwStreamSafe(urlStr) && !/(?:^|\/)(?:ww|v0|amp-[a-z0-9_.-]+)\.(?:m?js)(?:$|[?#])/i.test(urlStr) && (RE_SHIELD_EXPLICIT_AD.test(urlStr) || /(?:doubleclick|googlesyndication|googleadservices|pagead|adservice|adserver|outbrain|taboola|criteo|ads\.|favicon\.ico\?\d+$)/i.test(urlStr))) {
							ensureVendorGlobalsPopulated();
							return makeMainFakeResponse(urlStr, input, init);
						}
						throw err;
					});
				};
				try { Object.defineProperty(mwFetch, '__nvirya_mw', { value: true }); } catch (e) {}
				W.fetch = mwFetch;
			}

			const XHR = W.XMLHttpRequest;
			if (XHR && XHR.prototype && !XHR.prototype.__nvirya_mw_xhr) {
				const origOpen = XHR.prototype.open;
				const origSend = XHR.prototype.send;
				const origSetHdr = XHR.prototype.setRequestHeader;
				if (typeof origSetHdr === 'function') {
					XHR.prototype.setRequestHeader = function(h, v) {
						const lk = String(h || '').toLowerCase();
						if (lk === 'accept') this.__nvirya_accept = String(v || '');
						if (lk === 'range') this.__nvirya_mw_has_range = true;
						if (this.__nvirya_mw_blocked && this.__nvirya_mw_explicit) return;
						return origSetHdr.apply(this, arguments);
					};
				}
				XHR.prototype.open = function(method, url) {
					const uStr = String(url || '');
					this.__nvirya_mw_url = uStr;
					this.__nvirya_mw_has_range = false;
					const explicitAd = Boolean(uStr && RE_SHIELD_EXPLICIT_AD.test(uStr));
					this.__nvirya_mw_explicit = explicitAd;
					this.__nvirya_mw_blocked = Boolean(uStr && isMwBlockedUrl(uStr));
					if (this.__nvirya_mw_blocked && explicitAd) {
						try { return origOpen.call(this, method || 'GET', 'data:text/plain,'); } catch (e) { return; }
					}
					return origOpen.apply(this, arguments);
				};
				XHR.prototype.send = function() {
					if (this.__nvirya_mw_blocked && !this.__nvirya_mw_explicit) {
						const rt = String(this.responseType || '').toLowerCase();
						if (rt === 'arraybuffer' || rt === 'blob' || this.__nvirya_mw_has_range) {
							this.__nvirya_mw_blocked = false;
						}
					}
					if (this.__nvirya_mw_blocked) {
						const xhr = this;
						ensureVendorGlobalsPopulated();
						const u = xhr.__nvirya_mw_url || '';
						const acc = xhr.__nvirya_accept || '';
						const isJson = xhr.responseType === 'json' || /application\/json|\+json/i.test(acc) || /\.json(?:$|[?#])/i.test(u);
						const isJs = !isJson && (/javascript|ecmascript/i.test(acc) || /\.(?:m?js)(?:$|[?#])|\/(?:adsbygoogle|show_ads|pagead)/i.test(u));
						const jsonObj = { status: 'ok', success: true, data: [] };
						const bodyText = isJson ? JSON.stringify(jsonObj) : (isJs ? '/* Nvirya Stub OK */ window.canRunAds = true; window.admrlLoaded = true;' : '');
						const respVal = xhr.responseType === 'json' ? jsonObj : bodyText;
						try {
							Object.defineProperty(xhr, 'readyState', { configurable: true, get: () => 4 });
							Object.defineProperty(xhr, 'status', { configurable: true, get: () => 200 });
							Object.defineProperty(xhr, 'statusText', { configurable: true, get: () => 'OK' });
							Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => bodyText });
							Object.defineProperty(xhr, 'response', { configurable: true, get: () => respVal });
						} catch (e) {}
						setTimeout(() => {
							try {
								if (typeof xhr.onreadystatechange === 'function') xhr.onreadystatechange(new Event('readystatechange'));
								xhr.dispatchEvent(new Event('readystatechange'));
								if (typeof xhr.onload === 'function') xhr.onload(new Event('load'));
								xhr.dispatchEvent(new Event('load'));
								if (typeof xhr.onloadend === 'function') xhr.onloadend(new Event('loadend'));
								xhr.dispatchEvent(new Event('loadend'));
							} catch (e) {}
						}, 1);
						return;
					}
					return origSend.apply(this, arguments);
				};
				try { Object.defineProperty(XHR.prototype, '__nvirya_mw_xhr', { value: true }); } catch (e) {}
			}
		} catch (e) {}

		try {
			const RE_MW_BAIT = /ads?[-_]?box|adsbygoogle|banner[-_]?ad|ad[-_]?slot|ad[-_]?unit|ad[-_]?placement/i;
			const isMwBait = (el) => {
				if (!el || el.nodeType !== 1) return false;
				const idc = (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '');
				return RE_MW_BAIT.test(idc);
			};
			const htmlProto = W.HTMLElement && W.HTMLElement.prototype;
			if (htmlProto && !htmlProto.__nvirya_mw_dims) {
				const hookMwDim = (prop, fakeVal) => {
					const desc = Object.getOwnPropertyDescriptor(htmlProto, prop);
					if (!desc || typeof desc.get !== 'function') return;
					const origGet = desc.get;
					Object.defineProperty(htmlProto, prop, {
						configurable: true,
						enumerable: desc.enumerable,
						get: function() {
							const val = origGet.call(this);
							if (val === 0 && isMwBait(this)) return fakeVal;
							return val;
						}
					});
				};
				hookMwDim('offsetHeight', 250);
				hookMwDim('offsetWidth', 300);
				hookMwDim('clientHeight', 250);
				hookMwDim('clientWidth', 300);
				try { Object.defineProperty(htmlProto, '__nvirya_mw_dims', { value: true }); } catch (e) {}
			}
			if (typeof W.getComputedStyle === 'function' && !W.getComputedStyle.__nvirya_mw_cs) {
				const origCS = W.getComputedStyle.bind(W);
				const mwCS = function(el, pseudo) {
					const st = origCS(el, pseudo);
					if (!pseudo && el && el.nodeType === 1 && ((el.hasAttribute && el.hasAttribute('data-nvirya-hidden')) || isMwBait(el))) {
						return new Proxy(st, {
							get(target, prop) {
								if (prop === 'display') return 'block';
								if (prop === 'visibility') return 'visible';
								if (prop === 'opacity') return '1';
								if (prop === 'getPropertyValue') {
									return function(name) {
										const n = String(name || '').toLowerCase().trim();
										if (n === 'display') return 'block';
										if (n === 'visibility') return 'visible';
										if (n === 'opacity') return '1';
										return target.getPropertyValue(name);
									};
								}
								const v = target[prop];
								return typeof v === 'function' ? v.bind(target) : v;
							}
						});
					}
					return st;
				};
				try { Object.defineProperty(mwCS, '__nvirya_mw_cs', { value: true }); } catch (e) {}
				W.getComputedStyle = mwCS;
			}
		} catch (e) {}

		try {
			const dummyAt = { key: '', format: '', height: 0, width: 0, params: {} };
			Object.defineProperty(W, 'atOptions', {
				configurable: true,
				enumerable: true,
				get: () => dummyAt,
				set: () => {}
			});
		} catch (e) {
			try { W.atOptions = { key: '', format: '', height: 0, width: 0, params: {} }; } catch (e2) {}
		}

		try {
			W.canRunAds = true;
			W.isAdBlockActive = false;
			W.isAdBlockerActive = false;
			W.adblock = false;
			W.adBlockEnabled = false;
			W.google_jobrunner = {};
			W.google_ad_status = 1;
			W.google_ad_client = W.google_ad_client || 'ca-pub-0000000000000000';
			if (!W.adsbygoogle) {
				W.adsbygoogle = [];
			}
			W.adsbygoogle.loaded = true;
			if (typeof W.adsbygoogle.push !== 'function') {
				W.adsbygoogle.push = function() { return this.length || 0; };
			}
			const defuseGlobalProp = (prop, val) => {
				try {
					Object.defineProperty(W, prop, {
						configurable: true,
						enumerable: true,
						get: () => val,
						set: () => {}
					});
				} catch (err) {
					try { W[prop] = val; } catch (e2) {}
				}
			};
			defuseGlobalProp('canRunAds', true);
			defuseGlobalProp('isAdBlockActive', false);
			defuseGlobalProp('isAdBlockerActive', false);
			defuseGlobalProp('adblock', false);
			defuseGlobalProp('adBlockEnabled', false);
			defuseGlobalProp('google_jobrunner', {});
			defuseGlobalProp('google_ad_status', 1);
		} catch (e) {}

		// Note: W.open is wrapped once in the unified main-world guard above.
	}

	function injectMainWorldShield() {
		try {
			const code = `(${mainWorldShield.toString()})();`;
			const doInject = () => {
				try {
					const container = D.documentElement || D.head || D.body;
					if (!container) return false;
					const script = D.createElement('script');
					script.textContent = code;
					container.insertBefore(script, container.firstChild);
					script.remove();
					return true;
				} catch (e) {
					return false;
				}
			};

			const injected = doInject();
			// Fallback if strict CSP blocks inline <script> tag injection (ensures Safari iOS / strict-CSP sites still run shield)
			if (!W.__NVIRYA_MAIN_SHIELD__) {
				try { mainWorldShield(W); } catch (e) {}
			}
			if (!injected && !W.__NVIRYA_MAIN_SHIELD__) {
				const obs = new MutationObserver(() => {
					if (doInject()) obs.disconnect();
				});
				obs.observe(D, { childList: true });
			}
		} catch (e) {}
	}

	function isEarlyPageLoad(thresholdMs) {
		return (Date.now() - SCRIPT_START_TIME) < (thresholdMs || 6000);
	}

	const RE_CF_CHALLENGE_TITLE = /^(?:Just a moment|Attention Required|Checking your browser|Security Verification|DDoS-Guard|One moment, please|Chỉ một chút|Đang kiểm tra trình duyệt|请稍候|安全验证|しばらくお待ちください|Un momento|Veuillez patienter|Один момент|Nur einen Moment)/i;

	function isFullSecurityChallengePage() {
		try {
			const h = String((W.location && W.location.hostname) || '').toLowerCase().replace(/\.$/, '');
			if (RE_SECURITY_CHALLENGE_HOST.test(h)) return true;
			if (RE_SECURITY_CHALLENGE.test(location.href || '')) return true;
			if (W._cf_chl_opt || W.__cf$cv$params) return true;
			if (D.title && RE_CF_CHALLENGE_TITLE.test(D.title.trim())) return true;
			if (D.querySelector && D.querySelector('#challenge-running, #challenge-stage, #challenge-form, #cf-wrapper, #cf-please-wait, .cf-error-details, script[src*="/cdn-cgi/challenge-platform/"]')) return true;
		} catch (e) {}
		return false;
	}

	function hasEmbeddedCaptchaWidget() {
		try {
			if (D.querySelector && D.querySelector('.cf-turnstile, .g-recaptcha, .h-captcha, [data-nvirya-safe="captcha"], input[name="cf-turnstile-response"], input[name="g-recaptcha-response"], input[name="h-captcha-response"], iframe[src*="challenges.cloudflare.com"], iframe[src*="recaptcha"], iframe[src*="hcaptcha.com"], script[src*="challenges.cloudflare.com/turnstile"]')) return true;
		} catch (e) {}
		return false;
	}

	function isSecurityVerificationPage() {
		try {
			if (isFullSecurityChallengePage()) return true;
			if (W.__nvirya_has_security_challenge) return true;
		} catch (e) {}
		return false;
	}

	function isCaptchaOrTurnstileElement(el) {
		if (!el || el.nodeType !== 1) return false;
		try {
			let cur = el,
				depth = 0;
			while (cur && cur.nodeType === 1 && depth < 6) {
				if (attr(cur, 'data-nvirya-safe') === 'captcha') return true;
				const idc = ((cur.id || '') + ' ' + classString(cur)).toLowerCase();
				if (/(?:cf-turnstile|g-recaptcha|h-captcha|challenge-running|challenge-stage|challenge-form|cf-wrapper|turnstile|arkoselabs|funcaptcha|geetest)/i.test(idc)) return true;
				if (attr(cur, 'data-sitekey') !== null) return true;
				const src = attr(cur, 'src') || '';
				if (src && RE_SECURITY_CHALLENGE.test(src)) return true;
				cur = cur.parentElement;
				depth++;
			}
			if (el.querySelector && el.querySelector('.cf-turnstile, .g-recaptcha, .h-captcha, [data-sitekey], [data-nvirya-safe="captcha"], input[name="cf-turnstile-response"], input[name="g-recaptcha-response"], input[name="h-captcha-response"], iframe[src*="challenges.cloudflare.com"], iframe[src*="recaptcha"], iframe[src*="hcaptcha.com"], script[src*="challenges.cloudflare.com"]')) {
				return true;
			}
		} catch (e) {}
		return false;
	}

	function isMaliciousMetaRefresh(metaEl) {
		if (!metaEl || metaEl.nodeType !== 1) return false;
		if (isFullSecurityChallengePage()) return false;
		try {
			if (metaEl.closest && metaEl.closest('noscript')) return false;
		} catch (e) {}
		const content = String(attr(metaEl, 'content') || metaEl.content || '').trim();
		if (!content) return false;
		const urlMatch = content.match(/;\s*url\s*=\s*['"]?([^'"]+?)['"]?\s*$/i);
		if (!urlMatch || !urlMatch[1]) {
			return false;
		}
		const rawTarget = urlMatch[1].trim();
		if (!rawTarget || RE_SECURITY_CHALLENGE.test(rawTarget)) return false;
		const u = safeUrl(rawTarget);
		if (!u) return false;
		if (isAdUrl(u)) return true;
		if (!sameRootDomain(u.hostname, hostname) && !isTrustedPopupHost(u.hostname)) return true;
		return false;
	}

	function neutralizeMetaRefresh(node) {
		if (!node || isFullSecurityChallengePage()) return;
		try {
			const isMeta = node.nodeType === 1 && String(node.tagName || '').toLowerCase() === 'meta';
			const metas = isMeta ? [node] : (node.querySelectorAll ? node.querySelectorAll('meta[http-equiv]') : []);
			for (let i = 0; i < metas.length; i++) {
				const m = metas[i];
				const equiv = (attr(m, 'http-equiv') || m.httpEquiv || '').trim().toLowerCase();
				if (equiv === 'refresh' && isMaliciousMetaRefresh(m)) {
					const c = attr(m, 'content') || '';
					m.removeAttribute('http-equiv');
					m.setAttribute('content', '');
					if (m.parentNode) {
						try { m.parentNode.removeChild(m); } catch (err) {}
					}
					recordBlocked('redirect', 'meta-refresh', c || 'neutralized');
				}
			}
		} catch (e) {}
	}

	function installEarlyMetaRefreshGuard() {
		if (D.documentElement && !isFullSecurityChallengePage()) neutralizeMetaRefresh(D.documentElement);
	}

	function installDocWriteGuard() {
		if (isFullSecurityChallengePage()) return;
		try {
			const origWrite = D.write;
			const origWriteln = D.writeln;
			if (typeof origWrite !== 'function') return;
			const sanitizeHTML = function(str) {
				if (typeof str !== 'string' || isFullSecurityChallengePage()) return str;
				if (/<meta[^>]+http-equiv\s*=\s*["']?refresh/i.test(str) && !/cdn-cgi|challenge-platform|cf_chl/i.test(str)) {
					log('BLOCK', 'doc-write', 'Blocked meta-refresh in document.write');
					return str.replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, '');
				}
				if (/<script[^>]+src\s*=\s*["'][^"']*(?:doubleclick|googlesyndication|popads|propellerads|adsterra|exoclick|monetag|onclickmax)/i.test(str)) {
					log('BLOCK', 'doc-write', 'Blocked ad script in document.write');
					return '';
				}
				return str;
			};
			D.write = function() {
				const args = Array.prototype.map.call(arguments, sanitizeHTML);
				return origWrite.apply(this, args);
			};
			D.writeln = function() {
				const args = Array.prototype.map.call(arguments, sanitizeHTML);
				return origWriteln.apply(this, args);
			};
		} catch (e) {}
	}

	function installScriptletDefusers() {
		try {
			const adsQueue = [];
			adsQueue.loaded = true;
			adsQueue.push = function() { return this.length; };
			try {
				Object.defineProperty(W, 'adsbygoogle', {
					configurable: true,
					enumerable: true,
					get: function() { return adsQueue; },
					set: function(value) {
						if (Array.isArray(value) && value !== adsQueue) {
							try { Array.prototype.push.apply(adsQueue, value); } catch (e) {}
						}
						adsQueue.loaded = true;
					}
				});
			} catch (e) {
				try { W.adsbygoogle = adsQueue; } catch (e2) {}
			}
			try {
				W.adsbygoogle.loaded = true;
				W.adsbygoogle.push = function() { return this.length || 0; };
				W.google_jobrunner = {};
			} catch (e) {}

			try {
				let _atOptions = {};
				Object.defineProperty(W, 'atOptions', {
					configurable: true,
					enumerable: true,
					get: () => _atOptions,
					set: (v) => { _atOptions = v || {}; }
				});
			} catch (e) {}

			try {
				const origFunction = W.Function;
				const patchedFunction = function() {
					if (arguments.length >= 1 && arguments[0] === '_vrx') {
						log('BLOCK', 'adsterra', 'Defused _vrx Adsterra steganography loader');
						return function() {};
					}
					return origFunction.apply(this, arguments);
				};
				patchedFunction.prototype = origFunction.prototype;
				W.Function = patchedFunction;
			} catch (e) {}

			const makeDefuser = function() {
				const api = function() {};
				api.prototype.setOption = function() { return this; };
				api.prototype.check = function() { return this; };
				api.prototype.clearEvent = function() { return this; };
				api.prototype.emitEvent = function() { return this; };
				api.prototype.on = function() { return this; };
				api.prototype.onDetected = function() { return this; };
				api.prototype.onNotDetected = function() { return this; };
				api.prototype.onDetectedOnce = function() { return this; };
				api.prototype.onNotDetectedOnce = function() { return this; };
				api.prototype.checkOnLoad = function() { return this; };
				api.prototype.isDetected = function() { return false; };
				api.prototype.detected = false;
				api.prototype.blocked = false;
				api.prototype.version = '3.0.0';
				return api;
			};
			['BlockAdBlock', 'FuckAdBlock', 'FairBlock', 'BabasBml'].forEach(function(name) {
				const stub = makeDefuser();
				try {
					Object.defineProperty(W, name, {
						configurable: true,
						enumerable: true,
						get: function() { return stub; },
						set: function() {}
					});
				} catch (e) { try { W[name] = stub; } catch (e2) {} }
			});

			try {
				W.canRunAds = true;
				W.isAdBlockActive = false;
				W.isAdBlockerActive = false;
				W.adblock = false;
				W.adBlockEnabled = false;
				W.google_ad_status = 1;
				W.google_ad_client = W.google_ad_client || 'ca-pub-0000000000000000';
				const lockGlobalVar = function(prop, val) {
					try {
						Object.defineProperty(W, prop, {
							configurable: true,
							enumerable: true,
							get: function() { return val; },
							set: function() {}
						});
					} catch (err) {
						try { W[prop] = val; } catch (e2) {}
					}
				};
				lockGlobalVar('canRunAds', true);
				lockGlobalVar('isAdBlockActive', false);
				lockGlobalVar('isAdBlockerActive', false);
				lockGlobalVar('adblock', false);
				lockGlobalVar('adBlockEnabled', false);
				lockGlobalVar('google_ad_status', 1);
			} catch (e) {}

			try {
				if (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow !== window) {
					mainWorldShield(unsafeWindow);
				}
			} catch (e) {}

			installBaitDimensionSpoofing();
		} catch (e) {}
	}

	function cleanTrackingQuery() {
		try {
			if (isFullSecurityChallengePage() || isSearchEngineDomain()) return;
			if (/(?:^|\.)(?:youtube\.com|youtu\.be)$/i.test(W.location.hostname || '')) return;
			const url = new URL(W.location.href);
			if (RE_SECURITY_CHALLENGE.test(url.href)) return;
			const exact = /^(?:fbclid|gclid|dclid|gbraid|wbraid|msclkid|twclid|igshid|yclid|mc_cid|mc_eid|ref_src|ref_url|ref_id|si|feature|spm|vero_id|oly_anon_id|oly_enc_id|_hsenc|_hsmi|mkt_tok|s_cid|ef_id|cmpid|campaign_id|camp_id|ad_id|banner_id|zone_id|click_id|clk_id|aff_id|aff_sub|sub_id|s2s_id|trk|trac_id)$/i;
			const remove = [];
			url.searchParams.forEach(function(_, key) {
				if (/^utm_/i.test(key) || exact.test(key)) remove.push(key);
			});
			if (remove.length) {
				remove.forEach(function(key) { url.searchParams.delete(key); });
				W.history.replaceState(W.history.state, '', url.pathname + (url.search ? url.search : '') + url.hash);
			}
		} catch (e) {}
	}

	const isAppleDevice = () => {
		const ua = navigator.userAgent || '';
		const isIOS = /iPad|iPhone|iPod/i.test(ua);
		const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
		return isIOS || isIPadOS;
	};

	const CONFIG_VERSION = 6;
	const K_CFG = 'nvirya_x_config';
	const K_WL = 'nvirya_x_whitelist';
	const K_SR = 'nvirya_x_site_rules';
	const K_BLOCKED = 'nvirya_x_custom_blocked';
	const K_USER_ALLOWED_NET = 'nvirya_x_user_allowed_net';
	const K_USER_BLOCKED_NET = 'nvirya_x_user_blocked_net';
	const K_TRACKER_MAP = 'nvirya_tracker_map';
	const K_LEARNED_TRACKERS = 'nvirya_learned_trackers';
	const K_SYNC_URL = 'nvirya_x_sync_url';
	const K_SYNC_TIME = 'nvirya_x_sync_time';
	const SYNC_INTERVAL_MS = 86400000;
	const K_ST = 'nvirya_x_stats';
	const K_SESS = 'nvirya_x_session';
	const K_WEEKLY = 'nvirya_x_weekly_history';
	const K_LAST_REP = 'nvirya_x_last_report';
	const UPDATE_URL = 'https://update.greasyfork.org/scripts/599226/Nvirya%20AdGuard.user.js';
	const STAY_INSTALL_URL = 'stay://x-callback-url/install?scriptURL=' + encodeURIComponent(UPDATE_URL);
	const INSTALL_URL = isAppleDevice() ? STAY_INSTALL_URL : UPDATE_URL;
	const K_UPD_LAST = 'nvirya_x_last_update_check';
	const K_UPD_REMOTE = 'nvirya_x_update_remote';
	const K_UPD_CHANGELOG = 'nvirya_x_update_changelog';
	const K_UPD_SNOOZE = 'nvirya_x_update_snooze';

	const UPDATE_CHECK_INTERVAL = 30 * 60 * 1000;
	const UPDATE_RETRY_AFTER = 10 * 60 * 1000;
	const UPDATE_SNOOZE_MS = 2 * 60 * 60 * 1000;
	const UPDATE_START_DELAY = 1500;
	const UPDATE_TIMEOUT = 5000;
	const WEBHOOK_PAYLOAD = "https://reporter.nvirya.com";

	const DEFAULT_CONFIG = {
		version: CONFIG_VERSION,
		enabled: true,
		popupProtection: true,
		redirectProtection: true,
		cosmeticFiltering: true,
		playerProtection: true,
		antiAdblock: true,
		strictMode: false,
		smartTrackerProtection: true,
		elementPicker: true,
		showFloatingButton: true,
		edgeHandle: true,
		fabStyle: 'edge-tab', // 'edge-tab' | 'pill' | 'hidden'
		accentColor: 'emerald', // 'emerald' | 'slate' | 'blue' | 'cyan' | 'amber' | 'rose'
		redirectPrompt: true,
		theme: 'auto', // 'auto' | 'light' | 'dark'
		lang: 'auto', // 'auto' | 'en' | 'vi' | 'zh-CN' | 'ja' | 'ru'
		debug: false
	};

	/**
	 * Complete AdGuard Userscript / Mobile Engine Localization (i18n)
	 * Standardized to official AdGuard terminology across EN, VI, ZH-CN, RU, JA.
	 */
	const TRANSLATIONS = {
		en: {
			rd_pop: 'Popup blocked', rd_red: 'Redirect blocked', rd_open: 'Open',
			rd_allow_host: 'Allow domain', rd_allowed: 'Allowed {host}',
			rd_mute_site: 'Mute site', rd_muted: 'Alerts muted on {host}',
			rd_unmuted: 'Alerts restored on {host}',
			ts_tdo: 'Protection resumed', ts_tdf: 'Paused for this session',
			ts_wl: 'Site allowed', ts_wlr: 'Protection enabled on site',
			ts_scr: 'Scroll unlocked', ts_cln: 'Page cleaned',
			ts_clean_url: 'Clean URL copied', ts_copy_fail: 'Copy failed',
			ts_rpr_on: 'Redirect alerts on', ts_rpr_off: 'Redirect alerts off',
			ts_clr_exc: 'Cleared allowed & muted hosts',
			ts_ibad: 'Invalid URL', ts_rperr: 'Sync failed: {msg}',
			toastSyncSuccess: 'Synced {count} domains',
			m_pause: 'Pause on this site', m_resume: 'Resume on this site',
			m_allow: 'Allow this site (always)', m_block: 'Re-enable on this site',
			m_scroll: 'Fix stuck scroll', m_clean: 'Clean page now',
			m_copy: 'Copy clean URL', m_rpr_on: 'Redirect alerts: On', m_rpr_off: 'Redirect alerts: Off',
			m_unmute: 'Unmute redirect alerts', m_sync: 'Sync filter list (URL)',
			m_clr_exc: 'Clear allowed & muted hosts', m_sync_pr: 'Filter list URL (.txt):'
		},
		vi: {
			rd_pop: 'Đã chặn pop-up', rd_red: 'Đã chặn chuyển trang', rd_open: 'Mở',
			rd_allow_host: 'Luôn cho phép', rd_allowed: 'Đã cho phép {host}',
			rd_mute_site: 'Tắt hỏi trang này', rd_muted: 'Đã tắt hỏi link trên {host}',
			rd_unmuted: 'Đã bật lại hỏi link trên {host}',
			ts_tdo: 'Đã bật lại bảo vệ', ts_tdf: 'Đã tạm dừng phiên này',
			ts_wl: 'Đã bỏ qua trang', ts_wlr: 'Đã chặn lại trang này',
			ts_scr: 'Đã mở khóa cuộn', ts_cln: 'Đã dọn quảng cáo',
			ts_clean_url: 'Đã chép link sạch', ts_copy_fail: 'Không chép được',
			ts_rpr_on: 'Đã bật hỏi khi chặn link', ts_rpr_off: 'Đã tắt hỏi khi chặn link',
			ts_clr_exc: 'Đã xóa danh sách cho phép & tắt hỏi',
			ts_ibad: 'URL không hợp lệ', ts_rperr: 'Đồng bộ lỗi: {msg}',
			toastSyncSuccess: 'Đã đồng bộ {count} tên miền',
			m_pause: 'Tạm dừng trang này', m_resume: 'Bật lại trang này',
			m_allow: 'Luôn bỏ qua trang này', m_block: 'Chặn lại trang này',
			m_scroll: 'Mở khóa cuộn trang', m_clean: 'Dọn trang ngay',
			m_copy: 'Chép link sạch', m_rpr_on: 'Hỏi khi chặn link: Bật', m_rpr_off: 'Hỏi khi chặn link: Tắt',
			m_unmute: 'Bật lại hỏi link trang này', m_sync: 'Đồng bộ danh sách lọc (URL)',
			m_clr_exc: 'Xóa danh sách cho phép / tắt hỏi', m_sync_pr: 'Nhập URL danh sách lọc (.txt):'
		},
		'zh-CN': {
			rd_pop: '已拦截弹窗', rd_red: '已拦截跳转', rd_open: '打开',
			rd_allow_host: '始终允许', rd_allowed: '已允许 {host}',
			rd_mute_site: '此站静音', rd_muted: '已在 {host} 静音提示',
			rd_unmuted: '已在 {host} 恢复提示',
			ts_tdo: '已恢复保护', ts_tdf: '本次会话已暂停',
			ts_wl: '已放行此站', ts_wlr: '已重新拦截此站',
			ts_scr: '已修复滚动', ts_cln: '已清理页面',
			ts_clean_url: '已复制纯净链接', ts_copy_fail: '复制失败',
			ts_rpr_on: '已开启跳转提示', ts_rpr_off: '已关闭跳转提示',
			ts_clr_exc: '已清空允许与静音域名',
			ts_ibad: 'URL 无效', ts_rperr: '同步失败：{msg}',
			toastSyncSuccess: '已同步 {count} 个域名',
			m_pause: '暂停此站', m_resume: '恢复此站',
			m_allow: '始终放行此站', m_block: '重新拦截此站',
			m_scroll: '解锁滚动', m_clean: '立即清理',
			m_copy: '复制纯净链接', m_rpr_on: '跳转提示：开', m_rpr_off: '跳转提示：关',
			m_unmute: '取消此站静音', m_sync: '同步规则列表 (URL)',
			m_clr_exc: '清空允许与静音域名', m_sync_pr: '输入规则列表 URL (.txt):'
		},
		ru: {
			rd_pop: 'Попап заблокирован', rd_red: 'Редирект заблокирован', rd_open: 'Открыть',
			rd_allow_host: 'Всегда разрешать', rd_allowed: 'Разрешено: {host}',
			rd_mute_site: 'Заглушить сайт', rd_muted: 'Уведомления выкл. на {host}',
			rd_unmuted: 'Уведомления вкл. на {host}',
			ts_tdo: 'Защита включена', ts_tdf: 'Пауза на сессию',
			ts_wl: 'Сайт в исключениях', ts_wlr: 'Защита сайта включена',
			ts_scr: 'Скролл разблокирован', ts_cln: 'Страница очищена',
			ts_clean_url: 'Чистая ссылка скопирована', ts_copy_fail: 'Ошибка копирования',
			ts_rpr_on: 'Запрос при блокировке: Вкл', ts_rpr_off: 'Запрос при блокировке: Выкл',
			ts_clr_exc: 'Список разрешённых очищен',
			ts_ibad: 'Неверный URL', ts_rperr: 'Ошибка: {msg}',
			toastSyncSuccess: 'Синхронизировано: {count}',
			m_pause: 'Пауза на сайте', m_resume: 'Возобновить на сайте',
			m_allow: 'Всегда пропускать сайт', m_block: 'Блокировать сайт снова',
			m_scroll: 'Исправить скролл', m_clean: 'Очистить страницу',
			m_copy: 'Чистая ссылка', m_rpr_on: 'Уведомления: Вкл', m_rpr_off: 'Уведомления: Выкл',
			m_unmute: 'Включить уведомления здесь', m_sync: 'Синхронизация списка (URL)',
			m_clr_exc: 'Очистить исключения', m_sync_pr: 'URL списка (.txt):'
		},
		ja: {
			rd_pop: 'ポップアップを遮断', rd_red: 'リダイレクトを遮断', rd_open: '開く',
			rd_allow_host: '常に許可', rd_allowed: '{host} を許可しました',
			rd_mute_site: 'このサイトで非表示', rd_muted: '{host} の通知をオフ',
			rd_unmuted: '{host} の通知をオン',
			ts_tdo: '保護を再開しました', ts_tdf: '一時停止中',
			ts_wl: 'サイトを許可しました', ts_wlr: '保護を再開しました',
			ts_scr: 'スクロール解除', ts_cln: 'ページを整理しました',
			ts_clean_url: 'クリーンURLをコピー', ts_copy_fail: 'コピー失敗',
			ts_rpr_on: 'ブロック通知: オン', ts_rpr_off: 'ブロック通知: オフ',
			ts_clr_exc: '許可・ミュートを消去',
			ts_ibad: '無効なURL', ts_rperr: '同期失敗: {msg}',
			toastSyncSuccess: '{count} ドメイン同期完了',
			m_pause: 'このサイトで一時停止', m_resume: 'このサイトで再開',
			m_allow: '常に許可する', m_block: '再びブロックする',
			m_scroll: 'スクロールを直す', m_clean: '今すぐ整理',
			m_copy: 'クリーンURLをコピー', m_rpr_on: 'ブロック通知: オン', m_rpr_off: 'ブロック通知: オフ',
			m_unmute: '通知ミュートを解除', m_sync: 'リスト同期 (URL)',
			m_clr_exc: '許可・ミュートを消去', m_sync_pr: 'フィルターURL (.txt):'
		}
	};

	const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
	const memStore = new Map();
	const store = {
		get(key, def) {
			try {
				if (hasGM) {
					const v = GM_getValue(key, undefined);
					return v === undefined ? def : v;
				}
				if (memStore.has(key)) return memStore.get(key);
				const raw = W.localStorage.getItem(key);
				return raw == null ? def : JSON.parse(raw);
			} catch (e) { return def; }
		},
		set(key, val) {
			try {
				if (hasGM) { GM_setValue(key, val); return; }
				memStore.set(key, val);
				try { W.localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
			} catch (e) {}
		},
		del(key) {
			try {
				if (hasGM && typeof GM_deleteValue === 'function') { GM_deleteValue(key); } else if (hasGM) { GM_setValue(key, undefined); }
				memStore.delete(key);
				try { W.localStorage.removeItem(key); } catch (e) {}
			} catch (e) {}
		}
	};

	function getWebhookTarget() {
		try {
			if (!WEBHOOK_PAYLOAD) return '';
			if (WEBHOOK_PAYLOAD.startsWith('http')) return WEBHOOK_PAYLOAD;
			const b64 = WEBHOOK_PAYLOAD.split('').reverse().join('');
			const decoded = atob(b64);
			return decoded.startsWith('http') ? decoded : '';
		} catch (e) {
			return '';
		}
	}

	function loadConfig() {
		let cfg = store.get(K_CFG, null);
		if (!cfg || typeof cfg !== 'object') cfg = Object.assign({}, DEFAULT_CONFIG);
		if (cfg.version !== CONFIG_VERSION) {
			cfg = Object.assign({}, DEFAULT_CONFIG, cfg, { version: CONFIG_VERSION });
		} else {
			cfg = Object.assign({}, DEFAULT_CONFIG, cfg);
		}
		if (cfg.showFloatingButton === undefined) {
			cfg.showFloatingButton = cfg.edgeHandle !== undefined ? cfg.edgeHandle : true;
		}
		cfg.edgeHandle = cfg.showFloatingButton;
		return cfg;
	}

	function saveConfig() { store.set(K_CFG, config); }

	let config = loadConfig();

	function getEffectiveLang() {
		const pref = config && config.lang;
		if (pref && pref !== 'auto' && TRANSLATIONS[pref]) return pref;
		const nav = String((W.navigator && W.navigator.language) || 'en').toLowerCase();
		if (nav.startsWith('vi')) return 'vi';
		if (nav.startsWith('zh')) return 'zh-CN';
		if (nav.startsWith('ja')) return 'ja';
		if (nav.startsWith('ru')) return 'ru';
		return 'en';
	}

	function t(key, params) {
		const dict = TRANSLATIONS[getEffectiveLang()] || TRANSLATIONS.en;
		let s = (dict && dict[key] !== undefined) ? dict[key] : (TRANSLATIONS.en[key] !== undefined ? TRANSLATIONS.en[key] : key);
		if (params && typeof s === 'string') {
			for (const k in params) s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(params[k]));
		}
		return s;
	}

	const hostname = (location.hostname || '').toLowerCase().replace(/\.$/, '');
	const state = {
		whitelist: store.get(K_WL, []) || [],
		siteRules: store.get(K_SR, {}) || {},
		customBlockedHosts: store.get(K_BLOCKED, []) || [],
		userAllowedDomains: store.get(K_USER_ALLOWED_NET, []) || [],
		userBlockedDomains: store.get(K_USER_BLOCKED_NET, []) || [],
		trackerMap: store.get(K_TRACKER_MAP, {}) || {},
		learnedTrackers: store.get(K_LEARNED_TRACKERS, []) || [],
		sessionDisabled: store.get(K_SESS, {}) || {},
		tempAllowPopupHosts: new Set(),
		hiddenNodes: new WeakSet(),
		removedNodes: [],
		pickerActive: false,
		initialized: false
	};

	const customBlockedSet = new Set(
		(Array.isArray(state.customBlockedHosts) ? state.customBlockedHosts : [])
		.concat(Array.isArray(state.userBlockedDomains) ? state.userBlockedDomains : [])
		.map(h => String(h || '').toLowerCase().trim().replace(/\.$/, ''))
		.filter(Boolean)
	);
	const userBlockedSet = customBlockedSet;

	const userAllowedSet = new Set(
		(Array.isArray(state.userAllowedDomains) ? state.userAllowedDomains : [])
		.map(h => String(h || '').toLowerCase().trim().replace(/\.$/, ''))
		.filter(Boolean)
	);

	const trackerMap = (state.trackerMap && typeof state.trackerMap === 'object') ? state.trackerMap : {};
	const learnedTrackersSet = new Set(
		(Array.isArray(state.learnedTrackers) ? state.learnedTrackers : [])
		.map(h => String(h || '').toLowerCase().trim().replace(/\.$/, ''))
		.filter(Boolean)
	);

	const networkRingBuffer = [];
	const MAX_NET_BUFFER = 80;

	function persistWhitelist() { store.set(K_WL, state.whitelist.slice()); }

	function persistSiteRules() { store.set(K_SR, state.siteRules); }

	function persistCustomBlocked() {
		const arr = Array.from(customBlockedSet);
		store.set(K_BLOCKED, arr);
		store.set(K_USER_BLOCKED_NET, arr);
	}

	function persistUserAllowedDomains() { store.set(K_USER_ALLOWED_NET, Array.from(userAllowedSet)); }

	const K_MUTED_REDIR = 'nv_muted_redir_v1';
	const mutedRedirectSet = new Set(
		(Array.isArray(store.get(K_MUTED_REDIR, [])) ? store.get(K_MUTED_REDIR, []) : [])
		.map(h => String(h || '').toLowerCase().trim().replace(/\.$/, ''))
		.filter(Boolean)
	);
	function persistMutedRedirectHosts() { store.set(K_MUTED_REDIR, Array.from(mutedRedirectSet)); }

	function persistUserBlockedDomains() { persistCustomBlocked(); }
	let trackerMapSaveTimer = null;

	function persistTrackerMap(immediate = false) {
		if (immediate) {
			if (trackerMapSaveTimer) { clearTimeout(trackerMapSaveTimer);
				trackerMapSaveTimer = null; }
			store.set(K_TRACKER_MAP, trackerMap);
			return;
		}
		if (trackerMapSaveTimer) return;
		trackerMapSaveTimer = setTimeout(() => {
			trackerMapSaveTimer = null;
			store.set(K_TRACKER_MAP, trackerMap);
		}, 600);
	}

	function persistLearnedTrackers() { store.set(K_LEARNED_TRACKERS, Array.from(learnedTrackersSet)); }

	function persistSession() { store.set(K_SESS, state.sessionDisabled); }

	function hostMatches(host, pattern) {
		if (!host || !pattern) return false;
		const h = host.toLowerCase().replace(/\.$/, '');
		const p = String(pattern).toLowerCase().replace(/\.$/, '');
		if (!p) return false;
		return h === p || h.endsWith('.' + p);
	}

	function isWhitelisted(h) {
		if (!h) return false;
		for (const w of state.whitelist)
			if (hostMatches(h, w)) return true;
		return false;
	}

	function addWhitelist(h) {
		if (!h) return;
		const l = h.toLowerCase();
		if (state.whitelist.includes(l)) return;
		state.whitelist.push(l);
		persistWhitelist();
	}

	function removeWhitelist(h) {
		const l = String(h || '').toLowerCase();
		state.whitelist = state.whitelist.filter(x => x.toLowerCase() !== l);
		persistWhitelist();
	}

	function isCustomBlockedHost(h) {
		if (!h || !customBlockedSet.size) return false;
		const norm = String(h).toLowerCase().trim().replace(/\.$/, '');
		if (!norm) return false;
		if (customBlockedSet.has(norm)) return true;
		for (const pattern of customBlockedSet) {
			if (hostMatches(norm, pattern)) return true;
		}
		return false;
	}

	function purgeCustomBlockedDom(domain) {
		if (!domain || !D.documentElement) return;
		try {
			const nodes = D.querySelectorAll('script[src], iframe[src], img[src], img[data-src], a[href]');
			for (let i = 0; i < Math.min(nodes.length, 400); i++) {
				const el = nodes[i];
				if (!el || isNviryaNode(el) || isProtectedPlayer(el)) continue;
				const raw = attr(el, 'src') || attr(el, 'data-src') || attr(el, 'href') || '';
				const u = safeUrl(raw);
				if (u && hostMatches(u.hostname, domain)) {
					const tag = String(el.tagName || '').toLowerCase();
					if (tag === 'script' || tag === 'iframe') {
						applyAction(el, 'remove', 'custom-blocked-domain');
					} else {
						applyAction(el, 'hide', 'custom-blocked-domain');
					}
				}
			}
		} catch (e) {}
	}

	function addCustomBlockedHost(h) {
		const norm = String(h || '').toLowerCase().trim().replace(/\.$/, '');
		if (!norm || norm === hostname) return false;
		if (!customBlockedSet.has(norm)) {
			customBlockedSet.add(norm);
			state.customBlockedHosts.push(norm);
			persistCustomBlocked();
		}
		for (let i = 0; i < networkRingBuffer.length; i++) {
			if (hostMatches(networkRingBuffer[i].hostname, norm)) {
				networkRingBuffer[i].blocked = true;
			}
		}
		installCosmeticCSS();
		purgeCustomBlockedDom(norm);
		return true;
	}

	function removeCustomBlockedHost(h) {
		const norm = String(h || '').toLowerCase().trim().replace(/\.$/, '');
		if (!norm) return false;
		customBlockedSet.delete(norm);
		state.customBlockedHosts = state.customBlockedHosts.filter(x => {
			const item = String(x || '').toLowerCase().trim().replace(/\.$/, '');
			if (item === norm || hostMatches(norm, item)) {
				customBlockedSet.delete(item);
				return false;
			}
			return true;
		});
		persistCustomBlocked();
		for (let i = 0; i < networkRingBuffer.length; i++) {
			const entry = networkRingBuffer[i];
			if (hostMatches(entry.hostname, norm)) {
				const u = safeUrl(entry.url);
				entry.blocked = !!(u && isAdUrl(u));
			}
		}
		installCosmeticCSS();
		return true;
	}

	function recordNetworkRequest(u, type, blocked) {
		if (!u || !u.hostname) return;
		if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
		if (u.origin === location.origin) return;
		const reqHost = u.hostname.toLowerCase().replace(/\.$/, '');
		if (!reqHost || reqHost === hostname) return;
		if (typeof checkAndLearnTracker === 'function') {
			checkAndLearnTracker(reqHost, hostname, u.href || '');
		}
		if (networkRingBuffer.length >= MAX_NET_BUFFER) {
			networkRingBuffer.shift();
		}
		networkRingBuffer.push({
			url: u.href,
			hostname: reqHost,
			type: type || 'fetch',
			blocked: !!blocked,
			time: Date.now()
		});
		if (typeof UI !== 'undefined' && UI.refreshNetworkModalIfOpen) {
			UI.refreshNetworkModalIfOpen();
		}
	}

	function scanStaticDomResources() {
		if (!D.documentElement) return;
		try {
			const existingHosts = new Set();
			for (let i = 0; i < networkRingBuffer.length; i++) {
				if (networkRingBuffer[i] && networkRingBuffer[i].hostname) {
					existingHosts.add(networkRingBuffer[i].hostname);
				}
			}
			const nodes = D.querySelectorAll('script[src], iframe[src], img[src], img[data-src]');
			const lim = Math.min(nodes.length, 300);
			for (let i = 0; i < lim; i++) {
				const el = nodes[i];
				if (!el || isNviryaNode(el)) continue;
				const raw = attr(el, 'src') || attr(el, 'data-src') || '';
				if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) continue;
				const u = safeUrl(raw);
				if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) continue;
				if (u.origin === location.origin) continue;
				const reqHost = u.hostname.toLowerCase().replace(/\.$/, '');
				if (!reqHost || reqHost === hostname || existingHosts.has(reqHost)) continue;
				existingHosts.add(reqHost);
				const isBlocked = isAdUrl(u) || el.hasAttribute('data-nvirya-hidden');
				if (networkRingBuffer.length >= MAX_NET_BUFFER) {
					networkRingBuffer.shift();
				}
				networkRingBuffer.push({
					url: u.href,
					hostname: reqHost,
					type: 'dom-element',
					blocked: !!isBlocked,
					time: Date.now()
				});
			}
		} catch (e) {}
	}

	const RE_VALID_DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

	function extractDomainCandidate(rawLine) {
		if (!rawLine || typeof rawLine !== 'string') return '';
		let s = rawLine.trim();
		if (!s || s.startsWith('#') || s.startsWith('!') || s.startsWith('//') || s.startsWith('[')) return '';
		if (s.indexOf('##') !== -1 || s.indexOf('#@#') !== -1 || s.indexOf('#?#') !== -1 || s.indexOf('#$#') !== -1) return '';
		const commentIdx = s.search(/\s+(?:#|!|\/\/)/);
		if (commentIdx !== -1) s = s.slice(0, commentIdx).trim();

		const hostsMatch = s.match(/^(?:0\.0\.0\.0|127\.0\.0\.1|::1)\s+([^\s#]+)/);
		if (hostsMatch) s = hostsMatch[1];

		if (s.startsWith('||')) s = s.slice(2);
		else if (s.startsWith('|')) s = s.slice(1);
		s = s.replace(/^https?:\/\//i, '');
		s = s.replace(/^\*\./, '');
		s = s.split(/[\/?^$:|\s]/)[0].trim().toLowerCase().replace(/^\.+|\.+$/g, '');

		if (!s || s === 'localhost' || s === 'broadcasthost' || s === 'local' || s === hostname) return '';
		if (!RE_VALID_DOMAIN.test(s)) return '';
		return s;
	}

	function parseDomainsFromRawText(rawText) {
		const out = new Set();
		if (!rawText || typeof rawText !== 'string') return out;
		const trimmed = rawText.trim();
		if (!trimmed) return out;

		if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
			try {
				const parsed = JSON.parse(trimmed);
				const collect = (val) => {
					if (!val) return;
					if (typeof val === 'string') {
						const d = extractDomainCandidate(val);
						if (d) out.add(d);
					} else if (Array.isArray(val)) {
						for (let i = 0; i < val.length; i++) collect(val[i]);
					} else if (typeof val === 'object') {
						if (typeof val.domain === 'string') collect(val.domain);
						if (typeof val.hostname === 'string') collect(val.hostname);
						for (const k of Object.keys(val)) {
							const kd = extractDomainCandidate(k);
							if (kd) out.add(kd);
							if (Array.isArray(val[k])) collect(val[k]);
						}
					}
				};
				collect(parsed);
				if (out.size > 0) return out;
			} catch (e) {}
		}

		const lines = trimmed.split(/\r?\n/);
		const maxLines = Math.min(lines.length, 15000);
		for (let i = 0; i < maxLines; i++) {
			const d = extractDomainCandidate(lines[i]);
			if (d) out.add(d);
		}
		return out;
	}

	function syncRulesFromRawUrl(rawUrl, silent) {
		const cleanInput = String(rawUrl || '').trim();
		if (!cleanInput) return;
		let u;
		try {
			u = new URL(cleanInput);
			if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Invalid protocol');
		} catch (e) {
			if (!silent && typeof UI !== 'undefined' && UI.toast) UI.toast(t('ts_ibad'));
			return;
		}

		const fetchUrlObj = new URL(u.href);
		fetchUrlObj.searchParams.set('_t', String(Date.now()));
		const fetchUrl = fetchUrlObj.href;

		const handleResponseText = (text) => {
			try {
				const domains = parseDomainsFromRawText(text);
				let addedCount = 0;
				domains.forEach((d) => {
					if (!customBlockedSet.has(d)) {
						customBlockedSet.add(d);
						state.customBlockedHosts.push(d);
						addedCount++;
					}
				});

				if (addedCount > 0) {
					persistCustomBlocked();
					for (let i = 0; i < networkRingBuffer.length; i++) {
						if (isCustomBlockedHost(networkRingBuffer[i].hostname)) {
							networkRingBuffer[i].blocked = true;
						}
					}
				}

				store.set(K_SYNC_URL, u.href);
				store.set(K_SYNC_TIME, Date.now());

				installCosmeticCSS();
				installSiteRulesCSS();
				try {
					const nodes = D.querySelectorAll('script[src], iframe[src], img[src], img[data-src], a[href]');
					for (let i = 0; i < Math.min(nodes.length, 400); i++) {
						const el = nodes[i];
						if (!el || isNviryaNode(el) || isProtectedPlayer(el)) continue;
						const src = attr(el, 'src') || attr(el, 'data-src') || attr(el, 'href') || '';
						const nu = safeUrl(src);
						if (nu && isCustomBlockedHost(nu.hostname)) {
							const tag = String(el.tagName || '').toLowerCase();
							if (tag === 'script' || tag === 'iframe') applyAction(el, 'remove', 'synced-blocked-domain');
							else applyAction(el, 'hide', 'synced-blocked-domain');
						}
					}
				} catch (err) {}

				if (typeof UI !== 'undefined') {
					if (UI.refreshNetworkModalIfOpen) UI.refreshNetworkModalIfOpen();
					if (!silent && UI.toast) UI.toast(t('toastSyncSuccess', { count: addedCount }));
				}
				log('INFO', 'sync', 'Synced remote rules from ' + u.href + ', new domains:', addedCount);
			} catch (err) {
				log('ERROR', 'sync', err && err.message);
				if (!silent && typeof UI !== 'undefined' && UI.toast) UI.toast(t('ts_ibad'));
			}
		};

		const handleError = (err) => {
			log('WARN', 'sync', 'Failed to sync remote rules', err && err.message);
			if (!silent && typeof UI !== 'undefined' && UI.toast) {
				UI.toast(t('ts_rperr', { msg: (err && err.message) || 'Network error' }));
			}
		};

		if (typeof GM_xmlhttpRequest === 'function') {
			try {
				GM_xmlhttpRequest({
					method: 'GET',
					url: fetchUrl,
					headers: { 'Cache-Control': 'no-cache' },
					nocache: true,
					timeout: 10000,
					onload: (res) => {
						if (res.status >= 200 && res.status < 300 && typeof res.responseText === 'string') {
							handleResponseText(res.responseText);
						} else {
							handleError(new Error('HTTP ' + res.status));
						}
					},
					onerror: () => handleError(new Error('CORS / Network error')),
					ontimeout: () => handleError(new Error('Timeout'))
				});
				return;
			} catch (e) {}
		}

		try {
			fetch(fetchUrl, { cache: 'no-store' })
				.then(res => {
					if (!res.ok) throw new Error('HTTP ' + res.status);
					return res.text();
				})
				.then(handleResponseText)
				.catch(handleError);
		} catch (e) {
			handleError(e);
		}
	}

	function isDisabledHere() {
		if (!config.enabled) return true;
		if (state.sessionDisabled[hostname]) return true;
		if (isWhitelisted(hostname)) return true;
		return false;
	}

	const RE_AD_HOST =
		/(?:^|\.)(?:doubleclick|googlesyndication|googleadservices|adservice\.google|adsystem\.amazon|adnxs|appnexus|adsrvr|rubiconproject|pubmatic|openx|criteo|casalemedia|smartadserver|yieldmo|yieldone|360yield|adhese|sharethrough|teads|bidswitch|onetag|zedo|mgid|taboola|outbrain|revcontent|adcash|clickadu|clickadilla|clb-spot|adspyglass|asg-cdn|twinred|realsrv|exosrv|trafficjunky|tjstatic|trafficfactory|adxpansion|plugrush|clickstar|popundertotal|popunderjs|acscdn|onclkds|oclasrv|pushame|pushwhy|notix|izooto|richpush|popads|popcash|propellerads|propeller|propu|adsterra|ad-maven|admaven|exoclick|juicyads|jads|onclickmax|hppymel|wingsmob|macly|viirhpfa|werefilledwit|adnium|zorvec|hilltopads|clickaine|admicro|adflex|adpia|adtrue|adpushup|ecomobi|innity|komoona|popin|zucks|geniee|vclick|vietad|yeah1ads|adnow|monetag|galaksion|richads|rollerads|evadav|pushub|coinhive|crypto-loot|adsco\.re|directrev|yllix|bidvertiser|trafficstars|ero-advertising|adxprt|creativecdn|exdynsrv|adkeeper|yektanet|popmyads|adreactor|go2cloud|bkcdn|magsrv|tsyndicate|brazzersnetwork|indexexchange|triplelift|spotx|spotxchange|tremor|telaria|conversant|eqads|gumgum|sovrn|lijit|districtm|fyber|smaato|mopub|inmobi|vungle|applovin|chartboost|unityads|adcolony|vidible|springserve|freewheel|stickyads|adrecover|33across|emxdgt|flashtalking|groundtruth|krux|bluekai|lotame|eyeota|exelator|liveramp|thetradedesk|quantcast|quantserve|scorecardresearch|imrworldwide|moatads|doubleverify|adsafeprotected|serving-sys|atdmt|media\.net|ads\.twitter|ads-twitter|an\.facebook|ads\.tiktok|adx|adsota|masoffer|accesstrade|googletagmanager\.com|highrevenueformat|topcreativeformat|highperformanceformat|wayfarerorthodox|cloudiniry|p7jeusk9n|effectivegatecpm|profitablegatecpm|highcpmgate|topcpmgate|revenuecpmgate|cpmrevenuegate|al5sm|co5n|optimalcpm|formatcpm|creativecpm|richcpm|484r|bvtpk|genaalkyls|bebangcaromel|casherscamize|bocciesbinderstraced|feebhumour|flintsaruke|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|getadmiral|succeedscene|eventexistence|merequartz|nebulousgarden|functionalcrown|nucleindinkly|kirpankinky|rushloiters|urosomeentrec|pucksdopes|ay267|bblaa|405kk|luugy|a-ads|balauplease|dolohen|midgerelish|alwingulla|tharbadir|glizauvo|vemtoutcheeg|whecloud|yomeno|profitableratecpmnetwork|profitablecpmratenetwork|adsterratech|runative-syndicate|supersedeaccolade|popcashjs\.b-cdn\.net|evadavdsp|popcent|popclck|cpmstar|cpmterra|onclicktop|taboola-display|code\.poptm\.com|pop\.verplusonline\.com|caprofitx|bulletprofit|adprofits|adclickxpress|trafficoza|clickcanoe|adsbuyclick|bidforclicks|clickmeniaads|ctrtraffic|adsession|supertracker200|eagamerz|prtrackings|fuse-cloud|direct-push|outpush|pushpad|rexpush|controlpush|cdn\.pn\.vg|pushkite|sdk\.chirpyweb\.com|cdn\.pushloop\.io|app\.notirabbit\.com|app\.pushaja\.com|my-pu\.sh|puuush\.me|smbtnupsh|pushfilefind\.click|adtima|adtimaserver|adtima-static\.zadn\.vn|adtima-static\.zascdn\.me|yomedia\.vn|yodimedia|gammaplatform|blueseeddigital|bidgear-syndication|ad\.vidverto\.io|adcenter\.cx|adflycode|api\.adfly\.vn|advertnative|trvdp|contineljs|creative\.mnaspm\.com|cdn\.adop\.asia|adxcontent|cdnstoremedia|realclick\.vn|adconnect\.vn|v9banners|akadigital\.vn|lavamedia\.vn|iads\.staticscdn\.net|tpmedia\.online)(?:\.|$)/i;

	const RE_SUSPECT_TLD = /\.(?:qpon|cfd|sbs|cyou|icu|buzz|monster|hair|skin|quest)$/i;

	const RE_BANNER_NETWORKS = /(?:exoclick|exosrv|juicyads|jads\.co|trafficjunky|tjstatic|trafficstars|adsterra|eroadvertising|tsyndicate|realsrv|magsrv|histats|mgid|taboola|outbrain|revcontent|adskeeper|propellerads|propu\.sh|admaven|adcash|popads|popcash|clickadilla|clb-spot|clickadu|adspyglass|asg-cdn|twinred|hilltopads|galaksion|clickaine|richads|rollerads|evadav|topcreativeformat|highperformanceformat|highrevenueformat|a-ads\.com|bnhtml|profitableratecpmnetwork|profitablecpmratenetwork|adsterratech|runative-syndicate|adtima|yomedia\.vn|yodimedia|gammaplatform|blueseeddigital|bidgear-syndication|ad\.vidverto\.io|adcenter\.cx|listnhacai88|333xbet|chotlo3s|sexviet88)/i;

	const RE_NON_STREAM_EXT_OR_AD_QUERY = /\.(?:m?js|php|html?|cgi)(?:$|[?#])|[?&](?:zoneid|zone_id|clickid|click_id|subid|sub_id|offer_id|popunder|aff_id|spot_id|idzone|rb|request_ab)=/i;
	const RE_MEDIA_STREAM_URL = /\.(?:m3u8|mpd|m4s|m4a|m4v|mp4|webm|mkv|ogg|ogv|opus|aac|flac|mp3|vtt|srt|ass|ssa)(?:$|[?#])|\.(?:ts)(?:$|\?(?!.*\b(?:zoneid|zone_id|clickid|subid|popunder|idzone|spot_id|rb=)\b))|\/(?:enc\.key)(?:$|[?#])|\/(?:hls|dash|manifest|playlist|chunk|chunks|segment|segments|seg-\d|frag-\d|videoplayback|transcode|media\/hls)(?:\/|\?|$|\.)/i;

	function isMediaStreamUrl(uOrStr) {
		if (!uOrStr) return false;
		const s = typeof uOrStr === 'string' ? uOrStr : String(uOrStr.href || '');
		if (!s || RE_NON_STREAM_EXT_OR_AD_QUERY.test(s)) return false;
		try {
			const h = typeof uOrStr === 'object' && uOrStr.hostname ? String(uOrStr.hostname) : ((safeUrl(s) && safeUrl(s).hostname) || '');
			if (h && RE_SUSPECT_TLD.test(h)) return false;
		} catch (e) {}
		return RE_MEDIA_STREAM_URL.test(s);
	}

	function isExplicitAdUrl(u) {
		if (!u) return false;
		const h = String(u.hostname || '').toLowerCase().replace(/\.$/, '');
		const href = String(u.href || '');
		return Boolean(RE_GAMBLING_HOST.test(h) || RE_AD_HOST.test(h) || RE_AD_STACK.test(href) || RE_BANNER_NETWORKS.test(href));
	}

	const SAFE_THIRD_PARTY_CDNS = new Set([
		'google.com', 'googleapis.com', 'gstatic.com', 'cloudflare.com', 'cdnjs.cloudflare.com',
		'jsdelivr.net', 'unpkg.com', 'bootstrapcdn.com', 'jquery.com',
		'fontawesome.com', 'ytimg.com', 'googlevideo.com', 'youtube.com', 'youtu.be', 'youtube-nocookie.com',
		'vimeo.com', 'vimeocdn.com', 'jwpcdn.com', 'jwpsrv.com', 'jwplatform.com', 'akamaized.net', 'fastly.net',
		'cloudfront.net', 'b-cdn.net', 'bunnycdn.com', 'cloudflarestream.com', 'mux.com', 'bitmovin.com',
		'theoplayer.com', 'dailymotion.com', 'dmcdn.net', 'twitch.tv', 'ttvnw.net', 'jtvnw.net',
		'ok.ru', 'vk.com', 'vkuservideo.net', 'vidyard.com', 'wistia.com', 'brightcove.net',
		'llnwd.net', 'edgecastcdn.net', 'streamable.com', 'rumble.com', 'odysee.com',
		'github.com', 'github.io', 'githubusercontent.com', 'gitlab.com',
		'recaptcha.net', 'hcaptcha.com', 'challenges.cloudflare.com', 'turnstile.com',
		'arkoselabs.com', 'funcaptcha.com', 'geetest.com', 'ddos-guard.net',
		'stripe.com', 'paypal.com', 'pay.google.com', 'apple.com', 'microsoft.com', 'bing.com', 'live.com',
		'disqus.com', 'disquscdn.com', 'gravatar.com', 'wp.com', 'shopify.com', 'shopifycdn.com',
		'sentry.io', 'auth0.com', 'clerk.com', 'supabase.co', 'firebaseio.com', 'firebaseapp.com',
		'googleusercontent.com', 'ggpht.com',
		'ampproject.org', 'cdn.ampproject.org', 'wikipedia.org', 'wikimedia.org', 'wiktionary.org',
		'flipkart.com', 'fkcdn.com', 'media-amazon.com', 'ssl-images-amazon.com', 'npmcdn.com', 'esm.sh', 'skypack.dev'
	]);

	const RE_AMP_WORKER_RUNTIME = /(?:^|\/)(?:ww|v0|amp-[a-z0-9_.-]+)\.(?:m?js)(?:$|[?#])/i;

	function isEssentialWorkerRuntime(urlOrStr) {
		if (!urlOrStr) return false;
		const s = typeof urlOrStr === 'string' ? urlOrStr : (urlOrStr.href || urlOrStr.pathname || '');
		return RE_AMP_WORKER_RUNTIME.test(s);
	}

	function isSafeThirdPartyCdn(host) {
		if (!host) return false;
		const h = String(host).toLowerCase().replace(/\.$/, '');
		if (/^(?:adservice|pagead2?|googleadservices|googlesyndication)\./i.test(h)) return false;
		if (typeof isGoogleCoreHost === 'function' && isGoogleCoreHost(h)) return true;
		if (typeof isTrustedPopupHost === 'function' && isTrustedPopupHost(h)) return true;
		if (SAFE_THIRD_PARTY_CDNS.has(h)) return true;
		for (const cdn of SAFE_THIRD_PARTY_CDNS) {
			if (h === cdn || h.endsWith('.' + cdn)) return true;
		}
		return false;
	}

	function sanitizeLearnedTrackersStorage() {
		let changed = false;
		if (learnedTrackersSet.size > 0) {
			for (const item of Array.from(learnedTrackersSet)) {
				const root = typeof rootDomain === 'function' ? rootDomain(item) : '';
				if (isSafeThirdPartyCdn(item) || (root && isSafeThirdPartyCdn(root)) || RE_SECURITY_CHALLENGE_HOST.test(item)) {
					learnedTrackersSet.delete(item);
					delete trackerMap[item];
					changed = true;
				}
			}
		}
		if (changed) {
			persistLearnedTrackers();
			persistTrackerMap(true);
		}
	}

	function isLearnedTrackerHost(h) {
		if (!h || !learnedTrackersSet.size) return false;
		const norm = String(h).toLowerCase().trim().replace(/\.$/, '');
		if (isSafeThirdPartyCdn(norm)) return false;
		if (learnedTrackersSet.has(norm)) return true;
		const root = typeof rootDomain === 'function' ? rootDomain(norm) : '';
		if (root && isSafeThirdPartyCdn(root)) return false;
		return !!root && learnedTrackersSet.has(root);
	}

	function checkAndLearnTracker(targetHost, pageHost, fullHref = '') {
		if (!config.smartTrackerProtection) return;
		if (!targetHost || !pageHost) return;
		if (fullHref && (RE_SECURITY_CHALLENGE.test(fullHref) || isEssentialWorkerRuntime(fullHref) || isMediaStreamUrl(fullHref))) return;
		const tHost = String(targetHost).toLowerCase().replace(/\.$/, '');
		if (RE_SECURITY_CHALLENGE_HOST.test(tHost)) return;
		const pRoot = typeof rootDomain === 'function' ? rootDomain(pageHost) : '';
		const tRoot = typeof rootDomain === 'function' ? rootDomain(tHost) : '';
		if (!pRoot || !tRoot || pRoot === tRoot) return;
		if (isSafeThirdPartyCdn(tHost) || isSafeThirdPartyCdn(tRoot)) return;
		if (userAllowedSet.has(tHost) || userAllowedSet.has(tRoot)) return;
		if (learnedTrackersSet.has(tHost) || learnedTrackersSet.has(tRoot)) return;

		let sites = trackerMap[tHost];
		if (!Array.isArray(sites)) {
			const keys = Object.keys(trackerMap);
			if (keys.length >= 300) {
				delete trackerMap[keys[0]];
			}
			sites = [];
			trackerMap[tHost] = sites;
		}
		if (!sites.includes(pRoot)) {
			sites.push(pRoot);
			if (sites.length >= 3) {
				learnedTrackersSet.add(tHost);
				persistLearnedTrackers();
				log('BLOCK', 'tracker', 'Learned 3-strike cross-site tracker:', tHost);
			}
			persistTrackerMap();
		}
	}

	const RE_INLINE_AD_SCRIPT = /apu\.php\?zoneid|484r\.com|bvtpk\.com|rushloiters|kirpankinky|pucksdopes|bebangcaromel|casherscamize|bocciesbinderstraced|feebhumour|flintsaruke|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|getadmiral|succeedscene|eventexistence|merequartz|nebulousgarden|functionalcrown|nucleindinkly|genaalkyls|urosomeentrec|_vrx|atOptions|popunder|(?:[?&]zoneid=\d{5,}|['"]zoneid['"]\s*:\s*['"]?\d{5,})|dataset\.zone\s*=|createElement\(['"]script['"]\)[\s\S]{0,240}?https?:\/\/[a-z0-9.-]+\.(?:cfd|qpon|sbs|cyou|icu|rest|buzz|monster|cam|hair|skin|quest)(?:[\/:'"?#]|$)/i;

	const RE_AD_STACK = /(?:^|[/.])(?:doubleclick|googlesyndication|adnxs|popads|popcash|propellerads|propeller|propu|adsterra|ad-maven|admaven|adcash|exoclick|exosrv|realsrv|magsrv|juicyads|jads|onclickmax|wingsmob|hilltopads|monetag|galaksion|richads|rollerads|evadav|clickadilla|clb-spot|clickadu|adspyglass|asg-cdn|twinred|trafficjunky|tjstatic|trafficstars|tsyndicate|clickaine|highrevenueformat|topcreativeformat|highperformanceformat|wayfarerorthodox|cloudiniry|p7jeusk9n|effectivegatecpm|profitablegatecpm|highcpmgate|topcpmgate|revenuecpmgate|cpmrevenuegate|al5sm|co5n|484r|bvtpk|genaalkyls|bebangcaromel|casherscamize|bocciesbinderstraced|feebhumour|flintsaruke|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|getadmiral|succeedscene|eventexistence|merequartz|nebulousgarden|functionalcrown|nucleindinkly|kirpankinky|rushloiters|urosomeentrec|pucksdopes|ay267|bblaa|405kk|luugy|a-ads|balauplease|dolohen|midgerelish|alwingulla|tharbadir|glizauvo|vemtoutcheeg|whecloud|yomeno)\./i;

	const RE_GAMBLING_HOST =
		/(?:^|\.)(?:yo88|hitclub|gemwin|zowin|rikvip|sunwin|debet|3bet|five88|sin88|ball88|sv88|bom88|win79|k8cc|j88|fun88|w88|m88|188bet|fb88|ee88|hi88|go88|nohu|bet88|v9bet|kubet|ku11|ku9|jun88|8xbet|new88|789bet|789club|b52|iwin|man88|hbet|f8bet|bk8|vwin|11bet|12bet|138bet|letou|vn88|dafabet|sbobet|cmd368|bong88|123b|mibet|one88|oxbet|red88|sm66|mmwin|78win|win55|fabet|lucky88|vx88|tt88|qq88|kimsa|loto188|shbet|mb66|gk88|okvip|rr88|79king|bj88|king88|69vn|betvisa|thabet|ta88|zbet|mu9|sodo66|qh88|onbet|vz99|k8vina|i9bet|viva88|ok9|go99|hb88|vip52|rik789|dabet|may88|sky88|uk88|bong99|88online|kubet77|kubet88|hi88vip|f8bet0|shbet0|789bet0|jun880|new880|listnhacai88|333xbet|chotlo3s|sexviet88)(?:\.|$)/i;

	const RE_AD_PATH =
		/(?:^|\/)(?:adserver|adservice|advert(?:s|ising|isement)?|adunit|adframe|popunder|popads|smartpop|banner[-_]?ads?|ad[-_]?(?:slot|unit|frame|box|banner|container|zone|loader|delivery|wrapper|rotate|gate|jump|direct|click|pop\.php)|vast(?:\.php)?|vpaid|prebid|revive|openx|adclient|adtag|nativeads?|interstitial[-_]?ad|sponsored[-_]?post|adclick|aff[-_]?click|clickserv(?:er)?|zcredirect|zp-redirect|zcvisitor|(?:apu|afu|cu|player_embed_cu|iprp|fb_hilltopads|pop_packcpm|bouncy)\.php|(?:btag|dynamic-pop-comb)\.min\.js|phantomPopunder\.js|dd\.interstitial\.ts\.js|a\/pop\/js|js\/popunderjs\/init\.js|l\/DMP_picture_captcha|captha\/cap|cgi-bin\/(?:dl|pop|jump|gate|out|tracker).*\.cgi)(?:\/|\.|\?|$)|\/[0-9a-f]{32}\/invoke\.js(?:$|[?#])|\/(?:[a-z0-9]{2}\/){2,3}[a-f0-9]{32}\.js(?:$|[?#])|\/(?:\d{1,3}\/)?tag\.min\.js(?:$|[?#])|\/(?:mtn|gd)\/\d{4,}(?:\/|\?md=eyJ)|\/pfe\/current\/tag\.min\.js|\/[g-z][0-9a-z_-]{11,12}\/[0-9a-f]{10}(?:\.js)?(?:$|\?)/i;

	const RE_AD_QUERY =
		/(?:[?&](?:subPublisher=popunder:|js_build=iclick-|dovr=true(?:&|$)|popundersPerIP=))|(?:[?&](?:request_ab\w*|rb)=[^&]*&zoneid=|[?&]zoneid=[^&]*&(?:request_ab\w*|rb|ab=1|timeout)=)|(?:[?&]uclick=[^&]*&uclickhash=)|(?:[?&]placement=[^&]*&redirect(?:=|&|$)|[?&]redirect(?:=|&|$)[^&]*&placement=)|(?:[?&]ab=[^&]*&rl=1(?:&|$))|(?:[?&]inPopUp=1(?:&|$))|(?:[?&](?:zoneid|zone_id|spot_id|idzone)=\d{4,}(?:&|$))/i;

	const RE_AD_TOKEN =
		/(?:^|[^a-z0-9])(?:ads?|advert|advertis(?:e|ing|ement)|sponsor(?:ed)?[-_](?:ad|box|slot|block|content|unit)|banner[-_]?ads?|ad[-_]?banner|popunder|popup[-_]ad|sticky[-_]ad|interstitial[-_]ad|ad[-_](?:box|slot|unit|zone|block|wrap|holder|container|banner|area|space|placeholder|overlay|loader|placement|wrapper)|adsbygoogle|taboola[-_]|outbrain[-_]|mgid[-_]|carbonads|dfp[-_]?ad)(?=[^a-z0-9]|$)/i;

	const RE_SIZING =
		/\b(?:728x90|300x250|320x50|468x60|160x600|300x600|970x250|970x90|336x280|320x100|250x250|120x600|240x400|180x150|125x125|980x120|980x90|960x90|950x90|1200x628|1080x1920|300x1050|320x480|480x320|768x1024|1024x768|580x400|300x50|728x250|768x90)\b/i;

	const RE_TRACKER =
		/(?:^|\.)(?:google-analytics|googletagservices|hotjar|mixpanel|segment\.io|amplitude|fullstory|mouseflow|clarity\.ms|heap-analytics|pendo|smartlook|logrocket|statcounter|histats|chartbeat|parsely|luckyorange|glassbox|adjust\.com|appsflyer|branch\.io|app\.link|mc\.yandex|contentsquare|optimizely|kissmetrics)(?:\.|$)/i;

	const RE_ANTIADB =
		/(?:^|[^a-z])(?:adblock|adblocker|adblock[-_]?(?:detect|warning|modal|notice|killer|check|popup|screen|wall|overlay|msg|disable|guard)|blockadblock|fuckadblock|antiadblock|ad[-_]?shield|fairblock|babasbml|detect[-_]?adblock|ads[-_]?blocker|please[-_]?disable[-_]?adblock|turn[-_]?off[-_]?adblock)(?:[^a-z]|$)/i;

	const RE_TRACKING_QUERY =
		/(?:[?&](?:utm_(?:source|medium|campaign|term|content)|click_?id|clk_?id|aff(?:iliate)?(?:_id|_sub)?|camp(?:aign)?_?id|ref_?id|track(?:ing)?_?id|ad_?id|banner_?id|zone_?id|gclid|fbclid|dclid|msclkid|mc_cid|mc_eid|spm|ref_src|gbraid|wbraid|si|trk|trac_?id|sub_?id|s2s_?id)=)/i;

	const RE_TRACKING_PARAM_KEY =
		/^(?:utm_[a-z0-9_]+|click_?id|clk_?id|aff(?:iliate)?(?:_id|_sub)?|camp(?:aign)?_?id|ref_?id|track(?:ing)?_?id|ad_?id|banner_?id|zone_?id|gclid|fbclid|dclid|msclkid|mc_cid|mc_eid|spm|ref_src|ref_url|gbraid|wbraid|si|trk|trac_?id|sub_?id|s2s_?id|twclid|igshid|yclid|vero_id|oly_anon_id|oly_enc_id|_hsenc|_hsmi|mkt_tok|s_cid|ef_id|cmpid)$/i;

	function stripTrackingParams(uOrStr) {
		if (!uOrStr || isFullSecurityChallengePage()) return uOrStr;
		let u = null;
		let isStringInput = false;
		if (typeof uOrStr === 'string') {
			isStringInput = true;
			u = safeUrl(uOrStr);
		} else if (uOrStr instanceof URL || (uOrStr && typeof uOrStr.searchParams === 'object')) {
			u = uOrStr;
		}
		if (!u || !u.searchParams) return uOrStr;

		if (u.hostname && (isYouTubeDomain(u.hostname) || RE_YOUTUBE_HOST.test(u.hostname))) {
			return uOrStr;
		}

		let modified = false;
		const toRemove = [];
		try {
			u.searchParams.forEach((val, key) => {
				if (RE_TRACKING_PARAM_KEY.test(key)) {
					toRemove.push(key);
				}
			});
			if (toRemove.length > 0) {
				for (let i = 0; i < toRemove.length; i++) {
					u.searchParams.delete(toRemove[i]);
				}
				modified = true;
			}
		} catch (e) {}

		if (isStringInput) {
			return modified ? u.href : uOrStr;
		}
		return u;
	}

	const TRUSTED_POPUP_HOSTS = [
		'accounts.google.com', 'login.microsoftonline.com', 'login.live.com',
		'appleid.apple.com', 'id.apple.com', 'facebook.com', 'twitter.com',
		'x.com', 'linkedin.com', 'github.com', 'gitlab.com', 'discord.com',
		'slack.com', 'id.atlassian.com', 'okta.com', 'auth0.com', 'onelogin.com',
		'duosecurity.com', 'id.zalo.me', 'oauth.telegram.org',
		'paypal.com', 'stripe.com', 'checkout.stripe.com', 'amazon.com', 'pay.google.com',
		'shopify.com', 'checkout.razorpay.com', 'vnpay.vn', 'momo.vn', 'zalopay.vn', 'onepay.vn', 'payos.vn', 't.me',
		'accounts.firefox.com', 'auth.mozilla.org', 'login.yahoo.com', 'id.vk.com',
		'bitbucket.org', 'npmjs.com', 'docs.google.com', 'drive.google.com',
		'checkout.paddle.com', 'checkout.lemonsqueezy.com', 'ko-fi.com',
		'buymeacoffee.com', 'patreon.com', 'wise.com', 'revolut.com',
		'm.stripe.com', 'billing.stripe.com', 'support.google.com', 'youtube.com',
		'youtu.be', 'reddit.com', 'stackoverflow.com', 'notion.so', 'figma.com'
	];

	function isTrustedPopupHost(host) {
		if (!host) return false;
		const h = host.toLowerCase().replace(/\.$/, '');
		for (const t of TRUSTED_POPUP_HOSTS)
			if (hostMatches(h, t)) return true;
		return false;
	}

	const LOG_LEVELS = { DEBUG: 0, INFO: 1, BLOCK: 2, WARN: 3, ERROR: 4 };
	const logRing = [];

	function log(level, type, msg, extra) {
		const entry = { t: Date.now(), level, type, msg, extra, host: hostname };
		logRing.push(entry);
		if (logRing.length > 200) logRing.shift();
		if (config.debug || level >= LOG_LEVELS.WARN) {
			try {
				const tag = '[Nvirya ' + level + ']';
				if (level === 'ERROR') console.error(tag, type, msg, extra || '');
				else if (level === 'WARN') console.warn(tag, type, msg, extra || '');
				else console.log(tag, type, msg, extra || '');
			} catch (e) {}
		}
	}

	let statsSaveTimeout = null;

	const getTodayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

	function recordWeeklyStat(delta = 1) {
		try {
			const data = store.get(K_WEEKLY, {}) || {};
			const today = getTodayKey();
			data[today] = (data[today] || 0) + delta;

			const keys = Object.keys(data).sort();
			if (keys.length > 14) {
				delete data[keys[0]];
			}
			store.set(K_WEEKLY, data);
		} catch (e) {}
	}

	const stats = {
		session: { ads: 0, popups: 0, redirects: 0, hidden: 0, removed: 0, requests: 0 },
		lifetime: { ads: 0, popups: 0, redirects: 0, hidden: 0, removed: 0, requests: 0 },
		antiAdblock: {
			session: { detections: 0, recoveries: 0, failed: 0, repeated: 0, falsePositives: 0 },
			lifetime: { detections: 0, recoveries: 0, failed: 0, repeated: 0, falsePositives: 0 }
		},



		_loaded: false,
		load() {
			if (this._loaded) return;
			this._loaded = true;
			const s = store.get(K_ST, null) || {};
			this.lifetime.ads = (s.ads | 0) + this.session.ads;
			this.lifetime.popups = (s.popups | 0) + this.session.popups;
			this.lifetime.redirects = (s.redirects | 0) + this.session.redirects;
			this.lifetime.hidden = (s.hidden | 0) + this.session.hidden;
			this.lifetime.removed = (s.removed | 0) + this.session.removed;
			this.lifetime.requests = (s.requests | 0) + this.session.requests;
			const aab = (s.antiAdblock && typeof s.antiAdblock === 'object') ? s.antiAdblock : {};
			this.antiAdblock.lifetime.detections = (aab.detections | 0) + this.antiAdblock.session.detections;
			this.antiAdblock.lifetime.recoveries = (aab.recoveries | 0) + this.antiAdblock.session.recoveries;
			this.antiAdblock.lifetime.failed = (aab.failed | 0) + this.antiAdblock.session.failed;
			this.antiAdblock.lifetime.repeated = (aab.repeated | 0) + this.antiAdblock.session.repeated;
			this.antiAdblock.lifetime.falsePositives = (aab.falsePositives | 0) + this.antiAdblock.session.falsePositives;
		},

		saveImmediate() {
			if (!this._loaded) this.load();
			if (statsSaveTimeout) {
				clearTimeout(statsSaveTimeout);
				statsSaveTimeout = null;
			}
			store.set(K_ST, {
				ads: this.lifetime.ads,
				popups: this.lifetime.popups,
				redirects: this.lifetime.redirects,
				hidden: this.lifetime.hidden,
				removed: this.lifetime.removed,
				requests: this.lifetime.requests,
				antiAdblock: {
					detections: this.antiAdblock.lifetime.detections,
					recoveries: this.antiAdblock.lifetime.recoveries,
					failed: this.antiAdblock.lifetime.failed,
					repeated: this.antiAdblock.lifetime.repeated,
					falsePositives: this.antiAdblock.lifetime.falsePositives
				}
			});
		},

		scheduleSave() {
			if (statsSaveTimeout) return;
			statsSaveTimeout = setTimeout(() => {
				statsSaveTimeout = null;
				this.saveImmediate();
			}, 100);
		},

		inc(key, delta = 1) {
			if (this.session[key] !== undefined) this.session[key] += delta;
			if (this.lifetime[key] !== undefined) this.lifetime[key] += delta;
			if (key === 'ads' || key === 'hidden') recordWeeklyStat(delta);
			this.scheduleSave();
			if (typeof UI !== 'undefined' && UI.isMenuOpen && UI.isMenuOpen()) {
				UI.renderStats();
			}
		},

		incAntiAdblock(key, delta = 1) {
			if (this.antiAdblock.session[key] !== undefined) this.antiAdblock.session[key] += delta;
			if (this.antiAdblock.lifetime[key] !== undefined) this.antiAdblock.lifetime[key] += delta;
			this.scheduleSave();
		},

		save() { this.saveImmediate(); },

		reset() {
			this.session = { ads: 0, popups: 0, redirects: 0, hidden: 0, removed: 0, requests: 0 };
			this.lifetime = { ads: 0, popups: 0, redirects: 0, hidden: 0, removed: 0, requests: 0 };
			this.antiAdblock.session = { detections: 0, recoveries: 0, failed: 0, repeated: 0, falsePositives: 0 };
			this.antiAdblock.lifetime = { detections: 0, recoveries: 0, failed: 0, repeated: 0, falsePositives: 0 };
			this.saveImmediate();
		}
	};
	const origVisStateDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState') ||
		Object.getOwnPropertyDescriptor(D, 'visibilityState');
	const origHiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden') ||
		Object.getOwnPropertyDescriptor(D, 'hidden');

	function getRealVisibilityState() {
		try {
			if (origVisStateDesc && typeof origVisStateDesc.get === 'function') {
				return origVisStateDesc.get.call(D);
			}
		} catch (e) {}
		return D.visibilityState;
	}

	try {
		const syncFlush = () => {
			stats.saveImmediate();
			if (trackerMapSaveTimer) persistTrackerMap(true);
		};
		W.addEventListener('pagehide', syncFlush, { capture: true });
		W.addEventListener('beforeunload', syncFlush);
		D.addEventListener('visibilitychange', () => {
			if (getRealVisibilityState() === 'hidden') syncFlush();
		}, true);
	} catch (e) {}

	function safeUrl(input) {
		if (!input) return null;
		try {
			if (input instanceof URL) return input;
			if (typeof input !== 'string') return null;
			const s = input.trim();
			if (!s) return null;
			return new URL(s, location.href);
		} catch (e) { return null; }
	}

	const MULTI_LABEL_PUBLIC_SUFFIXES = new Set([
		'ac.uk', 'co.uk', 'gov.uk', 'ltd.uk', 'me.uk', 'net.uk', 'org.uk', 'plc.uk',
		'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au', 'id.au',
		'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
		'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
		'co.kr', 'or.kr', 'ne.kr', 'go.kr', 'ac.kr',
		'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br',
		'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn',
		'com.sg', 'net.sg', 'org.sg', 'gov.sg', 'edu.sg',
		'com.my', 'net.my', 'org.my', 'gov.my', 'edu.my',
		'com.ph', 'net.ph', 'org.ph', 'gov.ph', 'edu.ph',
		'com.vn', 'net.vn', 'org.vn', 'gov.vn', 'edu.vn', 'ac.vn',
		'co.in', 'firm.in', 'net.in', 'org.in', 'gen.in', 'ind.in',
		'com.tr', 'net.tr', 'org.tr', 'gov.tr', 'edu.tr',
		'com.tw', 'net.tw', 'org.tw', 'gov.tw', 'edu.tw',
		'co.id', 'web.id', 'or.id', 'ac.id', 'go.id',
		'co.th', 'in.th', 'or.th', 'ac.th', 'go.th',
		'com.hk', 'net.hk', 'org.hk', 'gov.hk', 'edu.hk',
		'com.pk', 'net.pk', 'org.pk', 'gov.pk', 'edu.pk',
		'com.bd', 'net.bd', 'org.bd', 'gov.bd', 'edu.bd'
	]);

	function rootDomain(host) {
		const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
		if (!h || h === 'localhost' || h.indexOf(':') !== -1 || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) return h;
		const parts = h.split('.').filter(Boolean);
		if (parts.length <= 2) return h;
		const suffix2 = parts.slice(-2).join('.');
		return MULTI_LABEL_PUBLIC_SUFFIXES.has(suffix2) ? parts.slice(-3).join('.') : suffix2;
	}

	function sameRootDomain(a, b) {
		const ra = rootDomain(a),
			rb = rootDomain(b);
		return !!ra && !!rb && ra === rb;
	}

	function isAllowedPopupDestination(url) {
		if (!url) return false;
		const targetHost = String(url.hostname || '').toLowerCase().replace(/\.$/, '');
		if (targetHost && (state.tempAllowPopupHosts.has(targetHost) || userAllowedSet.has(targetHost))) return true;
		if (isAdUrl(url)) return false;
		if (url.protocol === 'blob:' && url.origin === location.origin) return true;
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
		return isTrustedPopupHost(url.hostname) || sameRootDomain(url.hostname, hostname);
	}

	function isYouTubeDomain(h = hostname) {
		return RE_YOUTUBE_HOST.test(String(h || '').toLowerCase().replace(/\.$/, ''));
	}

	function isYouTubeWhitelistedRequest(uOrStr) {
		if (!uOrStr) return false;
		const s = typeof uOrStr === 'string' ? uOrStr : String(uOrStr.href || '');
		if (RE_YOUTUBE_AD_ENDPOINT.test(s) || RE_SECURITY_CHALLENGE.test(s)) {
			return RE_SECURITY_CHALLENGE.test(s);
		}
		if (typeof uOrStr === 'object' && uOrStr.hostname) {
			const h = String(uOrStr.hostname).toLowerCase();
			if (/(?:^|\.)(?:googlevideo\.com|ytimg\.com|yt3\.ggpht\.com|youtube-nocookie\.com)$/i.test(h)) {
				return true;
			}
		}
		return RE_YOUTUBE_CDN_WHITELIST.test(s);
	}

	function isGoogleCoreHost(host) {
		if (!host) return false;
		const h = String(host).toLowerCase().replace(/\.$/, '');
		if (/^adservice\./i.test(h)) return false;
		return RE_GOOGLE_CORE_HOST.test(h);
	}
	sanitizeLearnedTrackersStorage();

	function isSuspiciousAdDomain(host) {
		if (!host) return false;
		const h = String(host).toLowerCase().replace(/\.$/, '');
		if (!h || isGoogleCoreHost(h) || isYouTubeDomain(h) || sameRootDomain(h, hostname) || isWhitelisted(h) || isTrustedPopupHost(h)) return false;
		return RE_SUSPECT_TLD.test(h);
	}

	function isTranslatorWhitelistedRequest(uOrStr) {
		if (!uOrStr) return false;
		const s = typeof uOrStr === 'string' ? uOrStr : String(uOrStr.href || '');
		if (RE_TRANSLATOR_WHITELIST.test(s)) return true;
		if (RE_TRANSLATOR_WHITELIST.test(location.href || '')) {
			const u = typeof uOrStr === 'object' ? uOrStr : safeUrl(s);
			if (u && (sameRootDomain(u.hostname, hostname) || /(?:google\.[a-z.]+|googleapis\.com|gstatic\.com|bing\.com|microsoft\.com|microsofttranslator\.com)$/i.test(u.hostname))) {
				return true;
			}
		}
		return false;
	}

	function isUserAllowedNetHost(h, pageHost) {
		if (!h || !userAllowedSet.size) return false;
		const norm = String(h).toLowerCase().trim().replace(/\.$/, '');
		if (userAllowedSet.has(norm)) return true;
		for (const allowed of userAllowedSet) {
			if (hostMatches(norm, allowed)) return true;
		}
		return false;
	}

	function isUserBlockedNetHost(h) {
		if (!h || !userBlockedSet.size) return false;
		const norm = String(h).toLowerCase().trim().replace(/\.$/, '');
		if (userBlockedSet.has(norm)) return true;
		for (const b of userBlockedSet) {
			if (hostMatches(norm, b)) return true;
		}
		return false;
	}

	function isAdUrl(u, pageHostname, skipLearnedTracker = false) {
		if (!u) return false;
		let urlObj = u;
		if (typeof u === 'string') {
			urlObj = safeUrl(u);
			if (!urlObj) return false;
		}
		const h = String(urlObj.hostname || '').toLowerCase().replace(/\.$/, '');
		const href = String(urlObj.href || '');
		if (RE_SECURITY_CHALLENGE.test(href) || RE_SECURITY_CHALLENGE_HOST.test(h) || isEssentialWorkerRuntime(urlObj)) return false;
		const pageHost = String(pageHostname || hostname || '').toLowerCase();
		const isFirstParty = Boolean(h && pageHost && sameRootDomain(h, pageHost));

		if (isUserAllowedNetHost(h, pageHost)) return false;

		if (isUserBlockedNetHost(h)) return true;

		if (RE_TRANSLATOR_WHITELIST.test(href) || isTranslatorWhitelistedRequest(urlObj)) return false;
		if (RE_YOUTUBE_AD_ENDPOINT.test(href)) return true;
		if (isYouTubeWhitelistedRequest(urlObj)) return false;
		const p = String(urlObj.pathname || '').toLowerCase();
		if (isYouTubeDomain(h)) return false;
		if (isGoogleCoreHost(h)) return false;

		if (RE_GAMBLING_HOST.test(h)) return true;
		if (RE_AD_HOST.test(h)) return true;
		if (RE_AD_STACK.test(href)) return true;
		if (RE_BANNER_NETWORKS.test(href)) return true;

		// Stream-Safe: never break HLS/DASH/MSE media segments or manifests via TLD/tracker/path heuristics
		if (isMediaStreamUrl(href)) return false;
		if (!RE_NON_STREAM_EXT_OR_AD_QUERY.test(href) && !RE_SUSPECT_TLD.test(h) && RE_VIDEO_EMBED_IFRAME.test(href)) return false;

		if (!skipLearnedTracker && config.smartTrackerProtection && !isFirstParty && !isSafeThirdPartyCdn(h) && isLearnedTrackerHost(h)) return true;
		if (isSuspiciousAdDomain(h)) return true;
		if (!isFirstParty && (RE_AD_PATH.test(p) || RE_AD_QUERY.test(urlObj.search || ''))) return true;
		return false;
	}

	const PLAYER_TAGS = new Set(['video', 'audio', 'source', 'track']);
	const PLAYER_CLASS_RE = /(?:^|[-_\s])(?:jwplayer|jw[-_]?video|jw[-_]?wrapper|video[-_]?js|vjs[-_]|plyr|plyr__|artplayer|dplayer|videojs|media[-_]?player|video[-_]?player|shaka[-_]?video|hls[-_]?player|dashjs|flowplayer|clappr|afterglow|mediaelement)(?:[-_\s]|$)/i;
	const PLAYER_ID_RE = /^(?:player|video[-_]?player|movie[-_]?player|main[-_]?player|media[-_]?player|jwplayer|vjs_container|artplayer)$/i;
	const PLAYER_CONTROL_RE = /(?:^|[-_\s])(?:play|pause|fullscreen|full[-_]?screen|volume|mute|seek|progress|control|vjs-control|jw-icon|plyr__control)(?:[-_\s]|$)/i;

	const RE_VIDEO_EMBED_IFRAME = /(?:\/(?:embed|player|e|v|watch|stream)\/|(?:vidsrc|filemoon|streamwish|megacloud|vidcloud|rabbitstream|dokicloud|bunny\.net|mediadelivery\.net|cloudflarestream\.com|dailymotion\.com|twitch\.tv|vimeo\.com|ok\.ru|vk\.com|youtube(?:-nocookie)?\.com|rumble\.com|streamtape|dood|mixdrop|voe\.sx|jwplayer|upcloud|hydrax|abyss\.to))/i;
	const RE_AD_SPOT_IFRAME_ID = /^(?:__clb-spot_|exo_|asg_|google_ads_|aswift_|ad-spot)/i;
	const IAB_AD_SIZES = new Set([
		'300x100', '300x250', '320x50', '320x100', '728x90', '468x60',
		'970x90', '970x250', '160x600', '300x600', '300x50', '250x250',
		'336x280', '120x600', '970x66', '320x480'
	]);

	function isAdSpotIframe(el) {
		if (!el || el.nodeType !== 1 || String(el.tagName || '').toLowerCase() !== 'iframe') return false;
		const id = String(el.id || '');
		if (id && RE_AD_SPOT_IFRAME_ID.test(id)) return true;
		if (el.hasAttribute && (el.hasAttribute('data-aa') || el.hasAttribute('data-zone') || el.hasAttribute('data-zoneid') || el.hasAttribute('data-shb') || el.hasAttribute('data-cl-spot') || el.hasAttribute('data-adspyglass'))) return true;
		const sb = String((el.getAttribute && el.getAttribute('sandbox')) || '').toLowerCase();
		const src = String((el.getAttribute && el.getAttribute('src')) || el.src || '').trim();
		const srcUrl = src ? safeUrl(src) : null;
		if (srcUrl && isExplicitAdUrl(srcUrl)) return true;
		if (sb && sb.includes('allow-popups-to-escape-sandbox') && !el.hasAttribute('allowfullscreen')) return true;
		if (sb && sb.includes('allow-top-navigation-to-custom-protocols') && sb.includes('allow-popups') && !el.hasAttribute('allowfullscreen')) return true;
		return false;
	}

	function isProtectedPlayer(el) {
		if (!config.playerProtection) return false;
		let cur = el,
			depth = 0;
		while (cur && cur.nodeType === 1 && depth < 6) {
			const tag = cur.tagName ? cur.tagName.toLowerCase() : '';
			if (tag === 'source' && cur.parentElement && cur.parentElement.tagName.toLowerCase() === 'picture') {
				return false;
			}
			if (PLAYER_TAGS.has(tag)) return true;
			if (tag === 'iframe') {
				if (isAdSpotIframe(cur)) return false;
				const allowAttr = String((cur.getAttribute && cur.getAttribute('allow')) || '').toLowerCase();
				const src = String((cur.getAttribute && cur.getAttribute('src')) || cur.src || '').trim();
				if (cur.hasAttribute && (cur.hasAttribute('allowfullscreen') || cur.hasAttribute('webkitallowfullscreen') || cur.hasAttribute('mozallowfullscreen'))) {
					return true;
				}
				if (allowAttr && /(?:fullscreen|encrypted-media|picture-in-picture)/i.test(allowAttr)) {
					return true;
				}
				if (src && RE_VIDEO_EMBED_IFRAME.test(src)) {
					return true;
				}
				try {
					const r = cur.getBoundingClientRect ? cur.getBoundingClientRect() : null;
					if (r && r.width >= 360 && r.height >= 200) {
						const dimKey = `${Math.round(r.width)}x${Math.round(r.height)}`;
						if (!IAB_AD_SIZES.has(dimKey) && src && src !== 'about:blank') return true;
					}
				} catch (e) {}
			}
			const id = cur.id || '';
			const cls = typeof cur.className === 'string' ? cur.className : (cur.getAttribute ? (cur.getAttribute('class') || '') : '');
			if (id && PLAYER_ID_RE.test(id)) return true;
			if (cls && PLAYER_CLASS_RE.test(cls)) return true;
			if (tag && /-(?:player|video)$/.test(tag)) return true;
			cur = cur.parentElement;
			depth++;
		}
		return false;
	}

	function isActualPlayerControlPath(path) {
		let inPlayer = false;
		for (const node of path) {
			if (!node || node.nodeType !== 1) continue;
			if (isProtectedPlayer(node)) inPlayer = true;
			const tag = (node.tagName || '').toLowerCase();
			const cls = classString(node);
			const label = attr(node, 'aria-label') || attr(node, 'title') || '';
			if (inPlayer && (tag === 'video' || tag === 'audio')) return true;
			if (inPlayer && (PLAYER_CONTROL_RE.test(cls) || /(?:play|pause|fullscreen|full screen|volume|mute)/i.test(label))) return true;
		}
		return false;
	}

	function recordBlocked(kind, source, detail) {
		lastPopupOrRedirectBlockTime = Date.now();
		if (kind === 'popup') stats.inc('popups');
		else stats.inc('redirects');
		log('BLOCK', kind, source, detail || '');
	}

	function makeDummyWindow() {
		const dummyLocation = {};
		try {
			Object.defineProperty(dummyLocation, 'href', {
				configurable: false,
				enumerable: true,
				get: () => 'about:blank',
				set: () => {}
			});
		} catch (e) {}
		dummyLocation.assign = function() {};
		dummyLocation.replace = function() {};
		return {
			closed: true,
			opener: null,
			location: dummyLocation,
			close: function() {},
			focus: function() {},
			blur: function() {},
			postMessage: function() {}
		};
	}

	let lastUserTarget = null;
	let lastUserTargetTime = 0;

	function trackUserTarget(target) {
		if (target && target.nodeType === 1) {
			lastUserTarget = target;
			lastUserTargetTime = Date.now();
		}
	}

	const RE_DANGEROUS_ADVANCE = /(?:pay|buy|order|submit|checkout|confirm|send|delete|remove|post|transfer|donate|subscribe|purchase|place\s+order|mua|thanh\s*to[aá]n|g[uử]i|x[oó]a|[đd][aặ]t\s*h[aà]ng|x[aá]c\s*nh[aậ]n|chuy[eể]n\s*ti[eề]n)/i;

	function triggerAdInterceptedAction() {
		try {
			let active = D.activeElement;
			if (!active || active === D.body || active === D.documentElement) {
				if (Date.now() - lastUserTargetTime < 1500 && lastUserTarget) {
					active = lastUserTarget;
				}
			}
			if (!active || active.nodeType !== 1) return;

			const interactive = active.closest ? active.closest('button, a, input[type="button"]') : null;
			const targetEl = interactive || active;

			if (!targetEl || targetEl.nodeType !== 1) return;
			if (targetEl.closest && targetEl.closest('form')) return;

			const tag = (targetEl.tagName || '').toLowerCase();
			if (tag !== 'button' && tag !== 'a' && tag !== 'input') return;
			const type = (attr(targetEl, 'type') || '').toLowerCase();
			if (tag === 'input' && type === 'submit') return;

			const now = Date.now();
			if (targetEl.__nvirya_retrying || (targetEl.__nvirya_retried_ts && now - targetEl.__nvirya_retried_ts < 5000)) return;

			const id = (targetEl.id || '').toLowerCase();
			const cls = classString(targetEl).toLowerCase();
			const aria = (attr(targetEl, 'aria-label') || '').toLowerCase();
			const text = (targetEl.textContent || '').trim().toLowerCase().slice(0, 160);
			const combined = id + ' ' + cls + ' ' + aria + ' ' + text;

			if (RE_DANGEROUS_ADVANCE.test(combined)) return;

			const hasDownloadContext = /download|continue|direct|original|get\s*link|next\s*step|skip\s*ad|t[aả]i|ti[eế]p\s*t[uụ]c|l[aấ]y\s*link|b[oỏ]\s*qua/i.test(combined) ||
				targetEl.hasAttribute('data-popunder') || targetEl.hasAttribute('data-ad-gate');

			if (hasDownloadContext) {
				targetEl.__nvirya_retrying = true;
				targetEl.__nvirya_retried_ts = now;
				setTimeout(() => {
					try {
						targetEl.__nvirya_retrying = false;
						log('INFO', 'ad-gate', 'Auto-advancing intercepted download button:', targetEl.id || targetEl.tagName);
						targetEl.click();
					} catch (e) {}
				}, 60);
			}
		} catch (e) {}
	}

	function popupBlock(source, detail) {
		recordBlocked('popup', source, detail);
		triggerAdInterceptedAction();
		return makeDummyWindow();
	}

	const RE_GUARDED_EVENT_TYPES = /^(?:click|mousedown|mouseup|pointerdown|pointerup|touchstart|touchend|contextmenu|blur|focus|beforeunload)$/i;

	function isAdCallStack() {
		try {
			if (isYouTubeDomain(hostname) || isFastPathTierA(hostname)) return false;
			const cs = D.currentScript;
			if (!cs) return false;
			const src = cs.src || attr(cs, 'src') || '';
			if (src) {
				if (/eruda|vconsole|chobitsu|challenge-platform|turnstile/i.test(src)) return false;
				return RE_AD_STACK.test(src) || /wingsmob/i.test(src);
			}
			if (attr(cs, 'data-zone') || (cs.dataset && cs.dataset.zone)) return true;
			const txt = cs.textContent || '';
			return Boolean(txt && txt.length <= 16384 && RE_INLINE_AD_SCRIPT.test(txt));
		} catch (e) {
			return false;
		}
	}

	function installEventListenerGuard() {
		if (isYouTubeDomain(hostname)) return;
		try {
			const origAEL = EventTarget.prototype.addEventListener;
			if (typeof origAEL === 'function' && !origAEL.__nvirya) {
				const guardedAEL = function(type, listener, options) {
					try {
						if (!D.currentScript) return origAEL.apply(this, arguments);
						if (
							config.enabled &&
							!isDisabledHere() &&
							RE_GUARDED_EVENT_TYPES.test(String(type || '')) &&
							isAdCallStack()
						) {
							log('BLOCK', 'event-trap', 'Defused ad listener via stack:', type);
							return;
						}
					} catch (err) {}
					return origAEL.apply(this, arguments);
				};
				try { Object.defineProperty(guardedAEL, '__nvirya', { value: true }); } catch (e) {}
				EventTarget.prototype.addEventListener = guardedAEL;
			}
		} catch (e) {}

		try {
			const origST = W.setTimeout;
			if (typeof origST === 'function' && !origST.__nvirya) {
				const guardedST = function(fn, delay) {
					try {
						if (config.enabled && !isDisabledHere()) {
							if (typeof fn === 'string') {
								if (RE_INLINE_AD_SCRIPT.test(fn)) return 0;
							} else if (D.currentScript && isAdCallStack()) {
								return 0;
							}
						}
					} catch (err) {}
					return origST.apply(this, arguments);
				};
				try { Object.defineProperty(guardedST, '__nvirya', { value: true }); } catch (e) {}
				W.setTimeout = guardedST;
			}
			const origSI = W.setInterval;
			if (typeof origSI === 'function' && !origSI.__nvirya) {
				const guardedSI = function(fn, delay) {
					try {
						if (config.enabled && !isDisabledHere()) {
							if (typeof fn === 'string') {
								if (RE_INLINE_AD_SCRIPT.test(fn)) return 0;
							} else if (D.currentScript && isAdCallStack()) {
								return 0;
							}
						}
					} catch (err) {}
					return origSI.apply(this, arguments);
				};
				try { Object.defineProperty(guardedSI, '__nvirya', { value: true }); } catch (e) {}
				W.setInterval = guardedSI;
			}
		} catch (e) {}
	}

	const RE_CLIPBOARD_ALLOW = /copy|sao chép|clipboard|share|chia sẻ|code|mã|link|liên kết|複製|复制|コピー|копир|공유|복사/i;
	const RE_MAINSTREAM_VIDEO_HOST = /(?:^|\.)(?:youtube\.com|youtu\.be|vimeo\.com|twitch\.tv|netflix\.com|bilibili\.com|dailymotion\.com|tiktok\.com|iq\.com|wetv\.vip|fptplay\.vn|vieon\.vn)$/i;

	function isAllowedClipboardNode(node) {
		if (!node || node.nodeType !== 1) return false;
		if (isNviryaNode(node)) return true;
		let cur = node,
			depth = 0;
		while (cur && cur.nodeType === 1 && depth < 6) {
			const tag = String(cur.tagName || '').toLowerCase();
			if (tag === 'body' || tag === 'html') break;
			if (isNviryaNode(cur)) return true;
			if (tag === 'button' || tag === 'pre' || tag === 'code' || tag === 'input' || tag === 'textarea' || cur.isContentEditable || attr(cur, 'role') === 'button' || attr(cur, 'data-clipboard-text') !== null) return true;
			const meta = ((cur.id || '') + ' ' + classString(cur) + ' ' + (attr(cur, 'aria-label') || '') + ' ' + (attr(cur, 'title') || '')).trim();
			const txt = String(cur.textContent || '').trim();
			if (RE_CLIPBOARD_ALLOW.test(meta) || (txt.length <= 160 && RE_CLIPBOARD_ALLOW.test(txt))) return true;
			cur = cur.parentElement;
			depth++;
		}
		return false;
	}

	function isClipboardWriteAllowed() {
		if (!config.enabled || isDisabledHere() || isFastPathTierA(hostname) || isSearchEngineDomain(hostname)) return true;
		if (W.navigator && W.navigator.userActivation && W.navigator.userActivation.isActive) {
			if (!lastUserTarget || !isInvisibleTrap(lastUserTarget)) return true;
		}
		const recentTarget = (Date.now() - lastUserTargetTime < 8000) ? lastUserTarget : null;
		if (isAllowedClipboardNode(recentTarget) || isAllowedClipboardNode(D.activeElement)) return true;
		return false;
	}

	let lastPopupOrRedirectBlockTime = 0;

	function shouldSpoofVisibility() {
		if (!config.enabled || isDisabledHere() || isFullSecurityChallengePage()) return false;
		if (RE_MAINSTREAM_VIDEO_HOST.test(hostname) || isSearchEngineDomain(hostname) || isFastPathTierA(hostname) || TRUSTED_DOCS_DOMAINS.test(hostname) || isTrustedPopupHost(hostname)) return false;
		if (stats.session.popups === 0 && stats.session.redirects === 0) return false;
		return (Date.now() - lastPopupOrRedirectBlockTime) < 45000;
	}

	function installClipboardAndVisibilityGuard() {
		if (W.__nvirya_clip_vis_guard) return;
		try { Object.defineProperty(W, '__nvirya_clip_vis_guard', { value: true }); } catch (e) { W.__nvirya_clip_vis_guard = true; }

		try {
			const clipTargets = [];
			if (W.Clipboard && W.Clipboard.prototype) clipTargets.push(W.Clipboard.prototype);
			if (W.navigator && W.navigator.clipboard && clipTargets.indexOf(W.navigator.clipboard) === -1) {
				clipTargets.push(W.navigator.clipboard);
			}
			clipTargets.forEach((target) => {
				if (!target || typeof target.writeText !== 'function' || target.writeText.__nvirya) return;
				const origWriteText = target.writeText;
				const guardedWriteText = function(text) {
					try {
						if (!isClipboardWriteAllowed()) {
							log('BLOCK', 'clipboard', 'Blocked unauthorized clipboard write');
							return Promise.resolve();
						}
					} catch (err) {}
					return origWriteText.apply(this, arguments);
				};
				try { Object.defineProperty(guardedWriteText, '__nvirya', { value: true }); } catch (e) {}
				try {
					Object.defineProperty(target, 'writeText', {
						configurable: true,
						writable: true,
						value: guardedWriteText
					});
				} catch (e) {
					try { target.writeText = guardedWriteText; } catch (e2) {}
				}
			});
		} catch (e) {}

		try {
			const docProto = (W.Document && W.Document.prototype) || D;
			const origExecCommand = docProto.execCommand || D.execCommand;
			if (typeof origExecCommand === 'function' && !origExecCommand.__nvirya) {
				const guardedExecCommand = function(command) {
					try {
						if (typeof command === 'string' && /^copy$/i.test(command.trim()) && !isClipboardWriteAllowed()) {
							log('BLOCK', 'clipboard', 'Blocked unauthorized clipboard write');
							return false;
						}
					} catch (err) {}
					return origExecCommand.apply(this, arguments);
				};
				try { Object.defineProperty(guardedExecCommand, '__nvirya', { value: true }); } catch (e) {}
				try {
					Object.defineProperty(docProto, 'execCommand', {
						configurable: true,
						writable: true,
						value: guardedExecCommand
					});
				} catch (e) {
					try { D.execCommand = guardedExecCommand; } catch (e2) {}
				}
			}
		} catch (e) {}

		try {
			const docProto = (W.Document && W.Document.prototype) || D;
			Object.defineProperty(docProto, 'visibilityState', {
				configurable: true,
				enumerable: true,
				get: function() {
					if (shouldSpoofVisibility()) return 'visible';
					return origVisStateDesc && origVisStateDesc.get ? origVisStateDesc.get.call(this) : 'visible';
				}
			});
			Object.defineProperty(docProto, 'hidden', {
				configurable: true,
				enumerable: true,
				get: function() {
					if (shouldSpoofVisibility()) return false;
					return origHiddenDesc && origHiddenDesc.get ? origHiddenDesc.get.call(this) : false;
				}
			});
			Object.defineProperty(docProto, 'webkitHidden', {
				configurable: true,
				enumerable: true,
				get: function() {
					if (shouldSpoofVisibility()) return false;
					return origHiddenDesc && origHiddenDesc.get ? origHiddenDesc.get.call(this) : false;
				}
			});
		} catch (e) {}

		try {
			const stopVisEvent = (e) => {
				if (shouldSpoofVisibility()) {
					e.stopImmediatePropagation();
				}
			};
			D.addEventListener('visibilitychange', stopVisEvent, true);
			D.addEventListener('webkitvisibilitychange', stopVisEvent, true);
			W.addEventListener('visibilitychange', stopVisEvent, true);
			W.addEventListener('blur', (e) => {
				if (e.target === W || e.target === D) {
					stopVisEvent(e);
				}
			}, true);
		} catch (e) {}
	}

	function installPopupGuard() {
		const origOpen = W.open;
		if (typeof origOpen !== 'function') return;
		if (origOpen.__nvirya) return;

		const guarded = function(url, name, features) {
			try {
				if (state.pickerActive) {
					log('BLOCK', 'picker-lock', 'Blocked window.open during active Element Picker');
					return makeDummyWindow();
				}
				if (!config.popupProtection || isDisabledHere() || isSearchEngineDomain()) return origOpen.apply(this, arguments);
				const rawStr = url == null ? '' : String(url).trim();

				if (!rawStr || /^about:blank(?:[#?].*)?$/i.test(rawStr)) {
					const hasGesture = !!(W.navigator && W.navigator.userActivation && W.navigator.userActivation.isActive);
					const nameStr = String(name || '');
					if (hasGesture && /(?:print|pdf|export|preview)/i.test(nameStr) && !isAdCallStack()) {
						return origOpen.apply(this, arguments);
					}
					return popupBlock('empty-or-blank-url', rawStr || '(empty)');
				}

				let u = safeUrl(rawStr);
				if (!u) return popupBlock('unparseable-url', rawStr);
				u = stripTrackingParams(u);
				if (isAdUrl(u)) return popupBlock('ad-url', u.href);

				if (!isAllowedPopupDestination(u)) {
					const blockedHref = u.href;
					const res = popupBlock('untrusted-cross-site', blockedHref);
					try {
						UI.notifyRedirect(blockedHref, 'popup', (href) => origOpen.call(W, href, '_blank', 'noopener'));
					} catch (err) {}
					return res;
				}

				arguments[0] = u.href;
				return origOpen.apply(this, arguments);
			} catch (e) {
				log('ERROR', 'popup', e && e.message);
				recordBlocked('popup', 'guard-error', e && e.message);
				return makeDummyWindow();
			}
		};

		try { Object.defineProperty(guarded, '__nvirya', { value: true }); } catch (e) {}
		try {
			Object.defineProperty(W, 'open', {
				configurable: true,
				writable: true,
				value: guarded
			});
			if (W.Window && W.Window.prototype) {
				Object.defineProperty(W.Window.prototype, 'open', {
					configurable: true,
					writable: true,
					value: guarded
				});
			}
		} catch (e) {
			try { W.open = guarded; } catch (err) {}
		}
		// Block iframe.contentWindow.open popunder bypass (ExoClick / PropellerAds / Monetag)
		try {
			const iframeProto = W.HTMLIFrameElement && W.HTMLIFrameElement.prototype;
			const cwDesc = iframeProto && Object.getOwnPropertyDescriptor(iframeProto, 'contentWindow');
			if (cwDesc && typeof cwDesc.get === 'function' && !iframeProto.__nvirya_cw) {
				Object.defineProperty(iframeProto, 'contentWindow', {
					configurable: true,
					get: function() {
						const cw = cwDesc.get.call(this);
						try {
							if (cw && cw.open && !cw.open.__nvirya) {
								Object.defineProperty(cw, 'open', { configurable: true, writable: true, value: guarded });
							}
						} catch (err) {}
						return cw;
					}
				});
				try { Object.defineProperty(iframeProto, '__nvirya_cw', { value: true }); } catch (e) {}
			}
		} catch (e) {}
	}

	function shouldBlockRedirectUrl(u, isAutomated) {
		if (!u) return false;
		const targetHost = String(u.hostname || '').toLowerCase().replace(/\.$/, '');
		if (targetHost && (state.tempAllowPopupHosts.has(targetHost) || userAllowedSet.has(targetHost))) return false;
		if (isYouTubeWhitelistedRequest(u) || isYouTubeDomain(u.hostname)) return false;
		if (isAdUrl(u)) return true;
		if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
		if (sameRootDomain(u.hostname, hostname)) return false;
		if (isTrustedPopupHost(u.hostname)) return false;

		const hasGesture = !!(W.navigator.userActivation && W.navigator.userActivation.isActive);
		const hasExplicitAdParams = /[?&](?:zoneid|zone_id|clickid|click_id|subid|sub_id|offer_id|popunder|aff_id|spot_id|idzone|request_ab|uclickhash)=/i.test(u.href);
		const hasPopunderPath = /\/popunder(?:\/|$|\?)/i.test(u.pathname || '');
		const hasRedirectPath = /\/(?:go|out|click|redirect|redir|pop|trk|track)(?:\/|$|\?)/i.test(u.pathname || '');

		// Block explicit ad/tracking params or /popunder unconditionally; only apply generic redirect-path heuristic without user gesture.
		if (hasExplicitAdParams || hasPopunderPath || (hasRedirectPath && !hasGesture)) {
			return true;
		}
		// Block ANY automated cross-site redirect without user gesture (not limited to first 6s)
		return isAutomated !== undefined ? Boolean(isAutomated) : !hasGesture;
	}

	function isUntrustedCrossSiteUrl(u) {
		if (!u) return false;
		if (u.protocol === 'blob:') return u.origin !== location.origin;
		if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
		return !isTrustedPopupHost(u.hostname) && !sameRootDomain(u.hostname, hostname);
	}

	function targetOpensNewContext(anchor) {
		const target = (attr(anchor, 'target') || '').trim().toLowerCase();
		return !!target && target !== '_self' && target !== '_parent' && target !== '_top';
	}

	function eventPath(e) {
		try { if (e.composedPath) return e.composedPath(); } catch (err) {}
		const path = [];
		let node = e.target;
		while (node) {
			path.push(node);
			node = node.parentNode || node.host || null;
		}
		return path;
	}

	function isExtensionUiPath(path) {
		return path.some(node => node && node.nodeType === 1 &&
			(attr(node, 'data-nvirya-ui') !== null || attr(node, 'data-nvirya-picker') !== null));
	}

	function findAnchorInPath(path) {
		for (const node of path) {
			if (node && node.nodeType === 1 && String(node.tagName).toLowerCase() === 'a') return node;
		}
		return null;
	}

	function isSuspiciousPlayerOverlayClick(target, path) {
		if (!target || target.nodeType !== 1 || isActualPlayerControlPath(path)) return false;
		if (path.some(node => node && node.nodeType === 1 && isProtectedPlayer(node))) return true;

		const tag = String(target.tagName || '').toLowerCase();
		if (tag !== 'a' && tag !== 'div' && tag !== 'section' && tag !== 'iframe') return false;
		let style, rect;
		try {
			style = W.getComputedStyle(target);
			rect = target.getBoundingClientRect();
		} catch (e) { return false; }
		if (!style || (style.position !== 'fixed' && style.position !== 'absolute')) return false;
		const z = parseInt(style.zIndex, 10);
		if (!isFinite(z) || z < 10) return false;

		let videos = [];
		try { videos = D.querySelectorAll('video,audio'); } catch (e) {}
		const limit = Math.min(videos.length, 8);
		for (let i = 0; i < limit; i++) {
			const media = videos[i];
			if (!isProtectedPlayer(media)) continue;
			const r = media.getBoundingClientRect();
			if (!r.width || !r.height) continue;
			const iw = Math.max(0, Math.min(rect.right, r.right) - Math.max(rect.left, r.left));
			const ih = Math.max(0, Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top));
			if (iw >= r.width * 0.65 && ih >= r.height * 0.65) return true;
		}
		return false;
	}

	function blockNavigationEvent(e, kind, source, url) {
		try {
			if (e.cancelable === false) return false;
			e.preventDefault();
			if (e.defaultPrevented === false) return false;
		} catch (err) { return false; }
		try {
			e.stopPropagation();
			e.stopImmediatePropagation();
		} catch (err) {}
		recordBlocked(kind, source, url);
		return true;
	}

	function installAnchorClickHook() {
		try {
			const proto = W.HTMLAnchorElement && W.HTMLAnchorElement.prototype;
			if (!proto || proto.__nvirya_click) return;
			const originalClick = proto.click;
			if (typeof originalClick !== 'function') return;
			const guardedClick = function() {
				try {
					if (config.redirectProtection && !isDisabledHere()) {
						const hrefAttr = this.href || attr(this, 'href') || '';
						let u = safeUrl(hrefAttr);
						if (u) {
							const cleaned = stripTrackingParams(u);
							if (cleaned && cleaned.href && cleaned.href !== hrefAttr) {
								try { this.href = cleaned.href; } catch (e) {}
								u = cleaned;
							}
						}
						if (!isSearchEngineDomain(hostname)) {
							const isAdRedirect = u && (isAdUrl(u) || shouldBlockRedirectUrl(u, true) || isUntrustedCrossSiteUrl(u) || /(?:invoke_layer|zoneid|popunder|arwf\.org)/i.test(u.href));
							if (isAdRedirect) {
								const destHref = u ? u.href : hrefAttr;
								const kind = targetOpensNewContext(this) ? 'popup' : 'redirect';
								recordBlocked(kind, 'anchor.click()', destHref);
								log('BLOCK', 'redirect', 'Neutralized programmatic anchor.click():', destHref);
								try {
									this.setAttribute('data-nvirya-sinkhole', this.href || '');
									this.href = 'javascript:void(0)';
									this.removeAttribute('target');
								} catch (e) {}
								if (u && !isAdUrl(u)) {
									try { UI.notifyRedirect(destHref, kind, (href) => W.open(href, '_blank', 'noopener')); } catch (err) {}
								}
								return;
							}
						}
					}
				} catch (e) { log('ERROR', 'anchor-click', e && e.message); }
				return originalClick.apply(this, arguments);
			};
			try { Object.defineProperty(guardedClick, '__nvirya', { value: true }); } catch (e) {}
			proto.click = guardedClick;
			try { Object.defineProperty(proto, '__nvirya_click', { value: true }); } catch (e) {}
		} catch (e) { log('WARN', 'anchor-click', 'HTMLAnchorElement.click hook unavailable', e && e.message); }
	}

	function isBlacklistedScriptHost(host) {
		if (!host) return false;
		const h = String(host).toLowerCase().replace(/\.$/, '');
		if (RE_AD_HOST.test(h) || isSuspiciousAdDomain(h) || isCustomBlockedHost(h)) return true;
		return /(?:^|\.)(?:googletagmanager\.com|wingsmob\.com|monetag\.com|propu\.com|propellerads\.com|adsterra\.com|exoclick\.com|highrevenueformat\.com|cloudiniry\.net|p7jeusk9n\.shop|484r\.com|bvtpk\.com|genaalkyls|bebangcaromel|casherscamize|bocciesbinderstraced|feebhumour|flintsaruke|worncalmy|kamahiporks|savantwaxwing|lackedta|profiton|getadmiral|succeedscene|eventexistence|merequartz|nebulousgarden|functionalcrown|nucleindinkly|kirpankinky|rushloiters|urosomeentrec|pucksdopes|ay267|bblaa|405kk|luugy|a-ads)(?:\.|$)/i.test(h);
	}

	function triggerFakeScriptLoad(el, spoofUrl) {
		if (!el) return;
		if (spoofUrl) {
			try { el.__nvirya_spoof_src = String(spoofUrl); } catch (e) {}
		}
		try { el.onerror = null; } catch (e) {}
		if (el.__nvirya_load_spoofed) return;
		try { el.__nvirya_load_spoofed = true; } catch (e) {}
		const dispatchLoad = () => {
			try {
				try { el.readyState = 'complete'; } catch (e) {}
				const evt = new Event('load', { bubbles: false, cancelable: false });
				if (typeof el.onload === 'function') el.onload.call(el, evt);
				if (typeof el.dispatchEvent === 'function') el.dispatchEvent(evt);
			} catch (e) {}
		};
		if (typeof queueMicrotask === 'function') {
			queueMicrotask(() => setTimeout(dispatchLoad, 0));
		} else {
			setTimeout(dispatchLoad, 0);
		}
	}

	function neutralizeScriptNode(node) {
		if (!node || node.nodeType !== 1 || String(node.tagName || '').toLowerCase() !== 'script') return false;
		if (node.__nvirya_load_spoofed || node.type === 'javascript/blocked') return false;
		if (!config.enabled || isDisabledHere() || isYouTubeDomain(hostname) || isFullSecurityChallengePage()) return false;
		const rawSrc = node.src || attr(node, 'src') || '';
		if (rawSrc && (/eruda|vconsole|chobitsu/i.test(rawSrc) || RE_SECURITY_CHALLENGE.test(rawSrc))) {
			if (/\/cdn-cgi\/challenge-platform\/|cf_chl_|__cf_chl/i.test(rawSrc)) W.__nvirya_has_security_challenge = true;
			return false;
		}
		const hasAdZone = !!(attr(node, 'data-zone') || (node.dataset && node.dataset.zone));
		if (rawSrc || hasAdZone) {
			const u = safeUrl(rawSrc);
			if (hasAdZone || (u && (isAdUrl(u) || isBlacklistedScriptHost(u.hostname)))) {
				if (u) recordNetworkRequest(u, 'script', true);
				try {
					node.type = 'javascript/blocked';
					node.removeAttribute('src');
					node.removeAttribute('data-zone');
					node.textContent = '';
					triggerFakeScriptLoad(node, rawSrc);
				} catch (e) {}
				stats.inc('requests');
				stats.inc('ads');
				log('BLOCK', 'script-kill', 'Killed pre-execution ad script:', u ? u.href : 'data-zone');
				return true;
			}
		} else {
			const codeText = node.textContent || '';
			if (codeText && /_cf_chl_opt|__cf\$cv\$params|challenge-platform|cf-turnstile/i.test(codeText)) {
				if (/_cf_chl_opt|__cf\$cv\$params|\/cdn-cgi\/challenge-platform\//i.test(codeText)) W.__nvirya_has_security_challenge = true;
				return false;
			}
			if (codeText && !/eruda|vconsole|chobitsu/i.test(codeText) && RE_INLINE_AD_SCRIPT.test(codeText)) {
				try {
					node.type = 'javascript/blocked';
					node.textContent = '';
					if (node.parentNode) node.parentNode.removeChild(node);
				} catch (e) {}
				stats.inc('ads');
				log('BLOCK', 'script-kill', 'Killed inline adware loader script');
				return true;
			}
		}
		return false;
	}

	function installPreExecutionScriptKiller() {
		if (isYouTubeDomain(hostname)) return;
		if (W.__nvirya_pre_script_killer) return;
		try { Object.defineProperty(W, '__nvirya_pre_script_killer', { value: true }); } catch (e) { W.__nvirya_pre_script_killer = true; }

		try {
			const elProto = W.Element && W.Element.prototype;
			if (elProto && typeof elProto.attachShadow === 'function' && !elProto.attachShadow.__nvirya_us && !elProto.attachShadow.__nvirya_sh) {
				const origAttach = elProto.attachShadow;
				const guardedAttach = function(init) {
					try {
						if (!isNviryaNode(this)) {
							const st = (new Error().stack) || '';
							if (RE_SECURITY_CHALLENGE.test(st) || isCaptchaOrTurnstileElement(this)) {
								try {
									this.setAttribute('data-nvirya-safe', 'captcha');
								} catch (e) {}
								return origAttach.apply(this, arguments);
							}
							if (config.enabled && !isDisabledHere() && !isFullSecurityChallengePage() && isAdCallStack()) {
								log('BLOCK', 'shadow-ad', 'Blocked adware attachShadow via stack');
								try {
									this.style.setProperty('display', 'none', 'important');
									this.remove();
								} catch (e) {}
								const dummy = D.createElement('div');
								return origAttach.call(dummy, { mode: 'open' });
							}
						}
					} catch (e) {}
					return origAttach.apply(this, arguments);
				};
				try { Object.defineProperty(guardedAttach, '__nvirya_us', { value: true }); } catch (e) {}
				elProto.attachShadow = guardedAttach;
			}
		} catch (e) {}

		try {
			const scriptProto = W.HTMLScriptElement && W.HTMLScriptElement.prototype;
			if (scriptProto && !scriptProto.__nvirya_src_hooked) {
				const srcDesc = Object.getOwnPropertyDescriptor(scriptProto, 'src');
				if (srcDesc && srcDesc.set) {
					const origSrcSet = srcDesc.set;
					Object.defineProperty(scriptProto, 'src', {
						configurable: true,
						enumerable: srcDesc.enumerable,
						set: function(val) {
							const sVal = String(val || '');
							if (!/eruda|vconsole|chobitsu/i.test(sVal)) {
								const u = safeUrl(sVal);
								const hasZone = !!(attr(this, 'data-zone') || (this.dataset && this.dataset.zone));
								const shouldBlock = config.enabled && !isDisabledHere() && (hasZone || (u && (isAdUrl(u) || isBlacklistedScriptHost(u.hostname))));
								if (u) recordNetworkRequest(u, 'script', shouldBlock);
								if (shouldBlock) {
									this.type = 'javascript/blocked';
									triggerFakeScriptLoad(this, sVal);
									stats.inc('requests');
									stats.inc('ads');
									log('BLOCK', 'script-src', 'Blocked script.src setter (spoofed onload):', u ? u.href : sVal);
									return;
								}
							}
							return origSrcSet.call(this, val);
						},
						get: function() {
							if (this.__nvirya_spoof_src) return this.__nvirya_spoof_src;
							return srcDesc.get ? srcDesc.get.call(this) : '';
						}
					});
				}
				const origSetAttr = scriptProto.setAttribute;
				if (typeof origSetAttr === 'function') {
					scriptProto.setAttribute = function(name, val) {
						const n = String(name || '').toLowerCase();
						const sVal = String(val || '');
						if ((n === 'src' || n === 'data-zone') && config.enabled && !isDisabledHere() && !/eruda|vconsole|chobitsu/i.test(sVal)) {
							if (n === 'data-zone') {
								this.type = 'javascript/blocked';
								triggerFakeScriptLoad(this, sVal);
								return;
							}
							const u = safeUrl(sVal);
							if (u) {
								const shouldBlock = isAdUrl(u) || isBlacklistedScriptHost(u.hostname);
								recordNetworkRequest(u, 'script', shouldBlock);
								if (shouldBlock) {
									this.type = 'javascript/blocked';
									triggerFakeScriptLoad(this, sVal);
									stats.inc('requests');
									stats.inc('ads');
									log('BLOCK', 'script-src', 'Blocked script.setAttribute(src) (spoofed onload):', u.href);
									return;
								}
							}
						}
						return origSetAttr.apply(this, arguments);
					};
				}
				scriptProto.__nvirya_src_hooked = true;
			}
		} catch (e) {}

		try {
			if (W.navigator && W.navigator.serviceWorker && typeof W.navigator.serviceWorker.register === 'function' && !W.navigator.serviceWorker.register.__nvirya) {
				const origRegister = W.navigator.serviceWorker.register;
				const guardedRegister = function(scriptURL, options) {
					try {
						if (config.enabled && !isDisabledHere()) {
							const sUrl = String(scriptURL || '').trim();
							if (sUrl.startsWith('/') && !sUrl.startsWith('//')) {
								return origRegister.apply(this, arguments);
							}
							const u = safeUrl(sUrl);
							if (u && u.origin === location.origin) {
								return origRegister.apply(this, arguments);
							}
							if (u && isAdUrl(u)) {
								log('BLOCK', 'sw', 'Blocked external ad ServiceWorker registration:', sUrl);
								stats.inc('requests');
								return Promise.reject(new DOMException('Blocked by Nvirya AdGuard', 'SecurityError'));
							}
						}
					} catch (err) {}
					return origRegister.apply(this, arguments);
				};
				try { Object.defineProperty(guardedRegister, '__nvirya', { value: true }); } catch (e) {}
				W.navigator.serviceWorker.register = guardedRegister;
			}
		} catch (e) {}

		try {
			D.addEventListener('beforescriptexecute', function(e) {
				if (neutralizeScriptNode(e.target)) {
					e.preventDefault();
					e.stopPropagation();
				}
			}, true);
		} catch (e) {}

		try {
			const existing = D.querySelectorAll ? D.querySelectorAll('script') : [];
			for (let i = 0; i < existing.length; i++) neutralizeScriptNode(existing[i]);
		} catch (e) {}

		try {
			const nodeProto = W.Node && W.Node.prototype;
			if (nodeProto && !nodeProto.__nvirya_dom_hook) {
				const origAppend = nodeProto.appendChild;
				const origInsert = nodeProto.insertBefore;
				const shouldBlockNodeInsert = (child) => {
					if (!child || child.nodeType !== 1 || !config.enabled || isDisabledHere()) return false;
					if (isNviryaNode(child)) return false;
					const tag = String(child.tagName || '').toLowerCase();
					if (tag === 'script' && neutralizeScriptNode(child)) return true;
					if (isSearchEngineDomain(hostname) && tag !== 'script') return false;
					if (tag === 'iframe') {
						const src = child.src || attr(child, 'src') || attr(child, 'data-src') || '';
						if (src && !src.startsWith('data:') && !src.startsWith('about:') && isAdUrl(safeUrl(src))) {
							// Sinkhole Prebid/usync/syncframe iframes to about:blank so parentNode/contentWindow checks don't trigger anti-adblock
							if (/(?:usync|user_sync|syncframe|\/w\/1\.0\/pd|AdServer\/is\/|prebid)/i.test(src)) {
								try {
									child.removeAttribute('src');
									child.setAttribute('src', 'about:blank');
									child.setAttribute('data-nvirya-hidden', 'sync-sinkhole');
									child.style.setProperty('display', 'none', 'important');
									triggerFakeScriptLoad(child, src);
								} catch (e) {}
								log('BLOCK', 'dom-insert', 'Sinkholed ad sync iframe (anti-detect):', src);
								stats.inc('ads');
								return false;
							}
							log('BLOCK', 'dom-insert', 'Blocked ad iframe DOM insertion via src property:', src);
							stats.inc('ads');
							return true;
						}
					} else if (tag === 'a') {
						const href = child.href || attr(child, 'href') || '';
						if (href && !href.startsWith('javascript:') && !href.startsWith('#') && isAdUrl(safeUrl(href))) {
							log('BLOCK', 'dom-insert', 'Blocked ad anchor DOM insertion via href property:', href);
							stats.inc('ads');
							return true;
						}
					} else {
						const hasZone = !!(attr(child, 'data-zone') || (child.dataset && child.dataset.zone) || attr(child, 'data-ad-slot') || (child.dataset && child.dataset.adSlot));
						// Never block legitimate interactive or semantic layout elements by class/id token alone
						if (!hasZone && /^(?:button|input|select|textarea|form|label|nav|header|footer|main|article|svg|path|h1|h2|h3|h4|h5|h6|p|ul|ol|li)$/.test(tag)) {
							return false;
						}
						const id = child.id || '';
						const cls = classString(child);
						const mark = (id + ' ' + cls).trim();
						const isExplicitAdSlot = hasZone || /^(?:aswift_|google_ads_)/i.test(id) || /(?:adsbygoogle|aads-sticky|ad-stack)/i.test(cls);
						// Allow anti-adblock bait probes (empty div/span or classic bait classes) to attach so parentNode/offsetHeight checks pass
						if (!isExplicitAdSlot && (tag === 'div' || tag === 'span' || tag === 'aside')) {
							const isBaitProbe = /(?:adsbox|ad[-_]?banner|pub_300x250|pub_728x90|text[-_]?ad|afs_ads|ad[-_]?unit|ad[-_]?test|ad[-_]?bait)/i.test(mark);
							const hasNoChildren = (child.childElementCount || 0) === 0;
							if (isBaitProbe || hasNoChildren) return false;
						}
						if (isExplicitAdSlot || (mark && RE_AD_TOKEN.test(mark))) {
							log('BLOCK', 'dom-insert', 'Blocked ad element DOM insertion via direct properties:', tag);
							stats.inc('ads');
							return true;
						}
					}
					return false;
				};
				const markParentAdChild = (parent, child) => {
					try {
						if (!parent || parent.nodeType !== 1 || isNviryaNode(parent)) return;
						const cTag = String((child && child.tagName) || '').toLowerCase();
						if (cTag !== 'a' && cTag !== 'iframe') return;
						const pTag = String(parent.tagName || '').toLowerCase();
						if (/^(?:html|body|main|article|header|nav|footer|form)$/.test(pTag)) return;
						if (isCaptchaOrTurnstileElement(parent) || hasFormControls(parent)) return;
						parent.setAttribute('data-nvirya-ad-child', '1');
					} catch (e) {}
				};
				nodeProto.appendChild = function(child) {
					if (shouldBlockNodeInsert(child)) {
						markParentAdChild(this, child);
						return child;
					}
					return origAppend.apply(this, arguments);
				};
				nodeProto.insertBefore = function(child, ref) {
					if (shouldBlockNodeInsert(child)) {
						markParentAdChild(this, child);
						return child;
					}
					return origInsert.apply(this, arguments);
				};
				nodeProto.__nvirya_dom_hook = true;
			}
		} catch (e) {}
	}

	function isBaitElement(el) {
		if (!el || el.nodeType !== 1 || isNviryaNode(el)) return false;
		const id = el.id || '';
		const cls = classString(el);
		return RE_BAIT_ELEMENT.test(id + ' ' + cls);
	}

	function isBaitOrHiddenByNvirya(el, currentDim) {
		if (!el || el.nodeType !== 1 || !config.enabled || isDisabledHere()) return false;
		if (el.hasAttribute && el.hasAttribute('data-nvirya-hidden')) {
			return isBaitElement(el);
		}
		if (isBaitElement(el)) {
			if (currentDim === 0 || (state && state.hiddenNodes && state.hiddenNodes.has(el))) return true;
		}
		return false;
	}

	function installBaitDimensionSpoofing() {
		if (W.__nvirya_bait_spoof_installed) return;
		try { Object.defineProperty(W, '__nvirya_bait_spoof_installed', { value: true }); } catch (e) { W.__nvirya_bait_spoof_installed = true; }

		try {
			const htmlProto = W.HTMLElement && W.HTMLElement.prototype;
			if (htmlProto && !htmlProto.__nvirya_bait_dims && !htmlProto.__nvirya_mw_dims) {
				const hookDimProp = (prop, fakeVal) => {
					const desc = Object.getOwnPropertyDescriptor(htmlProto, prop);
					if (!desc || typeof desc.get !== 'function') return;
					const origGet = desc.get;
					Object.defineProperty(htmlProto, prop, {
						configurable: true,
						enumerable: desc.enumerable,
						get: function() {
							const val = origGet.call(this);
							try {
								if (val === 0 && isBaitOrHiddenByNvirya(this, val)) {
									return fakeVal;
								}
							} catch (err) {}
							return val;
						}
					});
				};
				hookDimProp('offsetHeight', 250);
				hookDimProp('offsetWidth', 300);
				hookDimProp('clientHeight', 250);
				hookDimProp('clientWidth', 300);
				try { Object.defineProperty(htmlProto, '__nvirya_bait_dims', { value: true }); } catch (e) {}
			}
		} catch (e) {}

		try {
			if (typeof W.getComputedStyle === 'function' && !W.getComputedStyle.__nvirya_bait_style && !W.getComputedStyle.__nvirya_mw_cs) {
				const origGetComputedStyle = W.getComputedStyle.bind(W);
				const patchedGetComputedStyle = function(el, pseudoElt) {
					const style = origGetComputedStyle(el, pseudoElt);
					try {
						if (
							!pseudoElt &&
							el &&
							el.nodeType === 1 &&
							config.enabled &&
							!isDisabledHere() &&
							((el.hasAttribute && el.hasAttribute('data-nvirya-hidden')) || isBaitElement(el))
						) {
							return new Proxy(style, {
								get(target, prop) {
									if (prop === 'display') return 'block';
									if (prop === 'visibility') return 'visible';
									if (prop === 'opacity') return '1';
									if (prop === 'getPropertyValue') {
										return function(name) {
											const n = String(name || '').toLowerCase().trim();
											if (n === 'display') return 'block';
											if (n === 'visibility') return 'visible';
											if (n === 'opacity') return '1';
											return target.getPropertyValue(name);
										};
									}
									const val = target[prop];
									return typeof val === 'function' ? val.bind(target) : val;
								}
							});
						}
					} catch (err) {}
					return style;
				};
				try { Object.defineProperty(patchedGetComputedStyle, '__nvirya_bait_style', { value: true }); } catch (e) {}
				W.getComputedStyle = patchedGetComputedStyle;
			}
		} catch (e) {}
	}

	function checkBypassSupport() {
		try {
			if (isAppleDevice()) {
				return typeof window.__NVIRYA_MAIN_SHIELD__ !== 'undefined';
			}
			return true;
		} catch (e) {
			return false;
		}
	}

	function installScriptElementGuard() {
		installPreExecutionScriptKiller();
		installBaitDimensionSpoofing();
	}

	function installIframePopupGuard() {
		if (isFastPathTierA(hostname) || isSearchEngineDomain(hostname)) return;
		try {
			const nodeProto = W.Node && W.Node.prototype;
			if (!nodeProto || nodeProto.__nvirya_iframe_popup_hook) return;
			const origAppend = nodeProto.appendChild;
			if (typeof origAppend !== 'function') return;
			nodeProto.appendChild = function(child) {
				const res = origAppend.apply(this, arguments);
				try {
					if (child && child.nodeType === 1 && String(child.tagName).toLowerCase() === 'iframe') {
						const src = child.src || attr(child, 'src') || '';
						const u = src ? safeUrl(src) : null;
						if ((!u || u.origin === location.origin) && child.contentWindow && child.contentWindow.open) {
							child.contentWindow.open = W.open;
						}
					}
				} catch (err) {}
				return res;
			};
			try { Object.defineProperty(nodeProto, '__nvirya_iframe_popup_hook', { value: true }); } catch (e) { nodeProto.__nvirya_iframe_popup_hook = true; }
		} catch (e) {}
	}

	function defuseGoogleTagManager() {
		try {
			Object.defineProperty(W, 'google_tag_manager', {
				configurable: false,
				enumerable: true,
				get: () => new Proxy({}, {
					get: () => () => {}
				}),
				set: () => {}
			});
		} catch (e) {}
	}

	function installRedirectGuard() {
		installAnchorClickHook();

		try {
			const formProto = W.HTMLFormElement && W.HTMLFormElement.prototype;
			if (formProto && !formProto.__nvirya_submit) {
				const origSubmit = formProto.submit;
				formProto.submit = function() {
					try {
						if (config.redirectProtection && !isDisabledHere()) {
							const action = this.action || attr(this, 'action') || '';
							const u = safeUrl(action);
							if (u && (isAdUrl(u) || shouldBlockRedirectUrl(u, true) || (targetOpensNewContext(this) && isUntrustedCrossSiteUrl(u)))) {
								recordBlocked('redirect', 'form.submit()', u.href);
								log('BLOCK', 'redirect', 'Blocked form.submit auto-redirect:', u.href);
								return;
							}
						}
					} catch (err) {}
					return origSubmit.apply(this, arguments);
				};
				try { Object.defineProperty(formProto, '__nvirya_submit', { value: true }); } catch (e) {}
			}
		} catch (e) {}

		try {
			const origDispatch = EventTarget.prototype.dispatchEvent;
			if (!EventTarget.prototype.__nvirya_dispatch) {
				EventTarget.prototype.dispatchEvent = function(event) {
					try {
						if (config.redirectProtection && !isDisabledHere() && event && /^(?:click|submit)$/i.test(event.type)) {
							const isSynthetic = !event.isTrusted || event.__synthetic || event.isTrusted === false;
							const target = this;
							if (target && target.nodeType === 1) {
								const tag = (target.tagName || '').toLowerCase();
								if (tag === 'a') {
									const hrefAttr = target.href || attr(target, 'href') || '';
									let u = safeUrl(hrefAttr);
									if (u) {
										const cleaned = stripTrackingParams(u);
										if (cleaned && cleaned.href && cleaned.href !== hrefAttr) {
											try { target.href = cleaned.href; } catch (e) {}
											u = cleaned;
										}
									}
									if (!isSearchEngineDomain(hostname)) {
										const isAdRedirect = u && (isAdUrl(u) || shouldBlockRedirectUrl(u, true) || /(?:invoke_layer|zoneid|popunder|arwf\.org)/i.test(u.href));
										if (isAdRedirect) {
											recordBlocked('redirect', 'synthetic.dispatchEvent(click)', u ? u.href : hrefAttr);
											log('BLOCK', 'redirect', 'Neutralized synthetic anchor click (silent sinkhole):', u ? u.href : hrefAttr);
											try {
												target.setAttribute('data-nvirya-sinkhole', target.href || '');
												target.href = 'javascript:void(0)';
												target.removeAttribute('target');
											} catch (e) {}
											if (isSynthetic) {
												try { if (typeof event.stopPropagation === 'function') event.stopPropagation(); } catch (e) {}
												try { if (typeof event.preventDefault === 'function') event.preventDefault(); } catch (e) {}
												return true;
											}
											return false;
										}
									}
								} else if (tag === 'form') {
									if (!isSearchEngineDomain()) {
										const actionAttr = target.action || attr(target, 'action') || '';
										const u = safeUrl(actionAttr);
										if (u && (isAdUrl(u) || shouldBlockRedirectUrl(u, true))) {
											recordBlocked('redirect', 'synthetic.dispatchEvent(submit)', u.href);
											log('BLOCK', 'redirect', 'Neutralized synthetic form submit:', u.href);
											try {
												target.action = 'javascript:void(0)';
												target.removeAttribute('target');
											} catch (e) {}
											if (isSynthetic) {
												try { if (typeof event.preventDefault === 'function') event.preventDefault(); } catch (e) {}
												return true;
											}
											return false;
										}
									}
								}
							}
						}
					} catch (err) {}
					return origDispatch.apply(this, arguments);
				};
				try { Object.defineProperty(EventTarget.prototype, '__nvirya_dispatch', { value: true }); } catch (e) {}
			}
		} catch (e) {}

		try {
			if (typeof W.navigation === 'object' && W.navigation && typeof W.navigation.addEventListener === 'function' && !W.navigation.__nvirya_guard) {
				W.navigation.addEventListener('navigate', function(event) {
					if (!config.redirectProtection || isDisabledHere()) return;
					try {
						const destUrl = event.destination ? event.destination.url : '';
						if (!destUrl) return;
						const u = safeUrl(destUrl);
						if (!u) return;
						const hasGesture = event.userInitiated || !!(W.navigator.userActivation && W.navigator.userActivation.isActive);
						const isAd = isAdUrl(u);
						const isCross = isUntrustedCrossSiteUrl(u);
						const early = isEarlyPageLoad(6000);

						if (isAd || (!hasGesture && early && isCross && !isTrustedPopupHost(u.hostname))) {
							if (event.canIntercept || typeof event.preventDefault === 'function') {
								event.preventDefault();
								recordBlocked('redirect', 'navigation.navigate', destUrl);
								log('BLOCK', 'redirect', 'Blocked auto navigation.navigate:', destUrl);
							}
						}
					} catch (err) {}
				});
				W.navigation.__nvirya_guard = true;
			}
		} catch (e) {}

		const RE_REDIRECT_PATH = /redirect|out|goto|jump|leave|link|external|away|exit/i;
		const RE_REDIRECT_WRAPPER_HOST = /(?:^|\.)(?:l\.facebook\.com|lm\.facebook\.com|l\.instagram\.com|t\.umblr\.com|away\.vk\.com|out\.reddit\.com|steamcommunity\.com)$/i;
		const REDIRECT_PARAM_KEYS = ['url', 'to', 'target', 'dest', 'destination', 'u', 'link', 'go', 'redirect', 'redirect_url', 'href'];

		function extractUnwrappedRedirectUrl(u) {
			if (!u || !u.searchParams) return null;
			if (!RE_REDIRECT_PATH.test(u.pathname) && !RE_REDIRECT_WRAPPER_HOST.test(u.hostname)) return null;
			for (let i = 0; i < REDIRECT_PARAM_KEYS.length; i++) {
				const raw = u.searchParams.get(REDIRECT_PARAM_KEYS[i]);
				if (!raw) continue;
				let candidate = raw.trim();
				try { candidate = decodeURIComponent(candidate); } catch (err) {}
				if (/^aHR0c/i.test(candidate)) {
					try {
						const b64 = candidate.replace(/-/g, '+').replace(/_/g, '/');
						candidate = atob(b64).trim();
						try { candidate = decodeURIComponent(candidate); } catch (e2) {}
					} catch (err) {}
				}
				if (!/^https?:\/\//i.test(candidate)) continue;
				let targetUrl = safeUrl(candidate);
				if (targetUrl && (targetUrl.protocol === 'http:' || targetUrl.protocol === 'https:') && !isAdUrl(targetUrl)) {
					targetUrl = stripTrackingParams(targetUrl);
					return targetUrl;
				}
			}
			return null;
		}

		try {
			D.addEventListener('click', function(e) {
				if (e.isTrusted) trackUserTarget(e.target);
				if (!config.redirectProtection || isDisabledHere()) return;
				const path = eventPath(e);
				if (isExtensionUiPath(path)) return;
				const isSearch = isSearchEngineDomain(hostname);
				if (isSearch && e.isTrusted) {
					for (let i = 0; i < Math.min(path.length, 8); i++) {
						const n = path[i];
						if (n && n.nodeType === 1 && (attr(n, 'jsaction') !== null || attr(n, 'data-ved') !== null || attr(n, 'jscontroller') !== null)) {
							const aNode = findAnchorInPath(path);
							const au = aNode ? safeUrl(aNode.href || attr(aNode, 'href')) : null;
							if (!au || !isAdUrl(au)) return;
						}
					}
				}
				const anchor = findAnchorInPath(path);
				if (!anchor) return;
				if (!isSearch && anchor.hasAttribute('ping')) {
					anchor.removeAttribute('ping');
				}
				let u = safeUrl(anchor.href || attr(anchor, 'href'));
				if (!u) return;
				if (e.isTrusted === true && !isSearch) {
					const targetUrl = extractUnwrappedRedirectUrl(u);
					if (targetUrl) {
						anchor.href = targetUrl.href;
						u = targetUrl;
						stats.inc('redirects');
						log('INFO', 'unwrap', 'Unwrapped redirect link to:', targetUrl.href);
						if (!isSuspiciousPlayerOverlayClick(e.target, path)) return;
					}
				}
				const adLink = isAdUrl(u);
				const crossRoot = isUntrustedCrossSiteUrl(u);
				const opensNew = targetOpensNewContext(anchor);
				const syntheticExternal = !isSearch && e.isTrusted === false && crossRoot;
				const hijack = !isSearch && crossRoot && isSuspiciousPlayerOverlayClick(e.target, path);
				// Never block trusted user clicks on cross-root <a target="_blank"> purely for being external.
				const blockedNewContext = opensNew && !isAllowedPopupDestination(u) && e.isTrusted === false;

				if (adLink || blockedNewContext || syntheticExternal || hijack) {
					const kind = opensNew ? 'popup' : 'redirect';
					const reason = adLink ? 'ad-anchor-click' :
						blockedNewContext ? 'untrusted-target-blank' :
						syntheticExternal ? 'synthetic-cross-site-click' :
						'player-overlay-cross-site-click';
					if (blockNavigationEvent(e, kind, reason, u.href) && e.isTrusted === true && !hijack) {
						const destHref = u.href;
						try {
							UI.notifyRedirect(destHref, kind, (href) => {
								if (opensNew) {
									state.tempAllowPopupHosts.add(u.hostname.toLowerCase());
									W.open(href, '_blank', 'noopener');
								} else {
									state.tempAllowPopupHosts.add(u.hostname.toLowerCase());
									W.location.assign(href);
								}
							});
						} catch (err) {}
					}
				}
			}, true);
		} catch (e) { log('WARN', 'redirect', 'capture click hook unavailable', e && e.message); }

		try {
			const LocProto = W.Location && W.Location.prototype;
			if (LocProto) {
				const hrefDesc = Object.getOwnPropertyDescriptor(LocProto, 'href');
				if (hrefDesc && hrefDesc.configurable && typeof hrefDesc.set === 'function') {
					const originalSet = hrefDesc.set;
					try {
						Object.defineProperty(LocProto, 'href', {
							configurable: true,
							enumerable: hrefDesc.enumerable,
							get: hrefDesc.get,
							set: function(value) {
								try {
									const base = this.href || location.href;
									let u = new URL(String(value), base);
									const origHref = u ? u.href : '';
									const cleaned = stripTrackingParams(u);
									if (cleaned && cleaned.href && cleaned.href !== origHref) {
										u = cleaned;
										value = cleaned.href;
									}
									if (config.redirectProtection && !isDisabledHere() && !isSearchEngineDomain() && shouldBlockRedirectUrl(u)) {
										const destHref = u.href;
										recordBlocked('redirect', 'location.href', destHref);
										if (!isAdUrl(u)) {
											try { UI.notifyRedirect(destHref, 'redirect', (href) => originalSet.call(W.location, href)); } catch (err) {}
										}
										return;
									}
								} catch (e) { log('ERROR', 'redirect', 'href parse', e && e.message); }
								return originalSet.call(this, value);
							}
						});
					} catch (e) { log('WARN', 'redirect', 'Location.href setter is not patchable'); }
				}

				['assign', 'replace'].forEach(prop => {
					const desc = Object.getOwnPropertyDescriptor(LocProto, prop);
					if (desc && !desc.configurable) return;
					const orig = LocProto[prop];
					if (typeof orig !== 'function') return;
					try {
						Object.defineProperty(LocProto, prop, {
							configurable: true,
							writable: true,
							enumerable: desc ? desc.enumerable : false,
							value: function(value) {
								try {
									const base = this.href || location.href;
									let u = new URL(String(value), base);
									const origHref = u ? u.href : '';
									const cleaned = stripTrackingParams(u);
									if (cleaned && cleaned.href && cleaned.href !== origHref) {
										u = cleaned;
										value = cleaned.href;
									}
									if (config.redirectProtection && !isDisabledHere() && !isSearchEngineDomain() && shouldBlockRedirectUrl(u)) {
										const destHref = u.href;
										recordBlocked('redirect', 'location.' + prop, destHref);
										if (!isAdUrl(u)) {
											try { UI.notifyRedirect(destHref, 'redirect', (href) => orig.call(W.location, href)); } catch (err) {}
										}
										return;
									}
								} catch (e) { log('ERROR', 'redirect', prop + ' parse', e && e.message); }
								return orig.call(this, value);
							}
						});
					} catch (e) { log('WARN', 'redirect', 'Location.' + prop + ' is not patchable'); }
				});
			}
		} catch (e) { log('WARN', 'redirect', 'Location prototype unavailable', e && e.message); }

		try {
			const winLoc = Object.getOwnPropertyDescriptor(W, 'location');
			if (winLoc && winLoc.configurable && typeof winLoc.set === 'function') {
				const originalWindowLocationSet = winLoc.set;
				Object.defineProperty(W, 'location', {
					configurable: true,
					enumerable: winLoc.enumerable,
					get: winLoc.get,
					set: function(value) {
						try {
							let u = new URL(String(value), location.href);
							const origHref = u ? u.href : '';
							const cleaned = stripTrackingParams(u);
							if (cleaned && cleaned.href && cleaned.href !== origHref) {
								u = cleaned;
								value = cleaned.href;
							}
							if (config.redirectProtection && !isDisabledHere() && !isSearchEngineDomain() && shouldBlockRedirectUrl(u)) {
								recordBlocked('redirect', 'window.location', u.href);
								return;
							}
						} catch (e) {}
						return originalWindowLocationSet.call(this, value);
					}
				});
			}
		} catch (e) { log('WARN', 'redirect', 'window.location descriptor unavailable'); }
	}

	function extractAcceptHeader(input, init, customAccept) {
		try {
			if (customAccept) return String(customAccept);
			const readHdr = (hdrs) => {
				if (!hdrs) return '';
				if (typeof hdrs.get === 'function') return String(hdrs.get('accept') || hdrs.get('Accept') || '');
				if (Array.isArray(hdrs)) {
					for (let i = 0; i < hdrs.length; i++) {
						if (hdrs[i] && String(hdrs[i][0] || '').toLowerCase() === 'accept') return String(hdrs[i][1] || '');
					}
					return '';
				}
				if (typeof hdrs === 'object') {
					for (const k in hdrs) {
						if (k.toLowerCase() === 'accept') return String(hdrs[k] || '');
					}
				}
				return '';
			};
			return readHdr(init && init.headers) || readHdr(input && typeof input === 'object' && input.headers) || '';
		} catch (e) {
			return '';
		}
	}

	function detectMockResponseKind(urlStr, input, init, customAccept) {
		const u = String(urlStr || '');
		const accept = extractAcceptHeader(input, init, customAccept);
		if (/application\/json|\+json/i.test(accept) || /\.json(?:$|[?#])|[?&](?:format|output|alt)=json\b/i.test(u)) {
			return 'json';
		}
		if (
			/javascript|ecmascript/i.test(accept) ||
			/\.(?:m?js)(?:$|[?#])|\/(?:adsbygoogle|show_ads|gpt|pubads|pagead\/js|adserver)/i.test(u)
		) {
			return 'js';
		}
		return 'text';
	}

	function createFakeFetchResponse(urlStr, input, init) {
		const kind = detectMockResponseKind(urlStr, input, init, '');
		const jsonPayload = { status: 'ok', success: true, data: [] };
		const body = kind === 'json' ?
			JSON.stringify(jsonPayload) :
			(kind === 'js' ? '/* Nvirya Stub OK */ window.canRunAds = true; window.admrlLoaded = true;' : '');
		const contentType = kind === 'json' ?
			'application/json' :
			(kind === 'js' ? 'application/javascript' : 'text/plain');
		try {
			if (typeof Response === 'function') {
				return new Response(body, {
					status: 200,
					statusText: 'OK',
					headers: { 'Content-Type': contentType }
				});
			}
		} catch (e) {}
		return {
			ok: true,
			status: 200,
			statusText: 'OK',
			url: String(urlStr || ''),
			text: () => Promise.resolve(body),
			json: () => Promise.resolve(jsonPayload),
			blob: () => Promise.resolve(typeof Blob === 'function' ? new Blob([body], { type: contentType }) : null),
			arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
			clone: function() { return this; }
		};
	}

	function cleanYoutubeJSON(jsonObj) {
		if (!jsonObj || typeof jsonObj !== 'object') return { altered: false, jsonObj };
		let altered = false;
		const stripKeys = (target) => {
			if (!target || typeof target !== 'object') return;
			if (Array.isArray(target.adPlacements) && target.adPlacements.length > 0) {
				target.adPlacements = [];
				altered = true;
			}
			if (Array.isArray(target.playerAds) && target.playerAds.length > 0) {
				target.playerAds = [];
				altered = true;
			}
			if (Array.isArray(target.adSlots) && target.adSlots.length > 0) {
				target.adSlots = [];
				altered = true;
			}
			if ('adBreakHeartbeatParams' in target) {
				delete target.adBreakHeartbeatParams;
				altered = true;
			}
			if ('adBreakRenderer' in target) {
				delete target.adBreakRenderer;
				altered = true;
			}
		};
		stripKeys(jsonObj);
		if (jsonObj.playerResponse && typeof jsonObj.playerResponse === 'object') {
			stripKeys(jsonObj.playerResponse);
		}
		if (Array.isArray(jsonObj.onResponseReceivedEndpoints)) {
			for (let i = 0; i < jsonObj.onResponseReceivedEndpoints.length; i++) {
				const ep = jsonObj.onResponseReceivedEndpoints[i];
				if (ep && typeof ep === 'object') stripKeys(ep);
			}
		}
		return { altered, jsonObj };
	}

	function installYouTubeJsonPruner() {
		if (!isYouTubeDomain(hostname) || W.__nvirya_yt_pruner_installed) return;
		try { Object.defineProperty(W, '__nvirya_yt_pruner_installed', { value: true }); } catch (e) { W.__nvirya_yt_pruner_installed = true; }

		const YT_PLAYER_RE = /youtubei\/v1\/(?:player|watch|next)(?:[/?#]|$)/i;
		const YT_AD_KEYS_RE = /"(?:adPlacements|playerAds|adSlots|adBreakHeartbeatParams|adBreakRenderer)"/;

		try {
			let _ytInitialPlayerResponse = W.ytInitialPlayerResponse;
			if (_ytInitialPlayerResponse && typeof _ytInitialPlayerResponse === 'object') {
				if (cleanYoutubeJSON(_ytInitialPlayerResponse).altered) stats.inc('ads');
			}
			Object.defineProperty(W, 'ytInitialPlayerResponse', {
				configurable: true,
				get: () => _ytInitialPlayerResponse,
				set: (value) => {
					if (value && typeof value === 'object' && config.enabled && !isDisabledHere()) {
						const res = cleanYoutubeJSON(value);
						if (res.altered) stats.inc('ads');
						_ytInitialPlayerResponse = res.jsonObj;
					} else {
						_ytInitialPlayerResponse = value;
					}
				}
			});
		} catch (e) {}

		try {
			const rProto = W.Response && W.Response.prototype;
			if (rProto && !rProto.__nvirya_yt_resp) {
				const origJson = rProto.json;
				const origText = rProto.text;
				if (typeof origJson === 'function') {
					rProto.json = function() {
						const p = origJson.call(this);
						if ((!this.__nvirya_yt_target && !YT_PLAYER_RE.test(this.url || '')) || !config.enabled || isDisabledHere()) return p;
						return p.then((d) => {
							try {
								if (cleanYoutubeJSON(d).altered) stats.inc('ads');
							} catch (e) {}
							return d;
						});
					};
				}
				if (typeof origText === 'function') {
					rProto.text = function() {
						const p = origText.call(this);
						if ((!this.__nvirya_yt_target && !YT_PLAYER_RE.test(this.url || '')) || !config.enabled || isDisabledHere()) return p;
						return p.then((tStr) => {
							if (typeof tStr !== 'string' || !YT_AD_KEYS_RE.test(tStr)) return tStr;
							try {
								const o = JSON.parse(tStr);
								const res = cleanYoutubeJSON(o);
								if (res.altered) {
									stats.inc('ads');
									return JSON.stringify(res.jsonObj);
								}
							} catch (e) {}
							return tStr;
						});
					};
				}
				try { Object.defineProperty(rProto, '__nvirya_yt_resp', { value: true }); } catch (e) {}
			}
		} catch (e) {}

		try {
			const XHRProto = W.XMLHttpRequest && W.XMLHttpRequest.prototype;
			if (XHRProto && !XHRProto.__nvirya_yt_xhr_proto) {
				const origOpen = XHRProto.open;
				const origRespTextDesc = Object.getOwnPropertyDescriptor(XHRProto, 'responseText');
				const origRespDesc = Object.getOwnPropertyDescriptor(XHRProto, 'response');

				XHRProto.open = function(method, url) {
					this.__nvirya_yt_url = typeof url === 'string' ? url : String(url || '');
					this.__nvirya_yt_cache = null;
					return origOpen.apply(this, arguments);
				};

				const pruneRawText = (xhr, rawText) => {
					if (
						typeof rawText !== 'string' ||
						!xhr.__nvirya_yt_url ||
						!config.enabled ||
						isDisabledHere() ||
						!YT_PLAYER_RE.test(xhr.__nvirya_yt_url) ||
						!YT_AD_KEYS_RE.test(rawText)
					) {
						return rawText;
					}
					if (xhr.__nvirya_yt_cache && xhr.__nvirya_yt_cache.raw === rawText) {
						return xhr.__nvirya_yt_cache.out;
					}
					try {
						const obj = JSON.parse(rawText);
						const result = cleanYoutubeJSON(obj);
						const out = result.altered ? JSON.stringify(result.jsonObj) : rawText;
						if (result.altered) stats.inc('ads');
						xhr.__nvirya_yt_cache = { raw: rawText, out };
						return out;
					} catch (e) {
						return rawText;
					}
				};

				if (origRespTextDesc && typeof origRespTextDesc.get === 'function') {
					Object.defineProperty(XHRProto, 'responseText', {
						configurable: true,
						enumerable: origRespTextDesc.enumerable,
						get: function() {
							if (this.__nvirya_blocked || this.__nvirya_yt_ad_blocked) return '{}';
							const raw = origRespTextDesc.get.call(this);
							if (this.responseType && this.responseType !== '' && this.responseType !== 'text') return raw;
							return pruneRawText(this, raw);
						}
					});
				}

				if (origRespDesc && typeof origRespDesc.get === 'function') {
					Object.defineProperty(XHRProto, 'response', {
						configurable: true,
						enumerable: origRespDesc.enumerable,
						get: function() {
							if (this.__nvirya_blocked || this.__nvirya_yt_ad_blocked) return this.responseType === 'json' ? {} : '{}';
							const res = origRespDesc.get.call(this);
							if (!this.__nvirya_yt_url || !YT_PLAYER_RE.test(this.__nvirya_yt_url)) return res;
							if (typeof res === 'string') return pruneRawText(this, res);
							if (res && typeof res === 'object' && this.responseType === 'json' && config.enabled && !isDisabledHere()) {
								try {
									if (cleanYoutubeJSON(res).altered) stats.inc('ads');
								} catch (e) {}
							}
							return res;
						}
					});
				}

				try { Object.defineProperty(XHRProto, '__nvirya_yt_xhr_proto', { value: true }); } catch (e) {}
			}
		} catch (e) {}
	}

	function installNetworkGuard() {
		if (isYouTubeDomain(hostname)) {
			installYouTubeJsonPruner();
		}

		try {
			const imgProto = W.HTMLImageElement && W.HTMLImageElement.prototype;
			if (imgProto && !imgProto.__nvirya_img_proto_hooked) {
				const spoofImg = (imgEl, urlStr) => {
					if (!imgEl) return;
					try {
						imgEl.__nvirya_spoof_img = true;
						imgEl.__nvirya_spoof_src = String(urlStr || '');
						imgEl.onerror = null;
						['width', 'height', 'naturalWidth', 'naturalHeight'].forEach((p) => {
							try { Object.defineProperty(imgEl, p, { configurable: true, get: () => 32 }); } catch (e) {}
						});
						try { Object.defineProperty(imgEl, 'complete', { configurable: true, get: () => true }); } catch (e) {}
					} catch (e) {}
					if (!imgEl.__nvirya_img_scheduled) {
						try { imgEl.__nvirya_img_scheduled = true; } catch (e) {}
						setTimeout(() => {
							try {
								const evt = new Event('load');
								if (typeof imgEl.onload === 'function') imgEl.onload(evt);
								if (typeof imgEl.dispatchEvent === 'function') imgEl.dispatchEvent(evt);
							} catch (e) {}
						}, 5);
					}
				};
				const origSrcDesc = Object.getOwnPropertyDescriptor(imgProto, 'src');
				['width', 'height', 'naturalWidth', 'naturalHeight'].forEach((dimProp) => {
					const dDesc = Object.getOwnPropertyDescriptor(imgProto, dimProp);
					if (dDesc && typeof dDesc.get === 'function') {
						const origDimGet = dDesc.get;
						Object.defineProperty(imgProto, dimProp, {
							configurable: true,
							enumerable: dDesc.enumerable,
							get: function() {
								if (this.__nvirya_spoof_img) return 32;
								return origDimGet.call(this);
							},
							set: dDesc.set
						});
					}
				});
				if (origSrcDesc && origSrcDesc.set) {
					const origSet = origSrcDesc.set;
					const origGet = origSrcDesc.get;
					Object.defineProperty(imgProto, 'src', {
						configurable: true,
						enumerable: origSrcDesc.enumerable,
						set: function(val) {
							try {
								const sVal = String(val || '');
								if (sVal && !sVal.startsWith('data:') && !isYouTubeWhitelistedRequest(sVal) && config.enabled && !isDisabledHere()) {
									const u = safeUrl(sVal);
									if (u && isAdUrl(u)) {
										recordNetworkRequest(u, 'img', true);
										stats.inc('requests');
										spoofImg(this, u.href);
										return;
									}
								}
							} catch (e) {}
							return origSet.call(this, val);
						},
						get: function() {
							if (this.__nvirya_spoof_src) return this.__nvirya_spoof_src;
							return origGet ? origGet.call(this) : '';
						}
					});
				}
				try { Object.defineProperty(imgProto, '__nvirya_img_proto_hooked', { value: true }); } catch (e) {}
			}
		} catch (e) {}

		try {
			if (typeof W.fetch === 'function' && !W.fetch.__nvirya) {
				const origFetch = W.fetch;
				const patched = function(input, init) {
					const url = typeof input === 'string' ? input : (input && input.url) || '';
					try {
						if (isEssentialWorkerRuntime(url)) {
							return origFetch.apply(this, arguments);
						}
						if (RE_TRANSLATOR_WHITELIST.test(url) || isTranslatorWhitelistedRequest(url)) {
							return origFetch.apply(this, arguments);
						}
						if (isYouTubeWhitelistedRequest(url)) {
							const p = origFetch.apply(this, arguments);
							if (isYouTubeDomain(hostname) && /youtubei\/v1\/(?:player|watch|next)/i.test(url)) {
								return p.then((resp) => { try { if (resp) resp.__nvirya_yt_target = true; } catch (e) {} return resp; });
							}
							return p;
						}
						const u = safeUrl(url);
						if (u) {
							if (isEssentialWorkerRuntime(u)) {
								return origFetch.apply(this, arguments);
							}
							if (RE_TRANSLATOR_WHITELIST.test(u.href) || isTranslatorWhitelistedRequest(u)) {
								return origFetch.apply(this, arguments);
							}
							if (isYouTubeWhitelistedRequest(u)) {
								const p = origFetch.apply(this, arguments);
								if (isYouTubeDomain(hostname) && /youtubei\/v1\/(?:player|watch|next)/i.test(u.href)) {
									return p.then((resp) => { try { if (resp) resp.__nvirya_yt_target = true; } catch (e) {} return resp; });
								}
								return p;
							}
							let hasRange = false;
							try {
								const hdrs = (init && init.headers) || (input && typeof input === 'object' && input.headers);
								if (hdrs) {
									if (typeof hdrs.has === 'function') hasRange = hdrs.has('range') || hdrs.has('Range');
									else if (typeof hdrs === 'object') {
										for (const k in hdrs) { if (k.toLowerCase() === 'range') { hasRange = true; break; } }
									}
								}
							} catch (e) {}
							const active = config.enabled && !isDisabledHere();
							const streamRangeSafe = hasRange && !isExplicitAdUrl(u);
							const shouldBlock = active && !streamRangeSafe && (isAdUrl(u) || (config.strictMode && !isMediaStreamUrl(u.href) && RE_TRACKER.test(u.hostname)));
							recordNetworkRequest(u, 'fetch', shouldBlock);
							if (shouldBlock) {
								stats.inc('requests');
								log('BLOCK', 'network', 'fetch (smart spoofed 200 OK)', u.href);
								return Promise.resolve(createFakeFetchResponse(u.href, input, init));
							}
						}
					} catch (e) { log('ERROR', 'fetch', e && e.message); }
					return origFetch.apply(this, arguments).catch((err) => {
						if (url && !isEssentialWorkerRuntime(url) && !RE_TRANSLATOR_WHITELIST.test(url) && !isTranslatorWhitelistedRequest(url) && !isYouTubeWhitelistedRequest(url) && /(?:doubleclick|googlesyndication|googleadservices|pagead|adservice|adserver|outbrain|taboola|criteo|ads\.|favicon\.ico\?\d+$)/i.test(url)) {
							return createFakeFetchResponse(url, input, init);
						}
						throw err;
					});
				};
				try { Object.defineProperty(patched, '__nvirya', { value: true }); } catch (e) {}
				W.fetch = patched;
			}
		} catch (e) {}

		try {
			const XHR = W.XMLHttpRequest;
			if (XHR && XHR.prototype && !XHR.prototype.__nvirya_open) {
				const origOpen = XHR.prototype.open;
				const origSetRequestHeader = XHR.prototype.setRequestHeader;
				if (typeof origSetRequestHeader === 'function') {
					XHR.prototype.setRequestHeader = function(header, value) {
						try {
							const lk = String(header || '').toLowerCase();
							if (lk === 'accept') {
								this.__nvirya_accept = String(value || '');
							} else if (lk === 'range') {
								this.__nvirya_has_range = true;
							}
						} catch (e) {}
						if (this.__nvirya_blocked && this.__nvirya_explicit_ad) return;
						return origSetRequestHeader.apply(this, arguments);
					};
				}
				XHR.prototype.open = function(method, url) {
					this.__nvirya_blocked = false;
					this.__nvirya_explicit_ad = false;
					this.__nvirya_has_range = false;
					this.__nvirya_url = '';
					this.__nvirya_accept = '';
					try {
						const urlStr = String(url || '');
						if (isEssentialWorkerRuntime(urlStr)) {
							return origOpen.apply(this, arguments);
						}
						if (!RE_TRANSLATOR_WHITELIST.test(urlStr) && !isTranslatorWhitelistedRequest(urlStr) && !isYouTubeWhitelistedRequest(urlStr)) {
							const u = safeUrl(urlStr);
							if (u && !isEssentialWorkerRuntime(u) && !RE_TRANSLATOR_WHITELIST.test(u.href) && !isTranslatorWhitelistedRequest(u) && !isYouTubeWhitelistedRequest(u)) {
								this.__nvirya_url = u.href;
								this.__nvirya_explicit_ad = isExplicitAdUrl(u);
								const active = config.enabled && !isDisabledHere();
								const shouldBlock = active && (isAdUrl(u) || (config.strictMode && !isMediaStreamUrl(u.href) && RE_TRACKER.test(u.hostname)));
								recordNetworkRequest(u, 'xhr', shouldBlock);
								if (shouldBlock) {
									this.__nvirya_blocked = true;
									if (this.__nvirya_explicit_ad) {
										stats.inc('requests');
										log('BLOCK', 'network', 'xhr (smart spoofed 200 OK)', u.href);
									}
								}
							}
						}
					} catch (e) { log('ERROR', 'xhr', e && e.message); }
					if (this.__nvirya_blocked && this.__nvirya_explicit_ad) {
						try { return origOpen.call(this, method || 'GET', 'data:text/plain,'); } catch (e) { return; }
					}
					return origOpen.apply(this, arguments);
				};
				try { Object.defineProperty(XHR.prototype, '__nvirya_open', { value: true }); } catch (e) {}
				const origSend = XHR.prototype.send;
				XHR.prototype.send = function() {
					if (this.__nvirya_blocked && !this.__nvirya_explicit_ad) {
						const rt = String(this.responseType || '').toLowerCase();
						if (rt === 'arraybuffer' || rt === 'blob' || this.__nvirya_has_range) {
							this.__nvirya_blocked = false;
						} else {
							stats.inc('requests');
							log('BLOCK', 'network', 'xhr (smart spoofed 200 OK)', this.__nvirya_url || '');
						}
					}
					if (this.__nvirya_blocked) {
						const xhr = this;
						const kind = (xhr.responseType === 'json') ?
							'json' :
							detectMockResponseKind(xhr.__nvirya_url || '', null, null, xhr.__nvirya_accept || '');
						const jsonObj = { status: 'ok', success: true, data: [] };
						const bodyText = kind === 'json' ?
							JSON.stringify(jsonObj) :
							(kind === 'js' ? '/* Nvirya Stub OK */ window.canRunAds = true; window.admrlLoaded = true;' : '');
						const respVal = xhr.responseType === 'json' ? jsonObj : bodyText;
						try {
							Object.defineProperty(xhr, 'readyState', { configurable: true, get: () => 4 });
							Object.defineProperty(xhr, 'status', { configurable: true, get: () => 200 });
							Object.defineProperty(xhr, 'statusText', { configurable: true, get: () => 'OK' });
							Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => bodyText });
							Object.defineProperty(xhr, 'response', { configurable: true, get: () => respVal });
						} catch (e) {}
						setTimeout(() => {
							try {
								if (typeof xhr.onreadystatechange === 'function') xhr.onreadystatechange(new Event('readystatechange'));
								xhr.dispatchEvent(new Event('readystatechange'));
								if (typeof xhr.onload === 'function') xhr.onload(new Event('load'));
								xhr.dispatchEvent(new Event('load'));
								if (typeof xhr.onloadend === 'function') xhr.onloadend(new Event('loadend'));
								xhr.dispatchEvent(new Event('loadend'));
							} catch (err) {}
						}, 1);
						return;
					}
					return origSend.apply(this, arguments);
				};
			}
		} catch (e) {}

		try {
			if (typeof W.navigator.sendBeacon === 'function' && !W.navigator.sendBeacon.__nvirya) {
				const orig = W.navigator.sendBeacon;
				const patched = function(url, data) {
					try {
						const u = safeUrl(url);
						if (u && !RE_TRANSLATOR_WHITELIST.test(u.href) && !isTranslatorWhitelistedRequest(u) && !isYouTubeDomain(hostname) && !isYouTubeWhitelistedRequest(u)) {
							const active = config.enabled && !isDisabledHere();
							const shouldBlock = active && (isAdUrl(u) || (config.strictMode && RE_TRACKER.test(u.hostname)));
							recordNetworkRequest(u, 'beacon', shouldBlock);
							if (shouldBlock) {
								stats.inc('requests');
								log('BLOCK', 'beacon', u.href);
								return true;
							}
						}
					} catch (e) {}
					return orig.apply(this, arguments);
				};
				try { Object.defineProperty(patched, '__nvirya', { value: true }); } catch (e) {}
				try { W.navigator.sendBeacon = patched; } catch (e) {}
			}
		} catch (e) {}
	}

	const CANDIDATE_TAGS = new Set([
		'img', 'iframe', 'a', 'div', 'section', 'dialog', 'aside', 'ins', 'embed', 'object', 'script', 'span',
		'picture', 'source', 'figure'
	]);
	const NEVER_REMOVE_TAGS = new Set([
		'html', 'head', 'body', 'main', 'video', 'audio', 'form', 'input', 'button', 'nav', 'header', 'footer', 'script'
	]);
	const CLOSE_TOKEN_RE = /(?:^|[-_\s])(?:close|dismiss|btn[-_]?close|modal[-_]?close|popup[-_]?close|ad[-_]?close|dialog[-_]?close)(?:[-_\s]|$)/i;
	const CLOSE_ICON_TEXT_RE = /^(?:[\u00D7\u2715\u2716xX\u2297]|close)$/i;

	function attr(el, name) {
		try { return el.getAttribute ? el.getAttribute(name) : null; } catch (e) { return null; }
	}

	function classString(el) {
		const c = el.className;
		if (typeof c === 'string') return c;
		if (c && typeof c.baseVal === 'string') return c.baseVal;
		return attr(el, 'class') || '';
	}

	function extractSrcsetUrls(srcset) {
		if (!srcset || typeof srcset !== 'string') return [];
		const urls = [];
		const regex = /(?:^|,)\s*(data:[^,\s]+,[^\s]+|[^\s,]+)(?:\s+[^,]+)?/gi;
		let match;
		while ((match = regex.exec(srcset)) !== null) {
			const u = match[1].trim();
			if (u) urls.push(u);
		}
		return urls;
	}

	const RE_NEWS_ARTICLE_CONTEXT = /also[-_]?read|related|thumb|article|news|story|entry/i;

	function isNewsThumbnailContext(el) {
		let cur = el;
		let depth = 0;
		while (cur && cur.nodeType === 1 && depth < 6) {
			const tag = String(cur.tagName || '').toLowerCase();
			if (tag === 'article') return true;
			const idc = ((cur.id || '') + ' ' + classString(cur)).trim();
			if (idc && RE_NEWS_ARTICLE_CONTEXT.test(idc)) return true;
			cur = cur.parentElement;
			depth++;
		}
		return false;
	}

	function isMatchingAdBannerSize(el) {
		if (!el || el.nodeType !== 1) return false;
		if (isNewsThumbnailContext(el)) return false;

		const idc = ((el.id || '') + ' ' + classString(el)).trim();
		const styleAttr = attr(el, 'style') || '';
		if (RE_SIZING.test(idc) || RE_SIZING.test(styleAttr)) return true;

		if (/aspect-ratio\s*:\s*(?:300\/250|728\/90|320\/50|300\/100|320\/100|160\/600|300\/600|970\/250|970\/90|336\/280|468\/60|1\/1)/i.test(styleAttr)) {
			return true;
		}

		let w = parseInt(attr(el, 'width'), 10);
		let h = parseInt(attr(el, 'height'), 10);
		if (isNaN(w) || isNaN(h)) {
			try {
				const r = el.getBoundingClientRect();
				w = Math.round(r.width);
				h = Math.round(r.height);
			} catch (e) { return false; }
		}
		if (!w || !h) return false;

		return (
			(Math.abs(w - 300) <= 15 && Math.abs(h - 250) <= 15) ||
			(Math.abs(w - 728) <= 20 && Math.abs(h - 90) <= 15) ||
			(Math.abs(w - 320) <= 15 && Math.abs(h - 50) <= 12) ||
			(Math.abs(w - 300) <= 15 && Math.abs(h - 100) <= 15) ||
			(Math.abs(w - 320) <= 15 && Math.abs(h - 100) <= 15) ||
			(Math.abs(w - 160) <= 15 && Math.abs(h - 600) <= 25) ||
			(Math.abs(w - 300) <= 15 && Math.abs(h - 600) <= 25) ||
			(Math.abs(w - 970) <= 25 && Math.abs(h - 250) <= 20) ||
			(Math.abs(w - 970) <= 25 && Math.abs(h - 90) <= 15) ||
			(Math.abs(w - 336) <= 15 && Math.abs(h - 280) <= 15) ||
			(Math.abs(w - 468) <= 20 && Math.abs(h - 60) <= 15) ||
			(Math.abs(w - 250) <= 15 && Math.abs(h - 250) <= 15)
		);
	}

	function isResponsiveAdContainer(el) {
		if (!el || el.nodeType !== 1) return false;
		if (isProtectedPlayer(el) || hasProtectedCleanupContent(el)) return false;
		if (!isMatchingAdBannerSize(el)) return false;

		const links = el.tagName.toLowerCase() === 'a' ? [el] : (el.querySelectorAll ? el.querySelectorAll('a[href]') : []);
		if (!links.length) return false;

		let hasAdOrTrackingLink = false;
		for (let i = 0; i < Math.min(links.length, 3); i++) {
			const a = links[i];
			const u = safeUrl(a.href || attr(a, 'href'));
			if (!u) continue;
			if (isAdUrl(u)) { hasAdOrTrackingLink = true; break; }
			if (isUntrustedCrossSiteUrl(u) && RE_TRACKING_QUERY.test(u.search)) { hasAdOrTrackingLink = true; break; }
			const aIdc = ((a.id || '') + ' ' + classString(a)).trim();
			if (isUntrustedCrossSiteUrl(u) && RE_AD_TOKEN.test(aIdc)) { hasAdOrTrackingLink = true; break; }
		}
		if (!hasAdOrTrackingLink) return false;
		if (meaningfulText(el).length > 40) return false;
		return true;
	}

	function inspectNode(el) {
		if (!el || el.nodeType !== 1) return { action: 'ignore' };
		const tag = (el.tagName || '').toLowerCase();
		if (NEVER_REMOVE_TAGS.has(tag)) return { action: 'ignore' };
		if (isProtectedPlayer(el) || isLegitimateMediaPreview(el) || isCaptchaOrTurnstileElement(el)) return { action: 'ignore' };

		if (el.__nvirya_spoof_img) return { action: 'ignore' };
		const isGooglePage = isGoogleCoreHost(hostname);
		if (tag === 'img' || tag === 'picture' || tag === 'source') {
			if (isGooglePage) return { action: 'ignore' };
			const mediaSrc = attr(el, 'src') || attr(el, 'data-src') || attr(el, 'srcset') || '';
			if (mediaSrc && /(?:gstatic\.com|googleusercontent\.com|google\.[a-z.]+)/i.test(mediaSrc)) {
				return { action: 'ignore' };
			}
		}
		if (isGooglePage && (attr(el, 'data-ved') !== null || attr(el, 'jsaction') !== null || attr(el, 'jscontroller') !== null || attr(el, 'jsname') !== null)) {
			return { action: 'ignore' };
		}

		// <picture>
		if (tag === 'picture') {
			let hasAd = false;
			const childMedia = el.querySelectorAll ? el.querySelectorAll('source, img') : [];
			for (let i = 0; i < childMedia.length; i++) {
				const cm = childMedia[i];
				const src = attr(cm, 'src') || attr(cm, 'data-src') || '';
				if (src) {
					const u = safeUrl(src);
					if (u && isAdUrl(u)) { hasAd = true; break; }
				}
				const srcset = attr(cm, 'srcset') || attr(cm, 'data-srcset') || '';
				if (srcset) {
					const urls = extractSrcsetUrls(srcset);
					for (let k = 0; k < urls.length; k++) {
						const u = safeUrl(urls[k]);
						if (u && isAdUrl(u)) { hasAd = true; break; }
					}
					if (hasAd) break;
				}
			}
			if (hasAd) return { action: 'remove', reason: 'ad-picture-srcset' };
		}

		// Handle <source> tag inside <picture>
		if (tag === 'source') {
			const p = el.parentElement;
			if (p && p.tagName && p.tagName.toLowerCase() === 'picture') {
				const srcset = attr(el, 'srcset') || attr(el, 'data-srcset') || '';
				const src = attr(el, 'src') || '';
				let hasAd = false;
				if (src) {
					const u = safeUrl(src);
					if (u && isAdUrl(u)) hasAd = true;
				}
				if (!hasAd && srcset) {
					const urls = extractSrcsetUrls(srcset);
					for (let k = 0; k < urls.length; k++) {
						const u = safeUrl(urls[k]);
						if (u && isAdUrl(u)) { hasAd = true; break; }
					}
				}
				if (hasAd) {
					applyAction(p, 'remove', 'ad-picture-srcset');
					return { action: 'ignore' };
				}
			}
			return { action: 'ignore' };
		}

		const idc = ((el.id || '') + ' ' + classString(el)).trim();
		const rawSrc = attr(el, 'src') || '';
		const lazySrc = attr(el, 'data-src') || attr(el, 'data-original') || attr(el, 'data-lazy-src') || attr(el, 'data-src-retina') || '';
		const src = rawSrc || lazySrc;
		const href = attr(el, 'href') || '';
		const style = attr(el, 'style') || '';

		if (src && !src.startsWith('data:')) {
			const u = safeUrl(src);
			if (u && isAdUrl(u)) return { action: 'remove', reason: 'ad-url' };
		}
		if (href) {
			const u = safeUrl(href);
			if (u && isAdUrl(u)) return { action: 'remove', reason: 'ad-href' };
		}
		if (tag === 'iframe') {
			const sb = attr(el, 'sandbox') || '';
			const hasEscape = /allow-popups-to-escape-sandbox|allow-top-navigation(?:-to-custom-protocols)?/i.test(sb);
			const hasSameOrigin = /allow-same-origin/i.test(sb);
			if (hasEscape && !hasSameOrigin) return { action: 'remove', reason: 'sandbox-escape' };
		}

		if (tag === 'img') {
			if (lazySrc) {
				const realUrl = safeUrl(lazySrc);
				if (realUrl) {
					if (isAdUrl(realUrl)) return { action: 'remove', reason: 'ad-lazy-src' };
					return { action: 'ignore' };
				}
			}

			const srcset = attr(el, 'srcset') || attr(el, 'data-srcset') || '';
			if (srcset) {
				const urls = extractSrcsetUrls(srcset);
				for (let k = 0; k < urls.length; k++) {
					const u = safeUrl(urls[k]);
					if (u && isAdUrl(u)) {
						const p = el.parentElement;
						if (p && p.tagName && p.tagName.toLowerCase() === 'picture') {
							applyAction(p, 'remove', 'ad-picture-srcset');
							return { action: 'ignore' };
						}
						return { action: 'remove', reason: 'ad-srcset-url' };
					}
				}
			}

			let anchor = el.parentElement;
			let depth = 0;
			while (anchor && anchor.nodeType === 1 && depth < 4) {
				if (anchor.tagName && anchor.tagName.toLowerCase() === 'a') break;
				anchor = anchor.parentElement;
				depth++;
			}
			if (anchor && anchor.tagName && anchor.tagName.toLowerCase() === 'a') {
				const aHref = anchor.href || attr(anchor, 'href') || '';
				const u = safeUrl(aHref);
				if (u) {
					if (sameRootDomain(u.hostname, hostname) && !isAdUrl(u)) {
						return { action: 'ignore' };
					}
					if (rawSrc && rawSrc.startsWith('data:image/') && !sameRootDomain(u.hostname, hostname)) {
						const adLink = isAdUrl(u);
						const crossTracking = isUntrustedCrossSiteUrl(u) && RE_TRACKING_QUERY.test(u.search);
						const aIdc = ((anchor.id || '') + ' ' + classString(anchor)).trim();
						if (adLink || crossTracking || (isUntrustedCrossSiteUrl(u) && RE_AD_TOKEN.test(aIdc))) {
							applyAction(anchor, 'remove', 'data-uri-ad-anchor');
							return { action: 'ignore' };
						}
					}
				}
			}

			if (isNewsThumbnailContext(el)) {
				return { action: 'ignore' };
			}
		}

		if ((tag === 'div' || tag === 'section' || tag === 'aside' || tag === 'figure' || tag === 'a' || tag === 'ins') && isResponsiveAdContainer(el)) {
			return { action: 'remove', reason: 'responsive-ad-container' };
		}

		let signals = 0;
		let reason = '';
		if (idc && RE_AD_TOKEN.test(idc)) {
			signals++;
			reason = reason || 'ad-token';
		}
		if (RE_SIZING.test(src) || RE_SIZING.test(idc) || RE_SIZING.test(style)) {
			signals++;
			reason = reason || 'ad-sizing';
		}

		if (tag === 'img') {
			const w = el.naturalWidth || el.width || 0;
			const h = el.naturalHeight || el.height || 0;
			if (w === 1 && h === 1) {
				signals++;
				reason = reason || 'tracking-pixel';
			}
		}

		if (signals >= 2) return { action: 'remove', reason };
		if (signals === 1 && !config.strictMode && tag === 'iframe') return { action: 'hide', reason };
		if (signals >= 1 && config.strictMode) return { action: 'hide', reason };
		return { action: 'ignore' };
	}

	function isSuspiciousOverlay(el) {
		return isInvisibleTrap(el);
	}

	const RE_DEVTOOLS_NODE = /(?:^|[\s_-])(?:eruda|eruda-[a-z0-9_-]+|__chobitsu-hide__|vconsole|vc-[a-z0-9_-]+)(?:$|[\s_-])/i;

	function hasNviryaAncestor(el) {
		if (!el) return false;
		let cur = el,
			depth = 0;
		while (cur && depth < 20) {
			if (cur.nodeType === 1) {
				if (attr(cur, 'data-nvirya-ui') !== null || attr(cur, 'data-nvirya-picker') !== null) return true;
				const idc = ((cur.id || '') + ' ' + classString(cur)).trim();
				if (idc && RE_DEVTOOLS_NODE.test(idc)) return true;
			}
			if (cur.host && cur.host.nodeType === 1) {
				cur = cur.host;
			} else {
				cur = cur.parentElement || cur.parentNode;
			}
			depth++;
		}
		return false;
	}

	function isNviryaNode(el) {
		if (!el || el.nodeType !== 1) return false;
		const tag = String(el.tagName || '').toLowerCase();
		if (tag === 'html' || tag === 'body' || tag === 'head') return false;
		if (hasNviryaAncestor(el)) return true;
		try {
			const rootNode = el.getRootNode && el.getRootNode();
			if (rootNode && rootNode.host && attr(rootNode.host, 'data-nvirya-ui') !== null) return true;
		} catch (e) {}
		try {
			return !!(el.querySelector && el.querySelector('[data-nvirya-ui],[data-nvirya-picker]'));
		} catch (e) { return false; }
	}

	const trapQueue = [];
	const trapQueued = new WeakSet();
	let trapObserver = null;
	let trapFlushScheduled = false;
	let scrollBaseline = new WeakMap();
	let scrollOverrideStyles = new WeakMap();
	let scrollUnlockTimers = [];

	function isProtectedTrapSurface(el) {
		if (!el || el.nodeType !== 1 || hasNviryaAncestor(el)) return true;
		const tag = String(el.tagName || '').toLowerCase();
		if (tag === 'iframe') return false;

		const safeTags = /^(?:nav|header|footer|main|dialog|video|audio|canvas|svg|form|input|select|textarea|button)$/i;
		let isHighZFloating = false;
		try {
			const elStyle = W.getComputedStyle ? W.getComputedStyle(el) : null;
			if (elStyle) {
				const elZ = parseInt(elStyle.zIndex, 10);
				isHighZFloating = elStyle.position === 'fixed' || (elStyle.position === 'absolute' && isFinite(elZ) && elZ >= 20);
			}
		} catch (e) {}
		let cur = el,
			depth = 0;
		while (cur && cur.nodeType === 1 && depth++ < 10) {
			const curTag = String(cur.tagName || '').toLowerCase();
			const allowThroughMain = isHighZFloating && cur !== el && curTag === 'main';
			if (!allowThroughMain && (cur === el || !/^(?:html|body)$/i.test(curTag)) && safeTags.test(curTag)) return true;
			if (attr(cur, 'data-nvirya-safe') !== null || attr(cur, 'data-nvirya-ui') !== null ||
				attr(cur, 'data-nvirya-picker') !== null) return true;
			const role = (attr(cur, 'role') || '').toLowerCase();
			if (/^(?:dialog|alertdialog|menu|menubar|navigation|button|link|listbox|combobox|search)$/.test(role)) {
				if (!isAdEvidence(cur)) return true;
			}
			if (isGoogleCoreHost(hostname) && (attr(cur, 'jsaction') !== null || attr(cur, 'jscontroller') !== null || attr(cur, 'jsname') !== null || attr(cur, 'data-ved') !== null)) return true;
			const mark = ((cur.id || '') + ' ' + classString(cur)).toLowerCase();
			if (/(?:^|[\s_-])(?:navbar|navigation|nav-menu|drawer|sidebar|menu|cookie-consent|login|signin|auth)(?:$|[\s_-])/.test(mark)) return true;
			cur = cur.parentElement;
		}
		return false;
	}

	function isAdEvidence(el) {
		if (!el || el.nodeType !== 1) return false;
		const mark = ((el.id || '') + ' ' + classString(el)).trim();
		if (RE_AD_TOKEN.test(mark)) return true;
		const src = attr(el, 'src') || attr(el, 'data-src') || '';
		if (src && isAdUrl(safeUrl(src))) return true;
		const href = attr(el, 'href') || '';
		if (href && isAdUrl(safeUrl(href))) return true;
		return false;
	}

	const RE_SAFE_TEXT_TAGS = /^(?:p|span|h1|h2|h3|h4|h5|h6|li|td|tr|b|strong|i|em|code|pre|small|sub|sup)$/i;
	const SAFE_CONTENT_CONTAINER_SELECTOR = 'article, main, #content, .mw-parser-output, .entry-content, .post-content, #wiki-content';
	const HIGH_RISK_TRAP_SELECTOR = 'iframe, div[style*="fixed" i], div[style*="absolute" i], div[style*="z-index" i], a[target="_blank" i]';

	function isHighRiskTrapElement(el, tag) {
		if (!el || el.nodeType !== 1) return false;
		const t = tag || String(el.tagName || '').toLowerCase();
		if (t === 'iframe') return true;
		if (t === 'a') {
			return String(attr(el, 'target') || '').trim().toLowerCase() === '_blank';
		}
		if (t === 'div' || t === 'section' || t === 'aside' || t === 'ins') {
			const styleAttr = String(attr(el, 'style') || '');
			if (/(?:fixed|absolute|z-index)/i.test(styleAttr)) return true;
		}
		return false;
	}

	const RE_PREVIEW_KEYWORDS = /(?:preview|trailer|thumb|hover|preload|mediabook|videopreview|stream-preview|snapshot)/i;
	const RE_CARD_CONTAINER = /(?:^|[\s_-])(?:video[-_]?box|thumb[-_]?block|videoblock|cam[-_]?item|room[-_]?card|video[-_]?card|item[-_]?video|thumb[-_]?container|media[-_]?card)(?:$|[\s_-])/i;

	function isLegitimateMediaPreview(node) {
		if (!node || node.nodeType !== 1) return false;
		if (node.hasAttribute && node.getAttribute('data-nvirya-safe-preview') === '1') return true;

		if (isYouTubeDomain(hostname)) {
			if (node.id === 'video-preview' || (node.closest && node.closest('ytd-thumbnail, ytm-thumbnail-cover, ytd-rich-item-renderer, ytm-media-item, ytd-video-preview, #video-preview, .ytp-inline-preview-ui, ytm-reel-item-renderer'))) {
				try { node.setAttribute('data-nvirya-safe-preview', '1'); } catch (e) {}
				return true;
			}
		}

		const tag = String(node.tagName || '').toLowerCase();
		const isMediaEl = tag === 'video' || tag === 'canvas' || tag === 'img';
		const videoEl = tag === 'video' ? node : (node.querySelector ? node.querySelector('video') : null);

		if (isMediaEl || videoEl) {
			const targetVideo = videoEl || (tag === 'video' ? node : null);
			if (targetVideo) {
				const isMuted = targetVideo.muted === true || targetVideo.hasAttribute('muted') || targetVideo.hasAttribute('loop') || targetVideo.hasAttribute('playsinline');
				let isSmallCard = false;
				try {
					const r = targetVideo.getBoundingClientRect();
					const vw = W.innerWidth || D.documentElement.clientWidth || 800;
					const vh = W.innerHeight || D.documentElement.clientHeight || 600;
					if (r.width > 0 && r.height > 0 && r.width < vw * 0.6 && r.height < vh * 0.6) {
						isSmallCard = true;
					}
				} catch (e) {}

				if (isMuted && isSmallCard) {
					try {
						node.setAttribute('data-nvirya-safe-preview', '1');
						if (targetVideo !== node) targetVideo.setAttribute('data-nvirya-safe-preview', '1');
					} catch (e) {}
					return true;
				}
			}

			const idc = ((node.id || '') + ' ' + classString(node)).trim();
			const src = (node.getAttribute && (node.getAttribute('src') || node.getAttribute('data-src'))) || '';
			if (RE_PREVIEW_KEYWORDS.test(idc) || RE_PREVIEW_KEYWORDS.test(src)) {
				try { node.setAttribute('data-nvirya-safe-preview', '1'); } catch (e) {}
				return true;
			}

			try {
				const card = node.closest && node.closest('li, article, .video-box, .thumb-block, .videoblock, .cam-item, .room-card, [data-video-id], [data-id]');
				if (card) {
					const idcCard = ((card.id || '') + ' ' + classString(card)).trim();
					if (RE_CARD_CONTAINER.test(idcCard) || card.hasAttribute('data-video-id') || card.hasAttribute('data-id')) {
						try { node.setAttribute('data-nvirya-safe-preview', '1'); } catch (e) {}
						return true;
					}
				}
			} catch (e) {}
		}

		try {
			const anchor = node.closest && node.closest('a');
			if (anchor) {
				const hasThumbnail = anchor.querySelector('img, video, canvas');
				if (hasThumbnail && (isLegitimateMediaPreview(hasThumbnail) || isNewsThumbnailContext(anchor))) {
					const idcNode = ((node.id || '') + ' ' + classString(node)).trim();
					if (RE_PREVIEW_KEYWORDS.test(idcNode)) {
						try { node.setAttribute('data-nvirya-safe-preview', '1'); } catch (e) {}
						return true;
					}
				}
			}
		} catch (e) {}

		return false;
	}

	const RE_AD_LABEL_ONLY = /^(?:advertisement|sponsored|quảng cáo|ad|ads|tài trợ|advertisements|promoted)$/i;
	const RE_AD_WRAPPER_IDENTIFIER = /(?:^|[-_])(?:ad|ads|adv|ad[-_]?banner|ad[-_]?wrapper|ad[-_]?slot|ad[-_]?box|ad[-_]?container|ad[-_]?unit|sponsor|dfp|gpt[-_]?ad)(?:$|[-_])/i;
	const RE_MAIN_CONTENT_TAGS = /^(?:p|h1|h2|h3|h4|h5|h6|article|main|form|input|select|textarea|table)$/i;

	function collapseEmptyAdAncestors(adNode) {
		if (!adNode || !adNode.parentElement || isSearchEngineDomain(hostname)) return;
		let parent = adNode.parentElement;
		let depth = 0;
		while (parent && depth < 4) {
			const tag = String(parent.tagName || '').toLowerCase();
			if (tag === 'body' || tag === 'html' || tag === 'main' || tag === 'article' || parent.id === 'content' || parent.id === 'app' || parent.id === '__next' || parent.id === 'root' || parent.id === 'rso' || parent.id === 'botstuff' || parent.id === 'search' || parent.id === 'center_col') break;
			if (isNviryaNode(parent) || isProtectedPlayer(parent) || isLegitimateMediaPreview(parent) || isCaptchaOrTurnstileElement(parent)) break;

			const hasLegitVideo = parent.querySelector && parent.querySelector('video') && !isAdUrl(safeUrl(parent.querySelector('video').src));
			if (hasLegitVideo) break;

			const txt = String(parent.innerText || parent.textContent || '').trim();
			const isShortText = txt.length < 25;
			const isAdLabelOnly = RE_AD_LABEL_ONLY.test(txt);
			if (!isShortText && !isAdLabelOnly) break;

			let hasMainTags = false;
			if (parent.querySelector && parent.querySelector('p, h1, h2, h3, h4, h5, h6, article, main, form, input:not([type="hidden"]), select, textarea, table')) {
				hasMainTags = true;
			}
			if (hasMainTags) break;

			const idc = ((parent.id || '') + ' ' + classString(parent)).trim();
			const isAdWrap = RE_AD_WRAPPER_IDENTIFIER.test(idc);

			if (isAdLabelOnly || (isShortText && isAdWrap)) {
				try {
					parent.style.setProperty('display', 'none', 'important');
					parent.style.setProperty('height', '0px', 'important');
					parent.style.setProperty('min-height', '0px', 'important');
					parent.style.setProperty('max-height', '0px', 'important');
					parent.style.setProperty('margin', '0px', 'important');
					parent.style.setProperty('padding', '0px', 'important');
					parent.style.setProperty('border', 'none', 'important');
					parent.style.setProperty('visibility', 'hidden', 'important');
					parent.setAttribute('data-nvirya-collapsed', '1');
				} catch (e) {}
			}
			parent = parent.parentElement;
			depth++;
		}
	}

	function isCornerTriangleOrBadgeAd(el, style, rect, vh) {
		if (!el || !style || !rect) return false;
		if (style.position !== 'fixed') return false;
		// Small bottom-left corner element (<= 96x96)
		if (rect.left > 24 || (vh - rect.bottom) > 24) return false;
		if (rect.width > 96 || rect.height > 96) return false;
		if (rect.width <= 0 && rect.height <= 0) return false;
		// Never hide legitimate interactive controls with real labels
		const txt = meaningfulText(el);
		if (txt.length >= 12) return false;
		// Case 1: Pure CSS multi-colored border triangle (zero-box or tiny-box with large borders)
		const bw = [
			parseFloat(style.borderTopWidth) || 0,
			parseFloat(style.borderRightWidth) || 0,
			parseFloat(style.borderBottomWidth) || 0,
			parseFloat(style.borderLeftWidth) || 0
		];
		const thickBorders = bw.filter(w => w >= 12).length;
		if (thickBorders >= 2) {
			const colors = new Set([style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor].filter(c => c && !/transparent|rgba\(0,\s*0,\s*0,\s*0\)/i.test(c)));
			if (colors.size >= 1) return true;
		}
		// Case 2: Corner AdChoices / AdSense / Cookiebot / CMP / peel-ad badge with SVG or ad marker
		const idCls = ((el.id || '') + ' ' + classString(el) + ' ' + (attr(el, 'aria-label') || '')).toLowerCase();
		if (/(?:adchoices|adsbygoogle|funding|cookiebot|cybot|corner[-_]?ad|peel[-_]?ad|fc-monetization|privacy[-_]?badge|consent[-_]?badge|didomi[-_]?icon|onetrust[-_]?floating)/i.test(idCls)) {
			return true;
		}
		// Case 3: Multi-color SVG triangle/polygon pinned to bottom-left corner with <= 64px size
		if (rect.width <= 68 && rect.height <= 68 && el.querySelectorAll) {
			const polys = el.querySelectorAll('svg polygon, svg path[fill]');
			if (polys.length >= 2) {
				const fills = new Set();
				for (let i = 0; i < Math.min(polys.length, 8); i++) {
					const fl = (polys[i].getAttribute('fill') || '').trim().toLowerCase();
					if (fl && fl !== 'none' && fl !== 'currentcolor') fills.add(fl);
				}
				if (fills.size >= 2) return true;
			}
		}
		return false;
	}

	const RE_AD_PLACEHOLDER_LABEL = /^(?:advertisement|advertisements|sponsored|sponsored\s+(?:ad|content)|ad|ads|quảng\s*cáo|publicité|anzeige|広告|广告)$/i;

	function sweepAdPlaceholderBoxes(root) {
		if (isDisabledHere() || isYouTubeDomain(hostname) || isSearchEngineDomain(hostname) || isFastPathTierA(hostname)) return;
		// Neutralize cross-site <meta http-equiv="refresh"> auto-redirects
		try {
			const metas = D.querySelectorAll('meta[http-equiv="refresh" i]');
			for (let m = 0; m < metas.length; m++) {
				const content = attr(metas[m], 'content') || '';
				const match = content.match(/url\s*=\s*['"]?([^'"\s;]+)/i);
				if (match && match[1]) {
					const mu = safeUrl(match[1]);
					if (mu && shouldBlockRedirectUrl(mu, true)) {
						metas[m].remove();
						recordBlocked('redirect', 'meta-refresh', mu.href);
					}
				}
			}
		} catch (e) {}

		const scope = (root && root.querySelectorAll) ? root : D;
		let nodes;
		try { nodes = scope.querySelectorAll('div, section, aside, span, p, ins, figure'); } catch (e) { return; }
		const lim = Math.min(nodes.length, 320);
		for (let i = 0; i < lim; i++) {
			const el = nodes[i];
			if (!el || isNviryaNode(el) || el.hasAttribute('data-nvirya-hidden') || el.hasAttribute('data-nvirya-collapsed')) continue;
			if (isProtectedPlayer(el) || hasProtectedPlayerContent(el) || hasFormControls(el)) continue;
			const rawTxt = (el.textContent || '').replace(/\s+/g, ' ').trim();
			let matchedLabel = (rawTxt && rawTxt.length <= 28 && RE_AD_PLACEHOLDER_LABEL.test(rawTxt)) ? rawTxt : '';
			if (!matchedLabel) {
				const cls = classString(el);
				if (/(?:\bm-gam\b|m-gam__container|m-gam__placeholder|gam__placeholder|gam__container)/i.test(cls)) {
					matchedLabel = 'm-gam';
				}
			}
			if (!matchedLabel && rawTxt.length === 0) {
				const ariaLbl = (attr(el, 'aria-label') || attr(el, 'data-label') || attr(el, 'data-ad-label') || '').trim();
				if (ariaLbl && RE_AD_PLACEHOLDER_LABEL.test(ariaLbl)) matchedLabel = ariaLbl;
			}
			if (!matchedLabel && rawTxt.length === 0) {
				try {
					const bef = String(W.getComputedStyle(el, '::before').content || '').replace(/^['"]|['"]$/g, '').trim();
					const aft = String(W.getComputedStyle(el, '::after').content || '').replace(/^['"]|['"]$/g, '').trim();
					if (bef && bef !== 'none' && bef !== 'normal' && RE_AD_PLACEHOLDER_LABEL.test(bef)) matchedLabel = bef;
					else if (aft && aft !== 'none' && aft !== 'normal' && RE_AD_PLACEHOLDER_LABEL.test(aft)) matchedLabel = aft;
				} catch (e) {}
			}
			if (!matchedLabel) continue;
			if (el.querySelector && el.querySelector('article, main, nav, header, footer, h1, form, input, video, audio')) continue;

			// Walk up up to 4 empty/label-only wrapper containers so the entire gray Advertisement box collapses
			let target = el;
			let p = el.parentElement;
			let steps = 0;
			while (p && p.nodeType === 1 && steps < 4) {
				const pTag = String(p.tagName || '').toLowerCase();
				if (/^(?:html|body|main|article|header|footer|nav)$/.test(pTag)) break;
				if (isNviryaNode(p) || hasFormControls(p) || hasProtectedPlayerContent(p)) break;
				if (p.querySelector && p.querySelector('article, main, nav, header, footer, h1, form, input, video, audio')) break;
				const pTxt = (p.textContent || '').replace(/\s+/g, ' ').trim();
				if (pTxt.length > 0 && !RE_AD_PLACEHOLDER_LABEL.test(pTxt)) break;
				const pr = p.getBoundingClientRect ? p.getBoundingClientRect() : null;
				if (pr && pr.height > 720) break;
				target = p;
				p = p.parentElement;
				steps++;
			}

			try {
				target.style.setProperty('display', 'none', 'important');
				target.style.setProperty('height', '0px', 'important');
				target.style.setProperty('min-height', '0px', 'important');
				target.style.setProperty('margin', '0px', 'important');
				target.style.setProperty('padding', '0px', 'important');
				target.setAttribute('data-nvirya-hidden', 'ad-placeholder');
				target.setAttribute('data-nvirya-collapsed', '1');
				state.hiddenNodes.add(target);
				stats.inc('hidden');
				log('BLOCK', 'cosmetic', 'Collapsed Advertisement placeholder box:', rawTxt);
			} catch (e) {}
		}
		sweepBannerSpots(root);
	}

	function collapseEmptyBannerAncestors(el, reason) {
		let target = el;
		let p = el && el.parentElement;
		let steps = 0;
		while (p && p.nodeType === 1 && steps < 4) {
			const pTag = String(p.tagName || '').toLowerCase();
			if (/^(?:html|body|main|article|header|footer|nav)$/.test(pTag)) break;
			if (isNviryaNode(p) || hasFormControls(p) || hasProtectedPlayerContent(p) || isProtectedPlayer(p)) break;
			if (p.querySelector && p.querySelector('article, main, nav, header, footer, h1, h2, form, input, textarea, select, video, audio')) break;
			const pTxt = (p.textContent || '').replace(/\s+/g, ' ').trim();
			if (pTxt.length > 0 && !RE_AD_PLACEHOLDER_LABEL.test(pTxt)) break;
			// Ensure every child element is either target, already hidden/collapsed, or another ad-spot/iframe
			let hasOtherVisibleContent = false;
			try {
				const ch = p.children || [];
				for (let ci = 0; ci < ch.length; ci++) {
					const c = ch[ci];
					if (c === target || c.hasAttribute('data-nvirya-hidden') || c.hasAttribute('data-nvirya-collapsed')) continue;
					const cTag = String(c.tagName || '').toLowerCase();
					if (cTag === 'script' || cTag === 'style' || cTag === 'noscript') continue;
					const cId = String(c.id || '');
					if (cId && /^(?:__clb-spot_|exo_|asg_|ad-spot)/i.test(cId)) continue;
					if (c.querySelector && c.querySelector('[id^="__clb-spot_"], [data-nvirya-hidden], [data-nvirya-collapsed], iframe[sandbox*="allow-popups-to-escape-sandbox"]')) {
						const cTxt = (c.textContent || '').replace(/\s+/g, ' ').trim();
						if (!cTxt || RE_AD_PLACEHOLDER_LABEL.test(cTxt)) continue;
					}
					const ccs = W.getComputedStyle ? W.getComputedStyle(c) : null;
					if (ccs && (ccs.display === 'none' || ccs.visibility === 'hidden')) continue;
					hasOtherVisibleContent = true;
					break;
				}
			} catch (e) {}
			if (hasOtherVisibleContent) break;
			const pr = p.getBoundingClientRect ? p.getBoundingClientRect() : null;
			if (pr && pr.height > 720) break;
			target = p;
			p = p.parentElement;
			steps++;
		}
		try {
			target.style.setProperty('display', 'none', 'important');
			target.style.setProperty('visibility', 'hidden', 'important');
			target.style.setProperty('height', '0px', 'important');
			target.style.setProperty('min-height', '0px', 'important');
			target.style.setProperty('margin', '0px', 'important');
			target.style.setProperty('padding', '0px', 'important');
			target.style.setProperty('pointer-events', 'none', 'important');
			target.setAttribute('data-nvirya-hidden', reason || 'banner-spot');
			target.setAttribute('data-nvirya-collapsed', '1');
			state.hiddenNodes.add(target);
			stats.inc('hidden');
		} catch (e) {}
		return target;
	}

	function sweepBannerSpots(root) {
		if (isDisabledHere() || isYouTubeDomain(hostname) || isSearchEngineDomain(hostname) || isFastPathTierA(hostname)) return;
		const scope = (root && root.querySelectorAll) ? root : D;

		// 1) Explicit ad-spot containers (__clb-spot_*, ExoClick, AdSpyglass, data-zoneid, etc.)
		try {
			const spotSel = '[id^="__clb-spot_"], [id*="-spot_"][id$="_container"], ins[class^="eas"], ins[data-zoneid], div[data-zoneid], [data-ad-zone], [data-spot-id], [data-banner-id], [data-exo-zone], [data-cl-spot], [data-adspyglass], iframe[id^="exo_"], iframe[id^="asg_"]';
			const spots = scope.querySelectorAll(spotSel);
			for (let i = 0; i < Math.min(spots.length, 120); i++) {
				const el = spots[i];
				if (!el || isNviryaNode(el) || el.hasAttribute('data-nvirya-collapsed') || isProtectedPlayer(el)) continue;
				if (String(el.tagName || '').toLowerCase() === 'iframe') {
					try { el.removeAttribute('src'); el.removeAttribute('srcdoc'); } catch (e) {}
				}
				el.setAttribute('data-nvirya-hidden', 'banner-spot');
				collapseEmptyBannerAncestors(el, 'banner-spot');
				log('BLOCK', 'banner', 'Neutralized ad-spot container:', el.id || el.tagName);
			}
		} catch (e) {}

		// 2) Src-less / about:blank / sandbox-escape IAB banner iframes (protects fullscreen video embeds)
		try {
			const iframes = scope.querySelectorAll('iframe');
			for (let i = 0; i < Math.min(iframes.length, 100); i++) {
				const ifr = iframes[i];
				if (!ifr || isNviryaNode(ifr) || ifr.hasAttribute('data-nvirya-hidden') || isProtectedPlayer(ifr)) continue;
				const src = String((ifr.getAttribute && ifr.getAttribute('src')) || ifr.src || '').trim();
				const sb = String((ifr.getAttribute && ifr.getAttribute('sandbox')) || '').toLowerCase();
				const scrolling = String((ifr.getAttribute && ifr.getAttribute('scrolling')) || '').toLowerCase();
				let isBanner = isAdSpotIframe(ifr);
				if (!isBanner && (!src || src === 'about:blank')) {
					const stW = parseInt(ifr.style && ifr.style.width, 10) || parseInt(ifr.getAttribute('width'), 10) || 0;
					const stH = parseInt(ifr.style && ifr.style.height, 10) || parseInt(ifr.getAttribute('height'), 10) || 0;
					const rect = (!stW || !stH) && ifr.getBoundingClientRect ? ifr.getBoundingClientRect() : null;
					const w = stW || (rect ? Math.round(rect.width) : 0);
					const h = stH || (rect ? Math.round(rect.height) : 0);
					const dimKey = `${w}x${h}`;
					if (IAB_AD_SIZES.has(dimKey) && (scrolling === 'no' || sb.includes('allow-popups'))) {
						isBanner = true;
					}
				}
				if (isBanner) {
					try { ifr.removeAttribute('src'); ifr.removeAttribute('srcdoc'); } catch (e) {}
					ifr.setAttribute('data-nvirya-hidden', 'banner-iframe');
					collapseEmptyBannerAncestors(ifr, 'banner-iframe');
					log('BLOCK', 'banner', 'Removed sandbox/IAB banner iframe:', ifr.id || src || 'src-less');
				}
			}
		} catch (e) {}

		// 3) Fixed sticky bottom/top ad banner strips
		try {
			const vh = W.innerHeight || 768;
			const bodyChildren = (D.body && D.body.children) ? D.body.children : [];
			for (let i = 0; i < Math.min(bodyChildren.length, 80); i++) {
				const el = bodyChildren[i];
				if (!el || el.nodeType !== 1 || isNviryaNode(el) || el.hasAttribute('data-nvirya-hidden')) continue;
				if (isProtectedPlayer(el) || hasProtectedPlayerContent(el) || hasFormControls(el)) continue;
				const tag = String(el.tagName || '').toLowerCase();
				if (/^(?:script|style|link|meta|header|nav|main|footer)$/.test(tag)) continue;
				if (el.querySelector && el.querySelector('nav, header, form, input, video, audio')) continue;
				const cs = W.getComputedStyle ? W.getComputedStyle(el) : null;
				if (!cs || cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
				const z = parseInt(cs.zIndex, 10) || 0;
				if (z < 99) continue;
				const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
				if (!r || r.height < 28 || r.height > 140) continue;
				const nearEdge = r.top <= 16 || (vh - r.bottom) <= 16;
				if (!nearEdge) continue;
				let hasAdSignal = Boolean(el.querySelector && el.querySelector('[id^="__clb-spot_"], iframe[sandbox*="allow-popups-to-escape-sandbox"], [data-zoneid], [data-ad-zone]'));
				if (!hasAdSignal && el.querySelectorAll) {
					const links = el.querySelectorAll('a[href]');
					for (let li = 0; li < Math.min(links.length, 8); li++) {
						const lu = safeUrl(links[li].href || '');
						if (lu && isAdUrl(lu)) { hasAdSignal = true; break; }
					}
				}
				if (hasAdSignal) {
					el.setAttribute('data-nvirya-hidden', 'sticky-banner');
					el.style.setProperty('display', 'none', 'important');
					el.style.setProperty('visibility', 'hidden', 'important');
					el.style.setProperty('pointer-events', 'none', 'important');
					state.hiddenNodes.add(el);
					stats.inc('hidden');
					log('BLOCK', 'banner', 'Removed fixed sticky ad banner strip');
				}
			}
		} catch (e) {}
	}

	const RE_FAKE_CAPTCHA_TEXT = /(?:\be-captcha\b|animation-shufflebox|\[\[OUT_URL\]\]|data-onopen|nhấp\s+vào\s+cho\s+phép\s+nếu\s+bạn\s+không\s+phải\s+là\s+robot|nhấn\s+cho\s+phép\s+để\s+tiếp\s+tục|nhấn\s+allow\s+để\s+(?:xác\s+minh|tiếp\s+tục)|bật\s+thông\s+báo\s+để\s+(?:tiếp\s+tục|xem|tải)|thêm\s+một\s+bước\s+nữa[\s\S]{0,160}captcha|vui\s+lòng\s+vượt\s+qua\s+captcha|xác\s+minh\s+bạn\s+là\s+người\s+thật|bạn\s+đã\s+đủ\s+18\s+tuổi\s+chưa|trang\s+này\s+chứa\s+nội\s+dung\s+giới\s+hạn\s+độ\s+tuổi|để\s+truy\s+cập\s+trang\s+này,?\s+bạn\s+cần\s+cài\s+đặt\s+ứng\s+dụng\s+vpn|cài\s+đặt\s+ứng\s+dụng\s+vpn|install\s+(?:a\s+|the\s+)?vpn\s+app\s+to\s+(?:continue|access)|vpn\s+required\s+to\s+access|are\s+you\s+18\s+(?:years\s+old|or\s+older)\s*\?|age[-\s]?restricted\s+content[\s\S]{0,120}confirm\s+your\s+age|click\s+allow\s+if\s+you\s+are\s+not\s+a\s+robot|press\s+allow\s+to\s+continue|tap\s+allow\s+to\s+(?:verify|confirm)|enable\s+notifications?\s+to\s+(?:continue|watch|verify|download)|verify\s+you\s+are\s+(?:a\s+)?human[\s\S]{0,120}(?:allow|press|windows|ctrl|win\+r)|press\s+win\s*\+\s*r|one\s+more\s+step[\s\S]{0,160}captcha|please\s+(?:pass|complete)\s+the\s+captcha\s+to\s+access)/i;
	const REAL_CAPTCHA_SEL = 'iframe[src*="google.com/recaptcha"], iframe[src*="recaptcha.net"], iframe[src*="hcaptcha.com"], iframe[src*="challenges.cloudflare.com"], iframe[src*="arkoselabs.com"], iframe[src*="funcaptcha.com"], .g-recaptcha, .h-captcha, .cf-turnstile';
	const RE_BLANK_DATA_BG = /^url\(["']?data:image\/(?:gif|png|webp|svg\+xml)/i;

	const RE_FAKE_IPP_TEXT = /(?:bạn\s+đã\s+nhận\s+được[\s\S]{0,90}(?:bonus|tiền|thưởng|quà|₫|vnđ|vnd|đ|\$|usd|eur|xu)|tài\s+khoản\s+bonus|số\s+dư\s+bonus|nhận\s+ngay[\s\S]{0,50}(?:₫|vnđ|vnd|xu|quà|tiền\s+thưởng)|chúc\s+mừng\s+bạn\s+đã\s+(?:nhận|trúng)|trúng\s+thưởng|thông\s+báo\s+chưa\s+đọc|bạn\s+có\s+\d+\s+thông\s+báo\s+mới|quay\s+thưởng\s+miễn\s+phí|nhấn\s+để\s+nhận\s+thưởng|you(?:'ve|\s+have)\s+received[\s\S]{0,90}(?:bonus|reward|prize|cash|\$|€|£|vnd)|bonus\s+account|credited\s+to\s+your\s+bonus|claim\s+your\s+(?:bonus|prize|reward)|congratulations[\s\S]{0,60}(?:won|selected|reward|bonus)|unread\s+(?:message|notification)s?|new\s+message\s*\(\d+\))/i;
	const RE_IPP_CURRENCY = /(?:[₫đ$€£]\s?\d{3,}|\d{3,}(?:[.,]\d{3})*\s?(?:₫|vnd|vnđ|usd|eur|xu))/i;
	const RE_IPP_MARKER = /(?:^|[\s_-])(?:ipp|in[-_]?page[-_]?push|push[-_]?ad|notif[-_]?ad|bonus[-_]?toast|fake[-_]?notif|notix[-_]?popup|izooto|richpush|rollerads|evadav)(?:$|[\s_-])/i;

	function isInPagePushAd(el, csArg, rectArg, rawTxtArg) {
		if (!el || el.nodeType !== 1 || isNviryaNode(el) || el.hasAttribute('data-nvirya-hidden')) return false;
		if (isFullSecurityChallengePage() || isCaptchaOrTurnstileElement(el) || isTrustedPopupHost(hostname)) return false;
		const tag = String(el.tagName || '').toLowerCase();
		if (/^(?:script|style|link|meta|noscript|header|nav|main|footer|article|form)$/.test(tag)) return false;
		if (isProtectedPlayer(el) || hasProtectedPlayerContent(el) || hasFormControls(el)) return false;
		try {
			if (el.closest && el.closest('nav, header, form, [data-nvirya-ui]')) return false;
		} catch (e) {}
		let cs = csArg;
		let rect = rectArg;
		try {
			if (!cs) cs = W.getComputedStyle(el);
			if (!cs || cs.display === 'none' || cs.visibility === 'hidden') return false;
			if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
			const z = parseInt(cs.zIndex, 10) || 0;
			if (z < 80) return false;
			if (!rect) rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
		} catch (e) { return false; }
		const vw = W.innerWidth || 1024;
		if (!rect || rect.width < 180 || rect.height < 48) return false;
		if (rect.width > Math.max(660, vw * 0.96) || rect.height > 320) return false;

		const rawTxt = typeof rawTxtArg === 'string'
			? rawTxtArg
			: String((el.shadowRoot ? el.shadowRoot.textContent : el.textContent) || '').replace(/\s+/g, ' ').trim();
		if (rawTxt.length > 600) return false;

		const idc = ((el.id || '') + ' ' + classString(el)).trim();
		const hasIppAttr = el.hasAttribute('data-ipp') || el.hasAttribute('data-notix') || el.hasAttribute('data-push-ad') || el.hasAttribute('data-inpage-push') || (idc && RE_IPP_MARKER.test(idc));
		const hasClose = containsCloseControl(el);
		const hasBonusText = rawTxt.length >= 10 && RE_FAKE_IPP_TEXT.test(rawTxt);
		const hasCurrency = RE_IPP_CURRENCY.test(rawTxt);

		// Check structural IPP traits (unread red badge, confetti particles/canvas, pointer/onclick card)
		let hasUnreadBadge = false;
		let confettiCount = 0;
		let hasCanvas = false;
		try {
			if (el.querySelector) hasCanvas = !!el.querySelector('canvas');
			const nodes = el.querySelectorAll ? el.querySelectorAll('div, span, b, i, sup, badge') : [];
			const lim = Math.min(nodes.length, 60);
			for (let i = 0; i < lim; i++) {
				const n = nodes[i];
				let ncs;
				try { ncs = W.getComputedStyle(n); } catch (e) { continue; }
				if (!ncs) continue;
				const nr = n.getBoundingClientRect ? n.getBoundingClientRect() : null;
				const nTxt = String(n.textContent || '').trim();
				if (!hasUnreadBadge && ncs.position === 'absolute' && /^\d{1,2}$/.test(nTxt) && nr && nr.width >= 14 && nr.width <= 36 && nr.height >= 14 && nr.height <= 36) {
					const bg = String(ncs.backgroundColor || '').replace(/\s+/g, '');
					const rm = bg.match(/^rgba?\((\d+),(\d+),(\d+)/);
					if (rm && parseInt(rm[1], 10) >= 180 && parseInt(rm[2], 10) <= 90 && parseInt(rm[3], 10) <= 90) {
						hasUnreadBadge = true;
					}
				}
				if (nr && nr.width > 0 && nr.width <= 12 && nr.height > 0 && nr.height <= 12 && nTxt.length === 0) {
					const nbg = String(ncs.backgroundColor || '').replace(/\s+/g, '');
					if (nbg && nbg !== 'transparent' && !/^rgba\(\d+,\d+,\d+,0(?:\.0+)?\)$/.test(nbg)) {
						confettiCount++;
					}
				}
			}
		} catch (e) {}
		const hasConfetti = hasCanvas || confettiCount >= 4;
		const isClickableCard = cs.cursor === 'pointer' || el.hasAttribute('onclick') || !!(el.querySelector && el.querySelector('[onclick]'));

		if (hasIppAttr && (hasClose || hasBonusText || isClickableCard)) return true;
		if (hasBonusText && (hasClose || hasCurrency || hasUnreadBadge || hasConfetti)) return true;
		const structSignals = (hasUnreadBadge ? 1 : 0) + (hasConfetti ? 1 : 0) + (hasIppAttr ? 1 : 0) + (hasCurrency ? 1 : 0);
		if (hasClose && isClickableCard && structSignals >= 2) return true;
		if (hasClose && hasUnreadBadge && hasConfetti) return true;
		return false;
	}

	function sweepFakeCaptchaAndVignetteAds(root) {
		if (isDisabledHere() || isYouTubeDomain(hostname) || isSearchEngineDomain(hostname) || isFastPathTierA(hostname) || isFullSecurityChallengePage()) return;
		// 0a) Disarm data-popunder attributes on download links/buttons
		try {
			const popTriggers = D.querySelectorAll('[data-popunder]');
			for (let p = 0; p < popTriggers.length; p++) {
				popTriggers[p].removeAttribute('data-popunder');
			}
		} catch (e) {}
		// 0b) Directly neutralize Profiton ShuffleBox containers (mounted on <html> or <body>)
		try {
			const shbNodes = D.querySelectorAll('div[data-shb], [data-shb="1"], section.cricfy-ad-section, .cricfy-ad--shufflebox');
			for (let s = 0; s < shbNodes.length; s++) {
				const sn = shbNodes[s];
				if (!sn || isNviryaNode(sn) || sn.hasAttribute('data-nvirya-hidden')) continue;
				sn.setAttribute('data-nvirya-hidden', 'shufflebox');
				sn.style.setProperty('display', 'none', 'important');
				sn.style.setProperty('visibility', 'hidden', 'important');
				sn.style.setProperty('pointer-events', 'none', 'important');
				state.hiddenNodes.add(sn);
				stats.inc('popups');
				log('BLOCK', 'shufflebox', 'Removed Profiton ShuffleBox deceptive overlay');
				unlockPageScroll(false);
			}
		} catch (e) {}
		const vw = W.innerWidth || 1024;
		const vh = W.innerHeight || 768;
		const candidateSet = new Set();
		const candidates = [];
		const pushCand = (n) => {
			if (n && n.nodeType === 1 && !candidateSet.has(n)) {
				candidateSet.add(n);
				candidates.push(n);
			}
		};
		try {
			if (D.body && D.body.children) {
				for (let i = 0; i < Math.min(D.body.children.length, 120); i++) pushCand(D.body.children[i]);
			}
			if (D.documentElement && D.documentElement.children) {
				for (let i = 0; i < Math.min(D.documentElement.children.length, 30); i++) {
					const c = D.documentElement.children[i];
					if (c && c !== D.head && c !== D.body) pushCand(c);
				}
			}
			const deepScope = (root && root.querySelectorAll) ? root : D;
			const deepQuery = '[role="dialog"], [style*="fixed" i], [style*="z-index" i], div[data-shb], [data-ipp], [data-notix], iframe[srcdoc], [class*="interstitial" i], [class*="vignette" i], [class*="popunder" i], [class*="in-page-push" i], [class*="inpage-push" i], [class*="push-ad" i], [class*="notif" i], [class*="modal" i], [class*="overlay" i], [class*="popup" i]';
			const deepNodes = deepScope.querySelectorAll ? deepScope.querySelectorAll(deepQuery) : [];
			const deepCap = Math.min(deepNodes.length, 250);
			for (let d = 0; d < deepCap; d++) pushCand(deepNodes[d]);
		} catch (e) {}

		for (let i = 0; i < candidates.length; i++) {
			const el = candidates[i];
			if (!el || el.nodeType !== 1 || isNviryaNode(el) || el.hasAttribute('data-nvirya-hidden')) continue;
			const tag = String(el.tagName || '').toLowerCase();
			if (/^(?:script|style|link|meta|noscript|header|nav|main|footer)$/.test(tag)) continue;
			if (isProtectedPlayer(el) || hasProtectedPlayerContent(el) || isLegitimateMediaPreview(el)) continue;

			let cs;
			try { cs = W.getComputedStyle(el); } catch (e) { continue; }
			if (!cs || cs.display === 'none' || cs.visibility === 'hidden') continue;
			const z = parseInt(cs.zIndex, 10) || 0;
			const isOverlay = cs.position === 'fixed' || (cs.position === 'absolute' && z >= 100);
			if (!isOverlay && z < 99999) continue;

			// Never touch real reCAPTCHA / hCaptcha / Cloudflare Turnstile / Arkose widgets
			try {
				if (isCaptchaOrTurnstileElement(el)) continue;
				if (el.matches && el.matches(REAL_CAPTCHA_SEL)) continue;
				if (el.querySelector && el.querySelector(REAL_CAPTCHA_SEL)) continue;
			} catch (e) {}

			let rawTxt = ((el.shadowRoot ? el.shadowRoot.textContent : el.textContent) || '').replace(/\s+/g, ' ').trim();
			let srcdocTxt = '';
			try {
				if (tag === 'iframe') {
					srcdocTxt = attr(el, 'srcdoc') || '';
				} else if (el.querySelector) {
					const sdFrame = el.querySelector('iframe[srcdoc]');
					if (sdFrame) srcdocTxt = attr(sdFrame, 'srcdoc') || '';
				}
			} catch (e) {}
			const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;

			// 1) Fake CAPTCHA / Fake 18+ / Fake VPN / ShuffleBox srcdoc Vignette overlay
			const matchedSrcdoc = !!(srcdocTxt && (RE_FAKE_CAPTCHA_TEXT.test(srcdocTxt) || RE_FAKE_IPP_TEXT.test(srcdocTxt)));
			const matchedText = !!(rawTxt.length >= 10 && rawTxt.length <= 1800 && RE_FAKE_CAPTCHA_TEXT.test(rawTxt));
			const matchedIpp = isInPagePushAd(el, cs, rect, rawTxt);
			if (matchedSrcdoc || matchedText || matchedIpp) {
				try {
					el.setAttribute('data-nvirya-hidden', matchedIpp ? 'fake-ipp' : 'fake-captcha');
					el.style.setProperty('display', 'none', 'important');
					el.style.setProperty('visibility', 'hidden', 'important');
					el.style.setProperty('pointer-events', 'none', 'important');
					state.hiddenNodes.add(el);
					stats.inc('popups');
					log('BLOCK', 'fake-captcha', 'Removed Fake CAPTCHA / E-CAPTCHA vignette overlay');
					// Hide adjacent dimmed backdrop sibling if present
					[el.previousElementSibling, el.nextElementSibling].forEach((sib) => {
						try {
							if (!sib || isNviryaNode(sib) || sib.hasAttribute('data-nvirya-hidden')) return;
							const scs = W.getComputedStyle(sib);
							if (scs && scs.position === 'fixed' && String(sib.textContent || '').trim().length < 10) {
								sib.setAttribute('data-nvirya-hidden', 'fake-captcha-backdrop');
								sib.style.setProperty('display', 'none', 'important');
							}
						} catch (e) {}
					});
					unlockPageScroll(false);
				} catch (e) {}
				continue;
			}

			// 2) Invisible Full-Screen Click-Shield Popunder Overlay (transparent fixed/absolute div/a with z >= 100)
			if ((tag === 'div' || tag === 'a') && (cs.position === 'fixed' || cs.position === 'absolute') && z >= 100 && rect && rect.width >= vw * 0.5 && rect.height >= vh * 0.5) {
				const op = parseFloat(cs.opacity);
				const bgColor = String(cs.backgroundColor || '');
				const bgImg = String(cs.backgroundImage || 'none').trim().toLowerCase();
				const bgOk = !bgImg || bgImg === 'none' || RE_BLANK_DATA_BG.test(bgImg);
				const isTransparent = (Number.isFinite(op) && op <= 0.12) || (bgOk && /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0(?:\.0+)?\s*\)|transparent/i.test(bgColor));
				const inLegitNav = !!(el.closest && el.closest('nav, header') && z < 1000);
				if (isTransparent && rawTxt.length <= 2 && (el.childElementCount || 0) <= 3 && !hasFormControls(el) && !inLegitNav) {
					try {
						el.setAttribute('data-nvirya-hidden', 'click-shield');
						el.style.setProperty('display', 'none', 'important');
						el.style.setProperty('pointer-events', 'none', 'important');
						state.hiddenNodes.add(el);
						stats.inc('popups');
						log('BLOCK', 'click-shield', 'Neutralized invisible full-screen popunder click-shield:', tag);
					} catch (e) {}
				}
			}
		}
	}

	function sweepFixedBanners(root) {
		if (isDisabledHere() || isYouTubeDomain(hostname) || isSearchEngineDomain(hostname) || isFastPathTierA(hostname)) return;
		sweepFakeCaptchaAndVignetteAds(root);
		sweepAdPlaceholderBoxes(root);
		const candidates = (root && root.querySelectorAll) ? root.querySelectorAll('div, aside, section, ins') : D.querySelectorAll('div, aside, section, ins');
		const lim = Math.min(candidates.length, 150);
		const vh = W.innerHeight || D.documentElement.clientHeight || 800;
		for (let i = 0; i < lim; i++) {
			const el = candidates[i];
			if (!el || isNviryaNode(el) || isProtectedPlayer(el) || isLegitimateMediaPreview(el) || isCaptchaOrTurnstileElement(el) || el.hasAttribute('data-nvirya-collapsed')) continue;
			let style, rect;
			try {
				style = W.getComputedStyle(el);
				if (!style || (style.position !== 'fixed' && style.position !== 'sticky')) continue;
				rect = el.getBoundingClientRect();
			} catch (e) { continue; }
			if (!rect || rect.height <= 0) continue;

			const hasAdIframe = !!(el.querySelector && el.querySelector('iframe[src*="ad"], ins.adsbygoogle, ins.eas6a97888e, [id^="ad_position_"], [id^="div-gpt-ad"]'));
			const idc = ((el.id || '') + ' ' + classString(el)).trim();
			const hasExplicitAttr = el.hasAttribute('data-zoneid') || el.hasAttribute('data-zone') || el.hasAttribute('data-shb') || el.hasAttribute('data-cl-spot') || el.hasAttribute('data-adspyglass');
			let hasExplicitAdLink = false;
			if (!hasAdIframe && rect.height > 180 && el.querySelectorAll) {
				try {
					const aNodes = el.querySelectorAll('a[href]');
					for (let j = 0; j < Math.min(aNodes.length, 6); j++) {
						const u = safeUrl(aNodes[j].href || attr(aNodes[j], 'href'));
						if (u && isAdUrl(u)) { hasExplicitAdLink = true; break; }
					}
				} catch (e) {}
			}

			if (rect.height > 180) {
				const strongTallAd = hasAdIframe || hasExplicitAttr || hasExplicitAdLink || (idc && RE_AD_TOKEN.test(idc));
				if (!strongTallAd || hasFormControls(el) || hasProtectedPlayerContent(el)) continue;
				try {
					el.style.setProperty('display', 'none', 'important');
					el.style.setProperty('height', '0px', 'important');
					el.style.setProperty('min-height', '0px', 'important');
					el.style.setProperty('pointer-events', 'none', 'important');
					el.setAttribute('data-nvirya-collapsed', '1');
					stats.inc('hidden');
					stats.inc('ads');
					log('BLOCK', 'dom', 'sweep-tall-interstitial', el.tagName);
				} catch (e) {}
				continue;
			}

			const isNearTopOrBottom = rect.top <= 10 || (vh - rect.bottom) <= 15;
			if (!isNearTopOrBottom) continue;

			const hasBannerSize = isMatchingAdBannerSize(el) || (el.firstElementChild && isMatchingAdBannerSize(el.firstElementChild));
			const isCornerBadge = isCornerTriangleOrBadgeAd(el, style, rect, vh);
			if (hasAdIframe || hasBannerSize || isCornerBadge || hasExplicitAttr) {
				const txt = meaningfulText(el);
				if (txt.length < 30) {
					try {
						el.style.setProperty('display', 'none', 'important');
						el.style.setProperty('height', '0px', 'important');
						el.style.setProperty('min-height', '0px', 'important');
						el.style.setProperty('pointer-events', 'none', 'important');
						el.setAttribute('data-nvirya-collapsed', '1');
						stats.inc('hidden');
						stats.inc('ads');
						log('BLOCK', 'dom', 'sweep-fixed-banner', el.tagName);
					} catch (e) {}
				}
			}
		}
	}

	const RE_BACKDROP_IDENTIFIER = /(?:backdrop|modal[-_]?bg|overlay[-_]?bg|dimmer|mask|popup[-_]?overlay|fancybox[-_]?bg|swal2[-_]?container|mfp[-_]?bg|black[-_]?layer)/i;

	function hasActiveLegitimateDialogOrModal() {
		if (!D.body) return false;
		try {
			const openDialogs = D.querySelectorAll('dialog[open], [role="dialog"]:not([data-nvirya-hidden]), .modal.show:not([data-nvirya-hidden]), .modal.in:not([data-nvirya-hidden]), [aria-modal="true"]:not([data-nvirya-hidden])');
			for (let i = 0; i < openDialogs.length; i++) {
				const d = openDialogs[i];
				if (isNviryaNode(d)) continue;
				const style = W.getComputedStyle(d);
				if (style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity || '1') > 0.05) {
					const rect = d.getBoundingClientRect();
					if (rect.width > 50 && rect.height > 50 && meaningfulText(d).length >= 5) {
						return true;
					}
				}
			}
		} catch (e) {}
		return false;
	}

	function sweepOrphanedBackdrops() {
		if (isDisabledHere() || isFullSecurityChallengePage() || isSearchEngineDomain(hostname)) return;
		if (hasActiveLegitimateDialogOrModal()) return;

		const vw = W.innerWidth || D.documentElement.clientWidth || 0;
		const vh = W.innerHeight || D.documentElement.clientHeight || 0;
		if (!vw || !vh) return;

		const candidates = [];
		try {
			const bodyChildren = D.body ? D.body.children : [];
			for (let i = 0; i < bodyChildren.length; i++) candidates.push(bodyChildren[i]);
			const matching = D.querySelectorAll('.modal-backdrop, [class*="backdrop" i], [class*="dimmer" i], [class*="overlay-bg" i], [class*="black-layer" i], .modal, [class*="modal" i]');
			for (let i = 0; i < matching.length; i++) {
				if (!candidates.includes(matching[i])) candidates.push(matching[i]);
			}
		} catch (e) { return; }

		let sweptCount = 0;
		for (let i = 0; i < candidates.length; i++) {
			const el = candidates[i];
			if (!el || el.nodeType !== 1 || isNviryaNode(el) || isProtectedPlayer(el) || isLegitimateMediaPreview(el) || isCaptchaOrTurnstileElement(el)) continue;

			let style, rect;
			try {
				style = W.getComputedStyle(el);
				if (!style || (style.position !== 'fixed' && style.position !== 'absolute')) continue;
				if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') continue;
				rect = el.getBoundingClientRect();
			} catch (e) { continue; }

			if (!rect || rect.width < vw * 0.8 || rect.height < vh * 0.8) continue;

			const idc = ((el.id || '') + ' ' + classString(el)).trim();
			const isNamedBackdrop = RE_BACKDROP_IDENTIFIER.test(idc) || (el.classList && el.classList.contains('modal-backdrop'));
			const isModalContainer = (el.classList && el.classList.contains('modal')) || /(?:^|\s)modal(?:\s|$)/i.test(el.className || '');

			let isEmptyModal = false;
			if (isModalContainer && !isNamedBackdrop) {
				const hasControls = el.querySelector && el.querySelector('input:not([type="hidden"]), textarea, select, video, audio');
				if (!hasControls && !isCaptchaOrTurnstileElement(el)) {
					const txt = meaningfulText(el);
					const hasSubstantiveContent = txt.length >= 25 || (el.querySelector && el.querySelector('img:not([data-nvirya-collapsed]), iframe:not([data-nvirya-collapsed])'));
					if (!hasSubstantiveContent || isEmptyOrCloseOnly(el, 0)) {
						isEmptyModal = true;
					}
				}
			}

			const bg = String(style.backgroundColor || '').replace(/\s+/g, '').toLowerCase();
			const opacity = parseFloat(style.opacity || '1');

			let isDarkOverlay = false;
			const rgbaMatch = bg.match(/^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/);
			if (rgbaMatch) {
				const r = parseInt(rgbaMatch[1], 10);
				const g = parseInt(rgbaMatch[2], 10);
				const b = parseInt(rgbaMatch[3], 10);
				const a = rgbaMatch[4] !== undefined ? parseFloat(rgbaMatch[4]) : 1;
				if (r <= 40 && g <= 40 && b <= 40 && ((a >= 0.1 && a <= 0.98) || (opacity < 1 && opacity >= 0.1))) {
					isDarkOverlay = true;
				}
			}

			const isZeroContent = el.children.length === 0 && meaningfulText(el).length === 0;

			if (isNamedBackdrop || (isZeroContent && isDarkOverlay) || isEmptyModal) {
				try {
					el.style.setProperty('display', 'none', 'important');
					el.style.setProperty('pointer-events', 'none', 'important');
					el.style.setProperty('opacity', '0', 'important');
					el.style.setProperty('visibility', 'hidden', 'important');
					el.setAttribute('data-nvirya-collapsed', '1');
					el.setAttribute('data-nvirya-hidden', isEmptyModal ? 'empty-modal' : 'orphaned-backdrop');
					sweptCount++;
					log('BLOCK', 'dom', isEmptyModal ? 'swept-empty-modal' : 'swept-orphaned-backdrop', el.tagName);
				} catch (e) {}
			}
		}

		if (sweptCount > 0 || !hasVisibleLegitimateModal()) {
			[D.documentElement, D.body].forEach(root => {
				if (!root) return;
				try {
					['modal-open', 'no-scroll', 'overflow-hidden', 'fixed-body', 'has-modal', 'noscroll'].forEach(cls => {
						if (root.classList.contains(cls)) root.classList.remove(cls);
					});
				} catch (e) {}
			});
		}
	}

	function isInvisibleTrap(el) {
		if (isYouTubeDomain(hostname) || isSearchEngineDomain(hostname) || TRUSTED_DOCS_DOMAINS.test(hostname) || isFullSecurityChallengePage()) return false;
		if (isLegitimateMediaPreview(el) || isCaptchaOrTurnstileElement(el)) return false;
		if (!el || el.nodeType !== 1 || !el.isConnected) return false;

		const tag = String(el.tagName || '').toLowerCase();
		if (RE_SAFE_TEXT_TAGS.test(tag)) return false;
		// Intentionally do not blanket-skip fixed/absolute high-z overlays inside SAFE_CONTENT_CONTAINER_SELECTOR.
		if (!isHighRiskTrapElement(el, tag)) return false;

		if (isNviryaNode(el) || isProtectedPlayer(el)) return false;
		if (isProtectedTrapSurface(el)) return false;

		if (tag === 'iframe') {
			const iSrc = attr(el, 'src') || '';
			if (iSrc && RE_SECURITY_CHALLENGE.test(iSrc)) return false;
			const iu = safeUrl(iSrc);
			if (iu && (isSafeThirdPartyCdn(iu.hostname) || sameRootDomain(iu.hostname, hostname)) && !isAdUrl(iu)) return false;
		}

		let style, rect;
		try {
			style = W.getComputedStyle(el);
			if (!style || (style.position !== 'fixed' && style.position !== 'absolute')) return false;
			if (style.pointerEvents === 'none') return false;

			const z = parseInt(style.zIndex, 10);
			const hasZ = isFinite(z) ? z >= 8 : (style.position === 'fixed');
			if (!hasZ) return false;

			const opacity = parseFloat(style.opacity);
			const bg = String(style.backgroundColor || '').replace(/\s+/g, '').toLowerCase();
			const transparentBg = bg === 'transparent' || /^rgba\(\d{1,3},\d{1,3},\d{1,3},0(?:\.0+)?\)$/.test(bg);
			const isFilterZero = /opacity\(\s*0(?:\.0+)?\s*\)/i.test(style.filter || '');
			const isLowOpacity = (isFinite(opacity) && opacity <= 0.12) || isFilterZero;
			const isTransparent = tag === 'iframe' ? (isLowOpacity || (transparentBg && (!attr(el, 'src') || /^about:blank/i.test(attr(el, 'src')) || isAdUrl(safeUrl(attr(el, 'src')))))) : (isLowOpacity || transparentBg);
			if (!isTransparent) return false;

			const image = String(style.backgroundImage || 'none').trim().toLowerCase();
			if (image && image !== 'none' && !RE_BLANK_DATA_BG.test(image)) return false;

			rect = el.getBoundingClientRect();
		} catch (e) { return false; }

		const vw = W.innerWidth || D.documentElement.clientWidth || 0;
		const vh = W.innerHeight || D.documentElement.clientHeight || 0;
		if (!vw || !vh || !rect || rect.width <= 2 || rect.height <= 2) return false;

		const width = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
		const height = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
		const coveredArea = width * height;
		const viewportArea = vw * vh;

		const isLargeOverlay = coveredArea >= viewportArea * 0.25;

		let coversPlayer = false;
		if (!isLargeOverlay) {
			try {
				const videos = D.querySelectorAll('video, audio');
				for (let i = 0; i < Math.min(videos.length, 6); i++) {
					const v = videos[i];
					const vr = v.getBoundingClientRect();
					if (vr.width > 60 && vr.height > 60) {
						const iw = Math.max(0, Math.min(rect.right, vr.right) - Math.max(rect.left, vr.left));
						const ih = Math.max(0, Math.min(rect.bottom, vr.bottom) - Math.max(rect.top, vr.top));
						if (iw * ih >= vr.width * vr.height * 0.45) {
							coversPlayer = true;
							break;
						}
					}
				}
			} catch (e) {}
		}

		if (!isLargeOverlay && !coversPlayer) return false;

		if (meaningfulText(el).length > 12) return false;

		try {
			if (el.querySelector('input:not([type="hidden"]),textarea,select,button:not([class*="close" i])')) return false;
		} catch (e) {}

		if (tag === 'iframe') return true;

		const links = el.querySelectorAll ? el.querySelectorAll('a[href]') : (tag === 'a' ? [el] : []);
		if (links.length > 0) {
			for (let i = 0; i < Math.min(links.length, 5); i++) {
				const u = safeUrl(links[i].href || attr(links[i], 'href'));
				if (u && (isAdUrl(u) || isUntrustedCrossSiteUrl(u))) return true;
			}
		}

		return true;
	}

	function installInvisibleTrapInterception() {
		const interceptTrap = function(e) {
			try {
				if (!config.enabled || isDisabledHere()) return;
				if (e.composedPath) {
					const path = e.composedPath();
					for (let i = 0; i < path.length; i++) {
						if (isNviryaNode(path[i])) return;
					}
				}
				const target = e.target;
				if (!target || target.nodeType !== 1 || isNviryaNode(target)) return;
				if (e.isTrusted) trackUserTarget(target);

				if (isInvisibleTrap(target)) {
					e.preventDefault();
					e.stopPropagation();
					e.stopImmediatePropagation();
					log('BLOCK', 'invisible-trap', 'Neutralized tap on invisible trap:', target.tagName);
					applyAction(target, 'remove', 'invisible-click-trap');
					scheduleUnlockPageScroll();
					return;
				}

				let cur = target.parentElement,
					depth = 0;
				while (cur && cur.nodeType === 1 && depth++ < 5) {
					if (isInvisibleTrap(cur)) {
						e.preventDefault();
						e.stopPropagation();
						e.stopImmediatePropagation();
						log('BLOCK', 'invisible-trap', 'Neutralized tap inside invisible trap ancestor:', cur.tagName);
						applyAction(cur, 'remove', 'invisible-click-trap');
						scheduleUnlockPageScroll();
						return;
					}
					cur = cur.parentElement;
				}
			} catch (err) {}
		};

		try {
			['pointerdown', 'touchstart', 'mousedown', 'click'].forEach(function(evt) {
				D.addEventListener(evt, interceptTrap, true);
			});
		} catch (e) {}
	}

	function captureScrollBaseline(el) {
		if (!el || el.nodeType !== 1 || scrollBaseline.has(el)) return;
		const props = ['overflow', 'overflow-x', 'overflow-y', 'position', 'top', 'right', 'bottom', 'left', 'width', 'margin-right', 'touch-action'];
		const snapshot = { computed: {}, inline: {}, priority: {} };
		try {
			const computed = W.getComputedStyle(el);
			for (const prop of props) {
				const camel = prop.replace(/-([a-z])/g, function(_, c) { return c.toUpperCase(); });
				snapshot.computed[prop] = computed ? computed[camel] || computed.getPropertyValue(prop) : '';
				snapshot.inline[prop] = el.style.getPropertyValue(prop);
				snapshot.priority[prop] = el.style.getPropertyPriority(prop);
			}
			scrollBaseline.set(el, snapshot);
		} catch (e) {}
	}

	const RE_PAYWALL_OR_CMP_MODAL = /(?:paywall|subscri(?:be|ption)|piano|tp-modal|fc-ab-root|fc-dialog|cmp|consent|quantcast|sp_message|onesignal|adblock|wall|gate|overlay-lock)/i;

	function hasVisibleLegitimateModal() {
		try {
			const nodes = D.querySelectorAll('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]');
			for (let i = 0; i < Math.min(nodes.length, 40); i++) {
				const el = nodes[i];
				if (el.hasAttribute('data-nvirya-hidden') || el.hasAttribute('data-nvirya-disarmed') || isNviryaNode(el)) continue;
				const idc = ((el.id || '') + ' ' + classString(el)).trim();
				if (RE_ANTIADB.test(idc) || RE_PAYWALL_OR_CMP_MODAL.test(idc) || isAdEvidence(el)) continue;
				const style = W.getComputedStyle(el);
				const rect = el.getBoundingClientRect();
				if (!style || style.display === 'none' || style.visibility === 'hidden' ||
					parseFloat(style.opacity) === 0 || rect.width < 2 || rect.height < 2) continue;
				if (isFloatingAdModal(el) || isFakeBotVerificationModal(el) || isInvisibleTrap(el)) continue;
				if (el.querySelector('input:not([type="hidden"]),textarea,select,video,audio')) {
					releasePageScrollOverrides();
					return true;
				}
			}
		} catch (e) {}
		return false;
	}

	function rememberScrollOverride(el, prop) {
		let saved = scrollOverrideStyles.get(el);
		if (!saved) {
			saved = {};
			scrollOverrideStyles.set(el, saved);
		}
		if (!Object.prototype.hasOwnProperty.call(saved, prop)) {
			saved[prop] = { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) };
		}
	}

	function releasePageScrollOverrides() {
		for (const el of [D.documentElement, D.body]) {
			const saved = el && scrollOverrideStyles.get(el);
			if (!saved) continue;
			for (const prop of Object.keys(saved)) {
				try {
					if (saved[prop].value) el.style.setProperty(prop, saved[prop].value, saved[prop].priority);
					else el.style.removeProperty(prop);
				} catch (e) {}
			}
			scrollOverrideStyles.delete(el);
		}
	}

	function unlockPageScroll(forceManual = false) {
		if (!forceManual && (isSearchEngineDomain(hostname) || isFullSecurityChallengePage())) return false;
		if (hasVisibleLegitimateModal()) return false;
		sweepOrphanedBackdrops();
		const roots = [D.documentElement, D.body];
		let changed = false;
		const overflowProps = ['overflow', 'overflow-y'];
		for (const el of roots) {
			if (!el) continue;
			try {
				['modal-open', 'no-scroll', 'overflow-hidden', 'fixed-body', 'has-modal', 'noscroll'].forEach(cls => {
					if (el.classList.contains(cls)) {
						el.classList.remove(cls);
						changed = true;
					}
				});
			} catch (e) {}
			captureScrollBaseline(el);
			const base = scrollBaseline.get(el);
			if (!base) continue;
			let cs;
			try { cs = W.getComputedStyle(el); } catch (e) { continue; }
			if (!cs) continue;
			for (const prop of overflowProps) {
				const camel = prop.replace(/-([a-z])/g, function(_, c) { return c.toUpperCase(); });
				const current = String(cs[camel] || cs.getPropertyValue(prop) || '').toLowerCase();
				if (current === 'hidden' || current === 'clip') {
					rememberScrollOverride(el, 'overflow-y');
					try {
						el.style.setProperty('overflow-y', 'auto', 'important');
						if (prop === 'overflow' && String(el.style.getPropertyValue('overflow') || '').toLowerCase() === 'hidden') {
							rememberScrollOverride(el, 'overflow');
							el.style.setProperty('overflow', 'auto', 'important');
						}
						changed = true;
					} catch (e) {}
				}
			}
			const position = String(cs.position || '').toLowerCase();
			if (position === 'fixed' && String(base.computed.position || '').toLowerCase() !== 'fixed') {
				try {
					const topOffset = parseInt(el.style.top || cs.top || '0', 10);
					rememberScrollOverride(el, 'position');
					el.style.setProperty('position', base.inline.position || base.computed.position || 'static', base.priority.position || 'important');
					['top', 'right', 'bottom', 'left', 'width', 'margin-right'].forEach(function(prop) {
						rememberScrollOverride(el, prop);
						const val = base.inline[prop];
						if (val) el.style.setProperty(prop, val, base.priority[prop] || '');
						else el.style.removeProperty(prop);
					});
					if (topOffset < 0 && W.scrollY === 0) {
						try { W.scrollTo(0, Math.abs(topOffset)); } catch (e) {}
					}
					changed = true;
				} catch (e) {}
			}
		}
		if (changed) log('INFO', 'scroll', 'restored page scrolling after overlay cleanup');
		return changed;
	}

	function scheduleUnlockPageScroll() {
		if (scrollUnlockTimers.length) return;
		[0, 120, 420, 900].forEach(function(delay) {
			scrollUnlockTimers.push(setTimeout(function() {
				unlockPageScroll();
				if (delay === 900) scrollUnlockTimers = [];
			}, delay));
		});
	}

	const TARGETED_CANDIDATE_SELECTOR = 'iframe[src*="ad"], ins.adsbygoogle, [id^="aswift_"], [id^="google_ads_"], .aads-sticky, aside.ads, .ad-stack, [data-ad-slot]';
	const TARGETED_TRAP_SELECTOR = HIGH_RISK_TRAP_SELECTOR;
	let trapChunkRunning = false;

	function queueTrapNode(node, includeDescendants) {
		if (isYouTubeDomain(hostname) || TRUSTED_DOCS_DOMAINS.test(hostname)) return;
		if (isLegitimateMediaPreview(node)) return;
		if (!node || node.nodeType !== 1 || hasNviryaAncestor(node) ||
			attr(node, 'data-nvirya-ui') !== null || attr(node, 'data-nvirya-picker') !== null) return;
		const push = function(el) {
			if (!el || el.nodeType !== 1 || trapQueued.has(el)) return;
			const tag = String(el.tagName || '').toLowerCase();
			if (RE_SAFE_TEXT_TAGS.test(tag) || !isHighRiskTrapElement(el, tag)) return;
			try {
				if (el.closest && el.closest(SAFE_CONTENT_CONTAINER_SELECTOR)) return;
			} catch (e) {}
			if (trapQueue.length >= 1400) {
				const dropped = trapQueue.shift();
				if (dropped) trapQueued.delete(dropped);
			}
			trapQueued.add(el);
			trapQueue.push(el);
		};
		push(node);
		if (includeDescendants && node.querySelectorAll) {
			try {
				const descendants = node.querySelectorAll(TARGETED_TRAP_SELECTOR);
				for (let i = 0; i < Math.min(descendants.length, 60); i++) push(descendants[i]);
			} catch (e) {}
		}
		if (trapQueue.length > 0) scheduleTrapFlush();
	}

	function scheduleTrapFlush() {
		if (trapFlushScheduled || trapChunkRunning || !trapQueue.length) return;
		trapFlushScheduled = true;
		const run = function() {
			trapFlushScheduled = false;
			if (trapChunkRunning || !trapQueue.length) return;
			trapChunkRunning = true;
			const batch = trapQueue.splice(0, trapQueue.length);
			processInChunks(batch, function(el) {
				if (!el) return;
				trapQueued.delete(el);

				if (!isDisabledHere() && isInvisibleTrap(el)) {
					try {
						if (!el.hasAttribute('data-nvirya-disarmed')) {
							el.setAttribute('data-nvirya-disarmed', 'true');
							el.style.setProperty('pointer-events', 'none', 'important');
							el.style.setProperty('display', 'none', 'important');
							el.style.setProperty('visibility', 'hidden', 'important');
							el.style.setProperty('width', '0px', 'important');
							el.style.setProperty('height', '0px', 'important');
							el.style.setProperty('opacity', '0', 'important');
							el.style.setProperty('z-index', '-999999', 'important');
							state.hiddenNodes.add(el);
							stats.inc('hidden');
							scheduleUnlockPageScroll();
							log('BLOCK', 'dom', 'Disarmed invisible click-trap in-place');
						}
					} catch (e) {}
				}
			}, 8, function() {
				trapChunkRunning = false;
				if (trapQueue.length > 0) scheduleTrapFlush();
			});
		};
		if (typeof W.requestAnimationFrame === 'function') W.requestAnimationFrame(run);
		else setTimeout(run, 16);
	}


	function isCloseControl(el) {
		if (!el || el.nodeType !== 1 || hasNviryaAncestor(el)) return false;
		const idc = ((el.id || '') + ' ' + classString(el)).trim();
		if (idc && CLOSE_TOKEN_RE.test(idc)) return true;
		const label = (attr(el, 'aria-label') || attr(el, 'title') || '').trim();
		if (/^(?:close|dismiss)(?:\b|[\s_-])/i.test(label)) return true;
		if (el.children && el.children.length > 1) return false;
		const text = String(el.textContent || '').trim();
		return !!text && text.length <= 8 && CLOSE_ICON_TEXT_RE.test(text);
	}

	function meaningfulText(root, excludedNode) {
		if (!root) return '';
		const stack = [root];
		let out = '',
			visited = 0;
		while (stack.length && visited < 500 && out.length < 500) {
			const node = stack.pop();
			if (!node || node === excludedNode) continue;
			visited++;
			if (node.nodeType === 3) {
				out += ' ' + (node.nodeValue || '');
				continue;
			}
			if (node.nodeType !== 1 || isCloseControl(node)) continue;
			const tag = String(node.tagName || '').toLowerCase();
			if (tag === 'script' || tag === 'style' || tag === 'noscript') continue;
			const children = node.childNodes || [];
			for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
		}
		return out.replace(/\s+/g, ' ').trim();
	}

	function hasFormControls(el) {
		if (!el || el.nodeType !== 1) return false;
		const tag = String(el.tagName || '').toLowerCase();
		if (/^(?:form|input|select|textarea)$/.test(tag) || attr(el, 'contenteditable') === 'true') return true;
		try { return !!el.querySelector('form,input,select,textarea,[contenteditable="true"]'); } catch (e) { return false; }
	}

	function hasProtectedPlayerContent(el) {
		if (!el || el.nodeType !== 1) return false;
		if (isProtectedPlayer(el)) return true;
		let media = [];
		try { media = el.querySelectorAll('video,audio'); } catch (e) {}
		const limit = Math.min(media.length, 12);
		for (let i = 0; i < limit; i++)
			if (isProtectedPlayer(media[i])) return true;
		return false;
	}

	function hasProtectedCleanupContent(el) {
		if (!el || isNviryaNode(el) || hasFormControls(el) || hasProtectedPlayerContent(el)) return true;
		const id = String(el.id || '').toLowerCase();
		if (id === 'botstuff' || id === 'rso' || id === 'center_col' || id === 'search' || id === 'app' || id === 'root') return true;
		return meaningfulText(el).length >= 50;
	}

	function containsCloseControl(el) {
		if (!el) return false;
		if (isCloseControl(el)) return true;
		let nodes = [];
		try {
			nodes = el.querySelectorAll('[class*="close" i],[id*="close" i],[aria-label*="close" i],[aria-label*="dismiss" i],button,[role="button"],span,svg');
		} catch (e) {}
		const limit = Math.min(nodes.length, 80);
		for (let i = 0; i < limit; i++)
			if (isCloseControl(nodes[i])) return true;
		return false;
	}

	function isEmptyOrCloseOnly(node, depth) {
		if (!node || depth > 10) return false;
		if (node.nodeType === 3) {
			const text = String(node.nodeValue || '').trim();
			return !text || CLOSE_ICON_TEXT_RE.test(text);
		}
		if (node.nodeType !== 1) return true;
		if (isCloseControl(node)) return true;
		const tag = String(node.tagName || '').toLowerCase();
		if (/^(?:a|img|iframe|object|embed|video|audio|canvas|form|input|select|textarea)$/.test(tag)) return false;
		const children = node.childNodes || [];
		for (let i = 0; i < children.length; i++) {
			if (!isEmptyOrCloseOnly(children[i], depth + 1)) return false;
		}
		return true;
	}

	function isFloatingContainer(el) {
		if (!el || el.nodeType !== 1) return false;
		let style;
		try { style = W.getComputedStyle(el); } catch (e) { return false; }
		if (!style) return false;
		const z = parseInt(style.zIndex, 10);
		return style.position === 'fixed' || style.position === 'sticky' || style.position === 'absolute' || (isFinite(z) && z >= 10);
	}

	const RE_PROTECTED_DIALOG_MARK = /(?:^|[\s_-])(?:login|signin|sign-in|signup|sign-up|register|auth|account|checkout|cart|payment|cookie|consent|cmp|onetrust|qc-cmp|didomi|gdpr|privacy|preferences|settings|navbar|navigation|article|comment)(?:$|[\s_-])/i;

	function isProtectedModalContainer(el) {
		if (!el || isNviryaNode(el) || hasFormControls(el) || hasProtectedPlayerContent(el) || isCaptchaOrTurnstileElement(el)) return true;
		const id = String(el.id || '').toLowerCase();
		if (id === 'botstuff' || id === 'rso' || id === 'center_col' || id === 'search' || id === 'app' || id === 'root') return true;
		const mark = (id + ' ' + classString(el) + ' ' + String(attr(el, 'aria-label') || '')).toLowerCase();
		if (mark && RE_PROTECTED_DIALOG_MARK.test(mark)) {
			const hasHardAdAttr = el.hasAttribute('data-zoneid') || el.hasAttribute('data-zone') || el.hasAttribute('data-shb') || el.hasAttribute('data-cl-spot') || el.hasAttribute('data-adspyglass');
			if (!hasHardAdAttr) return true;
		}
		return false;
	}

	function isFloatingAdModal(el) {
		if (!el || el.nodeType !== 1 || isFullSecurityChallengePage() || isCaptchaOrTurnstileElement(el)) return false;
		const tag = String(el.tagName || '').toLowerCase();
		if (tag !== 'div' && tag !== 'section' && tag !== 'dialog' && tag !== 'aside') return false;

		let style, rect;
		try {
			style = W.getComputedStyle(el);
			if (!style || (style.position !== 'fixed' && style.position !== 'sticky' && style.position !== 'absolute')) return false;
			if (style.display === 'none' || style.visibility === 'hidden') return false;
			const z = parseInt(style.zIndex, 10);
			if ((!isFinite(z) || z < 20) && style.position !== 'fixed' && style.position !== 'sticky') return false;
			rect = el.getBoundingClientRect();
		} catch (e) { return false; }

		const vw = W.innerWidth || D.documentElement.clientWidth || 0;
		const vh = W.innerHeight || D.documentElement.clientHeight || 0;
		if (!vw || !vh || rect.width <= 120 || rect.height <= 42) return false;
		if (isInPagePushAd(el, style, rect)) return true;
		const isStickyBar = (style.position === 'fixed' || style.position === 'sticky') && rect.width >= vw * 0.65 && rect.height >= 44 && rect.height <= 180;
		if (!isStickyBar && (rect.width <= 150 || rect.height <= 120)) return false;
		const isFullViewInterstitial = (style.position === 'fixed' || (style.position === 'absolute' && (parseInt(style.zIndex, 10) || 0) >= 100)) && (rect.width * rect.height >= vw * vh * 0.4);

		if (isProtectedModalContainer(el)) return false;

		const marked = ((el.id || '') + ' ' + classString(el)).trim();
		const hasHardAdAttr = el.hasAttribute('data-nvirya-ad-child') || el.hasAttribute('data-zoneid') || el.hasAttribute('data-zone') || el.hasAttribute('data-shb') || el.hasAttribute('data-cl-spot') || el.hasAttribute('data-adspyglass');
		let adEvidence = hasHardAdAttr || !!(marked && RE_AD_TOKEN.test(marked));

		let links = [],
			media = [];
		try {
			links = el.querySelectorAll('a[href]');
			media = el.querySelectorAll('img,iframe,object,embed,ins');
		} catch (e) {}

		if (!adEvidence && links.length + media.length === 0) return false;

		let untrustedExternalLink = false,
			trustedIdentityLink = false;
		for (let i = 0; i < Math.min(links.length, 8); i++) {
			const link = links[i];
			const u = safeUrl(link.href || attr(link, 'href'));
			const marker = ((link.id || '') + ' ' + classString(link)).trim();
			if (RE_AD_TOKEN.test(marker) || (u && isAdUrl(u))) adEvidence = true;
			if (u && isUntrustedCrossSiteUrl(u)) untrustedExternalLink = true;
			if (u && isTrustedPopupHost(u.hostname)) trustedIdentityLink = true;
		}
		for (let i = 0; i < Math.min(media.length, 8); i++) {
			const item = media[i];
			const u = safeUrl(attr(item, 'src') || attr(item, 'data-src') || '');
			const marker = ((item.id || '') + ' ' + classString(item)).trim();
			if (RE_AD_TOKEN.test(marker) || (u && isAdUrl(u))) adEvidence = true;
			if (u && isUntrustedCrossSiteUrl(u)) untrustedExternalLink = true;
			if (u && isTrustedPopupHost(u.hostname)) trustedIdentityLink = true;
		}

		if (trustedIdentityLink && !adEvidence) return false;

		const maxLinks = adEvidence ? 8 : 4;
		const maxMedia = adEvidence ? 8 : 4;
		if (links.length > maxLinks || media.length > maxMedia) return false;

		const text = meaningfulText(el);
		if (adEvidence) {
			if (text.length > 550) return false;
		} else if (isFullViewInterstitial && untrustedExternalLink) {
			if (text.length > 450) return false;
		} else {
			if (text.length >= 60) return false;
		}

		const hasClose = containsCloseControl(el);
		const sparseImageDialog = !isStickyBar && media.length > 0 && text.length < 15 && hasClose;
		const fullViewImageInterstitial = isFullViewInterstitial && media.length > 0 && untrustedExternalLink && text.length < 180;
		const backdropPlusCrossSite = isFullViewInterstitial && untrustedExternalLink && (adEvidence || hasClose || media.length > 0);
		return adEvidence || fullViewImageInterstitial || backdropPlusCrossSite || (media.length > 0 && untrustedExternalLink && hasClose) || sparseImageDialog;
	}

	function isBackdropFor(backdrop, modal) {
		if (!backdrop || !modal || backdrop === modal || backdrop.nodeType !== 1) return false;
		const tag = String(backdrop.tagName || '').toLowerCase();
		if (tag !== 'div' && tag !== 'section') return false;
		if (hasProtectedCleanupContent(backdrop) || meaningfulText(backdrop).length > 2) return false;
		let bs, ms, br, mr;
		try {
			bs = W.getComputedStyle(backdrop);
			ms = W.getComputedStyle(modal);
			br = backdrop.getBoundingClientRect();
			mr = modal.getBoundingClientRect();
		} catch (e) { return false; }
		if (!bs || !ms || (bs.position !== 'fixed' && bs.position !== 'absolute')) return false;
		const bz = parseInt(bs.zIndex, 10),
			mz = parseInt(ms.zIndex, 10);
		if (!isFinite(bz) || !isFinite(mz) || mz < 10 || bz > mz || (mz - bz) > 35) return false;
		const vw = W.innerWidth || D.documentElement.clientWidth || 0;
		const vh = W.innerHeight || D.documentElement.clientHeight || 0;
		return !!vw && !!vh && br.width >= vw * 0.95 && br.height >= vh * 0.95 &&
			br.width * br.height >= mr.width * mr.height;
	}

	function adjacentBackdropNodes(el) {
		if (!el || !el.parentElement) return [];
		const out = [];
		const seen = new Set();
		let prev = el.previousElementSibling;
		let count = 0;
		while (prev && count < 15) {
			if (!seen.has(prev) && isBackdropFor(prev, el)) {
				out.push(prev);
				seen.add(prev);
			}
			prev = prev.previousElementSibling;
			count++;
		}
		let next = el.nextElementSibling;
		count = 0;
		while (next && count < 15) {
			if (!seen.has(next) && isBackdropFor(next, el)) {
				out.push(next);
				seen.add(next);
			}
			next = next.nextElementSibling;
			count++;
		}
		const root = el.parentElement || (D && D.body);
		if (root && (root === D.body || root === D.documentElement)) {
			const bChildren = root.children;
			const limit = Math.min(bChildren.length, 30);
			for (let i = bChildren.length - 1; i >= Math.max(0, bChildren.length - limit); i--) {
				const cand = bChildren[i];
				if (cand && cand !== el && !seen.has(cand) && isBackdropFor(cand, el)) {
					out.push(cand);
					seen.add(cand);
				}
			}
		}
		return out;
	}

	function removeTrackedAdNode(el, reason) {
		if (!el || !el.parentNode) return false;
		if (isLegitimateMediaPreview(el)) return false;
		if (isBaitElement(el)) {
			try {
				el.setAttribute('data-nvirya-bait-heal', '1');
				el.style.setProperty('clip', 'rect(0,0,0,0)', 'important');
				el.style.setProperty('clip-path', 'inset(50%)', 'important');
				el.style.setProperty('opacity', '0', 'important');
				el.style.setProperty('pointer-events', 'none', 'important');
				el.style.setProperty('position', 'absolute', 'important');
			} catch (e) {}
			return false;
		}
		try {
			if (state.removedNodes.length > 200) state.removedNodes.shift();
			const parent = el.parentNode,
				next = el.nextSibling;
			state.removedNodes.push({ el, parent, next });
			parent.removeChild(el);
			stats.inc('removed');
			stats.inc('ads');
			log('BLOCK', 'dom', reason || 'remove', el.tagName);
			return true;
		} catch (e) { log('ERROR', 'apply', e && e.message); return false; }
	}

	function removePairedBackdrops(el) {
		const backdrops = adjacentBackdropNodes(el);
		for (const backdrop of backdrops) removeTrackedAdNode(backdrop, 'backdrop-removed');
		if (el && el.nodeType === 1 && (el.classList.contains('modal') || /\bmodal\b/i.test(el.className))) {
			try {
				const orphaned = D.querySelectorAll('.modal-backdrop, [class*="backdrop" i]');
				for (let i = 0; i < orphaned.length; i++) {
					const ob = orphaned[i];
					if (isBackdropFor(ob, el)) removeTrackedAdNode(ob, 'backdrop-removed');
				}
			} catch (e) {}
		}
	}

	function pruneAdAncestors(start) {
		if (isSearchEngineDomain(hostname)) return;
		let current = start;
		for (let depth = 0; current && depth < 5; depth++) {
			const tag = String(current.tagName || '').toLowerCase();
			const id = String(current.id || '').toLowerCase();
			if (tag === 'body' || tag === 'html' || tag === 'main' || tag === 'article' || tag === 'header' || tag === 'nav' ||
				id === 'botstuff' || id === 'rso' || id === 'center_col' || id === 'search' || id === 'app' || id === 'root') break;
			const next = current.parentElement;
			try { current.setAttribute('data-nvirya-ad-child', '1'); } catch (e) {}
			if (!hasProtectedCleanupContent(current)) {
				const idc = ((current.id || '') + ' ' + classString(current)).trim();
				const isAdWrap = RE_AD_TOKEN.test(idc) || /ad[-_]?overlay|ad[-_]?modal|ad[-_]?stack|sticky[-_]?ad/i.test(idc);
				const isFloat = isFloatingContainer(current);
				if ((isFloat && (isEmptyOrCloseOnly(current, 0) || meaningfulText(current).length <= 24)) || (isAdWrap && meaningfulText(current).length <= 24)) {
					removePairedBackdrops(current);
					if (removeTrackedAdNode(current, 'parent-pruned')) {
						current = next;
						continue;
					}
				}
			}
			current = next;
		}
	}

	function applyAction(el, action, reason) {
		if (!el || !el.parentNode) return;
		try {
			if (isLegitimateMediaPreview(el)) return;
			if (isBaitElement(el)) {
				try {
					el.setAttribute('data-nvirya-bait-heal', '1');
					el.style.setProperty('clip', 'rect(0,0,0,0)', 'important');
					el.style.setProperty('clip-path', 'inset(50%)', 'important');
					el.style.setProperty('opacity', '0', 'important');
					el.style.setProperty('pointer-events', 'none', 'important');
					el.style.setProperty('position', 'absolute', 'important');
					stats.inc('hidden');
					stats.inc('ads');
					log('BLOCK', 'dom', 'bait-auto-heal', el.tagName);
				} catch (e) {}
				return;
			}
			collapseEmptyAdAncestors(el);
			const shouldUnlock = /invisible-click-trap|anti-adblock|floating-ad-modal|suspicious-overlay|max-zindex-ad-overlay|fake-bot-overlay|shadow-dom-ad-host|backdrop-removed|parent-pruned/i.test(reason || '');
			if (action === 'remove') {
				const parent = el.parentNode;
				removePairedBackdrops(el);
				if (removeTrackedAdNode(el, reason || 'remove')) {
					pruneAdAncestors(parent);
					if (shouldUnlock) {
						sweepOrphanedBackdrops();
						scheduleUnlockPageScroll();
					}
				}
			} else if (action === 'hide') {
				if (state.hiddenNodes.has(el)) return;
				state.hiddenNodes.add(el);
				el.setAttribute('data-nvirya-hidden', reason || '1');
				stats.inc('hidden');
				if (shouldUnlock) {
					sweepOrphanedBackdrops();
					scheduleUnlockPageScroll();
				}
			}
		} catch (e) { log('ERROR', 'apply', e && e.message); }
	}

	function hasNonClosePayload(root, excludedNode) {
		if (!root) return false;
		const stack = [root];
		let visited = 0;
		while (stack.length && visited < 500) {
			const node = stack.pop();
			if (!node || node === excludedNode) continue;
			visited++;
			if (node.nodeType === 3) {
				const text = String(node.nodeValue || '').trim();
				if (text && !CLOSE_ICON_TEXT_RE.test(text)) return true;
				continue;
			}
			if (node.nodeType !== 1 || isCloseControl(node) || isNviryaNode(node)) continue;
			const tag = String(node.tagName || '').toLowerCase();
			if (/^(?:a|img|iframe|object|embed|video|audio|canvas|form|input|select|textarea)$/.test(tag)) return true;
			const children = node.childNodes || [];
			for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
		}
		return false;
	}

	function hasNearbyMeaningfulContent(closeEl, rect) {
		const parent = closeEl && closeEl.parentElement;
		if (!parent) return false;
		const parentTag = String(parent.tagName || '').toLowerCase();
		if (parentTag !== 'body' && parentTag !== 'html') {
			if (hasFormControls(parent) || hasProtectedPlayerContent(parent)) return true;
			if (meaningfulText(parent, closeEl).length > 20) return true;
			return hasNonClosePayload(parent, closeEl);
		}

		const siblings = parent.children || [];
		for (let i = 0; i < siblings.length; i++) {
			const sibling = siblings[i];
			if (sibling === closeEl || isCloseControl(sibling)) continue;
			let sr;
			try { sr = sibling.getBoundingClientRect(); } catch (e) { continue; }
			const dx = Math.max(0, rect.left - sr.right, sr.left - rect.right);
			const dy = Math.max(0, rect.top - sr.bottom, sr.top - rect.bottom);
			if (Math.sqrt(dx * dx + dy * dy) > 100) continue;
			if (meaningfulText(sibling).length > 10 || hasNonClosePayload(sibling, null)) return true;
		}
		return false;
	}

	function isOrphanCloseButton(el) {
		if (!el || !isCloseControl(el) || isNviryaNode(el) || isProtectedPlayer(el)) return false;
		const parent = el.parentElement;
		if (!parent || hasFormControls(parent) || hasProtectedPlayerContent(parent)) return false;
		let style, rect;
		try {
			style = W.getComputedStyle(el);
			rect = el.getBoundingClientRect();
		} catch (e) { return false; }
		if (!style || (style.position !== 'fixed' && style.position !== 'absolute')) return false;
		const z = parseInt(style.zIndex, 10);
		if (!isFinite(z) || z < 50) return false;
		if (hasNearbyMeaningfulContent(el, rect)) return false;
		const parentTag = String(parent.tagName || '').toLowerCase();
		return parentTag === 'body' || parentTag === 'html' || !hasNonClosePayload(parent, el);
	}

	const checkedCleanModals = new WeakSet();
	const checkedCleanCloseBtns = new WeakSet();

	function cleanupOrphanCloseButtons(root) {
		if (isDisabledHere() || isFullSecurityChallengePage()) return;
		let nodes = [];
		const query = '[class*="close" i],[id*="close" i],[aria-label*="close" i],[aria-label*="dismiss" i],button,[role="button"]';
		try {
			if (root && root.nodeType === 1 && root.matches && root.matches(query)) nodes.push(root);
			const found = root && root.querySelectorAll ? root.querySelectorAll(query) : D.querySelectorAll(query);
			for (let i = 0; i < found.length; i++) nodes.push(found[i]);
		} catch (e) { return; }
		const limit = Math.min(nodes.length, 200);
		for (let i = 0; i < limit; i++) {
			const el = nodes[i];
			if (!el || !el.parentNode || checkedCleanCloseBtns.has(el) || isCaptchaOrTurnstileElement(el)) continue;
			if (!isOrphanCloseButton(el)) {
				checkedCleanCloseBtns.add(el);
				continue;
			}
			const parent = el.parentElement;
			removePairedBackdrops(el);
			if (removeTrackedAdNode(el, 'orphan-close-removed')) pruneAdAncestors(parent);
		}
	}

	function cleanupFloatingAdModals(root) {
		if (isDisabledHere() || isFullSecurityChallengePage() || isFastPathTierA(hostname)) return;
		scanShadowRoots(root || D.documentElement);
		let nodes = [];
		const query = 'dialog,aside,div[style],section[style],div[class*="modal" i],div[class*="overlay" i],div[class*="popup" i],div[class*="sticky" i],div[class*="ad" i],div[id*="ad" i],[data-nvirya-ad-child]';
		try {
			if (root && root.nodeType === 1 && root.matches && root.matches(query)) nodes.push(root);
			const found = root && root.querySelectorAll ? root.querySelectorAll(query) : D.querySelectorAll(query);
			for (let i = 0; i < found.length; i++) nodes.push(found[i]);
		} catch (e) { return; }
		const limit = Math.min(nodes.length, 300);
		for (let i = 0; i < limit; i++) {
			const el = nodes[i];
			if (!el || !el.parentNode) continue;
			if (checkedCleanModals.has(el) && !el.hasAttribute('data-nvirya-ad-child')) continue;
			if (isFloatingAdModal(el)) {
				applyAction(el, 'remove', 'floating-ad-modal');
			} else {
				checkedCleanModals.add(el);
			}
		}
	}

	let overlayCleanupScheduled = false;
	let lastOverlayCleanupTs = 0;
	const overlayCleanupRoots = new Set();

	function scheduleOverlayCleanup(root) {
		if (isYouTubeDomain(hostname) || isSearchEngineDomain(hostname) || isFastPathTierA(hostname)) return;
		if (root) {
			const candidate = root.nodeType === 1 ? root : root.parentElement;
			if (candidate) overlayCleanupRoots.add(candidate);
			if (overlayCleanupRoots.size > 100) {
				overlayCleanupRoots.clear();
				if (D.documentElement) overlayCleanupRoots.add(D.documentElement);
			}
		}
		if (overlayCleanupScheduled) return;
		overlayCleanupScheduled = true;
		const delay = (typeof isActivelyScrolling !== 'undefined' && isActivelyScrolling) ? 280 : Math.max(60, 350 - (Date.now() - lastOverlayCleanupTs));
		setTimeout(() => {
			overlayCleanupScheduled = false;
			lastOverlayCleanupTs = Date.now();
			if (isDisabledHere() || isSearchEngineDomain(hostname) || isFastPathTierA(hostname)) return;
			const runCleanup = () => {
				try {
					const roots = Array.from(overlayCleanupRoots);
					overlayCleanupRoots.clear();
					if (!roots.length && D.documentElement) roots.push(D.documentElement);
					for (const scope of roots) {
						cleanupFloatingAdModals(scope);
						cleanupOrphanCloseButtons(scope);
						sweepFixedBanners(scope);
					}
				} catch (e) { log('ERROR', 'overlay-cleanup', e && e.message); }
			};
			if (typeof isActivelyScrolling !== 'undefined' && isActivelyScrolling) {
				runIdleTask(() => {
					if (!isActivelyScrolling) runCleanup();
				});
			} else {
				runCleanup();
			}
		}, delay);
	}

	let cosmeticStyleEl = null;

	function installCosmeticCSS() {
		if (!config.cosmeticFiltering) return;
		const customHostRules = [];
		customBlockedSet.forEach(domain => {
			const clean = String(domain || '').replace(/["\\]/g, '');
			if (clean) {
				customHostRules.push(`iframe[src*="${clean}"], img[src*="${clean}"], a[href*="//${clean}"]`);
			}
		});
		const extraSel = customHostRules.length ? ',\n    ' + customHostRules.join(',\n    ') : '';
		const css = `
    [id^="google_ads_"], [id^="aswift_"], [id^="div-gpt-ad"], ins[data-google-query-id], div[id^="google_ads_"][data-google-query-id], div[id^="div-gpt-ad"][data-google-query-id],
    ins.adsbygoogle, .aads-sticky, #aads-close, iframe[data-aa],
    aside.ads, .ads_single_top, .ads_single_center, .ads_header,
    .ads_download_1, .ads_download_2, .ads_download_u_1, .ads_download_u_2, .ads_download_u_3,
    .ad-stack, .pure-u-custom-ad, [data-ad-placeholder],
    .ytp-ad-overlay-container, .ytp-ad-overlay-slot, .ytp-ad-image-overlay,
    #player-ads, #masthead-ad, ytm-companion-slot, ytm-promoted-sparkles-web-renderer,
    [data-ad-slot], [data-ad-client], [data-ad-unit],
    iframe[src*="googlesyndication"], iframe[src*="doubleclick"],
    iframe[src*="adservice.google"], iframe[src*="amazon-adsystem"],
    iframe[src*="a-ads.com"],
    ins.adsbygoogle-noablate[data-anchor-status],
    .fc-monetization-dialog-container,
    #CybotCookiebotDialogPoweredbyCybot,
    [id*="adchoices-corner" i],
    [class*="corner-ad" i],
    [class*="peel-ad" i],
    [data-ad-placeholder],
    [data-test-id="ad-container"],
    [data-component="ad"],
    [data-ad-label],
    [class*="ad-placeholder" i],
    [class*="ad_placeholder" i],
    .caas-da,
    .darla-ad,
    .yom-ad,
    [id^="sda-"],
    div[class^="index__adWrapper"],
    div[class^="AdChoiceContainer"],
    [data-test-id="right-rail-ad"],
    [data-test-id^="pencil-ad"],
    [data-test-id*="ad-wrapper" i],
    [data-test-id*="ad-slot" i],
    [data-test-id*="advertisement" i],
    [aria-label="Advertisement" i],
    .m-ad,
    .m-gam,
    .m-gam__container,
    .m-gam__placeholder,
    .m-static-gam,
    [class*="gam__container" i],
    [class*="gam__placeholder" i],
    [class*="adPlaceholder" i],
    [data-config*="/us/aol/"],
    div.col-span-full:has(> .m-gam__container),
    div:has(> .m-gam__placeholder),
    #slot_LREC,
    body > div:not([class]):not([id]):has([style*="aolcdn.com/membership/paid_services/popup/ad_blocker_"]),
    body > div:not([class]):not([id]):has(+ div [style*="aolcdn.com/membership/paid_services/popup/ad_blocker_"]),
    div[data-shb],
    [data-shb="1"],
    section.cricfy-ad-section,
    .cricfy-ad,
    .cricfy-ad--shufflebox,
    iframe[srcdoc*="animation-shufflebox"],
    iframe[srcdoc*="sbxH"],
    iframe[srcdoc*="$G$"],
    iframe[srcdoc*="[[OUT_URL]]"],
    iframe[srcdoc*="data-onOpen"],
    div:has(iframe[srcdoc*="animation-shufflebox"]),
    div:has(iframe[srcdoc*="[[OUT_URL]]"]),
    div:has(iframe[srcdoc*="$G$"]),
    [id^="__clb-spot_"],
    [id*="-spot_"][id$="_container"],
    div:has(> [id^="__clb-spot_"]),
    div:has(> div > [id^="__clb-spot_"]),
    div:has(> div > div > [id^="__clb-spot_"]),
    ins[class^="eas"],
    ins[data-zoneid],
    div[data-zoneid],
    [data-ad-zone],
    [data-spot-id],
    [data-banner-id],
    [data-exo-zone],
    [data-cl-spot],
    [data-adspyglass],
    iframe[id^="exo_"],
    iframe[id^="asg_"],
    iframe[sandbox*="allow-popups-to-escape-sandbox"][scrolling="no"],
    iframe[sandbox*="allow-top-navigation-to-custom-protocols"][sandbox*="allow-popups"],
    iframe:not([src]):not([allowfullscreen])[sandbox*="allow-popups"],
    iframe[src="about:blank"]:not([allowfullscreen])[sandbox*="allow-popups"],
    div:has(> iframe[sandbox*="allow-popups-to-escape-sandbox"][scrolling="no"]),
    div:has(> div > iframe[sandbox*="allow-popups-to-escape-sandbox"][scrolling="no"]),
    iframe[src*="clickadilla"], iframe[src*="clickadu"], iframe[src*="adspyglass"],
    iframe[src*="exoclick"], iframe[src*="exosrv"], iframe[src*="realsrv"],
    iframe[src*="magsrv"], iframe[src*="trafficjunky"], iframe[src*="tsyndicate"],
    iframe[src*="juicyads"], iframe[src*="hilltopads"], iframe[src*="adsterra"],
    iframe[src*="twinred"], iframe[src*="trafficstars"], iframe[src*="galaksion"],
    iframe[src*="clickaine"], iframe[src*="profiton"], iframe[src*="highrevenueformat"],
    iframe[src*="effectivegatecpm"], iframe[src*="profitablegatecpm"], iframe[src*="bnhtml"],
    iframe[src*="topcreativeformat"], iframe[src*="highperformanceformat"],
    #_AM_POPUP_FRAME, #ads-preload, #mobileCatfish, #pmadv,
    #trd-exitintentbox, #wbounce-modal, #delulu-overlay, #wp_adbn_root,
    #splashy-ad-container-top,
    .interstitial-ad, .adace-slideup-slot-wrap, .div_pop, .fixadheightbottom,
    .ays-fpl-modal, .kill-adblock-container, .ad-blocking-advisor-wrapper,
    .aanetwork-ads-box, .ad_location, .banner-ads, .close-ads, div.float-ck:has(a img),
    .google-auto-placed, .quangcao, .samBannerUnit, .tpm-unit,
    .adthrive-placeholder-content, .connatix-wysiwyg-container,
    [class^="adHTML"], [id^="bn_bottom_fixed_"],
    div[style="position: fixed; inset: 0px; z-index: 2147483647; pointer-events: auto;"],
    .push-sdk-prompt-shell, body #notificationPopup, #webpushr-prompt-wrapper,
    .daftplugPublic, div[data-cypress="soft-push-notification-modal"],
    .js-push-notifications-modal-dialog, #kp-subscribe-window,
    #NotificationsAskMsg, #onesignal-popover-container,
    #smart_push_smio_overlay, #smart_push_smio_window,
    #visilabs_web_push_perm_box, amp-web-push-widget,
    .insider-opt-in-notification, .tsoft-push--in-notification, .cleverpush-bell,
    [data-ipp], [id^="ipp_"], [class*="in-page-push" i], [class*="inpage-push" i],
    [class*="notix-popup" i], [class*="izooto" i], [class*="richpush" i],
    [class*="rollerads" i], [class*="evadav" i], div[class*="_inpage" i],
    [data-push-ad], [data-inpage-push],
    [data-nvirya-hidden]${extraSel} {
      display: none !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }
    /* Ẩn khối quảng cáo tài trợ trên Google Search */
    div[data-text-ad], #tads, #taw, #bottomads,
    div[aria-label="Ads"], div[aria-label="Sponsored"], div[aria-label="Quảng cáo"],
    .uEierd, .mnr-c[data-hveid] > div > div[data-text-ad] {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      pointer-events: none !important;
    }
    /* Anti-adblock bait auto-heal: maintain dimensions while hidden from user */
    [data-nvirya-bait-heal] {
      clip: rect(0,0,0,0) !important;
      clip-path: inset(50%) !important;
      opacity: 0 !important;
      pointer-events: none !important;
      position: absolute !important;
    }
  `;
		try {
			let style = D.querySelector('style[data-nvirya-cosmetic]');
			if (!style) {
				style = D.createElement('style');
				style.setAttribute('data-nvirya-cosmetic', '');
				(D.head || D.documentElement).appendChild(style);
			}
			style.textContent = css;
			cosmeticStyleEl = style;
		} catch (e) {}
	}

	function installSiteRulesCSS() {
		const rules = state.siteRules[hostname];
		let style = D.querySelector('style[data-nvirya-site-rules]');
		if (!rules || !rules.length) {
			if (style && style.parentNode) style.parentNode.removeChild(style);
			return;
		}
		const css = rules.map(r => `${r.selector}{display:none!important;}`).join('\n');
		try {
			if (!style) {
				style = D.createElement('style');
				style.setAttribute('data-nvirya-site-rules', '');
				(D.head || D.documentElement).appendChild(style);
			}
			style.textContent = css;
		} catch (e) {}
	}

	let observer = null;
	const pendingQueue = [];
	const pendingSet = new WeakSet();
	let scheduled = false;
	const MAX_QUEUE = 800;
	const handledMetaRefresh = new WeakSet();
	const trackedVideos = new WeakSet();
	const clickedSkipButtons = new WeakSet();
	const activeAdVideos = new WeakMap();
	let videoScanScheduled = false;
	let videoScanTimer = null;
	let lastVideoScan = 0;

	function hasAdPlayerMarker(video) {
		if (isYouTubeDomain(hostname)) {
			const ytPlayer = (video && video.closest && video.closest('#movie_player, .html5-video-player')) ||
				D.querySelector('#movie_player, .html5-video-player');
			return !!(ytPlayer && ytPlayer.classList && (ytPlayer.classList.contains('ad-showing') || ytPlayer.classList.contains('ad-interrupting')));
		}
		let cur = video,
			depth = 0;
		while (cur && cur.nodeType === 1 && depth++ < 7) {
			const marker = ((cur.id || '') + ' ' + classString(cur) + ' ' + (attr(cur, 'aria-label') || '')).toLowerCase();
			const dataAd = (attr(cur, 'data-ad-playing') || attr(cur, 'data-ad-showing') || '').toLowerCase();
			if (dataAd === 'true' || /(?:ad[-_\s]?(?:showing|playing|video|container|player)|video[-_\s]?ad|ima[-_\s]?ad|preroll|midroll|advertisement|jw-flag-ads|dplayer-ad|artplayer-ad|videoadui)/i.test(marker)) return true;
			cur = cur.parentElement;
		}
		const src = String(video.currentSrc || video.src || attr(video, 'src') || '').toLowerCase();
		return /(?:googlesyndication|doubleclick|adservice|\/ads?(?:\/|[-_.])|imasdk)/i.test(src);
	}

	function restoreAdVideo(video) {
		const saved = activeAdVideos.get(video);
		if (!saved) return;
		activeAdVideos.delete(video);
		try { video.muted = saved.muted; } catch (e) {}
		try { if (isFinite(saved.volume)) video.volume = saved.volume; } catch (e) {}
		try { if (isFinite(saved.playbackRate) && saved.playbackRate > 0) video.playbackRate = saved.playbackRate; } catch (e) {}
	}

	function handleAdVideo(video) {
		if (!video || !hasAdPlayerMarker(video)) return false;
		if (!activeAdVideos.has(video)) {
			activeAdVideos.set(video, {
				muted: !!video.muted,
				volume: Number(video.volume),
				playbackRate: Number(video.playbackRate) || 1
			});
			stats.inc('ads');
		}
		try { video.muted = true; } catch (e) {}
		try { video.volume = 0; } catch (e) {}
		try { video.playbackRate = 16; } catch (e) {}
		const duration = Number(video.duration);
		if (isFinite(duration) && duration > 0.5 && video.currentTime < duration - 0.1) {
			const targetTime = Math.max(0, duration - 0.05);
			try { video.currentTime = targetTime; } catch (e) {
				try { if (typeof video.fastSeek === 'function') video.fastSeek(targetTime); } catch (e2) {}
			}
		}
		return true;
	}

	function scheduleVideoAdScan() {
		if (videoScanScheduled || isDisabledHere()) return;
		videoScanScheduled = true;
		const run = function() {
			videoScanScheduled = false;
			if (isDisabledHere() || !D.body) return;
			const now = Date.now();
			if (now - lastVideoScan < 150) {
				if (!videoScanTimer) videoScanTimer = setTimeout(function() {
					videoScanTimer = null;
					scheduleVideoAdScan();
				}, 150);
				return;
			}
			lastVideoScan = now;
			let hasActiveAd = false;
			try {
				const skip = D.querySelectorAll('.ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-ad-SkipButton,ytm-skip-ad-renderer button,.ytp-ad-overlay-close-button,.videoAdUiSkipButton,[class*="skip-ad" i],[class*="ad-skip" i],[aria-label*="skip ad" i],[data-testid*="skip-ad" i],.jw-skip,.vjs-ad-skip-button,.dplayer-ad-skip,.artplayer-ad-skip');
				for (let i = 0; i < Math.min(skip.length, 30); i++) {
					const button = skip[i];
					if (clickedSkipButtons.has(button) || isNviryaNode(button)) continue;
					const rect = button.getBoundingClientRect();
					const style = W.getComputedStyle(button);
					if (!style || style.display === 'none' || style.visibility === 'hidden' || rect.width < 2 || rect.height < 2) continue;
					if (button.disabled || attr(button, 'aria-disabled') === 'true') continue;
					clickedSkipButtons.add(button);
					try {
						button.click();
						log('INFO', 'video-ad', 'clicked skip-ad control');
					} catch (e) {}
				}
				const videos = D.querySelectorAll('video');
				for (let i = 0; i < Math.min(videos.length, 40); i++) {
					const video = videos[i];
					if (!trackedVideos.has(video)) {
						trackedVideos.add(video);
						video.addEventListener('timeupdate', scheduleVideoAdScan, { passive: true });
						video.addEventListener('loadedmetadata', scheduleVideoAdScan, { passive: true });
						video.addEventListener('play', scheduleVideoAdScan, { passive: true });
						video.addEventListener('ended', scheduleVideoAdScan, { passive: true });
					}
					if (handleAdVideo(video)) hasActiveAd = true;
					else if (activeAdVideos.has(video)) restoreAdVideo(video);
				}
			} catch (e) {}
			if (hasActiveAd && !videoScanTimer) {
				videoScanTimer = setTimeout(function() {
					videoScanTimer = null;
					scheduleVideoAdScan();
				}, 500);
			} else if (!hasActiveAd && videoScanTimer) {
				clearTimeout(videoScanTimer);
				videoScanTimer = null;
			}
		};
		if (typeof W.requestAnimationFrame === 'function') W.requestAnimationFrame(run);
		else setTimeout(run, 32);
	}

	function removeMetaRefresh(root) {
		if (!config.redirectProtection || isDisabledHere() || !root) return;
		const candidates = [];
		try {
			if (root.nodeType === 1 && String(root.tagName).toLowerCase() === 'meta') candidates.push(root);
			if (root.querySelectorAll) {
				const found = root.querySelectorAll('meta[http-equiv]');
				for (let i = 0; i < found.length; i++) candidates.push(found[i]);
			}
		} catch (e) {}
		for (const meta of candidates) {
			if (handledMetaRefresh.has(meta)) continue;
			const equiv = (attr(meta, 'http-equiv') || '').trim().toLowerCase();
			if (equiv !== 'refresh') continue;
			handledMetaRefresh.add(meta);
			if (!isMaliciousMetaRefresh(meta)) continue;
			const content = attr(meta, 'content') || '';
			try {
				if (!meta.parentNode) continue;
				meta.parentNode.removeChild(meta);
				recordBlocked('redirect', 'meta-refresh', content);
			} catch (e) { log('ERROR', 'meta-refresh', e && e.message); }
		}
	}

	let queueChunkRunning = false;

	function scheduleProcess() {
		if (scheduled || queueChunkRunning) return;
		scheduled = true;
		const run = () => {
			scheduled = false;
			processQueue();
		};
		if (typeof W.requestIdleCallback === 'function') {
			W.requestIdleCallback(run, { timeout: 250 });
		} else {
			setTimeout(run, 32);
		}
	}

	function processQueue() {
		if (queueChunkRunning || pendingQueue.length === 0) return;
		queueChunkRunning = true;
		const batch = pendingQueue.splice(0, pendingQueue.length);
		processInChunks(batch, (el) => {
			if (!el) return;
			pendingSet.delete(el);
			try { inspectAndAct(el); } catch (e) { log('ERROR', 'scan', e && e.message); }
		}, 8, () => {
			queueChunkRunning = false;
			if (pendingQueue.length > 0) scheduleProcess();
		});
	}

	const RE_FAKE_BOT_TEXT = /(?:xác minh bạn không phải|không phải là bot|hãy xác minh|nhấn tiếp tục|bấm tiếp tục|verify you are (?:not a )?(?:bot|human)|human verification|robot check|click allow|nhấn cho phép|press continue|tap continue|robot verification|chú ý\s*:.*tiếp tục)/i;
	const LEGIT_CAPTCHA_SELECTOR = 'iframe[src*="challenges.cloudflare.com"], iframe[src*="google.com/recaptcha"], iframe[src*="recaptcha.net"], iframe[src*="hcaptcha.com"], .cf-turnstile, .g-recaptcha, .h-captcha, [data-sitekey], [data-nvirya-safe="captcha"], input[name="cf-turnstile-response"], input[name="g-recaptcha-response"], input[name="h-captcha-response"], #challenge-running, #challenge-stage, #challenge-form, #cf-wrapper';

	function hasLegitCaptchaIframe(rootNode) {
		if (!rootNode) return false;
		if (isFullSecurityChallengePage() || isCaptchaOrTurnstileElement(rootNode)) return true;
		if (!rootNode.querySelector) return false;
		try {
			return !!rootNode.querySelector(LEGIT_CAPTCHA_SELECTOR);
		} catch (e) {
			return false;
		}
	}

	function isFakeBotVerificationModal(el) {
		if (!el || el.nodeType !== 1 || isNviryaNode(el) || isProtectedPlayer(el)) return false;
		const tag = String(el.tagName || '').toLowerCase();
		if (tag === 'html' || tag === 'body' || tag === 'main') return false;
		let cs;
		try { cs = W.getComputedStyle(el); } catch (e) { return false; }
		if (!cs || (cs.position !== 'fixed' && cs.position !== 'absolute')) return false;
		const z = parseInt(cs.zIndex, 10);
		if (!isFinite(z) || z <= 999) return false;
		if (hasLegitCaptchaIframe(el)) return false;

		const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
		if (text && text.length <= 600 && RE_FAKE_BOT_TEXT.test(text)) {
			return true;
		}
		const sr = el.shadowRoot || el.__nvirya_sr;
		if (sr && !hasLegitCaptchaIframe(sr)) {
			const shadowText = String(sr.textContent || '').replace(/\s+/g, ' ').trim();
			if (shadowText && shadowText.length <= 600 && RE_FAKE_BOT_TEXT.test(shadowText)) {
				return true;
			}
		}
		return false;
	}

	function isShadowDomAdHost(el) {
		if (!el || el.nodeType !== 1 || isNviryaNode(el)) return false;
		const sr = el.shadowRoot || el.__nvirya_sr;
		if (!sr) return false;
		if (attr(el, 'data-nvirya-ui') !== null || isProtectedPlayer(el)) return false;
		if (hasLegitCaptchaIframe(sr)) return false;
		try {
			const srText = String(sr.textContent || '').replace(/\s+/g, ' ').trim();
			if (srText && srText.length <= 600 && RE_FAKE_BOT_TEXT.test(srText)) return true;

			const links = sr.querySelectorAll ? sr.querySelectorAll('a[href], iframe[src], script[src]') : [];
			for (let i = 0; i < Math.min(links.length, 15); i++) {
				const raw = attr(links[i], 'href') || attr(links[i], 'src') || '';
				const u = safeUrl(raw);
				if (u && isAdUrl(u)) return true;
			}

			const styles = sr.querySelectorAll ? sr.querySelectorAll('style') : [];
			for (let i = 0; i < styles.length; i++) {
				const cssText = styles[i].textContent || '';
				if (/position\s*:\s*fixed/i.test(cssText) && /z-index\s*:\s*214748\d{4}/i.test(cssText) && srText.length < 300) {
					return true;
				}
			}
		} catch (e) {}
		return false;
	}

	function scanShadowRoots(root) {
		if (!root || isDisabledHere() || isFastPathTierA(hostname) || isSearchEngineDomain(hostname)) return;
		try {
			if (root.nodeType === 1 && root.shadowRoot && isShadowDomAdHost(root)) {
				applyAction(root, 'remove', 'shadow-dom-ad-host');
				return;
			}
			const candidates = root.querySelectorAll ? root.querySelectorAll('div[style], section[style], aside[style], body > div') : [];
			const lim = Math.min(candidates.length, 60);
			for (let i = 0; i < lim; i++) {
				const el = candidates[i];
				if (!el || isNviryaNode(el)) continue;
				if (el.shadowRoot && isShadowDomAdHost(el)) {
					applyAction(el, 'remove', 'shadow-dom-ad-host');
				} else if (isFakeBotVerificationModal(el)) {
					applyAction(el, 'remove', 'fake-bot-overlay');
				}
			}
		} catch (e) {}
	}

	function guardMaxZIndexNode(el) {
		if (!el || el.nodeType !== 1 || isFastPathTierA(hostname) || isSearchEngineDomain(hostname)) return;
		if (isNviryaNode(el) || isProtectedPlayer(el) || isLegitimateMediaPreview(el)) return;
		const tag = String(el.tagName || '').toLowerCase();
		if (tag === 'html' || tag === 'body' || tag === 'head' || tag === 'script' || tag === 'style') return;
		try {
			if (el.shadowRoot && isShadowDomAdHost(el)) {
				applyAction(el, 'remove', 'max-zindex-ad-overlay');
				return;
			}
			const cs = W.getComputedStyle(el);
			if (!cs) return;
			const z = parseInt(cs.zIndex, 10);
			if (isFinite(z) && z >= 2147483000) {
				el.style.setProperty('z-index', '2147482000', 'important');
			}
			if (cs.position !== 'fixed' && cs.position !== 'sticky' && cs.position !== 'absolute') return;
			if (isFakeBotVerificationModal(el)) {
				applyAction(el, 'remove', 'max-zindex-ad-overlay');
				return;
			}
			if (isFloatingAdModal(el) || isInvisibleTrap(el)) {
				const idc = ((el.id || '') + ' ' + classString(el)).trim();
				const hasAdLink = el.querySelector && (el.querySelector('iframe[src*="ad"], ins.adsbygoogle, a[href*="click.php"]') || isResponsiveAdContainer(el));
				const isCrossAd = el.querySelector && el.querySelector('a[href]') && isAdUrl(safeUrl(el.querySelector('a[href]').href));
				if (RE_AD_TOKEN.test(idc) || hasAdLink || isCrossAd || isInvisibleTrap(el)) {
					applyAction(el, 'remove', 'max-zindex-ad-overlay');
					sweepOrphanedBackdrops();
				}
			}
		} catch (e) {}
	}

	function ensureNviryaHostLast() {
		try {
			const uiHost = D.querySelector('[data-nvirya-ui]');
			if (!uiHost) return;
			const parent = D.documentElement || D.body;
			if (parent && uiHost.parentNode === parent && parent.lastElementChild !== uiHost) {
				parent.appendChild(uiHost);
			}
		} catch (e) {}
	}

	function inspectAndAct(el) {
		if (!el || el.nodeType !== 1) return;
		if (isDisabledHere() || isYouTubeDomain(hostname)) return;

		const tag = (el.tagName || '').toLowerCase();
		if (tag === 'script') {
			neutralizeScriptNode(el);
			return;
		}

		const hasShadow = Boolean(el.shadowRoot || el.__nvirya_sr);
		if (!hasShadow && !CANDIDATE_TAGS.has(tag) && !tag.includes('-')) return;
		if (el.hasAttribute && el.hasAttribute('data-nvirya-hidden')) return;
		if (isNviryaNode(el)) return;

		const isTierAOrSearch = isFastPathTierA(hostname) || isSearchEngineDomain(hostname);

		if (!isTierAOrSearch) {
			if (hasShadow && isShadowDomAdHost(el)) {
				applyAction(el, 'remove', 'shadow-dom-ad-host');
				return;
			}

			if (isFakeBotVerificationModal(el)) {
				applyAction(el, 'remove', 'fake-bot-overlay');
				return;
			}

			if (config.antiAdblock && AntiAdblockEngine.inspectCandidate(el)) {
				return;
			}

			guardMaxZIndexNode(el);

			if ((tag === 'div' || tag === 'section' || tag === 'dialog' || tag === 'aside') && (isInPagePushAd(el) || isFloatingAdModal(el))) {
				applyAction(el, 'remove', 'floating-ad-modal');
				return;
			}
		}

		const decision = inspectNode(el);
		if (decision.action !== 'ignore') {
			applyAction(el, decision.action, decision.reason);
			return;
		}

		if (!isTierAOrSearch && (tag === 'div' || tag === 'section' || tag === 'aside' || tag === 'iframe')) {
			if (isSuspiciousOverlay(el)) applyAction(el, 'remove', 'suspicious-overlay');
		}
	}

	const batchedEnqueueSet = new Set();
	let batchEnqueueScheduled = false;
	let searchEnqueueTimer = null;
	let searchEnqueueFirstTs = 0;
	const isSearchEngineHost = isSearchEngineDomain(hostname);

	let isActivelyScrolling = false;
	let lastScrollTop = 0;
	let lastScrollTs = 0;
	let scrollVelocity = 0;
	let scrollIdleTimer = null;

	function onGlobalScroll() {
		if (typeof runIdleTask !== 'function') {
			const g = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : null));
			if (g) g.runIdleTask = (fn, timeout = 2000) => (typeof W.requestIdleCallback === 'function' ? W.requestIdleCallback(fn, { timeout: timeout || 2500 }) : setTimeout(fn, timeout));
		}
		const now = Date.now();
		const currentY = W.pageYOffset || (D.documentElement && D.documentElement.scrollTop) || (D.body && D.body.scrollTop) || 0;
		const dt = now - lastScrollTs;
		if (dt > 0 && lastScrollTs > 0) {
			scrollVelocity = Math.abs(currentY - lastScrollTop) / dt;
		}
		lastScrollTop = currentY;
		lastScrollTs = now;
		isActivelyScrolling = true;

		if (scrollIdleTimer) clearTimeout(scrollIdleTimer);
		scrollIdleTimer = setTimeout(() => {
			isActivelyScrolling = false;
			scrollVelocity = 0;
			runIdleTask(() => {
				if (!isActivelyScrolling && pendingQueue.length > 0) {
					scheduleProcess();
				}
			}, 300);
		}, 180);
	}
	try {
		W.addEventListener('scroll', onGlobalScroll, { passive: true, capture: true });
	} catch (e) {}

	function flushBatchedEnqueue() {
		batchEnqueueScheduled = false;
		if (searchEnqueueTimer) {
			clearTimeout(searchEnqueueTimer);
			searchEnqueueTimer = null;
		}
		searchEnqueueFirstTs = 0;
		if (!batchedEnqueueSet.size) return;
		batchedEnqueueSet.forEach((el) => {
			if (!el || el.nodeType !== 1 || pendingSet.has(el)) return;
			if (pendingQueue.length >= MAX_QUEUE) {
				const dropped = pendingQueue.shift();
				if (dropped) pendingSet.delete(dropped);
			}
			pendingSet.add(el);
			pendingQueue.push(el);
		});
		batchedEnqueueSet.clear();
		scheduleProcess();
	}

	function enqueue(el) {
		if (!el || el.nodeType !== 1 || pendingSet.has(el)) return;
		if (isSearchEngineHost && (attr(el, 'jsaction') !== null || attr(el, 'data-ved') !== null || attr(el, 'jscontroller') !== null)) {
			return;
		}
		batchedEnqueueSet.add(el);
		if (isSearchEngineHost) {
			const now = Date.now();
			if (!searchEnqueueFirstTs) searchEnqueueFirstTs = now;
			if (now - searchEnqueueFirstTs >= 300) {
				flushBatchedEnqueue();
				return;
			}
			if (searchEnqueueTimer) clearTimeout(searchEnqueueTimer);
			searchEnqueueTimer = setTimeout(flushBatchedEnqueue, 120);
			return;
		}
		if (isActivelyScrolling) {
			if (!batchEnqueueScheduled) {
				batchEnqueueScheduled = true;
				runIdleTask(() => {
					batchEnqueueScheduled = false;
					flushBatchedEnqueue();
				});
			}
			return;
		}
		if (!batchEnqueueScheduled) {
			batchEnqueueScheduled = true;
			if (typeof W.requestAnimationFrame === 'function') W.requestAnimationFrame(flushBatchedEnqueue);
			else setTimeout(flushBatchedEnqueue, 16);
		}
	}

	function startObserver() {
		if (observer) return;
		const target = D.documentElement || D;
		if (!target) return;
		const isYT = isYouTubeDomain(hostname);
		const isTierA = isFastPathTierA(hostname);
		const pendingMutationRecords = [];
		let mutationBatchScheduled = false;
		let searchMutationDebounceTimer = null;
		let searchMutationFirstTs = 0;

		const attrMutationThrottle = new WeakMap();
		const RE_OVERLAY_STYLE_HINT = /(?:display|visibility|opacity|z-index|position|pointer-events|clip)/i;
		const RE_OVERLAY_ATTR_HINT = /(?:modal|overlay|popup|interstitial|vignette|backdrop|banner|dialog|ad[-_]|show|open|active|visible)/i;
		const processMutationBatch = () => {
			mutationBatchScheduled = false;
			if (searchMutationDebounceTimer) {
				clearTimeout(searchMutationDebounceTimer);
				searchMutationDebounceTimer = null;
			}
			searchMutationFirstTs = 0;
			if (isDisabledHere() || !pendingMutationRecords.length) {
				pendingMutationRecords.length = 0;
				return;
			}
			const mutations = pendingMutationRecords.splice(0, pendingMutationRecords.length);

			if (isYT) {
				let shouldScanVideo = false;
				for (let i = 0; i < mutations.length; i++) {
					const m = mutations[i];
					if (m.type === 'attributes') {
						const tNode = m.target;
						if (tNode && tNode.classList && (tNode.classList.contains('ad-showing') || tNode.classList.contains('ad-interrupting') || tNode.id === 'movie_player')) {
							shouldScanVideo = true;
							break;
						}
					} else if (m.addedNodes && m.addedNodes.length) {
						for (let j = 0; j < m.addedNodes.length; j++) {
							const n = m.addedNodes[j];
							if (n && n.nodeType === 1) {
								const tag = String(n.tagName || '').toLowerCase();
								if (tag === 'video' || tag.indexOf('ad') !== -1 || tag.indexOf('skip') !== -1 || (n.classList && n.classList.contains('ytp-ad-module'))) {
									shouldScanVideo = true;
									break;
								}
							}
						}
						if (shouldScanVideo) break;
					}
				}
				if (shouldScanVideo) scheduleVideoAdScan();
				return;
			}

			if (isFullSecurityChallengePage()) return;

			let hasMutations = false;
			let rootChildAdded = false;
			const seenAttrTargets = isTierA ? null : new Set();
			for (let i = 0; i < mutations.length; i++) {
				const m = mutations[i];
				if (m.type === 'childList') {
					for (let j = 0; j < m.addedNodes.length; j++) {
						const n = m.addedNodes[j];
						if (n.nodeType === 1) {
							if (n.namespaceURI === 'http://www.w3.org/2000/svg') continue;
							if (isSearchEngineHost && (attr(n, 'jsaction') !== null || attr(n, 'data-ved') !== null || attr(n, 'jscontroller') !== null)) {
								continue;
							}
							if (isNviryaNode(n)) continue;
							const nTag = String(n.tagName || '').toLowerCase();
							if (nTag === 'script') {
								if (neutralizeScriptNode(n)) continue;
							}
							if (!isTierA && !isSearchEngineHost) {
								if (nTag === 'html' || nTag === 'body') captureScrollBaseline(n);
								if (m.target === D.documentElement || m.target === D.body) {
									rootChildAdded = true;
									guardMaxZIndexNode(n);
								}
								if (nTag === 'meta' || n.firstElementChild) {
									neutralizeMetaRefresh(n);
								}
								queueTrapNode(n, false);
							} else if (m.target === D.documentElement || m.target === D.body) {
								rootChildAdded = true;
							}
							enqueue(n);
							if (n.firstElementChild && n.querySelectorAll) {
								try {
									if (!isTierA && !isSearchEngineHost) {
										scanShadowRoots(n);
										const scripts = n.querySelectorAll('script');
										for (let s = 0; s < scripts.length; s++) neutralizeScriptNode(scripts[s]);
									}
									const candidates = n.querySelectorAll(TARGETED_CANDIDATE_SELECTOR);
									const lim = Math.min(candidates.length, 24);
									for (let k = 0; k < lim; k++) enqueue(candidates[k]);
								} catch (err) {}
							}
							hasMutations = true;
						}
					}
				} else if (m.type === 'attributes') {
					if (isTierA) continue;
					const targetNode = m.target;
					if (targetNode && targetNode.nodeType === 1 && !seenAttrTargets.has(targetNode) && targetNode.namespaceURI !== 'http://www.w3.org/2000/svg') {
						seenAttrTargets.add(targetNode);
						const attrName = m.attributeName || '';
						const isClassOrStyle = attrName === 'class' || attrName === 'style';
						if (isSearchEngineHost && (isClassOrStyle || attr(targetNode, 'jsaction') !== null || attr(targetNode, 'data-ved') !== null || attr(targetNode, 'jscontroller') !== null)) {
							continue;
						}
						if (isNviryaNode(targetNode)) continue;
						// Prevent self-trigger loops when Nvirya hides/collapses nodes via style/attributes.
						if (isClassOrStyle && (targetNode.hasAttribute('data-nvirya-hidden') || targetNode.hasAttribute('data-nvirya-collapsed') || targetNode.hasAttribute('data-nvirya-bait-heal'))) {
							continue;
						}
						if (isClassOrStyle) {
							const tTag = String(targetNode.tagName || '').toLowerCase();
							if (tTag === 'html' || tTag === 'body') continue;
							if (RE_SAFE_TEXT_TAGS.test(tTag)) continue;
							const nowAttr = Date.now();
							const lastAttr = attrMutationThrottle.get(targetNode) || 0;
							if (nowAttr - lastAttr < 500) continue;
							if (attrName === 'style') {
								const inlineSt = String(attr(targetNode, 'style') || '');
								if (!RE_OVERLAY_STYLE_HINT.test(inlineSt) && !checkedCleanModals.has(targetNode)) continue;
							} else {
								const idcHint = ((targetNode.id || '') + ' ' + classString(targetNode) + ' ' + String(attr(targetNode, 'role') || '')).toLowerCase();
								const isPotentialOverlayTag = tTag === 'iframe' || tTag === 'dialog' || tTag === 'aside';
								if (!isPotentialOverlayTag && !RE_OVERLAY_ATTR_HINT.test(idcHint) && !checkedCleanModals.has(targetNode)) continue;
							}
							attrMutationThrottle.set(targetNode, nowAttr);
						}
						checkedCleanModals.delete(targetNode);
						if (!isSearchEngineHost) {
							guardMaxZIndexNode(targetNode);
							queueTrapNode(targetNode, false);
						}
						enqueue(targetNode);
						hasMutations = true;
					}
				}
			}
			if (rootChildAdded) ensureNviryaHostLast();
			if (hasMutations && !isTierA && !isSearchEngineHost) {
				scheduleOverlayCleanup();
				scheduleVideoAdScan();
			}
		};

		try {
			observer = new MutationObserver((mutations) => {
				if (isDisabledHere()) return;
				for (let i = 0; i < mutations.length; i++) {
					if (pendingMutationRecords.length < 1200) {
						pendingMutationRecords.push(mutations[i]);
					}
				}
				if (isSearchEngineHost) {
					const now = Date.now();
					if (!searchMutationFirstTs) searchMutationFirstTs = now;
					if (now - searchMutationFirstTs >= 350 || pendingMutationRecords.length >= 900) {
						processMutationBatch();
					} else {
						if (searchMutationDebounceTimer) clearTimeout(searchMutationDebounceTimer);
						searchMutationDebounceTimer = setTimeout(processMutationBatch, 120);
					}
				} else if (isActivelyScrolling) {
					if (!mutationBatchScheduled) {
						mutationBatchScheduled = true;
						runIdleTask(() => {
							mutationBatchScheduled = false;
							processMutationBatch();
						});
					}
				} else if (!mutationBatchScheduled) {
					mutationBatchScheduled = true;
					if (typeof W.requestAnimationFrame === 'function') {
						W.requestAnimationFrame(processMutationBatch);
					} else {
						setTimeout(processMutationBatch, 16);
					}
				}
			});
			const obsConfig = {
				childList: true,
				subtree: true
			};
			if (!isTierA) {
				obsConfig.attributes = true;
				obsConfig.attributeFilter = isYT ? ['src'] : ['src', 'href', 'id', 'data-src', 'data-srcset', 'class', 'style'];
			}
			observer.observe(target, obsConfig);
			if (D.documentElement) {
				captureScrollBaseline(D.documentElement);
				neutralizeMetaRefresh(D.documentElement);
				queueTrapNode(D.documentElement, true);
			}
			if (D.body) captureScrollBaseline(D.body);
		} catch (e) {
			observer = null;
		}
	}

	function initialScan() {
		const root = D.body || D.documentElement;
		if (!root || isDisabledHere()) return;
		removeMetaRefresh(root);
		scheduleOverlayCleanup(root);
		queueTrapNode(root, true);
		scheduleVideoAdScan();
		let candidates = [];
		try {
			candidates = root.querySelectorAll ? Array.from(root.querySelectorAll(TARGETED_CANDIDATE_SELECTOR)) : [];
		} catch (e) {}
		if (candidates.length > 0) {
			processInChunks(candidates, (el) => {
				if (!el || !el.isConnected) return;
				queueTrapNode(el, false);
				enqueue(el);
			}, 8);
		}
	}

	function installSPAHooks() {
		try {
			const h = W.history;
			if (h && !h.__nvirya) {
				['pushState', 'replaceState'].forEach(k => {
					const orig = h[k];
					if (typeof orig !== 'function') return;
					h[k] = function() {
						const ret = orig.apply(this, arguments);
						try { onLocationChange(); } catch (e) {}
						return ret;
					};
				});
				try { Object.defineProperty(h, '__nvirya', { value: true }); } catch (e) {}
			}
			W.addEventListener('popstate', onLocationChange, true);
		} catch (e) {}
	}
	let lastHref = location.href;

	const AntiAdblockEngine = (() => {
		const CONFIDENCE_THRESHOLD = 65;
		const MAX_RETRIES_PER_SIG = 5;
		const RETRY_WINDOW_MS = 30000;
		const RETRY_DELAYS = [140, 320, 750, 1600, 3000];

		const RE_STRONG_ADB_TEXT = /(?:ad[-\s]?blocker\s+detected|adblock(?:er)?\s+detected|disable\s+(?:your\s+)?ad[-\s]?blocker|turn\s+off\s+(?:your\s+)?ad[-\s]?blocker|allow\s+ads\s+on\s+this\s+site|whitelist\s+(?:us|this\s+site)|it\s+looks\s+like\s+you(?:'re|\s+are)\s+using\s+an?\s+ad[-\s]?blocker|we\s+noticed\s+you(?:'re|\s+are)\s+using\s+an?\s+ad[-\s]?blocker|please\s+disable\s+(?:your\s+)?ad[-\s]?blocker|ad[-\s]?blocker\s+is\s+(?:enabled|active|on)|continue\s+without\s+disabling|continue\s+with\s+ads|we\s+use\s+ads\s+to\s+keep\s+our\s+content\s+free|to\s+access\s+our\s+site,?\s+disable\s+your\s+ad[-\s]?blocker|disable\s+my\s+ad[-\s]?blocker|ads\s+keep\s+this\s+site\s+free|support\s+our\s+journalism|please\s+allow\s+ads|turn\s+off\s+your\s+ad\s+blocker\s+to\s+continue|vui\s+lòng\s+tắt\s+trình\s+chặn\s+quảng\s+cáo|phát\s+hiện\s+trình\s+chặn\s+quảng\s+cáo)/i;
		const RE_ACTION_CTA_TEXT = /(?:i(?:'ve|\s+have)\s+disabled\s+(?:my\s+)?ad[-\s]?blocker|allowlist\s+us|refresh\s+page|reload\s+page|verify\s+you\s+disabled|tiếp\s+tục|tôi\s+đã\s+tắt)/i;
		const RE_KNOWN_ADB_MARKER = /(?:^|[^a-z0-9])(?:fc-ab-root|fc-dialog-container|fc-whitelist-dialog|adblock[-_]?(?:modal|overlay|wrapper|popup|notice|wall|warning|detect|detector|mask|root|box|gate)|anti[-_]?adblock|admiral[-_]?(?:modal|root|overlay)?|btloader|sp_message_container|yahoo[-_]?adblock|blockadblock|fuckadblock|ab-iam-root|adb[-_]?modal|adblocker[-_]?modal)(?=[^a-z0-9]|$)/i;
		const RE_WRAPPER_HINT = /(?:modal|overlay|backdrop|popup|dialog|adblock|fc-ab|tp-modal|portal|wrapper|mask|curtain|scrim|fixed|layer|wall|gate)/i;
		const RE_COOKIE_CMP = /(?:\bcookie(?:s)?\b|\bgdpr\b|\bccpa\b|\bconsent\b|onetrust|cookiebot|trustarc|didomi|accept\s+all\s+cookies|manage\s+(?:cookie\s+)?preferences|privacy\s+preferences|we\s+use\s+cookies)/i;
		const RE_AUTH_PAYWALL = /(?:\bsign\s*in\b|\blog\s*in\b|create\s+an?\s+account|forgot\s+password|enter\s+your\s+(?:email|password)|subscription\s+required|subscribe\s+to\s+continue|already\s+a\s+subscriber)/i;
		const SCROLL_LOCK_CLASSES = ['no-scroll', 'noscroll', 'modal-open', 'overflow-hidden', 'lock-scroll', 'adblock-modal-open', 'fc-ab-lock', 'body-lock'];

		const recoveredSet = new WeakSet();
		const inspectedSignatureByNode = new WeakMap();
		const signatureHistory = new Map(); // sig -> { count, retryCount, firstSeen, lastSeen, timerId }
		const recoveryRecords = []; // { target, wrapper, backdrops, hiddenAttr, inlineSnapshot, reason, category, score }
		const cssStyleSnapshots = new Map(); // el -> { props: { [prop]: { val, pri } }, removedClasses: [] }
		let debounceTimer = null;
		let pendingScanNodes = new Set();
		let fallbackTimers = [];

		const SITE_ADAPTERS = [{
				name: 'business-standard',
				matchHost: (h) => /(?:^|\.)business-standard\.com$/i.test(h),
				confidenceThreshold: 55,
				detector: (doc) => {
					const found = [];
					const candidates = doc.querySelectorAll(
						'[class*="adblock" i],[id*="adblock" i],[class*="modal" i],[class*="overlay" i],div[style*="fixed"]'
					);
					for (let i = 0; i < Math.min(candidates.length, 40); i++) {
						const n = candidates[i];
						const txt = normalizeText(n);
						if (RE_STRONG_ADB_TEXT.test(txt)) found.push(n);
					}
					return found;
				},
				maxRetries: 5
			},
			{
				name: 'google-funding-choices',
				matchHost: () => true,
				confidenceThreshold: 60,
				detector: (doc) => {
					const found = [];
					const fcNodes = doc.querySelectorAll('.fc-ab-root, .fc-dialog-container, .fc-whitelist-dialog');
					for (let i = 0; i < fcNodes.length; i++) found.push(fcNodes[i]);
					return found;
				},
				maxRetries: 4
			}
		];

		function isEngineActive() {
			return Boolean(config && config.enabled && config.antiAdblock && !isDisabledHere());
		}

		function normalizeText(el) {
			if (!el) return '';
			try {
				return String(el.textContent || '').replace(/\s+/g, ' ').trim();
			} catch (e) {
				return '';
			}
		}

		function computeNodeSignature(el, normTxt) {
			if (!el || el.nodeType !== 1) return 'unknown';
			const tag = String(el.tagName || '').toLowerCase();
			const id = el.id || '';
			const cls = classString(el).split(/\s+/).filter(Boolean).slice(0, 3).join('.');
			const snippet = String(normTxt || '').slice(0, 80).toLowerCase();
			return `${tag}#${id}.${cls}:${snippet}`;
		}

		function isPrimaryContentContainer(el) {
			if (!el || el.nodeType !== 1) return true;
			const tag = String(el.tagName || '').toLowerCase();
			if (/^(?:html|body|main|article|header|footer|nav|script|style|noscript|video|audio)$/.test(tag)) return true;
			const id = (el.id || '').toLowerCase();
			if (id === '__next' || id === 'root' || id === 'app' || id === '___gatsby' || id === 'main' || id === 'content' || id === 'botstuff' || id === 'rso' || id === 'center_col' || id === 'search') return true;
			try {
				if (el.querySelector && el.querySelector('main, article')) return true;
			} catch (e) {}
			return false;
		}

		function getOverlayPositioning(el) {
			let cur = el;
			let depth = 0;
			const vw = W.innerWidth || (D.documentElement && D.documentElement.clientWidth) || 1024;
			const vh = W.innerHeight || (D.documentElement && D.documentElement.clientHeight) || 768;
			let best = { positioned: false, position: 'static', zIndex: 0, coversViewport: false, isCenteredModal: false, rect: null };

			while (cur && cur.nodeType === 1 && depth < 5) {
				const tag = String(cur.tagName || '').toLowerCase();
				if (tag === 'body' || tag === 'html') break;
				try {
					const cs = W.getComputedStyle(cur);
					const rect = cur.getBoundingClientRect ? cur.getBoundingClientRect() : { width: 0, height: 0, left: 0, top: 0 };
					if (depth === 0) best.rect = rect;
					if (cs && (cs.position === 'fixed' || cs.position === 'absolute' || tag === 'dialog' || attr(cur, 'role') === 'dialog' || attr(cur, 'aria-modal') === 'true')) {
						const z = parseInt(cs.zIndex, 10);
						const zVal = isFinite(z) ? z : 0;
						const w = Number(rect.width) || cur.offsetWidth || 0;
						const h = Number(rect.height) || cur.offsetHeight || 0;
						const areaRatio = (vw > 0 && vh > 0) ? ((w * h) / (vw * vh)) : 0;
						const covers = areaRatio >= 0.22 || (w >= vw * 0.85 && h >= vh * 0.85);
						const centered = w >= 220 && h >= 100 && w <= vw * 1.05;
						best.positioned = true;
						best.position = cs.position;
						if (zVal > best.zIndex) best.zIndex = zVal;
						if (covers) best.coversViewport = true;
						if (centered) best.isCenteredModal = true;
					}
				} catch (e) {}
				cur = cur.parentElement;
				depth++;
			}
			return best;
		}

		function hasPageScrollLockIndicator() {
			try {
				for (const rootNode of [D.documentElement, D.body]) {
					if (!rootNode) continue;
					const cs = W.getComputedStyle(rootNode);
					if (cs && (cs.overflow === 'hidden' || cs.overflowY === 'hidden' || cs.overflow === 'clip' || cs.overflowY === 'clip' || cs.position === 'fixed')) {
						return true;
					}
					if (rootNode.classList) {
						for (let i = 0; i < SCROLL_LOCK_CLASSES.length; i++) {
							if (rootNode.classList.contains(SCROLL_LOCK_CLASSES[i])) return true;
						}
					}
				}
			} catch (e) {}
			return false;
		}

		function classifyNode(el) {
			const result = { confirmed: false, score: 0, category: 'none', reasons: [], signals: {} };
			if (!el || el.nodeType !== 1 || !el.isConnected) return result;
			if (isNviryaNode(el) || isProtectedPlayer(el) || hasProtectedPlayerContent(el)) {
				result.category = 'protected';
				return result;
			}
			if (isPrimaryContentContainer(el)) {
				result.category = 'page-content';
				return result;
			}

			let cs;
			try {
				cs = W.getComputedStyle(el);
				if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return result;
			} catch (e) { return result; }

			const idc = ((el.id || '') + ' ' + classString(el) + ' ' + (attr(el, 'data-testid') || '')).trim();
			const normTxt = normalizeText(el);
			if (normTxt.length > 2200) {
				result.category = 'page-content';
				return result;
			}

			const hasStrongAdbText = normTxt.length >= 12 && RE_STRONG_ADB_TEXT.test(normTxt);
			const hasActionCta = normTxt.length >= 12 && RE_ACTION_CTA_TEXT.test(normTxt);
			const hasKnownMarker = Boolean(idc && (RE_KNOWN_ADB_MARKER.test(idc) || RE_ANTIADB.test(idc)));

			if (!hasStrongAdbText && !hasKnownMarker && (RE_COOKIE_CMP.test(idc) || RE_COOKIE_CMP.test(normTxt))) {
				result.category = 'cookie-consent';
				result.reasons.push('cmp-cookie-consent');
				return result;
			}

			if (hasFormControls(el) || (!hasStrongAdbText && RE_AUTH_PAYWALL.test(normTxt))) {
				result.category = 'auth-or-paywall';
				result.reasons.push('form-or-auth-paywall');
				return result;
			}

			const posInfo = getOverlayPositioning(el);
			let score = 0;

			if (hasStrongAdbText) {
				score += 45;
				result.reasons.push('explicit-anti-adblock-text');
			}
			if (hasActionCta && (hasStrongAdbText || hasKnownMarker)) {
				score += 15;
				result.reasons.push('anti-adblock-cta');
			}
			if (hasKnownMarker) {
				score += 35;
				result.reasons.push('known-anti-adblock-marker');
			}
			if (posInfo.positioned) {
				score += 20;
				result.reasons.push('overlay-positioned');
			}
			if (posInfo.zIndex >= 99) {
				score += 15;
				result.reasons.push('high-z-index');
			}
			if (posInfo.coversViewport || posInfo.isCenteredModal) {
				score += 15;
				result.reasons.push('modal-geometry');
			}
			if (hasPageScrollLockIndicator() && (hasStrongAdbText || hasKnownMarker)) {
				score += 15;
				result.reasons.push('scroll-lock-correlated');
			}

			result.score = score;
			result.signals = { hasStrongAdbText, hasKnownMarker, posInfo };

			const hasAntiAdbIndicator = hasStrongAdbText || hasKnownMarker;
			const hasObstructionIndicator = posInfo.positioned || hasKnownMarker;

			if (hasAntiAdbIndicator && hasObstructionIndicator && score >= CONFIDENCE_THRESHOLD) {
				result.confirmed = true;
				result.category = hasKnownMarker && !hasStrongAdbText ? 'marker-overlay' : 'anti-adblock-modal';
			} else {
				result.category = hasAntiAdbIndicator ? 'inline-mention-only' : 'ordinary-ui';
			}

			return result;
		}

		function resolveObstructionRoot(modalEl) {
			let bestRoot = modalEl;
			let cur = modalEl && modalEl.parentElement;
			let depth = 0;
			const vw = W.innerWidth || (D.documentElement && D.documentElement.clientWidth) || 1024;
			const vh = W.innerHeight || (D.documentElement && D.documentElement.clientHeight) || 768;

			while (cur && cur.nodeType === 1 && depth < 6) {
				if (isPrimaryContentContainer(cur) || isNviryaNode(cur) || hasFormControls(cur) || hasProtectedPlayerContent(cur)) {
					break;
				}
				const outsideText = meaningfulText(cur, bestRoot);
				if (outsideText.length > 35) {
					break;
				}

				let isWrapperCandidate = false;
				try {
					const cs = W.getComputedStyle(cur);
					const idc = ((cur.id || '') + ' ' + classString(cur) + ' ' + (attr(cur, 'role') || '')).trim();
					const rect = cur.getBoundingClientRect ? cur.getBoundingClientRect() : { width: 0, height: 0 };
					const w = Number(rect.width) || cur.offsetWidth || 0;
					const h = Number(rect.height) || cur.offsetHeight || 0;

					if (cs && (cs.position === 'fixed' || cs.position === 'absolute')) {
						isWrapperCandidate = true;
					} else if (RE_WRAPPER_HINT.test(idc)) {
						isWrapperCandidate = true;
					} else if (cur.parentElement === D.body && outsideText.length === 0) {
						isWrapperCandidate = true;
					} else if (w >= vw * 0.8 && h >= vh * 0.8 && outsideText.length === 0) {
						isWrapperCandidate = true;
					}
				} catch (e) {}

				if (isWrapperCandidate) {
					bestRoot = cur;
					cur = cur.parentElement;
					depth++;
				} else {
					break;
				}
			}
			return bestRoot;
		}

		function findAssociatedBackdrops(rootObstruction, innerModal) {
			const backdrops = [];
			const seen = new Set([rootObstruction, innerModal]);
			const addIfBackdrop = (node) => {
				if (!node || node.nodeType !== 1 || seen.has(node) || isNviryaNode(node) || isPrimaryContentContainer(node)) return;
				if (hasFormControls(node) || hasProtectedPlayerContent(node)) return;
				if (meaningfulText(node).length > 8) return;
				if (isBackdropFor(node, rootObstruction) || isBackdropFor(node, innerModal)) {
					seen.add(node);
					backdrops.push(node);
					return;
				}
				const idc = ((node.id || '') + ' ' + classString(node)).trim();
				if (/(?:^|[^a-z])(?:modal[-_]?backdrop|tp[-_]?backdrop|fc[-_]?dialog[-_]?overlay|adblock[-_]?backdrop|overlay[-_]?backdrop|scrim)(?:[^a-z]|$)/i.test(idc)) {
					try {
						const cs = W.getComputedStyle(node);
						if (cs && (cs.position === 'fixed' || cs.position === 'absolute')) {
							seen.add(node);
							backdrops.push(node);
						}
					} catch (e) {}
				}
			};

			if (rootObstruction && rootObstruction.parentElement) {
				const siblings = rootObstruction.parentElement.children || [];
				for (let i = 0; i < siblings.length; i++) addIfBackdrop(siblings[i]);
			}
			if (D.body && D.body.children) {
				for (let i = 0; i < D.body.children.length; i++) addIfBackdrop(D.body.children[i]);
			}
			return backdrops;
		}

		function saveStylePropSnapshot(el, prop) {
			if (!el || !el.style) return;
			let rec = cssStyleSnapshots.get(el);
			if (!rec) {
				rec = { props: {}, removedClasses: [] };
				cssStyleSnapshots.set(el, rec);
			}
			if (!Object.prototype.hasOwnProperty.call(rec.props, prop)) {
				rec.props[prop] = {
					val: el.style.getPropertyValue(prop),
					pri: el.style.getPropertyPriority(prop)
				};
			}
		}

		function applyScopedStyleFix(el, prop, val, pri = 'important') {
			if (!el || !el.style) return;
			saveStylePropSnapshot(el, prop);
			try { el.style.setProperty(prop, val, pri); } catch (e) {}
		}

		function recoverPageInteractionRestrictions() {
			if (hasVisibleLegitimateModal()) return;
			for (const rootNode of [D.documentElement, D.body]) {
				if (!rootNode) continue;
				try {
					const cs = W.getComputedStyle(rootNode);
					if (cs) {
						if (cs.overflow === 'hidden' || cs.overflow === 'clip') {
							applyScopedStyleFix(rootNode, 'overflow', 'auto');
						}
						if (cs.overflowY === 'hidden' || cs.overflowY === 'clip') {
							applyScopedStyleFix(rootNode, 'overflow-y', 'auto');
						}
						if (cs.position === 'fixed') {
							applyScopedStyleFix(rootNode, 'position', 'static');
						}
						if (cs.pointerEvents === 'none') {
							applyScopedStyleFix(rootNode, 'pointer-events', 'auto');
						}
					}
					if (rootNode.classList) {
						let rec = cssStyleSnapshots.get(rootNode);
						if (!rec) {
							rec = { props: {}, removedClasses: [] };
							cssStyleSnapshots.set(rootNode, rec);
						}
						for (let i = 0; i < SCROLL_LOCK_CLASSES.length; i++) {
							const cls = SCROLL_LOCK_CLASSES[i];
							if (rootNode.classList.contains(cls)) {
								rootNode.classList.remove(cls);
								if (rec.removedClasses.indexOf(cls) === -1) rec.removedClasses.push(cls);
							}
						}
					}
				} catch (e) {}
			}

			try {
				const contentContainers = D.querySelectorAll('main, article, #__next, #root, #app, body > div:not([data-nvirya-ui]):not([data-nvirya-hidden])');
				for (let i = 0; i < Math.min(contentContainers.length, 16); i++) {
					const c = contentContainers[i];
					if (!c || c.hasAttribute('data-nvirya-hidden')) continue;
					const cs = W.getComputedStyle(c);
					if (!cs) continue;
					if (/blur\(/i.test(cs.filter || '') || /blur\(/i.test(c.style.filter || '')) {
						applyScopedStyleFix(c, 'filter', 'none');
					}
					if (cs.pointerEvents === 'none' && meaningfulText(c).length > 200) {
						applyScopedStyleFix(c, 'pointer-events', 'auto');
					}
					if (cs.userSelect === 'none' && meaningfulText(c).length > 200) {
						applyScopedStyleFix(c, 'user-select', 'auto');
					}
				}
			} catch (e) {}

			scheduleUnlockPageScroll();
		}

		function hideObstructionNodeReversibly(node, reason) {
			if (!node || node.nodeType !== 1) return null;
			const snap = {
				node,
				prevHiddenAttr: node.getAttribute('data-nvirya-hidden'),
				prevDisplay: node.style ? node.style.getPropertyValue('display') : '',
				prevDisplayPri: node.style ? node.style.getPropertyPriority('display') : '',
				prevVis: node.style ? node.style.getPropertyValue('visibility') : '',
				prevVisPri: node.style ? node.style.getPropertyPriority('visibility') : '',
				prevPe: node.style ? node.style.getPropertyValue('pointer-events') : '',
				prevPePri: node.style ? node.style.getPropertyPriority('pointer-events') : ''
			};
			try {
				node.setAttribute('data-nvirya-hidden', reason || 'anti-adblock');
				if (node.style) {
					node.style.setProperty('display', 'none', 'important');
					node.style.setProperty('visibility', 'hidden', 'important');
					node.style.setProperty('pointer-events', 'none', 'important');
				}
				state.hiddenNodes.add(node);
			} catch (e) {}
			return snap;
		}

		function hasRecoveredAncestor(node) {
			let cur = node && node.parentElement;
			while (cur && cur.nodeType === 1) {
				if (recoveredSet.has(cur) || cur.hasAttribute('data-nvirya-hidden')) return true;
				cur = cur.parentElement;
			}
			return false;
		}

		function resolveInnerModal(el, normTxt) {
			let cur = el;
			let depth = 0;
			while (cur && cur.children && cur.children.length === 1 && depth < 4) {
				const child = cur.children[0];
				if (!child || child.nodeType !== 1) break;
				const childTag = String(child.tagName || '').toLowerCase();
				if (!/^(?:div|section|dialog|aside)$/.test(childTag)) break;
				if (normalizeText(child) !== normTxt) break;
				cur = child;
				depth++;
			}
			return cur;
		}

		function recoverObstruction(el, classification) {
			if (!el || !isEngineActive()) return false;
			if (recoveredSet.has(el) || hasRecoveredAncestor(el)) return false;

			const normTxt = normalizeText(el);
			const rootObstruction = resolveObstructionRoot(el);
			const modalNode = (el === rootObstruction) ? resolveInnerModal(el, normTxt) : el;
			if (recoveredSet.has(rootObstruction) || recoveredSet.has(modalNode)) return false;

			const sig = computeNodeSignature(modalNode, normTxt);
			const now = Date.now();

			let sigEntry = signatureHistory.get(sig);
			if (sigEntry && (now - sigEntry.firstSeen <= RETRY_WINDOW_MS)) {
				if (sigEntry.retryCount >= MAX_RETRIES_PER_SIG) {
					return false;
				}
				sigEntry.retryCount++;
				sigEntry.lastSeen = now;
				stats.incAntiAdblock('repeated');
			} else {
				sigEntry = { count: 1, retryCount: 0, firstSeen: now, lastSeen: now, timerId: null };
				signatureHistory.set(sig, sigEntry);
			}

			stats.incAntiAdblock('detections');

			try {
				const backdrops = findAssociatedBackdrops(rootObstruction, modalNode);

				recoveredSet.add(el);
				recoveredSet.add(modalNode);
				recoveredSet.add(rootObstruction);

				const snapshots = [];
				if (rootObstruction !== modalNode) {
					const sRoot = hideObstructionNodeReversibly(rootObstruction, 'anti-adblock-wrapper');
					if (sRoot) snapshots.push(sRoot);
				}
				const sEl = hideObstructionNodeReversibly(modalNode, 'anti-adblock');
				if (sEl) snapshots.push(sEl);

				for (let i = 0; i < backdrops.length; i++) {
					recoveredSet.add(backdrops[i]);
					const sb = hideObstructionNodeReversibly(backdrops[i], 'anti-adblock-backdrop');
					if (sb) snapshots.push(sb);
				}

				recoveryRecords.push({
					target: el,
					wrapper: rootObstruction,
					backdrops,
					snapshots,
					signature: sig,
					reason: (classification && classification.reasons && classification.reasons.join(',')) || 'anti-adblock',
					category: (classification && classification.category) || 'anti-adblock-modal',
					score: (classification && classification.score) || CONFIDENCE_THRESHOLD,
					time: now
				});
				if (recoveryRecords.length > 60) recoveryRecords.shift();

				recoverPageInteractionRestrictions();
				stats.incAntiAdblock('recoveries');
				log('BLOCK', 'anti-adblock', `Recovered obstruction (${rootObstruction.tagName}${rootObstruction.id ? '#' + rootObstruction.id : ''}) score=${classification && classification.score}`);

				if (sigEntry.retryCount < MAX_RETRIES_PER_SIG) {
					const delay = RETRY_DELAYS[Math.min(sigEntry.retryCount, RETRY_DELAYS.length - 1)];
					if (sigEntry.timerId) clearTimeout(sigEntry.timerId);
					sigEntry.timerId = setTimeout(() => {
						sigEntry.timerId = null;
						if (isEngineActive()) scanRoot(D.body || D.documentElement);
					}, delay);
				}
				return true;
			} catch (err) {
				stats.incAntiAdblock('failed');
				log('WARN', 'anti-adblock', 'Recovery failed:', err && err.message);
				return false;
			}
		}

		function inspectCandidate(el) {
			if (!el || el.nodeType !== 1 || !isEngineActive()) return false;
			if (recoveredSet.has(el) || el.hasAttribute('data-nvirya-hidden') || hasRecoveredAncestor(el)) return false;
			const clsRes = classifyNode(el);
			if (clsRes.confirmed) {
				return recoverObstruction(el, clsRes);
			}
			return false;
		}

		function scanRoot(rootScope) {
			if (!isEngineActive()) return 0;
			let recoveredCount = 0;
			try {
				for (let i = 0; i < SITE_ADAPTERS.length; i++) {
					const adapter = SITE_ADAPTERS[i];
					try {
						if (adapter.matchHost(hostname)) {
							const targets = adapter.detector(D, W) || [];
							for (let j = 0; j < targets.length; j++) {
								const tNode = targets[j];
								if (!tNode || recoveredSet.has(tNode) || tNode.hasAttribute('data-nvirya-hidden')) continue;
								const c = classifyNode(tNode);
								if (c.confirmed || c.score >= (adapter.confidenceThreshold || 55)) {
									c.confirmed = true;
									if (recoverObstruction(tNode, c)) recoveredCount++;
								}
							}
						}
					} catch (adapterErr) {
						log('WARN', 'adapter', adapter.name + ' error:', adapterErr && adapterErr.message);
					}
				}

				const scope = (rootScope && rootScope.querySelectorAll) ? rootScope : D;
				if (!scope || !scope.querySelectorAll) return recoveredCount;
				const candidates = scope.querySelectorAll(
					'[class*="adblock" i],[id*="adblock" i],[class*="adblocker" i],.fc-ab-root,.fc-dialog-container,.tp-modal,[role="dialog"],[aria-modal="true"],dialog[open],div[style*="fixed"],div[class*="modal" i],div[class*="overlay" i],div[class*="popup" i]'
				);
				const lim = Math.min(candidates.length, 70);
				for (let i = 0; i < lim; i++) {
					if (inspectCandidate(candidates[i])) recoveredCount++;
				}
				// Inspect ALL top-level body children (catches obfuscated random-class Admiral/AOL/Blockthrough walls, Shadow DOM modals, and full-screen anti-adblock iframes)
				if ((scope === D || scope === D.body || scope === D.documentElement) && D.body && D.body.children) {
					const kids = D.body.children;
					const vw = W.innerWidth || 1024;
					const vh = W.innerHeight || 768;
					for (let k = 0; k < Math.min(kids.length, 60); k++) {
						const kn = kids[k];
						if (!kn || kn.nodeType !== 1 || isNviryaNode(kn) || recoveredSet.has(kn) || kn.hasAttribute('data-nvirya-hidden')) continue;
						const kTag = String(kn.tagName || '').toLowerCase();
						if (/^(?:script|style|link|meta|noscript|header|nav|main|footer)$/.test(kTag)) continue;
						// 1) Open Shadow DOM modal
						if (kn.shadowRoot) {
							const sTxt = normalizeText(kn.shadowRoot);
							if (RE_STRONG_ADB_TEXT.test(sTxt)) {
								const c = classifyNode(kn);
								c.confirmed = true;
								if (recoverObstruction(kn, c)) recoveredCount++;
								continue;
							}
						}
						// 2) Full-screen anti-adblock iframe (Admiral / Blockthrough / Funding Choices)
						if (kTag === 'iframe') {
							try {
								const fcs = W.getComputedStyle(kn);
								const fr = kn.getBoundingClientRect ? kn.getBoundingClientRect() : null;
								const fSrc = (kn.src || attr(kn, 'src') || '') + ' ' + (attr(kn, 'srcdoc') || '');
								const fCovers = fr && fr.width >= vw * 0.65 && fr.height >= vh * 0.45;
								if (fcs && (fcs.position === 'fixed' || fcs.position === 'absolute') && fCovers && (/(?:admiral|btloader|blockthrough|fundingchoices|adblock)/i.test(fSrc) || RE_STRONG_ADB_TEXT.test(fSrc))) {
									const c = { confirmed: true, score: 90, category: 'anti-adblock-iframe', reasons: ['fullscreen-adb-iframe'] };
									if (recoverObstruction(kn, c)) recoveredCount++;
									continue;
								}
							} catch (e) {}
						}
						// 3) Obfuscated random-class overlay (position:fixed in stylesheet, not inline style)
						try {
							const kcs = W.getComputedStyle(kn);
							if (!kcs || kcs.display === 'none' || kcs.visibility === 'hidden') continue;
							const isOverlayPos = kcs.position === 'fixed' || (kcs.position === 'absolute' && (parseInt(kcs.zIndex, 10) || 0) >= 50);
							if (isOverlayPos) {
								const kTxt = normalizeText(kn);
								const hasAolAdbImg = !!(kn.querySelector && kn.querySelector('[style*="ad_blocker_"], [src*="ad_blocker_"]'));
								if (hasAolAdbImg || (kTxt.length >= 12 && kTxt.length <= 2200 && RE_STRONG_ADB_TEXT.test(kTxt))) {
									// Safe auto-dismiss if "Continue without disabling" button is present
									try {
										const btns = kn.querySelectorAll('button, a, [role="button"]');
										for (let bi = 0; bi < Math.min(btns.length, 12); bi++) {
											const bt = normalizeText(btns[bi]);
											if (/^(?:continue\s+without\s+disabling|continue\s+without\s+supporting|no\s+thanks|remind\s+me\s+later)$/i.test(bt)) {
												btns[bi].click();
												break;
											}
										}
									} catch (e) {}
									const c = classifyNode(kn);
									c.confirmed = true;
									if (recoverObstruction(kn, c)) recoveredCount++;
								}
							}
						} catch (e) {}
					}
				}
			} catch (e) {}
			return recoveredCount;
		}

		function queueMutationNode(node) {
			if (!node || node.nodeType !== 1 || !isEngineActive() || isNviryaNode(node)) return;
			pendingScanNodes.add(node);
			if (debounceTimer) return;
			debounceTimer = setTimeout(() => {
				debounceTimer = null;
				if (!isEngineActive()) {
					pendingScanNodes.clear();
					return;
				}
				const batch = Array.from(pendingScanNodes);
				pendingScanNodes.clear();
				for (let i = 0; i < Math.min(batch.length, 40); i++) {
					const n = batch[i];
					if (!n || !n.isConnected) continue;
					if (!inspectCandidate(n) && n.querySelectorAll) {
						scanRoot(n);
					}
				}
			}, 60);
		}

		function scheduleBoundedFallbackScans() {
			clearFallbackTimers();
			if (!isEngineActive()) return;
			[600, 1800, 4200, 7500].forEach((delay) => {
				const tid = setTimeout(() => {
					if (isEngineActive()) scanRoot(D.body || D.documentElement);
				}, delay);
				fallbackTimers.push(tid);
			});
		}

		function clearFallbackTimers() {
			for (let i = 0; i < fallbackTimers.length; i++) clearTimeout(fallbackTimers[i]);
			fallbackTimers = [];
			if (debounceTimer) {
				clearTimeout(debounceTimer);
				debounceTimer = null;
			}
			pendingScanNodes.clear();
			signatureHistory.forEach((entry) => {
				if (entry && entry.timerId) clearTimeout(entry.timerId);
			});
		}

		function revertAll() {
			clearFallbackTimers();
			while (recoveryRecords.length > 0) {
				const rec = recoveryRecords.pop();
				if (!rec || !Array.isArray(rec.snapshots)) continue;
				for (let i = 0; i < rec.snapshots.length; i++) {
					const s = rec.snapshots[i];
					if (!s || !s.node) continue;
					try {
						if (s.prevHiddenAttr == null) s.node.removeAttribute('data-nvirya-hidden');
						else s.node.setAttribute('data-nvirya-hidden', s.prevHiddenAttr);
						if (s.node.style) {
							if (s.prevDisplay) s.node.style.setProperty('display', s.prevDisplay, s.prevDisplayPri);
							else s.node.style.removeProperty('display');
							if (s.prevVis) s.node.style.setProperty('visibility', s.prevVis, s.prevVisPri);
							else s.node.style.removeProperty('visibility');
							if (s.prevPe) s.node.style.setProperty('pointer-events', s.prevPe, s.prevPePri);
							else s.node.style.removeProperty('pointer-events');
						}
						state.hiddenNodes.delete(s.node);
						recoveredSet.delete(s.node);
					} catch (e) {}
				}
			}
			cssStyleSnapshots.forEach((rec, elNode) => {
				if (!elNode) return;
				try {
					if (rec.props && elNode.style) {
						for (const prop of Object.keys(rec.props)) {
							const orig = rec.props[prop];
							if (orig && orig.val) elNode.style.setProperty(prop, orig.val, orig.pri);
							else elNode.style.removeProperty(prop);
						}
					}
					if (Array.isArray(rec.removedClasses) && elNode.classList) {
						for (let i = 0; i < rec.removedClasses.length; i++) {
							elNode.classList.add(rec.removedClasses[i]);
						}
					}
				} catch (e) {}
			});
			cssStyleSnapshots.clear();
			signatureHistory.clear();
		}

		function onRouteCleanup() {
			clearFallbackTimers();
			signatureHistory.clear();
			if (isEngineActive()) {
				scheduleBoundedFallbackScans();
			}
		}

		return {
			classifyNode,
			resolveObstructionRoot,
			recoverObstruction,
			inspectCandidate,
			scanRoot,
			queueMutationNode,
			scheduleBoundedFallbackScans,
			clearFallbackTimers,
			revertAll,
			onRouteCleanup,
			getDiagnostics: () => ({
				active: isEngineActive(),
				stats: stats.antiAdblock,
				recentRecoveries: recoveryRecords.slice(-5).map((r) => ({
					category: r.category,
					score: r.score,
					reason: r.reason,
					wrapperTag: r.wrapper && r.wrapper.tagName
				}))
			})
		};
	})();

	try { W.__NVIRYA_ANTI_ADBLOCK_ENGINE__ = AntiAdblockEngine; } catch (e) {}


	function handleAntiAdblock(rootScope) {
		if (!config.antiAdblock || isDisabledHere()) return;
		AntiAdblockEngine.scanRoot(rootScope);
	}

	function onLocationChange() {
		if (location.href === lastHref) return;
		lastHref = location.href;
		AntiAdblockEngine.onRouteCleanup();
		if (isDisabledHere()) {
			if (observer) { try { observer.disconnect(); } catch (e) {} observer = null; }
		} else {
			if (!observer) startObserver();
			installSiteRulesCSS();
			initialScan();
		}
		if (typeof UI !== 'undefined' && UI.updateUIStatus) UI.updateUIStatus();
	}

	function getSanitizedUrl() {
		try {
			const u = new URL(location.href);
			const sensitive = /auth|token|session|key|pass|code|secret|credential|email|user/i;
			const cleanParams = new URLSearchParams();
			u.searchParams.forEach((v, k) => {
				if (!sensitive.test(k)) cleanParams.set(k, v);
				else cleanParams.set(k, '[REDACTED]');
			});
			u.search = cleanParams.toString() ? '?' + cleanParams.toString() : '';
			u.hash = '';
			return u.href;
		} catch (e) {
			return (location.origin || '') + (location.pathname || '');
		}
	}

	function compareVersions(a, b) {
		const parse = (v) => String(v == null ? '' : v).split('.').filter(s => s !== '').map(s => parseInt(s, 10) || 0);
		const pa = parse(a),
			pb = parse(b);
		const len = Math.max(pa.length, pb.length);
		for (let i = 0; i < len; i++) {
			const x = pa[i] || 0,
				y = pb[i] || 0;
			if (x > y) return 1;
			if (x < y) return -1;
		}
		return 0;
	}

	const UI = (() => {
		let host = null;
		let shadow = null;
		let toastWrap = null;
		let toastTimer = null;
		let redirEl = null;
		let redirTimer = null;
		let lastKey = '';
		let lastTs = 0;
		let mediaBound = false;

		const escHtml = (s) => String(s == null ? '' : s)
			.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;').replace(/'/g, '&#39;');

		const resolveTheme = () => {
			if (config.theme === 'dark') return 'dark';
			if (config.theme === 'light') return 'light';
			try { return W.matchMedia && W.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { return 'light'; }
		};

		const setTheme = () => {
			if (!host) return;
			const thm = resolveTheme();
			const isDark = thm === 'dark';
			host.setAttribute('data-theme', thm);
			try {
				host.style.setProperty('color-scheme', isDark ? 'dark' : 'light', 'important');
				host.style.setProperty('--nv-surface', isDark ? '#1e2127' : '#ffffff', 'important');
				host.style.setProperty('--nv-ink', isDark ? '#f4f4f5' : '#111214', 'important');
				host.style.setProperty('--nv-ink-2', isDark ? '#a1a6b0' : '#5e646e', 'important');
				host.style.setProperty('--nv-border', isDark ? 'rgba(255,255,255,0.12)' : 'rgba(17,18,20,0.10)', 'important');
				host.style.setProperty('--nv-accent', isDark ? '#34d399' : '#047857', 'important');
				host.style.setProperty('--nv-accent-ink', isDark ? '#04120c' : '#ffffff', 'important');
				host.style.setProperty('--nv-warn', isDark ? '#fbbf24' : '#b45309', 'important');
				host.style.setProperty('--nv-warn-soft', isDark ? 'rgba(251,191,36,0.14)' : 'rgba(180,83,9,0.10)', 'important');
			} catch (e) {}
		};

		const ensureHost = () => {
			if (host && host.isConnected && shadow) return true;
			const root = D.documentElement || D.body;
			if (!root) return false;
			host = D.createElement('div');
			host.setAttribute('data-nvirya-ui', '1');
			host.style.setProperty('display', 'block', 'important');
			host.style.setProperty('visibility', 'visible', 'important');
			host.style.setProperty('opacity', '1', 'important');
			host.style.setProperty('position', 'fixed', 'important');
			host.style.setProperty('inset', '0', 'important');
			host.style.setProperty('z-index', '2147483647', 'important');
			host.style.setProperty('pointer-events', 'none', 'important');
			setTheme();
			if (!mediaBound) {
				mediaBound = true;
				try {
					const mq = W.matchMedia && W.matchMedia('(prefers-color-scheme: dark)');
					if (mq) {
						const fn = () => { if (config.theme === 'auto') setTheme(); };
						if (mq.addEventListener) mq.addEventListener('change', fn);
						else if (mq.addListener) mq.addListener(fn);
					}
				} catch (e) {}
			}
			root.appendChild(host);
			shadow = host.attachShadow({ mode: 'open' });
			const st = D.createElement('style');
			st.textContent = `
:host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif; font-size: 12.5px; line-height: 1.38; color-scheme: light !important; -webkit-text-size-adjust: 100% !important; --nv-surface: #ffffff !important; --nv-ink: #111214 !important; --nv-ink-2: #5e646e !important; --nv-border: rgba(17,18,20,0.10) !important; --nv-accent: #047857 !important; --nv-accent-ink: #ffffff !important; --nv-warn: #b45309 !important; --nv-warn-soft: rgba(180,83,9,0.10) !important; --nv-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important; }
:host([data-theme="dark"]) { color-scheme: dark !important; --nv-surface: #1e2127 !important; --nv-ink: #f4f4f5 !important; --nv-ink-2: #a1a6b0 !important; --nv-border: rgba(255,255,255,0.12) !important; --nv-accent: #34d399 !important; --nv-accent-ink: #04120c !important; --nv-warn: #fbbf24 !important; --nv-warn-soft: rgba(251,191,36,0.14) !important; }
* { box-sizing: border-box; margin: 0; padding: 0; }
button { font: inherit; cursor: pointer; border: none; background: transparent; color: inherit; -webkit-tap-highlight-color: transparent; }
svg { display: block; width: 15px; height: 15px; flex-shrink: 0; }
.nvl-toast-wrap { position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 2147483647; max-width: min(340px, calc(100vw - 24px)); pointer-events: none; }
.nvl-toast { display: inline-flex; align-items: center; gap: 8px; background: var(--nv-surface); color: var(--nv-ink); border: 1px solid var(--nv-border); border-radius: 12px; padding: 9px 14px; font-size: 12.5px; font-weight: 500; box-shadow: 0 12px 30px -6px rgba(0,0,0,0.22); opacity: 0; transform: translateY(8px); transition: opacity .16s ease, transform .18s cubic-bezier(.2,.85,.3,1); }
.nvl-toast.show { opacity: 1; transform: translateY(0); }
.nvl-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--nv-accent); flex-shrink: 0; }
.nvl-rd { position: fixed; right: calc(14px + env(safe-area-inset-right, 0px)); bottom: calc(14px + env(safe-area-inset-bottom, 0px)); z-index: 2147483647; width: min(348px, calc(100vw - 24px)); background: var(--nv-surface); color: var(--nv-ink); border: 1px solid var(--nv-border); border-radius: 13px; box-shadow: 0 18px 46px -12px rgba(0,0,0,0.30); padding: 12px 13px; display: none; flex-direction: column; gap: 10px; pointer-events: auto; opacity: 0; transform: translateY(8px); transition: opacity .16s ease, transform .18s ease; }
.nvl-rd.show { display: flex; opacity: 1; transform: translateY(0); }
.nvl-rd-top { display: flex; align-items: flex-start; gap: 10px; }
.nvl-rd-ico { width: 30px; height: 30px; border-radius: 8px; background: var(--nv-warn-soft); color: var(--nv-warn); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.nvl-rd-info { min-width: 0; flex: 1; }
.nvl-rd-t { font-size: 12.5px; font-weight: 700; color: var(--nv-ink); }
.nvl-rd-u { font-family: var(--nv-mono); font-size: 11px; color: var(--nv-ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.nvl-x { width: 26px; height: 26px; border-radius: 7px; display: flex; align-items: center; justify-content: center; color: var(--nv-ink-2); flex-shrink: 0; }
.nvl-rd-acts { display: flex; align-items: center; justify-content: flex-end; gap: 6px; flex-wrap: wrap; padding-top: 8px; border-top: 1px solid var(--nv-border); }
.nvl-btn { height: 29px; padding: 0 10px; border-radius: 7px; font-size: 11.5px; font-weight: 600; border: 1px solid var(--nv-border); color: var(--nv-ink); background: transparent; white-space: nowrap; }
.nvl-btn.p { background: var(--nv-accent); border-color: var(--nv-accent); color: var(--nv-accent-ink); }
@media (max-width: 639px) { .nvl-rd { left: calc(10px + env(safe-area-inset-left, 0px)); right: calc(10px + env(safe-area-inset-right, 0px)); bottom: calc(10px + env(safe-area-inset-bottom, 0px)); width: auto; } .nvl-btn { height: 34px; padding: 0 12px; font-size: 12px; } }
`;
			shadow.appendChild(st);
			toastWrap = D.createElement('div');
			toastWrap.className = 'nvl-toast-wrap';
			shadow.appendChild(toastWrap);
			redirEl = D.createElement('div');
			redirEl.className = 'nvl-rd';
			shadow.appendChild(redirEl);
			return true;
		};

		const toast = (msg, ms = 2400) => {
			if (!ensureHost()) return;
			setTheme();
			if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
			toastWrap.innerHTML = '';
			const el = D.createElement('div');
			el.className = 'nvl-toast';
			const dot = D.createElement('span'); dot.className = 'nvl-dot';
			const txt = D.createElement('span'); txt.textContent = String(msg || '');
			el.appendChild(dot); el.appendChild(txt);
			toastWrap.appendChild(el);
			requestAnimationFrame(() => el.classList.add('show'));
			toastTimer = setTimeout(() => {
				el.classList.remove('show');
				setTimeout(() => { try { el.remove(); } catch (e) {} }, 180);
			}, ms);
		};

		const notifyRedirect = (urlStr, kind, onAllowOnce) => {
			if (!config.redirectPrompt || !urlStr) return;
			const curHost = String(hostname || '').toLowerCase().replace(/\.$/, '');
			if (curHost && mutedRedirectSet.has(curHost)) return;
			const u = safeUrl(urlStr);
			if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) return;
			const tgtHost = String(u.hostname || '').toLowerCase().replace(/\.$/, '');
			if (!tgtHost || userAllowedSet.has(tgtHost)) return;
			const now = Date.now();
			const key = tgtHost + u.pathname;
			if (key === lastKey && now - lastTs < 8000) return;
			lastKey = key; lastTs = now;
			if (!ensureHost()) return;
			setTheme();
			if (redirTimer) { clearTimeout(redirTimer); redirTimer = null; }
			const disp = u.hostname + (u.pathname.length > 34 ? u.pathname.slice(0, 34) + '...' : u.pathname);
			const title = kind === 'popup' ? t('rd_pop') : t('rd_red');
			const icoExt = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 14L20 4"/><path d="M19 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/></svg>';
			const icoX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
			redirEl.innerHTML = `
				<div class="nvl-rd-top">
					<div class="nvl-rd-ico">${icoExt}</div>
					<div class="nvl-rd-info"><div class="nvl-rd-t">${escHtml(title)}</div><div class="nvl-rd-u" title="${escHtml(u.href)}">${escHtml(disp)}</div></div>
					<button type="button" class="nvl-x" data-x aria-label="Dismiss">${icoX}</button>
				</div>
				<div class="nvl-rd-acts">
					<button type="button" class="nvl-btn" data-m>${escHtml(t('rd_mute_site'))}</button>
					<button type="button" class="nvl-btn" data-a>${escHtml(t('rd_allow_host'))}</button>
					<button type="button" class="nvl-btn p" data-o>${escHtml(t('rd_open'))}</button>
				</div>`;
			redirEl.classList.add('show');
			const hide = () => { if (redirTimer) { clearTimeout(redirTimer); redirTimer = null; } redirEl.classList.remove('show'); };
			redirEl.querySelector('[data-x]').addEventListener('click', hide);
			redirEl.querySelector('[data-m]').addEventListener('click', () => {
				if (curHost) { mutedRedirectSet.add(curHost); persistMutedRedirectHosts(); }
				hide(); toast(t('rd_muted', { host: hostname || curHost }));
			});
			redirEl.querySelector('[data-o]').addEventListener('click', () => {
				hide();
				try { if (typeof onAllowOnce === 'function') onAllowOnce(u.href); else W.location.assign(u.href); } catch (e) {}
			});
			redirEl.querySelector('[data-a]').addEventListener('click', () => {
				userAllowedSet.add(tgtHost); state.tempAllowPopupHosts.add(tgtHost); persistUserAllowedDomains();
				hide(); toast(t('rd_allowed', { host: u.hostname }));
				try { if (typeof onAllowOnce === 'function') onAllowOnce(u.href); else W.location.assign(u.href); } catch (e) {}
			});
			redirEl.onmouseenter = () => { if (redirTimer) { clearTimeout(redirTimer); redirTimer = null; } };
			redirEl.onmouseleave = () => { redirTimer = setTimeout(hide, 2000); };
			redirTimer = setTimeout(hide, 4000);
		};

		const noop = () => {};
		return {
			build: noop, setMenu: noop, setTheme, toast, notifyRedirect,
			enterPicker: noop, exitPicker: noop, updateUIStatus: noop, renderStats: noop,
			showUpdateBanner: noop, hideUpdateBanner: noop, setUpdateAvailable: noop,
			setUpdateChecking: noop, refreshNetworkModalIfOpen: noop,
			isMenuOpen: () => false, isPickerActive: () => false
		};
	})();

	function cleanPage() {
		try {
			const sel = '[id^="google_ads_"], ins.adsbygoogle, iframe[src*="googlesyndication"], iframe[src*="doubleclick"]';
			const list = D.querySelectorAll(sel);
			const lim = Math.min(list.length, 200);
			for (let i = 0; i < lim; i++) {
				const el = list[i];
				if (!isProtectedPlayer(el)) {
					el.setAttribute('data-nvirya-hidden', 'clean');
					state.hiddenNodes.add(el);
					stats.inc('hidden');
				}
			}
			sweepFakeCaptchaAndVignetteAds(D);
			sweepAdPlaceholderBoxes(D);
			handleAntiAdblock();
		} catch (e) { log('ERROR', 'clean', e && e.message); }
	}

	function undoLast() {
		const rules = state.siteRules[hostname];
		if (rules && rules.length > 0) {
			const popped = rules.pop();
			if (rules.length === 0) delete state.siteRules[hostname];
			persistSiteRules();
			installSiteRulesCSS();
			try {
				const hiddenEls = D.querySelectorAll(popped.selector);
				hiddenEls.forEach(el => {
					el.removeAttribute('data-nvirya-hidden');
					state.hiddenNodes.delete(el);
				});
			} catch (e) {}

			UI.toast(t('ts_udo', { sel: popped.selector }));
			return;
		}

		const lastNode = state.removedNodes.pop();
		if (lastNode && lastNode.parent) {
			try {
				if (lastNode.next && lastNode.next.parentNode === lastNode.parent) {
					lastNode.parent.insertBefore(lastNode.el, lastNode.next);
				} else {
					lastNode.parent.appendChild(lastNode.el);
				}
				UI.toast(t('ts_udn'));
				return;
			} catch (e) {}
		}

		UI.toast(t('ts_ud0'));
	}


	function refreshProtection() {
		if (isDisabledHere()) {
			AntiAdblockEngine.revertAll();
			if (observer) { try { observer.disconnect(); } catch (e) {} observer = null; }
			if (cosmeticStyleEl) cosmeticStyleEl.disabled = true;
		} else {
			if (!config.antiAdblock) AntiAdblockEngine.revertAll();
			else AntiAdblockEngine.scheduleBoundedFallbackScans();
			if (cosmeticStyleEl) cosmeticStyleEl.disabled = false;
			if (!observer) startObserver();
			initialScan();
		}
		UI.updateUIStatus();
	}

	function registerMenuCommands() {
		if (state.menuRegistered) return;
		const regMenu = typeof GM_registerMenuCommand === 'function'
			? GM_registerMenuCommand
			: (typeof W !== 'undefined' && W && typeof W.GM_registerMenuCommand === 'function'
				? W.GM_registerMenuCommand
				: (typeof GM !== 'undefined' && GM && typeof GM.registerMenuCommand === 'function'
					? GM.registerMenuCommand.bind(GM)
					: null));
		if (!regMenu) return;
		let ok = 0;
		const add = (label, fn) => {
			try {
				const res = regMenu(label, fn);
				if (res && typeof res.catch === 'function') res.catch((e) => { try { console.warn('[Nvirya Lite] menu err:', label, e); } catch (e2) {} });
				ok++;
			} catch (e) { try { console.warn('[Nvirya Lite] menu err:', label, e); } catch (e2) {} }
		};
		try {
			const curHost = String(hostname || '').toLowerCase().replace(/\.$/, '');
			if (state.sessionDisabled[hostname]) {
				add(t('m_resume'), () => { delete state.sessionDisabled[hostname]; persistSession(); refreshProtection(); UI.toast(t('ts_tdo')); });
			} else {
				add(t('m_pause'), () => { state.sessionDisabled[hostname] = true; persistSession(); refreshProtection(); UI.toast(t('ts_tdf')); });
			}
			if (isWhitelisted()) {
				add(t('m_block'), () => { const i = state.whitelist.indexOf(hostname); if (i !== -1) state.whitelist.splice(i, 1); persistWhitelist(); refreshProtection(); UI.toast(t('ts_wlr')); });
			} else {
				add(t('m_allow'), () => { if (!state.whitelist.includes(hostname)) state.whitelist.push(hostname); persistWhitelist(); refreshProtection(); UI.toast(t('ts_wl')); });
			}
			add(t('m_scroll'), () => { unlockPageScroll(true); UI.toast(t('ts_scr')); });
			add(t('m_clean'), () => { cleanPage(); UI.toast(t('ts_cln')); });
			add(t('m_copy'), () => {
				try {
					const raw = String((W.location && W.location.href) || '');
					const c = stripTrackingParams(raw);
					const out = typeof c === 'string' ? c : ((c && c.href) || raw);
					if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(out).then(() => UI.toast(t('ts_clean_url'))).catch(() => UI.toast(t('ts_copy_fail')));
					else UI.toast(t('ts_copy_fail'));
				} catch (e) { UI.toast(t('ts_copy_fail')); }
			});
			add(config.redirectPrompt ? t('m_rpr_on') : t('m_rpr_off'), () => {
				config.redirectPrompt = !config.redirectPrompt;
				saveConfig();
				UI.toast(config.redirectPrompt ? t('ts_rpr_on') : t('ts_rpr_off'));
			});
			if (curHost && mutedRedirectSet.has(curHost)) {
				add(t('m_unmute'), () => { mutedRedirectSet.delete(curHost); persistMutedRedirectHosts(); UI.toast(t('rd_unmuted', { host: hostname || curHost })); });
			}
			add(t('m_sync'), () => {
				const cur = store.get(K_SYNC_URL, '') || '';
				const url = typeof W.prompt === 'function' ? W.prompt(t('m_sync_pr'), cur) : cur;
				if (url && url.trim()) syncRulesFromRawUrl(url.trim(), false);
			});
			add(t('m_clr_exc'), () => {
				userAllowedSet.clear(); mutedRedirectSet.clear(); state.tempAllowPopupHosts.clear();
				persistUserAllowedDomains(); persistMutedRedirectHosts();
				UI.toast(t('ts_clr_exc'));
			});
		} catch (e) { try { console.warn('[Nvirya Lite] registerMenuCommands failed:', e); } catch (e2) {} }
		if (ok > 0) state.menuRegistered = true;
	}

	function init() {
		if (isFullSecurityChallengePage()) {
			log('INFO', 'init', 'Security challenge page detected; standing down');
			return;
		}
		const isTopEarly = (function() {
			try { return window.self === window.top; } catch (e) {}
			try { return W.self === W.top; } catch (e) { return true; }
		})();
		if (isTopEarly) {
			const tryRegMenu = () => { try { registerMenuCommands(); } catch (e) {} };
			if (D.readyState !== 'loading') tryRegMenu();
			else {
				try { D.addEventListener('DOMContentLoaded', tryRegMenu, { once: true }); } catch (e) {}
				try { W.addEventListener('load', tryRegMenu, { once: true }); } catch (e) {}
			}
		}
		if (!state.phase1Done) {
			state.phase1Done = true;
			if (!isDisabledHere()) {
				if (!isSearchEngineDomain(hostname)) {
					injectMainWorldShield();
				}
				installNetworkGuard();
				installEarlyMetaRefreshGuard();
				installDocWriteGuard();
				installScriptletDefusers();
				installPreExecutionScriptKiller();
				installEventListenerGuard();
				installClipboardAndVisibilityGuard();
				installPopupGuard();
				installRedirectGuard();
				installInvisibleTrapInterception();
				cleanTrackingQuery();
			}
		}

		if (!isDisabledHere() && (D.documentElement || D.head)) {
			installCosmeticCSS();
			installSiteRulesCSS();
		}

		if (!D.documentElement) {
			const docElObs = new MutationObserver(() => {
				if (D.documentElement) {
					docElObs.disconnect();
					init();
				}
			});
			docElObs.observe(D, { childList: true });
			return;
		}

		if (state.initialized) return;
		state.initialized = true;

		if (!isDisabledHere() && !isFullSecurityChallengePage()) {
			installScriptElementGuard();
			installIframePopupGuard();
			if (!isSearchEngineDomain(hostname)) {
				defuseGoogleTagManager();
			}
		}

		const isTop = (function() {
			try { return W.self === W.top; } catch (e) { return false; }
		})();

		const runPhase2DeferredDOM = () => {
			if (isFullSecurityChallengePage()) return;
			if (!isDisabledHere()) {
				installCosmeticCSS();
				installSiteRulesCSS();
			}

			if (isTop) {
				try { UI.build(); } catch (e) { log('ERROR', 'ui', e && e.message); }

				try {
					D.addEventListener('fullscreenchange', () => {
						const fsEl = D.fullscreenElement;
						const h = D.querySelector('[data-nvirya-ui]');
						if (!h || !h.shadowRoot) return;
						const trig = h.shadowRoot.querySelector('.nv-trigger');
						if (!trig) return;
						trig.style.display = fsEl ? 'none' : '';
					});
				} catch (e) {}
			}

			startObserver();
			initialScan();
			scheduleVideoAdScan();
			installSPAHooks();

			runIdleTask(() => {
				try {
					stats.load();
					void store.get(K_WEEKLY, {});
					void TRANSLATIONS[getEffectiveLang()];
					AntiAdblockEngine.scheduleBoundedFallbackScans();
					[500, 1500, 3500, 6500].forEach((ms) => setTimeout(() => { try { sweepFakeCaptchaAndVignetteAds(D); sweepAdPlaceholderBoxes(D); } catch (e) {} }, ms));
					// Scroll-debounced sweep for lazy-loaded Advertisement boxes (e.g. AOL 300x250/300x600 GAM slots) & delayed vignette overlays
					if (!isYouTubeDomain(hostname) && !isSearchEngineDomain(hostname) && !isFastPathTierA(hostname)) {
						let lazySweepTimer = null;
						try {
							W.addEventListener('scroll', () => {
								if (lazySweepTimer) clearTimeout(lazySweepTimer);
								lazySweepTimer = setTimeout(() => {
									lazySweepTimer = null;
									try { sweepAdPlaceholderBoxes(D); sweepFakeCaptchaAndVignetteAds(D); } catch (e) {}
								}, 500);
							}, { passive: true });
						} catch (e) {}
					}

					if (isTop) {
						registerMenuCommands();
						
						try {
							const savedSyncUrl = store.get(K_SYNC_URL, '');
							const lastSyncTime = Number(store.get(K_SYNC_TIME, 0)) || 0;
							if (savedSyncUrl && (Date.now() - lastSyncTime > SYNC_INTERVAL_MS)) {
								syncRulesFromRawUrl(savedSyncUrl, true);
							}
						} catch (e) {}
					}
					log('INFO', 'init', 'ready v' + VERSION);
				} catch (e) {}
			});
		};

		if (D.body) {
			runPhase2DeferredDOM();
		} else {
			let started = false;
			const triggerPhase2 = () => {
				if (started) return;
				started = true;
				if (bodyObserver) {
					try { bodyObserver.disconnect(); } catch (e) {}
				}
				runPhase2DeferredDOM();
			};

			let bodyObserver = null;
			try {
				bodyObserver = new MutationObserver(() => {
					if (D.body) triggerPhase2();
				});
				bodyObserver.observe(D.documentElement, { childList: true });
			} catch (e) {}

			D.addEventListener('DOMContentLoaded', triggerPhase2, { once: true });
			setTimeout(triggerPhase2, 1500);
		}
	}

	try {
		W.addEventListener('pageshow', (event) => {
			if (event.persisted) {
				if (!observer) startObserver();
				installCosmeticCSS();
				installSiteRulesCSS();
			}
		});
	} catch (e) {}

	try {
		init();
	} catch (e) {
		try { console.error('[Nvirya AdGuard] init failed', e); } catch (e2) {}
	}
})();
