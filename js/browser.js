// Browser (BrowOS+)

// ---- Settings helpers ----

function browserSetting(key, fallback) {
	const value = localStorage.getItem(key);
	return value === null ? fallback : value;
}

function setBrowserSetting(key, value) {
	localStorage.setItem(key, value);
}

const BROWSER_KEYS = {
	backendUrl: "browos-browser-backend-url",
	proxyEnabled: "browos-browser-proxy-enabled",
	compatMode: "browos-browser-compat-mode",
	searchEngine: "browos-search-engine",
	homepage: "browos-browser-homepage",
	newTabMode: "browos-browser-newtab-mode",
	newTabUrl: "browos-browser-newtab-url",
	externalFallback: "browos-browser-external-fallback",
	adBlocker: "browos-browser-adblocker",
	allowFileUrls: "browos-browser-allow-file-urls",
	bookmarks: "browos-browser-bookmarks",
	history: "browos-browser-history",
	tabs: "browos-browser-tabs",
};

const searchEngines = {
	// Google allows iframe embedding when igu=1 is present
	google: "https://www.google.com/search?igu=1&q=",
	bing: "https://www.bing.com/search?q=",
};

let searchEngine = browserSetting(BROWSER_KEYS.searchEngine, "google");
if (!searchEngines[searchEngine]) searchEngine = "google";

let backendUrl = browserSetting(BROWSER_KEYS.backendUrl, "http://localhost:8787");
let proxyEnabled = browserSetting(BROWSER_KEYS.proxyEnabled, "on") !== "off";
let compatMode = browserSetting(BROWSER_KEYS.compatMode, "auto");
let homepage = browserSetting(BROWSER_KEYS.homepage, "");
let newTabMode = browserSetting(BROWSER_KEYS.newTabMode, "browos");
let newTabUrl = browserSetting(BROWSER_KEYS.newTabUrl, "");
let externalFallback = browserSetting(BROWSER_KEYS.externalFallback, "auto");
let adBlocker = browserSetting(BROWSER_KEYS.adBlocker, "on") !== "off";
let allowFileUrls = browserSetting(BROWSER_KEYS.allowFileUrls, "off") === "on";

let backendAvailable = false;

function normalizeBackendUrl(url) {
	url = (url || "").trim();
	if (!url) url = "http://localhost:8787";
	return url.replace(/\/+$/, "");
}

backendUrl = normalizeBackendUrl(backendUrl);

async function checkBackend() {
	const base = normalizeBackendUrl(backendUrl);
	try {
		const controller = new AbortController();
		const t = setTimeout(() => controller.abort(), 3000);
		const res = await fetch(base + "/health", { signal: controller.signal, cache: "no-store" });
		clearTimeout(t);
		if (!res.ok) throw new Error("bad status");
		const data = await res.json();
		backendAvailable = !!(data && data.status === "ok");
	} catch (e) {
		backendAvailable = false;
	}
	updateBackendStatusUI();
	return backendAvailable;
}

function shouldUseProxy() {
	if (!proxyEnabled) return false;
	if (compatMode === "direct") return false;
	if (compatMode === "proxy") return true;
	// auto
	return backendAvailable;
}

function extractOriginalUrl(u) {
	try {
		const parsed = new URL(u, window.location.href);
		const proxied = parsed.searchParams.get("url");
		if (proxied) return proxied;
		return u;
	} catch (e) {
		return u;
	}
}

function proxify(url) {
	if (!shouldUseProxy() || /^file:/i.test(url)) return url;
	const base = normalizeBackendUrl(backendUrl);
	let u = base + "/proxy?url=" + encodeURIComponent(url);
	if (adBlocker) u += "&adblock=1";
	return u;
}

// ---- URL helpers ----

function webAddress(text) {
	let value = text.trim();
	if (!value) return null;
	if (/^file:\/\//i.test(value)) {
		if (!allowFileUrls) return null;
		try { return new URL(value).href; } catch { return null; }
	}
	if (/\s/.test(value)) return null;
	if (!/^https?:\/\//i.test(value)) {
		if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(value)) {
			return null;
		}
		value = "https://" + value;
	}
	try {
		const url = new URL(value);
		if (url.protocol === "http:" || url.protocol === "https:") return url.href;
	} catch (e) {}
	return null;
}

function resolveInput(text) {
	text = (text || "").trim();
	if (!text) return null;
	const url = webAddress(text);
	if (url) return url;
	// search
	const engine = searchEngines[searchEngine] || searchEngines.google;
	return engine + encodeURIComponent(text);
}

// ---- Bookmarks / History ----

function loadList(key, fallback) {
	try {
		const v = JSON.parse(localStorage.getItem(key));
		if (Array.isArray(v)) return v;
	} catch (e) {}
	return fallback;
}

let bookmarks = loadList(BROWSER_KEYS.bookmarks, []);
let historyList = loadList(BROWSER_KEYS.history, []);

function saveBookmarks() {
	localStorage.setItem(BROWSER_KEYS.bookmarks, JSON.stringify(bookmarks));
}

function saveHistory() {
	localStorage.setItem(BROWSER_KEYS.history, JSON.stringify(historyList));
}

function addHistory(url, title) {
	if (!url || url.startsWith("about:")) return;
	// de-dupe consecutive
	const last = historyList[historyList.length - 1];
	if (last && last.url === url) return;
	historyList.push({ url, title: title || url, time: Date.now() });
	if (historyList.length > 500) historyList.splice(0, historyList.length - 500);
	saveHistory();
}

function isBookmarked(url) {
	return bookmarks.some(b => b.url === url);
}

function toggleBookmark(url, title) {
	if (isBookmarked(url)) {
		bookmarks = bookmarks.filter(b => b.url !== url);
	} else {
		bookmarks.push({ url, title: title || url, time: Date.now() });
	}
	saveBookmarks();
	renderBookmarkState();
}

// ---- Tabs ----

let tabs = [];
let activeTabId = null;
let tabCounter = 0;

