// Saved app state

function loadList(key, fallback) {
	try {
		const value = JSON.parse(localStorage.getItem(key));

		if (Array.isArray(value)) {
			return value;
		}
	} catch (error) {
		// broken data, use the default
	}

	return fallback;
}

let installedApps = loadList("browos-installed", null);

let desktopShortcuts = loadList("browos-desktop", []);

let taskbarPins = loadList("browos-pins", ["browstore"]);

let customSites = loadList("browos-sites", []);

// how each web app opens: "inside" BrowOS (default), as a floating "window", or in a browser "tab"

let openModes = {};

try {
	openModes = JSON.parse(localStorage.getItem("browos-open-modes")) || {};
} catch (error) {
	openModes = {};
}

// websites set to "Always open in tab" before this version

customSites.forEach(function (site) {
	if (site.openInTab) {
		openModes[site.id] = "tab";

		delete site.openInTab;
	}
});

function saveApps() {
	localStorage.setItem("browos-installed", JSON.stringify(installedApps));
	localStorage.setItem("browos-desktop", JSON.stringify(desktopShortcuts));
	localStorage.setItem("browos-pins", JSON.stringify(taskbarPins));
	localStorage.setItem("browos-sites", JSON.stringify(customSites));
	localStorage.setItem("browos-open-modes", JSON.stringify(openModes));
}

// FIRST RUN (and moving over the old desktop icon settings)

if (installedApps === null) {
	const oldIcons = [
		["browser", "heliumDesktopIcon", 32, 29, true],
		["notepad", "notepadDesktopIcon", 122, 29, false],
		["calculator", "calculatorDesktopIcon", 122, 119, false],
		["clock", "clockDesktopIcon", 122, 209, false],
		["paint", "paintDesktopIcon", 122, 299, false],
	];

	installedApps = [];
	desktopShortcuts = [];

	oldIcons.forEach(function (oldIcon) {
		const [appId, iconId, x, y, shownByDefault] = oldIcon;

		const hidden = localStorage.getItem(iconId + "-hidden");

		if (localStorage.getItem(iconId + "-deleted") !== "yes") {
			installedApps.push(appId);

			if (hidden === "no" || (hidden === null && shownByDefault)) {
				desktopShortcuts.push({
					id: appId,
					x: x,
					y: y,
					name: localStorage.getItem(iconId + "-name") || null,
				});
			}
		}

		localStorage.removeItem(iconId + "-hidden");
		localStorage.removeItem(iconId + "-name");
		localStorage.removeItem(iconId + "-deleted");
	});

	saveApps();
}

// The Craft suite used to be added to every user's Start menu automatically.
// Remove only those auto-installed entries once so the suite is now opt-in from BrowStore.
const craftAppIds = [
	"photocraft", "vectorcraft", "filmcraft", "lightcraft", "pdfcraft",
	"effectcraft", "designcraft", "figcraft", "wordcraft", "soundcraft",
	"deckcraft", "cadcraft", "gridcraft", "texturecraft", "craft-anything",
];
if (localStorage.getItem("browos-craft-preinstall-migrated") !== "yes") {
	installedApps = installedApps.filter(function (id) { return !craftAppIds.includes(id); });
	localStorage.setItem("browos-craft-preinstall-migrated", "yes");
	saveApps();
}

// HELIUM WAS REPLACED BY BROWSER: keep its place in Start, desktop and taskbar

function renameApp(oldId, newId) {
	let changed = false;

	installedApps = installedApps.map(function (id) {
		if (id === oldId) {
			changed = true;
			return newId;
		}

		return id;
	});

	taskbarPins = taskbarPins.map(function (id) {
		return id === oldId ? newId : id;
	});

	desktopShortcuts.forEach(function (shortcut) {
		if (shortcut.id === oldId) {
			shortcut.id = newId;

			// the old default name goes away, a name the user chose stays

			if (shortcut.name === "Helium") {
				shortcut.name = null;
			}
		}
	});

	if (openModes[oldId]) {
		openModes[newId] = openModes[oldId];

		delete openModes[oldId];
	}

	if (changed) {
		saveApps();
	}
}

renameApp("helium", "browser");

// Finding apps