const browserFramesEl = document.getElementById("browserFrames");
const browserTabsEl = document.getElementById("browserTabs");
const browserAddressEl = document.getElementById("browserAddress");
const browserStartpageEl = document.getElementById("browserStartpage");
const browserErrorPageEl = document.getElementById("browserErrorPage");
const browserLoadingBarEl = document.getElementById("browserLoadingBar");
const browserStatusBarEl = document.getElementById("browserStatusBar");

function newTabId() { return "tab-" + (++tabCounter); }

function createTab(url) {
	hideBrowserSettings();
	const id = newTabId();
	const frame = document.createElement("iframe");
	frame.className = "browser-frame hidden";
	frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-presentation");
	frame.setAttribute("referrerpolicy", "no-referrer-when-downgrade");
	frame.dataset.tabId = id;
	browserFramesEl.appendChild(frame);

	const tab = {
		id,
		url: url || "",
		title: "New tab",
		history: [],
		index: -1,
		frame,
		loading: false,
		loaded: false,
		expectedUrl: url || "",
	};
	tabs.push(tab);

	if (url) {
		loadTabUrl(tab, url, true);
	} else {
		showStartpage(true);
	}

	setActiveTab(id);
	renderTabs();
	return tab;
}

function closeTab(id) {
	const idx = tabs.findIndex(t => t.id === id);
	if (idx === -1) return;
	const tab = tabs[idx];
	if (tab.frame && tab.frame.parentNode) tab.frame.parentNode.removeChild(tab.frame);
	tabs.splice(idx, 1);
	if (tabs.length === 0) {
		const browserWindow = document.getElementById("browserWindow");
		if (browserWindow && typeof closeApp === "function") closeApp(browserWindow);
		return;
	}
	if (activeTabId === id) {
		const next = tabs[Math.min(idx, tabs.length - 1)];
		setActiveTab(next.id);
	}
	renderTabs();
	updateUI();
}

function setActiveTab(id) {
	activeTabId = id;
	tabs.forEach(t => {
		if (t.frame) t.frame.classList.toggle("hidden", t.id !== id || !t.loaded);
	});
	const tab = getActiveTab();
	if (tab) {
		if (!tab.url) {
			showStartpage(true);
			showErrorPage(false);
		} else {
			showStartpage(false);
		}
		browserAddressEl.value = tab.url;
	}
	renderTabs();
	updateUI();
}

function getActiveTab() {
	return tabs.find(t => t.id === activeTabId) || null;
}

function renderTabs() {
	// remove existing tab elements (keep new tab button)
	const newBtn = document.getElementById("browserNewTab");
	browserTabsEl.querySelectorAll(".browser-tab").forEach(e => e.remove());
	tabs.forEach(tab => {
		const btn = document.createElement("button");
		btn.className = "browser-tab" + (tab.id === activeTabId ? " active" : "");
		btn.dataset.tabId = tab.id;
		const title = document.createElement("span");
		title.textContent = (tab.title || "New tab").slice(0, 24);
		const close = document.createElement("button");
		close.className = "browser-tab-close";
		close.textContent = "×";
		close.addEventListener("click", (e) => { e.stopPropagation(); closeTab(tab.id); });
		btn.append(title, close);
		btn.addEventListener("click", () => setActiveTab(tab.id));
		browserTabsEl.insertBefore(btn, newBtn);
	});
}

function loadTabUrl(tab, url, pushHistory) {
	if (!tab) return;
	tab._requestId = (tab._requestId || 0) + 1;
	tab.loading = true;
	tab.loaded = false;
	setLoading(true);
	showErrorPage(false);
	if (!url) {
		showStartpage(true);
		tab.loading = false;
		setLoading(false);
		return;
	}
	showStartpage(false);
	if (pushHistory) {
		// trim forward
		if (tab.index < tab.history.length - 1) {
			tab.history = tab.history.slice(0, tab.index + 1);
		}
		tab.history.push(url);
		tab.index = tab.history.length - 1;
	}
	tab.url = url;
	tab.expectedUrl = url;
	if (tab.id === activeTabId) browserAddressEl.value = url;

	const src = proxify(url);
	// When using the local proxy we can inspect the HTTP response and display
	// useful status codes (the browser hides them for cross-origin iframes).
	if (shouldUseProxy()) {
		const requestId = tab._requestId;
		fetch(src, { method: "GET", credentials: "include" }).then(async response => {
			if (requestId !== tab._requestId || tab.url !== url) return;
			const finalUrl = response.headers.get("X-BrowOS-Final-URL") || url;
			if (!response.ok) {
				tab.loading = false;
				if (tab.id === activeTabId) setLoading(false);
				tab.frame.classList.add("hidden");
				showError(finalUrl, response.status, response.statusText);
				return;
			}
			const contentType = response.headers.get("content-type") || "";
			if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) return;
			const html = await response.text();
			if (requestId !== tab._requestId || tab.url !== url) return;
			if (/X-Frame-Options|frame-ancestors/i.test(html.slice(0, 2500)) && /blocked|refused|frame-ancestors|x-frame-options/i.test(html)) {
				tab.loading = false;
				if (tab.id === activeTabId) setLoading(false);
				tab.frame.classList.add("hidden");
				showError(finalUrl, null, "The website refused to be embedded.");
			}
		}).catch(() => {});
	}
	tab.frame.onload = () => {
		clearTimeout(tab._loadTimer);
		tab.loading = false;
		if (tab.id === activeTabId) setLoading(false);
		// detect browser-native error pages (e.g. blocked embedding) where possible
		let nativeError = false;
		try {
			if (!tab.frame.contentWindow) nativeError = true;
			const href = tab.frame.contentWindow && tab.frame.contentWindow.location ? tab.frame.contentWindow.location.href : "";
			if (href && /^about:(neterror|certerror|blocked|srcdoc)/i.test(href)) nativeError = true;
		} catch (e) {
			// cross-origin access denied; cannot inspect, assume page rendered
		}
		if (nativeError) {
			tab.frame.classList.add("hidden");
			showError(url, null, "The site could not be rendered in an embedded frame.");
			return;
		}

		// Determine the URL currently shown in the iframe (handles link clicks/redirects)
		let current = url;
		try {
			// Same-origin navigations can expose their location
			const loc = tab.frame.contentWindow && tab.frame.contentWindow.location ? tab.frame.contentWindow.location.href : "";
			if (loc && !loc.startsWith("about:")) current = loc;
		} catch (e) {}
		try {
			const src = tab.frame.getAttribute("src") || tab.frame.src || "";
			const u = new URL(src, window.location.href);
			const proxied = u.searchParams.get("url");
			if (proxied) current = proxied;
			else if (src && !src.startsWith("about:") && current === url) current = src;
		} catch (e) {}

		// Update history for navigations that were not explicitly requested
		if (current && current !== tab.url) {
			if (current === tab.expectedUrl) {
				if (tab.index >= 0 && tab.history[tab.index] !== current) tab.history[tab.index] = current;
				tab.url = current;
			} else {
				if (tab.index < tab.history.length - 1) {
					tab.history = tab.history.slice(0, tab.index + 1);
				}
				tab.history.push(current);
				tab.index = tab.history.length - 1;
				tab.url = current;
			}
		} else {
			tab.url = current || tab.url;
			if (tab.index >= 0 && tab.history[tab.index] !== tab.url) tab.history[tab.index] = tab.url;
		}
		tab.expectedUrl = current || tab.expectedUrl;

		// Resolve final URL after server-side redirects when using the proxy
		if (shouldUseProxy() && current) {
			fetch(proxify(current), { method: "HEAD", credentials: "include" })
				.then(function (res) {
					const finalUrl = res.headers.get("X-BrowOS-Final-URL") || res.headers.get("x-browos-final-url");
					if (finalUrl && finalUrl !== tab.url) {
						tab.url = finalUrl;
						if (tab.index >= 0) tab.history[tab.index] = finalUrl;
						if (tab.id === activeTabId) browserAddressEl.value = finalUrl;
						renderTabs();
						updateUI();
					}
				})
				.catch(function () {});
		}

		// reveal only after a (likely) successful load
		tab.loaded = true;
		if (tab.id === activeTabId) {
			tab.frame.classList.remove("hidden");
			browserAddressEl.value = tab.url;
		}
		// try to get title (same-origin only)
		try {
			const doc = tab.frame.contentDocument;
			if (doc && doc.title) tab.title = doc.title;
		} catch (e) {}
		if (!tab.title || tab.title === "New tab") {
			try { tab.title = new URL(tab.url).hostname; } catch (e) {}
		}
		addHistory(tab.url, tab.title);
		renderTabs();
		updateUI();
	};
	tab.frame.onerror = () => {
		clearTimeout(tab._loadTimer);
		tab.loading = false;
		if (tab.id === activeTabId) setLoading(false);
		showError(url, null, "The site could not be rendered in an embedded frame.");
	};
	// hide until we know the page loaded (avoids flashing native browser errors)
	tab.frame.classList.add("hidden");

	// timeout fallback for blocked/hung loads
	clearTimeout(tab._loadTimer);
	tab._loadTimer = setTimeout(() => {
		if (tab.loading && tab.url === url) {
			tab.loading = false;
			if (tab.id === activeTabId) setLoading(false);
			showError(url, null, "The page took too long to respond.");
		}
	}, 15000);
	// timeout fallback
	const thisUrl = url;
	setTimeout(() => {
		if (tab.loading && tab.url === thisUrl) {
			// still loading after 20s -> show error
			// but don't interrupt; just leave
		}
	}, 20000);
	tab.frame.src = src;
}

function showError(url, status, detail) {
	const titleEl = document.getElementById("browserErrorTitle");
	const messageEl = document.getElementById("browserErrorMessage");
	const noteEl = document.getElementById("browserErrorNote");
	const codeEl = document.getElementById("browserErrorCode");
	const iconEl = document.getElementById("browserErrorIcon");
	const httpError = Number.isInteger(status) && status >= 400;
	codeEl.textContent = httpError ? `HTTP ${status}${detail ? ` · ${detail}` : ""}` : "EMBEDDING / CONNECTION ERROR";
	iconEl.textContent = httpError ? "!" : "↗";
	titleEl.textContent = httpError ? (status >= 500 ? "The website has a server error" : status === 404 ? "Page not found" : "The website returned an error") : "This site can’t be shown here";
	messageEl.textContent = httpError
		? `The website responded with HTTP ${status}. This response came from the website; BrowOS+ cannot repair its server or missing page.`
		: "The site may block being displayed inside another page (using iframe security rules), or its connection may have failed.";
	noteEl.textContent = httpError
		? "You can try again later or open the site in a separate browser tab."
		: "If the site enforces iframe blocking, BrowOS+ cannot override that site security policy. Open it in another tab, or try a different website.";
	const urlEl = document.getElementById("browserErrorUrl");
	if (urlEl) urlEl.textContent = url || "";
	const retryBtn = document.getElementById("browserErrorRetry");
	if (retryBtn) retryBtn.hidden = httpError && status >= 400 && status < 500;
	browserErrorPageEl.classList.remove("hidden");
}

function showErrorPage(show) {
	browserErrorPageEl.classList.toggle("hidden", !show);
}

function applyStartpageWallpaper() {
	const ds = document.querySelector(".desktop-shell");
	if (ds && ds.style.backgroundImage) {
		browserStartpageEl.style.backgroundImage = ds.style.backgroundImage;
		browserStartpageEl.style.backgroundSize = "cover";
		browserStartpageEl.style.backgroundPosition = "center";
	}
}