function siteToApp(site) {
	const parsedUrl = new URL(site.url);
	const host = parsedUrl.protocol === "file:"
		? decodeURIComponent(parsedUrl.pathname.split("/").pop() || "Local file").replace(/\.[^.]+$/, "")
		: parsedUrl.hostname.replace(/^www\./, "");
	const savedTitle = site.tabName || site.name || "";
	const safeTitle = /^https?:\/\//i.test(savedTitle) ? host : savedTitle;

	return {
		id: site.id,
		name: safeTitle || host,
		tabName: safeTitle || host,
		officialName: site.name || null,
		category: "sites",
		custom: true,
		offlineSnapshot: !!site.offlineSnapshot,
		// Don't substitute a generic favicon-service image: if this site has
		// no real/custom icon, setIcon creates the colored initials tile.
		icon: site.customIcon || site.iconUrl || "",
		url: site.url,
		website: site.url,
	};
}

const offlineObjectUrls = new Map();
let offlineDbPromise;
function openOfflineDb() {
	if (!offlineDbPromise) {
		offlineDbPromise = new Promise((resolve, reject) => {
			const request = indexedDB.open("BrowOSOfflineApps", 1);
			request.onupgradeneeded = () => request.result.createObjectStore("packages", { keyPath: "id" });
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
	}
	return offlineDbPromise;
}

async function readOfflinePackage(id) {
	const db = await openOfflineDb();
	return new Promise((resolve, reject) => {
		const request = db.transaction("packages").objectStore("packages").get(id);
		request.onsuccess = () => resolve(request.result || null);
		request.onerror = () => reject(request.error);
	});
}

function localPackagePath(raw, fromPath) {
	if (!raw || /^(data:|blob:|https?:|file:|javascript:|#)/i.test(raw)) return null;
	try {
		return decodeURIComponent(new URL(raw, "https://offline.invalid/" + fromPath).pathname.slice(1));
	} catch { return null; }
}

async function offlineSnapshotUrl(id) {
	if (offlineObjectUrls.has(id)) return offlineObjectUrls.get(id).pageUrl;
	const pack = await readOfflinePackage(id);
	if (!pack) throw new Error("This offline app's files are missing.");
	const contents = new Map(pack.files.map(file => [file.path, file]));
	const urls = [];
	const urlByPath = new Map();
	for (const [path, file] of contents) {
		if (path === "index.html") continue;
		const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
		const mime = file.mime || (path.endsWith(".css") ? "text/css" : "application/octet-stream");
		const objectUrl = URL.createObjectURL(new Blob([data], { type: mime }));
		urls.push(objectUrl);
		urlByPath.set(path, objectUrl);
	}
	for (const [path, file] of contents) {
		if (!/\.css$/i.test(path)) continue;
		const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
		let css = new TextDecoder().decode(data);
		for (const match of [...css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)]) {
			const assetPath = localPackagePath(match[2], path);
			const assetUrl = assetPath && urlByPath.get(assetPath);
			if (assetUrl) css = css.replace(match[0], `url("${assetUrl}")`);
		}
		const revisedUrl = URL.createObjectURL(new Blob([css], { type: "text/css" }));
		urls.push(revisedUrl);
		urlByPath.set(path, revisedUrl);
	}
	const htmlFile = contents.get("index.html");
	const html = new TextDecoder().decode(htmlFile ? (htmlFile.data instanceof Uint8Array ? htmlFile.data : new Uint8Array(htmlFile.data)) : new Uint8Array());
	const doc = new DOMParser().parseFromString(html, "text/html");
	doc.querySelectorAll("[src], [poster], [data-src], link[href]").forEach(element => {
		const isResourceLink = element.matches('link[rel~="stylesheet" i], link[rel~="icon" i], link[rel~="preload" i], link[rel~="modulepreload" i]');
		const attr = element.hasAttribute("src") ? "src" : element.hasAttribute("poster") ? "poster" : element.hasAttribute("data-src") ? "data-src" : "href";
		if (attr === "href" && !isResourceLink) return;
		const path = localPackagePath(element.getAttribute(attr), "index.html");
		if (path && urlByPath.has(path)) element.setAttribute(attr, urlByPath.get(path));
	});
	doc.querySelectorAll("[srcset]").forEach(element => {
		const rewritten = element.getAttribute("srcset").split(",").map(entry => {
			const [raw, ...descriptor] = entry.trim().split(/\s+/);
			const path = localPackagePath(raw, "index.html");
			return path && urlByPath.has(path) ? `${urlByPath.get(path)} ${descriptor.join(" ")}`.trim() : entry.trim();
		});
		element.setAttribute("srcset", rewritten.join(", "));
	});
	doc.querySelectorAll("[style], style").forEach(element => {
		const isStyleTag = element.tagName === "STYLE";
		let css = isStyleTag ? element.textContent : element.getAttribute("style");
		for (const match of [...css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)]) {
			const path = localPackagePath(match[2], "index.html");
			if (path && urlByPath.has(path)) css = css.replace(match[0], `url("${urlByPath.get(path)}")`);
		}
		if (isStyleTag) element.textContent = css;
		else element.setAttribute("style", css);
	});
	const pageUrl = URL.createObjectURL(new Blob(["<!doctype html>\n" + doc.documentElement.outerHTML], { type: "text/html" }));
	urls.push(pageUrl);
	offlineObjectUrls.set(id, { pageUrl, urls });
	return pageUrl;
}

window.createOfflineAppFromFiles = async function (title, files, mimeTypes = new Map()) {
	const id = "offline-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
	const normalizedTitle = (title || "Saved webpage").trim() || "Saved webpage";
	const db = await openOfflineDb();
	const packageRecord = {
		id,
		title: normalizedTitle,
		files: Array.from(files, ([path, data]) => ({
			path,
			data: data instanceof Uint8Array ? data : new TextEncoder().encode(String(data)),
			mime: mimeTypes.get(path) || (path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : "application/octet-stream"),
		})),
	};
	await new Promise((resolve, reject) => {
		const request = db.transaction("packages", "readwrite").objectStore("packages").put(packageRecord);
		request.onsuccess = resolve;
		request.onerror = () => reject(request.error);
	});
	customSites.push({
		id, url: "offline-snapshot://" + id, name: normalizedTitle,
		tabName: normalizedTitle, customName: normalizedTitle, offlineSnapshot: true,
	});
	if (!installedApps.includes(id)) installedApps.push(id);
	appsChanged();
	return id;
};

window.deleteOfflineAppData = async function (id) {
	const cached = offlineObjectUrls.get(id);
	if (cached) cached.urls.forEach(url => URL.revokeObjectURL(url));
	offlineObjectUrls.delete(id);
	try {
		const db = await openOfflineDb();
		await new Promise(resolve => {
			const request = db.transaction("packages", "readwrite").objectStore("packages").delete(id);
			request.onsuccess = request.onerror = resolve;
		});
	} catch {}
};

function getApp(id) {
	if (id === "browstore") {
		return browStoreApp;
	}

	const app = appCatalog.find(function (item) {
		return item.id === id;
	});

	if (app) {
		return app;
	}

	const site = customSites.find(function (item) {
		return item.id === id;
	});

	if (site) {
		return siteToApp(site);
	}

	return null;
}

function isInstalled(id) {
	return id === "browstore" || installedApps.includes(id);
}

function isPinned(id) {
	return taskbarPins.includes(id);
}

function hasShortcut(id) {
	return desktopShortcuts.some(function (shortcut) {
		return shortcut.id === id;
	});
}

// a neutral icon when a website has none

function placeholderIcon(label, appKey) {
	const letter = (label || "?").trim().charAt(0).toUpperCase() || "?";
	const colors = ["#DC2626", "#E11D48", "#DB2777", "#9333EA", "#7C3AED", "#4F46E5", "#2563EB", "#0369A1", "#0E7490", "#0F766E", "#047857", "#15803D", "#4D7C0F", "#B45309", "#C2410C", "#475569"];
	const key = "browos-placeholder-color:" + (appKey || label || "?");
	let color = localStorage.getItem(key);
	if (!colors.includes(color)) {
		color = colors[Math.floor(Math.random() * colors.length)];
		try { localStorage.setItem(key, color); } catch {}
	}

	const svg =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
		'<rect width="64" height="64" rx="14" fill="' + color + '"/>' +
		'<text x="32" y="43" font-family="Arial,sans-serif" font-weight="700" font-size="32" fill="#ffffff" text-anchor="middle">' +
		letter.replace(/[<>&"]/g, "") +
		"</text></svg>";

	return "data:image/svg+xml," + encodeURIComponent(svg);
}

function resolveAppAsset(path) {
	if (typeof path === "string" && path.startsWith("apps/")) {
		if (window.BROWOS_APP_SOURCE === "bundled") return path;
		return "https://ramithu2024-blip.github.io/BrowOSPlus/" + path;
	}
	return path;
}

function setIcon(img, app) {
	let name = app.tabName || app.name || app.url || "?";
	if (/^https?:\/\//i.test(name)) {
		try { name = new URL(name).hostname.replace(/^www\./, ""); } catch { name = "App"; }
	}
	const key = app.id || app.url || name;
	// A URL is not a useful app title. If old saved data contains one, use
	// the generated title initial rather than presenting a misleading URL favicon.
	const urlWasUsedAsTitle = app.custom && /^https?:\/\//i.test(app.name || "") && !app.tabName;
	if (!app.icon || urlWasUsedAsTitle) {
		img.src = placeholderIcon(name, key);
		return;
	}
	img.src = resolveAppAsset(app.icon);

	img.addEventListener(
		"error",
		function () {
			img.src = placeholderIcon(name, key);
		},
		{ once: true }
	);
}

// App windows

const appWindowsParent = settingsWindow.parentNode;

function createAppWindow(app) {
	const appWindow = document.createElement("div");

	appWindow.className = "app-window web-app-window";

	appWindow.id = "appWindow-" + app.id;

	appWindow.dataset.appId = app.id;
	appWindow.dataset.appName = app.name;
	appWindow.dataset.appIcon = resolveAppAsset(app.icon);

	const header = document.createElement("div");

	header.className = "window-header";

	const title = document.createElement("div");

	title.className = "window-title";

	const titleIcon = document.createElement("img");

	setIcon(titleIcon, app);

	const titleText = document.createElement("span");

	titleText.textContent = app.name;

	title.append(titleIcon, titleText);

	const controls = document.createElement("div");

	controls.className = "window-controls";

	const minimizeButton = document.createElement("button");

	minimizeButton.className = "window-minimize";
	minimizeButton.textContent = "—";

	const closeButton = document.createElement("button");

	closeButton.className = "window-close";
	closeButton.textContent = "×";

	controls.append(minimizeButton, closeButton);

	header.append(title, controls);

	const frame = document.createElement("iframe");

	frame.className = "web-app-frame";

	frame.dataset.src = app.url;

	frame.allow = "fullscreen; clipboard-write; autoplay";

	appWindow.append(header, frame);

	// many websites don't allow being shown inside another page

	if (app.custom && !app.offlineSnapshot && !hintHidden(app.id)) {
		appWindow.appendChild(makeTabHint(app));
	}

	appWindowsParent.appendChild(appWindow);

	// same behaviour as every other BrowOS window

	setupWindow(appWindow);
	makeResizable(appWindow);
	addMaximizeButton(appWindow);
	addOpenInTabButton(appWindow, app);

	return appWindow;
}

// the small ↗ next to the title: opens the website in a normal browser tab

function addOpenInTabButton(appWindow, app) {
	if (!app.url || app.offlineSnapshot || appWindow.querySelector(".window-tab-button")) {
		return;
	}

	const button = document.createElement("button");

	button.className = "window-tab-button";

	button.textContent = "↗";

	button.title = "Open in browser tab";

	button.addEventListener("click", function () {
		openInBrowserTab(app.url);
	});

	appWindow.querySelector(".window-title").appendChild(button);
}

function openInBrowserTab(url) {
	window.open(url, "_blank", "noopener");
}

// How web apps open

// sites that refuse to run inside BrowOS open in their own window by default

function defaultOpenMode(id) {
	const app = getApp(id);

	return (app && app.defaultMode) || "inside";
}

function getOpenMode(id) {
	return openModes[id] || defaultOpenMode(id);
}

function setOpenMode(id, mode) {
	if (mode === defaultOpenMode(id)) {
		delete openModes[id];
	} else {
		openModes[id] = mode;
	}

	saveApps();

	document.dispatchEvent(new Event("apps-changed"));
}

// the small bar under website windows: many sites refuse to be shown inside another page

// sites where the user closed the "Page not showing?" bar (the page works there)
function hintHidden(id) {
	try {
		return (JSON.parse(localStorage.getItem("browos-hint-hidden")) || []).includes(id);
	} catch (error) {
		return false;
	}
}

function hideHint(id) {
	let hidden = [];

	try {
		hidden = JSON.parse(localStorage.getItem("browos-hint-hidden")) || [];
	} catch (error) {
		hidden = [];
	}

	if (!hidden.includes(id)) {
		hidden.push(id);
		localStorage.setItem("browos-hint-hidden", JSON.stringify(hidden));
	}
}

function makeTabHint(app) {
	const bar = document.createElement("div");

	bar.className = "tab-hint";

	const text = document.createElement("span");

	text.textContent = "Page not showing?";

	const openButton = document.createElement("button");

	openButton.textContent = "Open in a window";

	const alwaysButton = document.createElement("button");

	alwaysButton.textContent = "Always";

	openButton.addEventListener("click", function () {
		closeApp(bar.closest(".app-window"));

		openFloatingWindow(app);
	});

	alwaysButton.addEventListener("click", function () {
		setOpenMode(app.id, "window");

		closeApp(bar.closest(".app-window"));

		openFloatingWindow(app);
	});

	// the page works fine: hide the bar for this site for good
	const closeButton = document.createElement("button");

	closeButton.className = "tab-hint-close";
	closeButton.textContent = "×";
	closeButton.title = "The page works, don't show this again";

	closeButton.addEventListener("click", function () {
		hideHint(app.id);
		bar.remove();
	});

	bar.append(text, openButton, alwaysButton, closeButton);

	return bar;
}

function getAppWindow(app) {
	if (app.window) {
		return document.getElementById(app.window);
	}

	return document.getElementById("appWindow-" + app.id) || createAppWindow(app);
}

// web apps that already have a window in index.html also get the ↗ button

appCatalog.forEach(function (app) {
	if (app.window && app.url) {
		addOpenInTabButton(document.getElementById(app.window), app);
	}
});

// Opening apps

async function launchApp(id) {
	try {
		if (id === "files") {
			const app = getApp(id);
			const w = app && app.window ? document.getElementById(app.window) : document.getElementById("explorerWindow");
			if (typeof initFiles === "function") initFiles();
			if (w) {
				openApp(w);
			}
			return;
		}
		if (id === "settings") {
		const settingsWindow = document.getElementById("settingsWindow");

		if (settingsWindow) {
			settingsWindow.classList.add("show");

			if (typeof bringToFront === "function") bringToFront(settingsWindow);

			return;
		}
	}

	const app = getApp(id);

	// windows that are not apps (like Settings)

	if (!app) {
		const otherWindow = document.querySelector('.app-window[data-app-id="' + id + '"]');

		if (otherWindow) {
			openApp(otherWindow);
		}

		return;
	}

	if (/^file:/i.test(app.url || "") && localStorage.getItem("browos-browser-allow-file-urls") !== "on") {
		await showAlert("This app is stored in Downloads. Enable Settings → Browser → Allow local file:// URLs, and also enable “Allow access to file URLs” for BrowOS+ in Chrome’s extension settings.");
		return;
	}

	if (app.offlineSnapshot) {
		const offlineUrl = await offlineSnapshotUrl(id);
		app.url = offlineUrl;
		const appWindow = getAppWindow(app);
		const frame = appWindow.querySelector("iframe.web-app-frame");
		if (frame) {
			frame.dataset.src = offlineUrl;
			if (frame.src !== offlineUrl) frame.src = offlineUrl;
		}
		openApp(appWindow);
		return;
	}

	const mode = app.url ? getOpenMode(id) : "inside";

	if (app.url && app.url.startsWith("apps/") && window.BROWOS_APP_SOURCE !== "bundled") {
		// Load first-party app pages and their relative assets from this repository's Pages site.
		app.url = "https://ramithu2024-blip.github.io/BrowOSPlus/" + app.url;
		const existingWindow = document.getElementById("appWindow-" + app.id);
		const existingFrame = existingWindow && existingWindow.querySelector("iframe.web-app-frame");
		if (existingFrame) {
			existingFrame.dataset.src = app.url;
			if (existingFrame.src && existingFrame.src !== app.url) existingFrame.src = app.url;
		}
	}

	if (mode === "tab") {
		openInBrowserTab(app.url);

		return;
	}

	if (mode === "window") {
		openFloatingWindow(app);

		return;
	}

	openApp(getAppWindow(app));
	} catch (e) {
		console.error("launchApp failed", id, e);
	}
}

// Start menu

const appsMenuItem = document.getElementById("appsMenuItem");

const appsPanel = document.getElementById("appsPanel");

const appsSearch = document.getElementById("appsSearch");

const appsNoResults = document.getElementById("appsNoResults");

const defaultAppsGrid = document.getElementById("defaultAppsGrid");

const installedAppsGrid = document.getElementById("installedAppsGrid");

function closeStartMenu() {
	const sm = document.getElementById("startMenu");
	if (sm) sm.classList.remove("show");
	if (appsPanel) appsPanel.classList.remove("show");
	if (appsMenuItem) appsMenuItem.classList.remove("active");
}

function renderAppsPanel() {
	defaultAppsGrid.innerHTML = "";
	installedAppsGrid.innerHTML = "";

	// default apps keep their usual order, other apps in the order they were added

	const builtInIds = appCatalog
		.filter(function (app) {
			return app.builtIn && installedApps.includes(app.id);
		})
		.map(function (app) {
			return app.id;
		});

	const otherIds = installedApps.filter(function (id) {
		return !builtInIds.includes(id);
	});

	builtInIds.concat(otherIds).forEach(function (id) {
		const app = getApp(id);

		if (!app) {
			return;
		}

		const tile = document.createElement("div");

		tile.className = "apps-grid-item";

		tile.dataset.app = id;

		const icon = document.createElement("img");

		setIcon(icon, app);

		const name = document.createElement("span");
		let hostname = "";
		try { hostname = new URL(app.url).hostname.replace(/^www\./, ""); } catch {}
		let displayName = app.custom ? (app.tabName || app.name || hostname) : app.name;
		if (app.custom && /^https?:\/\//i.test(displayName)) displayName = hostname || "Website";
		name.textContent = displayName;
		tile.title = displayName;

		tile.append(icon, name);

		tile.addEventListener("click", function () {
			closeStartMenu();

			launchApp(id);
		});

		tile.addEventListener("contextmenu", function (event) {
			showAppMenu(event, id, null);
		});

		if (app.builtIn) {
			defaultAppsGrid.appendChild(tile);
		} else {
			installedAppsGrid.appendChild(tile);
		}
	});

	searchApps();
}


// Files, Settings and BrowStore in the Start menu

document.querySelectorAll(".menu-item[data-window], .menu-item[data-app]").forEach(function (item) {
	item.addEventListener("click", function () {
		closeStartMenu();

		if (item.dataset.app) {
			launchApp(item.dataset.app);

			return;
		}

		const appWindow = document.getElementById(item.dataset.window);

		// the explorer is not a normal app window

		if (appWindow === explorerWindow) {
			explorerWindow.classList.add("show");

			bringToFront(explorerWindow);
		} else {
			openApp(appWindow);
		}
	});
});

// Apps panel


appsMenuItem.addEventListener("click", function () {
	appsPanel.classList.toggle("show");

	if (appsPanel.classList.contains("show")) {
		appsMenuItem.classList.add("active");

		appsSearch.value = "";

		searchApps();

		appsSearch.focus();
	} else {
		appsMenuItem.classList.remove("active");
	}
});

startButton.addEventListener("click", function () {
	if (!startMenu.classList.contains("show")) {
		appsPanel.classList.remove("show");
		appsMenuItem.classList.remove("active");
	}
});

function searchApps() {
	const text = appsSearch.value.toLowerCase().trim();

	const tiles = appsPanel.querySelectorAll(".apps-grid-item");

	let firstResult = null;

	tiles.forEach(function (tile) {
		tile.classList.remove("selected");

		tile.hidden = !tile.textContent.toLowerCase().includes(text);

		if (!tile.hidden && firstResult === null) {
			firstResult = tile;
		}
	});

	if (firstResult && text !== "") {
		firstResult.classList.add("selected");
	}

	// hide a section when none of its apps are shown

	appsPanel.querySelectorAll(".apps-section").forEach(function (section) {
		section.hidden = section.querySelectorAll(".apps-grid-item:not([hidden])").length === 0;
	});

	appsNoResults.hidden = firstResult !== null;
}

appsSearch.addEventListener("input", searchApps);

appsSearch.addEventListener("keydown", function (event) {
	if (event.key === "Enter") {
		const selected = appsPanel.querySelector(".apps-grid-item.selected");

		if (selected) {
			closeStartMenu();

			launchApp(selected.dataset.app);
		}
	}

	if (event.key === "Escape") {
		closeStartMenu();
	}
});

// Close start menu when clicking outside

document.addEventListener("pointerdown", function (event) {
	if (
		!startMenu.contains(event.target) &&
		!appsPanel.contains(event.target) &&
		!startButton.contains(event.target)
	) {
		closeStartMenu();
	}
});