function showStartpage(show) {
	browserStartpageEl.classList.toggle("hidden", !show);
	if (show) {
		browserFramesEl.querySelectorAll("iframe").forEach(f => f.classList.add("hidden"));
		browserStartpageEl.style.backgroundImage = "none";
	} else {
		const tab = getActiveTab();
		browserFramesEl.querySelectorAll("iframe").forEach(f => {
			f.classList.toggle("hidden", !tab || f.dataset.tabId !== tab.id);
		});
	}
}

function setLoading(loading) {
	browserLoadingBarEl.hidden = !loading;
	browserLoadingBarEl.classList.toggle("active", loading);
}

function updateUI() {
	const tab = getActiveTab();
	const backBtn = document.getElementById("browserBack");
	const fwdBtn = document.getElementById("browserForward");
	if (tab) {
		backBtn.disabled = !(tab.index > 0);
		fwdBtn.disabled = !(tab.index < tab.history.length - 1);
	} else {
		backBtn.disabled = true;
		fwdBtn.disabled = true;
	}
	renderBookmarkState();
	updateStatusBar();
}

function renderBookmarkState() {
	const btn = document.getElementById("browserBookmark");
	const tab = getActiveTab();
	if (tab && tab.url && isBookmarked(tab.url)) {
		btn.textContent = "★";
	} else {
		btn.textContent = "☆";
	}
}

function updateStatusBar() {
	const tab = getActiveTab();
	if (tab && tab.url) {
		browserStatusBarEl.textContent = tab.url;
	} else {
		browserStatusBarEl.textContent = "";
	}
}

// Navigation actions

function navigate(text) {
	if (/^\s*file:\/\//i.test(text || "") && !allowFileUrls) {
		showAlert("Local file URLs are disabled. Enable them in Settings → Browser. Chrome may also require file access to be enabled for the BrowOS+ extension.");
		return;
	}
	const url = resolveInput(text);
	if (!url) return;
	if (/^file:/i.test(url) && !allowFileUrls) {
		showAlert("Local file URLs are disabled. Enable them in Settings → Browser. Chrome may also require file access to be enabled for the BrowOS+ extension.");
		return;
	}
	const tab = getActiveTab();
	if (!tab) return;
	const startSearch = document.getElementById("browserStartSearchInput");
	if (startSearch) startSearch.value = "";
	loadTabUrl(tab, url, true);
}

function goBack() {
	const tab = getActiveTab();
	if (!tab || tab.index <= 0) return;
	tab.index--;
	const url = tab.history[tab.index];
	tab.url = url;
	browserAddressEl.value = url;
	loadTabUrl(tab, url, false);
}

function goForward() {
	const tab = getActiveTab();
	if (!tab || tab.index >= tab.history.length - 1) return;
	tab.index++;
	const url = tab.history[tab.index];
	tab.url = url;
	browserAddressEl.value = url;
	loadTabUrl(tab, url, false);
}

function reload() {
	const tab = getActiveTab();
	if (!tab || !tab.url) return;
	// force reload by resetting src
	const url = tab.url;
	loadTabUrl(tab, url, false);
}

const searchEngineHomes = {
	google: "https://www.google.com/search?igu=1",
	bing: "https://www.bing.com",
};

function createNewTab() {
	hideBrowserSettings();
	const startSearch = document.getElementById("browserStartSearchInput");
	if (startSearch) startSearch.value = "";
	let url = "";
	if (newTabMode === "url" && newTabUrl) {
		url = newTabUrl;
	} else if (newTabMode === "search") {
		url = searchEngineHomes[searchEngine] || "";
	}
	createTab(url);
}

function goHome() {
	if (homepage) {
		navigate(homepage);
	} else {
		const tab = getActiveTab();
		if (tab) {
			tab.url = "";
			tab.history = [];
			tab.index = -1;
			showStartpage(true);
			showErrorPage(false);
			browserAddressEl.value = "";
			renderTabs();
			updateUI();
		}
	}
}

function openExternal(url) {
	url = url || (getActiveTab() && getActiveTab().url);
	if (!url) return;
	window.open(url, "_blank", "noopener");
}

function zipCrc32(bytes) {
	let crc = -1;
	for (const byte of bytes) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
	}
	return (crc ^ -1) >>> 0;
}

function makeZip(files) {
	const encoder = new TextEncoder();
	const localParts = [];
	const centralParts = [];
	let offset = 0;
	const put16 = (view, pos, value) => view.setUint16(pos, value, true);
	const put32 = (view, pos, value) => view.setUint32(pos, value >>> 0, true);
	const now = new Date();
	const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
	const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

	for (const [filename, value] of files) {
		const name = encoder.encode(filename);
		const bytes = value instanceof Uint8Array ? value : encoder.encode(value);
		const crc = zipCrc32(bytes);
		const local = new Uint8Array(30 + name.length);
		const lv = new DataView(local.buffer);
		put32(lv, 0, 0x04034b50); put16(lv, 4, 20); put16(lv, 6, 0x0800);
		put16(lv, 8, 0); put16(lv, 10, dosTime); put16(lv, 12, dosDate);
		put32(lv, 14, crc); put32(lv, 18, bytes.length); put32(lv, 22, bytes.length);
		put16(lv, 26, name.length); put16(lv, 28, 0); local.set(name, 30);
		localParts.push(local, bytes);

		const central = new Uint8Array(46 + name.length);
		const cv = new DataView(central.buffer);
		put32(cv, 0, 0x02014b50); put16(cv, 4, 20); put16(cv, 6, 20);
		put16(cv, 8, 0x0800); put16(cv, 10, 0);
		put16(cv, 12, dosTime); put16(cv, 14, dosDate);
		put32(cv, 16, crc); put32(cv, 20, bytes.length); put32(cv, 24, bytes.length);
		put16(cv, 28, name.length); put16(cv, 30, 0); put16(cv, 32, 0);
		put16(cv, 34, 0); put16(cv, 36, 0); put32(cv, 38, 0); put32(cv, 42, offset);
		central.set(name, 46);
		centralParts.push(central);
		offset += local.length + bytes.length;
	}
	const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
	const end = new Uint8Array(22);
	const ev = new DataView(end.buffer);
	put32(ev, 0, 0x06054b50); put16(ev, 4, 0); put16(ev, 6, 0);
	put16(ev, 8, files.size); put16(ev, 10, files.size);
	put32(ev, 12, centralSize); put32(ev, 16, offset); put16(ev, 20, 0);
	return new Blob([...localParts, ...centralParts, end], { type: "application/zip" });
}

function chooseBundleAction(title, fileCount, sizeMb) {
	return new Promise(resolve => {
		const overlay = document.createElement("div");
		overlay.className = "browser-download-overlay";
		const dialog = document.createElement("div");
		dialog.className = "browser-download-dialog";
		const heading = document.createElement("h2");
		heading.textContent = `Save “${title}”`;
		const description = document.createElement("p");
		description.textContent = `${fileCount} files · estimated ${sizeMb} MB. Choose how to save this page. Offline apps keep the collected HTML, styles, and assets in BrowOS. Dynamic server features may still need internet access.`;
		const actions = document.createElement("div");
		actions.className = "browser-download-actions";
		const choices = [
			["app", "Add as BrowOS app"],
			["zip", "Export ZIP"],
			["cancel", "Cancel"],
		];
		choices.forEach(([value, label]) => {
			const button = document.createElement("button");
			button.type = "button";
			button.textContent = label;
			button.className = value === "app" ? "primary" : "";
			button.addEventListener("click", () => {
				overlay.remove();
				resolve(value);
			});
			actions.appendChild(button);
		});
		dialog.append(heading, description, actions);
		overlay.appendChild(dialog);
		overlay.addEventListener("click", event => {
			if (event.target === overlay) { overlay.remove(); resolve("cancel"); }
		});
		document.body.appendChild(overlay);
	});
}

function askForSiteAccess(origins) {
	return new Promise(resolve => {
		const overlay = document.createElement("div");
		overlay.className = "browser-download-overlay";
		const dialog = document.createElement("div");
		dialog.className = "browser-download-dialog";
		const heading = document.createElement("h2");
		heading.textContent = "Allow access to page resources?";
		const description = document.createElement("p");
		description.textContent = `To bundle this page without a backend, BrowOS needs Chrome permission to fetch resources from: ${origins.join(", ")}. Chrome will ask you to grant access. You can revoke it later in extension settings.`;
		const actions = document.createElement("div");
		actions.className = "browser-download-actions";
		const cancel = document.createElement("button");
		cancel.textContent = "Cancel";
		cancel.addEventListener("click", () => { overlay.remove(); resolve(false); });
		const grant = document.createElement("button");
		grant.className = "primary";
		grant.textContent = "Continue";
		grant.addEventListener("click", () => {
			if (!globalThis.chrome?.permissions?.request) {
				overlay.remove();
				resolve(false);
				return;
			}
			// Call permissions.request directly from the user's click gesture.
			chrome.permissions.request({ origins: origins.map(origin => origin + "/*") }, granted => {
				overlay.remove();
				resolve(Boolean(granted));
			});
		});
		actions.append(cancel, grant);
		dialog.append(heading, description, actions);
		overlay.appendChild(dialog);
		document.body.appendChild(overlay);
	});
}

async function saveCurrentPageBundle() {
	const tab = getActiveTab();
	if (!tab?.url) {
		await showAlert("Open a webpage first.");
		return;
	}
	const button = document.getElementById("browserSavePage");
	button.disabled = true;
	button.textContent = "…";
	try {
		const pageOrigin = new URL(tab.url).origin;
		let directPagePermission = Promise.resolve(true);
		if (/^https?:$/i.test(new URL(tab.url).protocol) && pageOrigin !== location.origin) {
			if (!globalThis.chrome?.permissions?.request) {
				throw new Error("Cross-origin downloads require BrowOS+ to be installed as an extension so Chrome can grant per-site access.");
			}
			// This is intentionally called before the first await so the optional
			// site permission request stays tied to the toolbar click.
			directPagePermission = new Promise(resolve => chrome.permissions.request(
				{ origins: [pageOrigin + "/*"] },
				granted => resolve(Boolean(granted))
			));
		}
		if (!await directPagePermission) throw new Error("Chrome did not grant access to this website. Allow the requested site permission and retry.");
		const files = new Map();
		const assetPaths = new Map();
		const fileMimeTypes = new Map();
		const encoder = new TextEncoder();
		const maxBytes = 150 * 1024 * 1024;
		let resourceBytes = 0;
		let permissionQueue = Promise.resolve();

		function ensureDirectOriginAccess(urls) {
			const origins = [...new Set(urls.map(url => {
				try {
					const parsed = new URL(url);
					return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : "";
				} catch { return ""; }
			}).filter(origin => origin && origin !== location.origin))];
			if (!origins.length) return Promise.resolve();
			const check = async () => {
				if (!globalThis.chrome?.permissions?.contains || !globalThis.chrome?.permissions?.request) {
					throw new Error("This browser blocks cross-origin downloads. Use BrowOS+ as an extension and grant the requested site access.");
				}
				const granted = await new Promise(resolve => chrome.permissions.contains({ origins: origins.map(origin => origin + "/*") }, resolve));
				if (granted) return;
				if (!await askForSiteAccess(origins.map(origin => new URL(origin).host))) {
					throw new Error("Permission to fetch one or more site resources was not granted.");
				}
			};
			const current = permissionQueue.then(check, check);
			permissionQueue = current.catch(() => {});
			return current;
		}

		function assetFilename(url) {
			const parsed = new URL(url);
			let base = parsed.pathname.split("/").pop() || "resource";
			base = base.replace(/[^a-z0-9._-]/gi, "_").slice(-70) || "resource";
			let hash = 2166136261;
			for (const char of url) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
			return `assets/${(hash >>> 0).toString(16)}-${base}`;
		}

		function toOriginalUrl(raw, base) {
			if (!raw || /^(data:|blob:|javascript:|mailto:|tel:|#)/i.test(raw.trim())) return null;
			try {
				const resolved = new URL(raw, base).href;
				return extractOriginalUrl(resolved);
			} catch { return null; }
		}

		async function fetchResource(url) {
			await ensureDirectOriginAccess([url]);
			const response = await fetch(url, { credentials: "include" });
			if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
			const bytes = new Uint8Array(await response.arrayBuffer());
			resourceBytes += bytes.length;
			if (resourceBytes > maxBytes) throw new Error("The page and its resources exceed the 150 MB safety limit.");
			return { bytes, type: (response.headers.get("content-type") || "").toLowerCase() };
		}

		async function saveAsset(url, cssBase = false) {
			if (assetPaths.has(url)) return assetPaths.get(url);
			const path = assetFilename(url);
			assetPaths.set(url, path); // reserve before walking CSS imports to avoid loops
			try {
				const { bytes, type } = await fetchResource(url);
				fileMimeTypes.set(path, type || "application/octet-stream");
				if (type.includes("text/css") || /\.css(?:$|[?#])/i.test(url)) {
					const css = new TextDecoder().decode(bytes);
					const rewritten = await rewriteCssResources(css, url, true);
					files.set(path, encoder.encode(rewritten));
				} else {
					files.set(path, bytes);
				}
				return cssBase ? path.slice("assets/".length) : path;
			} catch (error) {
				assetPaths.delete(url);
				throw error;
			}
		}

		async function rewriteCssResources(css, baseUrl, insideAsset = false) {
			const matches = [...css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)|@import\s+(?!url\()(['"])(.*?)\3/gi)];
			const resourceUrls = matches.map(match => toOriginalUrl(match[2] || match[4], baseUrl)).filter(Boolean);
			await ensureDirectOriginAccess(resourceUrls);
			for (const match of matches) {
				const raw = match[2] || match[4];
				const url = toOriginalUrl(raw, baseUrl);
				if (!url) continue;
				try {
					const local = await saveAsset(url, insideAsset);
					css = css.replace(match[0], `url("${local}")`);
				} catch { /* leave unavailable CSS resource linked to its original URL */ }
			}
			return css;
		}

		let pageResponse;
		try {
			pageResponse = await fetch(tab.url, { credentials: "include" });
		} catch (error) {
			// Same-origin pages can still be read from the active frame.
			try {
				const frameDocument = tab.frame.contentDocument;
				if (frameDocument?.documentElement && new URL(tab.url).origin === location.origin) {
					const sameOriginHtml = "<!doctype html>\n" + frameDocument.documentElement.outerHTML;
					pageResponse = new Response(sameOriginHtml, { status: 200, headers: { "content-type": "text/html" } });
				} else throw error;
			} catch {
				if (/^file:/i.test(tab.url)) throw new Error("Chrome blocked this local file. Enable “Allow access to file URLs” for the BrowOS+ extension, then retry.");
				throw new Error("The browser or site blocked access to this page. Grant the requested Chrome site permission and try again.");
			}
		}
		if (!pageResponse.ok) throw new Error(`The page returned HTTP ${pageResponse.status}.`);
		const pageHtml = await pageResponse.text();
		const documentCopy = new DOMParser().parseFromString(pageHtml, "text/html");
		const baseTag = documentCopy.querySelector("base[href]");
		const pageBase = baseTag ? toOriginalUrl(baseTag.getAttribute("href"), tab.url) || tab.url : tab.url;
		baseTag?.remove();
		documentCopy.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]').forEach(meta => meta.remove());

		const resourceTasks = [];
		const initialResourceUrls = [];
		documentCopy.querySelectorAll("[src], [poster], [data-src], link[href]").forEach(element => {
			const isStylesheet = element.matches('link[rel~="stylesheet" i]');
			const isPreload = element.matches('link[rel~="preload" i], link[rel~="modulepreload" i], link[rel~="icon" i]');
			const attribute = element.hasAttribute("src") ? "src" : element.hasAttribute("poster") ? "poster" : element.hasAttribute("data-src") ? "data-src" : "href";
			if (attribute === "href" && !isStylesheet && !isPreload) return;
			const original = toOriginalUrl(element.getAttribute(attribute), pageBase);
			if (!original) return;
			initialResourceUrls.push(original);
			resourceTasks.push(async () => {
				try {
					const local = await saveAsset(original);
					element.setAttribute(attribute, local);
				} catch { /* keep online URL if site asset cannot be downloaded */ }
			});
		});
		documentCopy.querySelectorAll("[srcset]").forEach(element => {
			resourceTasks.push(async () => {
				const entries = element.getAttribute("srcset").split(",").map(item => item.trim()).filter(Boolean);
				const rewritten = [];
				for (const entry of entries) {
					const [raw, ...descriptor] = entry.split(/\s+/);
					const original = toOriginalUrl(raw, pageBase);
					if (!original) { rewritten.push(entry); continue; }
					initialResourceUrls.push(original);
					try { rewritten.push(`${await saveAsset(original)} ${descriptor.join(" ")}`.trim()); }
					catch { rewritten.push(entry); }
				}
				element.setAttribute("srcset", rewritten.join(", "));
			});
		});
		documentCopy.querySelectorAll("[style]").forEach(element => {
			const cssUrls = [...element.getAttribute("style").matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)]
				.map(match => toOriginalUrl(match[2], pageBase)).filter(Boolean);
			initialResourceUrls.push(...cssUrls);
			resourceTasks.push(async () => {
				const css = await rewriteCssResources(element.getAttribute("style"), pageBase);
				element.setAttribute("style", css);
			});
		});
		documentCopy.querySelectorAll("style").forEach(style => {
			const cssUrls = [...style.textContent.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)]
				.map(match => toOriginalUrl(match[2], pageBase)).filter(Boolean);
			initialResourceUrls.push(...cssUrls);
			resourceTasks.push(async () => {
				const css = await rewriteCssResources(style.textContent, pageBase);
				style.textContent = css;
			});
		});
		await ensureDirectOriginAccess(initialResourceUrls);
		await Promise.all(resourceTasks.map(task => task()));

		files.set("index.html", encoder.encode("<!doctype html>\n" + documentCopy.documentElement.outerHTML));
		fileMimeTypes.set("index.html", "text/html");
		const archive = makeZip(files);
		const sizeMb = (archive.size / 1024 / 1024).toFixed(1);
		let title = (tab.title && tab.title !== "New tab" ? tab.title : "") || new URL(tab.url).hostname;
		title = title.trim().replace(/\s+/g, " ").slice(0, 100) || "Saved webpage";
		const action = await chooseBundleAction(title, files.size, sizeMb);
		if (action === "cancel") return;
		if (action === "app") {
			if (typeof window.createOfflineAppFromFiles !== "function") throw new Error("Offline app support did not initialize.");
			await window.createOfflineAppFromFiles(title, files, fileMimeTypes);
			await showAlert(`${title} was added to the Start menu as an offline BrowOS app.`);
			return;
		}

		const objectUrl = URL.createObjectURL(archive);
		const anchor = document.createElement("a");
		anchor.href = objectUrl;
		anchor.download = `${title.replace(/[^a-z0-9._-]/gi, "_")}-page.zip`;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
	} catch (error) {
		await showAlert(`Could not package this page: ${error.message || "Some resources may block downloading."}`);
	} finally {
		button.disabled = false;
		button.textContent = "⇩";
	}
}

// ---- Wire UI ----

document.getElementById("browserBack").addEventListener("click", goBack);
document.getElementById("browserForward").addEventListener("click", goForward);
document.getElementById("browserReload").addEventListener("click", reload);
document.getElementById("browserHome").addEventListener("click", goHome);
document.getElementById("browserGo").addEventListener("click", () => navigate(browserAddressEl.value));
browserAddressEl.addEventListener("keydown", (e) => {
	if (e.key === "Enter") navigate(browserAddressEl.value);
});
document.getElementById("browserNewTab").addEventListener("click", () => createNewTab());

const browserStartSearchInput = document.getElementById("browserStartSearchInput");
const browserStartSearchButton = document.getElementById("browserStartSearchButton");
if (browserStartSearchInput) {
	browserStartSearchInput.addEventListener("keydown", (e) => {
		if (e.key === "Enter") navigate(browserStartSearchInput.value);
	});
}
if (browserStartSearchButton) {
	browserStartSearchButton.addEventListener("click", () => navigate(browserStartSearchInput.value));
}
document.getElementById("browserBookmark").addEventListener("click", () => {
	const tab = getActiveTab();
	if (tab && tab.url) toggleBookmark(tab.url, tab.title);
});
document.getElementById("browserCopyUrl").addEventListener("click", () => {
	const tab = getActiveTab();
	if (tab && tab.url) {
		navigator.clipboard.writeText(tab.url).catch(() => {});
	}
});
document.getElementById("browserOpenExternal").addEventListener("click", () => openExternal());
document.getElementById("browserSavePage").addEventListener("click", saveCurrentPageBundle);

const browserSettingsBtn = document.getElementById("browserSettings");
const browserSettingsPageEl = document.getElementById("browserSettingsPage");
const browserSettingsBackBtn = document.getElementById("browserSettingsBack");
function hideBrowserSettings() {
	if (browserSettingsPageEl) {
		browserSettingsPageEl.hidden = true;
		browserSettingsPageEl.classList.add("hidden");
	}
}
if (browserSettingsBtn && browserSettingsPageEl) {
	browserSettingsBtn.addEventListener("click", () => {
		browserSettingsPageEl.hidden = false;
		browserSettingsPageEl.classList.remove("hidden");
	});
}
if (browserSettingsBackBtn && browserSettingsPageEl) {
	browserSettingsBackBtn.addEventListener("click", () => {
		hideBrowserSettings();
	});
}
hideBrowserSettings();

document.getElementById("browserErrorRetry").addEventListener("click", reload);
document.getElementById("browserErrorExternal").addEventListener("click", () => {
	let url = getActiveTab()?.url;
	if (!url) return;
	if (url.includes("google.com/search") && url.includes("igu=1")) {
		url = url.replace("search?igu=1&q=", "search?q=").replace("search?igu=1", "search");
	}
	window.open(url, "_blank", "noopener");
});

// search engines
const browserEnginesEl = document.getElementById("browserEngines");
browserEnginesEl.querySelectorAll("button").forEach(btn => {
	btn.classList.toggle("active", btn.dataset.engine === searchEngine);
	btn.addEventListener("click", () => {
		searchEngine = btn.dataset.engine;
		setBrowserSetting(BROWSER_KEYS.searchEngine, searchEngine);
		browserEnginesEl.querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.engine === searchEngine));
		browserAddressEl.focus();
	});
});

// startpage engine sync (reuse same id? we have one browserEngines)
// (already)

// ---- Keyboard shortcuts ----
document.addEventListener("keydown", (e) => {
	const bw = document.getElementById("browserWindow");
	if (!bw || !bw.classList.contains("show")) return;
	// only when browser visible
	if (e.ctrlKey && !e.shiftKey && (e.key === "t" || e.key === "T")) {
		e.preventDefault(); createNewTab(); return;
	}
	if (e.ctrlKey && (e.key === "w" || e.key === "W")) {
		e.preventDefault(); if (activeTabId) closeTab(activeTabId); return;
	}
	if (e.ctrlKey && (e.key === "l" || e.key === "L")) {
		e.preventDefault(); browserAddressEl.focus(); browserAddressEl.select(); return;
	}
	if (e.ctrlKey && (e.key === "r" || e.key === "R")) {
		e.preventDefault(); reload(); return;
	}
	if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); goBack(); return; }
	if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); goForward(); return; }
});

// ---- Backend status UI ----

function updateBackendStatusUI() {
	const statusEl = document.getElementById("browserBackendStatus");
	if (!statusEl) return;
	statusEl.textContent = backendAvailable ? "Connected" : "Unavailable";
	statusEl.style.color = backendAvailable ? "#4caf50" : "#f44336";
}

// ---- Init ----

// initial tab
createTab("");

// focus address on open
const browserWindowEl = document.getElementById("browserWindow");
new MutationObserver(() => {
	if (browserWindowEl.classList.contains("show")) {
		if (tabs.length === 0) createTab("");
		const tab = getActiveTab();
		if (!tab || !tab.url) browserAddressEl.focus();
	}
}).observe(browserWindowEl, { attributes: true, attributeFilter: ["class"] });

// backend check
checkBackend();
setInterval(checkBackend, 15000);

// expose globals for settings
window.BrowOSBrowser = {
	checkBackend,
	get backendAvailable() { return backendAvailable; },
	get backendUrl() { return backendUrl; },
	set backendUrl(v) { backendUrl = normalizeBackendUrl(v); setBrowserSetting(BROWSER_KEYS.backendUrl, backendUrl); checkBackend(); },
	get proxyEnabled() { return proxyEnabled; },
	set proxyEnabled(v) { proxyEnabled = !!v; setBrowserSetting(BROWSER_KEYS.proxyEnabled, proxyEnabled ? "on" : "off"); },
	get compatMode() { return compatMode; },
	set compatMode(v) { compatMode = v; setBrowserSetting(BROWSER_KEYS.compatMode, v); },
	get searchEngine() { return searchEngine; },
	set searchEngine(v) { searchEngine = v; setBrowserSetting(BROWSER_KEYS.searchEngine, v); },
	get homepage() { return homepage; },
	set homepage(v) { homepage = v; setBrowserSetting(BROWSER_KEYS.homepage, v); },
	get newTabMode() { return newTabMode; },
	set newTabMode(v) { newTabMode = v; setBrowserSetting(BROWSER_KEYS.newTabMode, v); },
	get newTabUrl() { return newTabUrl; },
	set newTabUrl(v) { newTabUrl = v; setBrowserSetting(BROWSER_KEYS.newTabUrl, v); },
	get externalFallback() { return externalFallback; },
	set externalFallback(v) { externalFallback = v; setBrowserSetting(BROWSER_KEYS.externalFallback, v); },
	get adBlocker() { return adBlocker; },
	set adBlocker(v) { adBlocker = !!v; setBrowserSetting(BROWSER_KEYS.adBlocker, adBlocker ? "on" : "off"); },
	get allowFileUrls() { return allowFileUrls; },
	set allowFileUrls(v) { allowFileUrls = !!v; setBrowserSetting(BROWSER_KEYS.allowFileUrls, allowFileUrls ? "on" : "off"); },
	clearHistory() { historyList = []; saveHistory(); },
	clearBookmarks() { bookmarks = []; saveBookmarks(); },
	clearAll() { historyList = []; bookmarks = []; saveHistory(); saveBookmarks(); try { localStorage.removeItem(BROWSER_KEYS.tabs); } catch(e){} },
	bookmarks, historyList,
};

window.addEventListener("message", function (event) {
	const tab = getActiveTab();
	if (!tab || !event.data || typeof event.data !== "object") return;
	if (event.data.type === "browos-hover") {
		const original = extractOriginalUrl(event.data.url);
		browserStatusBarEl.textContent = original || "";
		return;
	}
	if (event.data.type !== "browos-navigate") return;
	const original = extractOriginalUrl(event.data.url);
	if (!original || original === tab.url) return;

	if (original === tab.expectedUrl) {
		if (tab.index >= 0 && tab.history[tab.index] !== original) tab.history[tab.index] = original;
		tab.url = original;
	} else {
		if (tab.index < tab.history.length - 1) {
			tab.history = tab.history.slice(0, tab.index + 1);
		}
		tab.history.push(original);
		tab.index = tab.history.length - 1;
		tab.url = original;
	}
	tab.expectedUrl = original;
	if (tab.id === activeTabId) {
		browserAddressEl.value = original;
		browserStatusBarEl.textContent = original;
	}
	renderTabs();
	updateUI();

	if (shouldUseProxy()) {
		fetch(proxify(original), { method: "HEAD", credentials: "include" })
			.then(function (res) {
				const finalUrl = res.headers.get("X-BrowOS-Final-URL") || res.headers.get("x-browos-final-url");
				if (finalUrl && finalUrl !== tab.url) {
					tab.url = finalUrl;
					if (tab.index >= 0) tab.history[tab.index] = finalUrl;
					if (tab.id === activeTabId) browserAddressEl.value = finalUrl;
					renderTabs();
					updateUI();
				}
			})
			.catch(function () {});
	}
});

setTimeout(function () {
	const B = window.BrowOSBrowser;
	if (!B) return;
	const map = [
		["browserSelfSearchEngine", "searchEngine"],
		["browserSelfHomepage", "homepage"],
		["browserSelfNewTabMode", "newTabMode"],
		["browserSelfNewTabUrl", "newTabUrl"],
		["browserSelfExternalFallback", "externalFallback"],
	];
	map.forEach(function (pair) {
		const el = document.getElementById(pair[0]);
		if (!el) return;
		const key = pair[1];
		el.value = B[key];
		el.addEventListener("change", function () {
			B[key] = el.value;
		});
	});
	const adBlockerToggle = document.getElementById("browserSelfAdBlocker");
	if (adBlockerToggle) {
		adBlockerToggle.checked = B.adBlocker;
		adBlockerToggle.addEventListener("change", function () {
			B.adBlocker = adBlockerToggle.checked;
		});
	}

	const clearBtn = document.getElementById("browserSelfClearData");
	if (clearBtn) {
		clearBtn.addEventListener("click", async function () {
			if (await showConfirm("Clear all browser data?")) {
				B.clearAll();
				await showAlert("Browser data cleared.");
			}
		});
	}
}, 0);
