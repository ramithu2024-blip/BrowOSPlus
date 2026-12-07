// Desktop widgets (basic)
console.log("widgets.js loaded");

const widgetContainer = document.createElement("div");
widgetContainer.className = "desktop-widgets";
const desktopAreaEl = (typeof desktopArea !== "undefined" ? desktopArea : document.querySelector(".desktop-area"));
if (desktopAreaEl) desktopAreaEl.appendChild(widgetContainer);

function applyWidgetVisibilityState() {
	const enabled = localStorage.getItem("browos-widgets-enabled") !== "off";
	widgetContainer.style.display = enabled ? "flex" : "none";
	clockWidget.style.display = (localStorage.getItem("browos-widget-clock-enabled") !== "off") ? "" : "none";
	weatherWidget.style.display = (localStorage.getItem("browos-widget-weather-enabled") !== "off") ? "" : "none";
	tzWidget.style.display = (localStorage.getItem("browos-widget-tz-enabled") !== "off") ? "" : "none";
}

window.applyWidgetsVisibility = applyWidgetVisibilityState;

// Wire settings toggles (settings.js may have already run)
function wireWidgetToggles() {
	const pairs = [
		["widgetsEnabledToggle", "browos-widgets-enabled", null],
		["widgetClockToggle", "browos-widget-clock-enabled", clockWidget],
		["widgetWeatherToggle", "browos-widget-weather-enabled", weatherWidget],
		["widgetTzToggle", "browos-widget-tz-enabled", tzWidget],
	];
	pairs.forEach(([id, key, widget]) => {
		const el = document.getElementById(id);
		if (!el) { console.log("widget toggle not found:", id); return; }
		el.checked = localStorage.getItem(key) !== "off";
		console.log("wired toggle", id, el.checked);
		el.addEventListener("change", () => {
			console.log("toggle changed", id, el.checked);
			localStorage.setItem(key, el.checked ? "on" : "off");
			if (widget) widget.style.display = el.checked ? "" : "none";
			applyWidgetVisibilityState();
		});
	});
}

// Defer wiring until settings page exists
setTimeout(wireWidgetToggles, 0);

widgetContainer.style.position = "absolute";
widgetContainer.style.top = "20px";
widgetContainer.style.right = "20px";
widgetContainer.style.display = "flex";
widgetContainer.style.flexDirection = "column";
widgetContainer.style.gap = "10px";
widgetContainer.style.zIndex = "5";

function makeWidget(title) {
	const w = document.createElement("div");
	w.className = "desktop-widget";
	w.style.position = "relative";

	// no close button; removal via settings only

	// drag support
	let dragging = false, offX = 0, offY = 0;
	w.addEventListener("mousedown", (e) => {
		if (e.target === remove) return;
		dragging = true;
		const rect = w.getBoundingClientRect();
		const parent = widgetContainer.getBoundingClientRect();
		offX = e.clientX - rect.left;
		offY = e.clientY - rect.top;
		w.style.cursor = "grabbing";
	});
	document.addEventListener("mousemove", (e) => {
		if (!dragging) return;
		const parent = widgetContainer.getBoundingClientRect();
		let x = e.clientX - parent.left - offX;
		let y = e.clientY - parent.top - offY;
		w.style.left = x + "px";
		w.style.top = y + "px";
		w.style.right = "auto";
	});
	document.addEventListener("mouseup", () => {
		if (dragging) {
			dragging = false;
			w.style.cursor = "grab";
			saveWidgetState();
		}
	});

	// context menu
	w.addEventListener("contextmenu", (e) => {
		e.preventDefault();
		showWidgetMenu(w, e.clientX, e.clientY);
	});

	return w;
}

function showWidgetMenu(w, x, y) {
	const existing = document.querySelector(".widget-context-menu");
	if (existing) existing.remove();
	const menu = document.createElement("div");
	menu.className = "widget-context-menu";
	menu.style.left = x + "px";
	menu.style.top = y + "px";
	menu.innerHTML = `
		<div class="wcm-item" data-action="move">Move</div>
		<div class="wcm-item" data-action="remove">Remove</div>
		<div class="wcm-item" data-action="customize">Customize</div>
	`;
	document.body.appendChild(menu);
	menu.querySelectorAll(".wcm-item").forEach(item => {
		item.addEventListener("click", () => {
			const action = item.dataset.action;
			menu.remove();
			if (action === "remove") w.remove();
			if (action === "customize") {
				const sw = document.getElementById("settingsWindow");
				if (sw) {
					sw.classList.add("show");
					if (typeof bringToFront === "function") bringToFront(sw);
				}
			}
		});
	});
	setTimeout(() => {
		const close = (e) => {
			if (!menu.contains(e.target)) {
				menu.remove();
				document.removeEventListener("click", close);
			}
		};
		document.addEventListener("click", close);
	}, 0);
}

function saveWidgetState() {
	// minimal: store positions not implemented
}

// Digital clock widget
const clockWidget = makeWidget("clock");
clockWidget.classList.add("clock-widget");
clockWidget.innerHTML += '<div class="clock-card"><div class="clock-card-label">LOCAL TIME</div><div class="widget-time"></div><div class="widget-date"></div></div>';
widgetContainer.appendChild(clockWidget);

let clockColor = localStorage.getItem("browos-widget-clock-color") || "#ffffff";
clockWidget.style.color = clockColor;

window.updateWidgetColors = function () {
	clockColor = localStorage.getItem("browos-widget-clock-color") || "#ffffff";
	weatherColor = localStorage.getItem("browos-widget-weather-color") || "#ffffff";
	tzColor = localStorage.getItem("browos-widget-tz-color") || "#ffffff";
	if (typeof timezone !== "undefined") timezone = localStorage.getItem("browos-widget-timezone") || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	if (clockWidget) clockWidget.style.color = clockColor;
	if (weatherWidget) weatherWidget.style.color = weatherColor;
	if (tzWidget) tzWidget.style.color = tzColor;
};

function updateClockWidget() {
	const now = new Date();
	clockWidget.querySelector(".widget-time").textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: localStorage.getItem("browos-widget-time-format") === "12" });
	clockWidget.querySelector(".widget-date").textContent = now.toLocaleDateString();
}
window.updateWidgetTimeFormats = function () {
	updateClockWidget();
	updateTzWidget();
};
setInterval(updateClockWidget, 1000);
updateClockWidget();

// Weather widget
const weatherWidget = makeWidget("weather");
weatherWidget.classList.add("weather-widget");
weatherWidget.innerHTML += '<div class="weather-card"><div class="weather-card-top"><span class="weather-icon">🌤️</span><span class="weather-place">Loading…</span></div><div class="weather-temp">--°</div><div class="weather-summary">Fetching current conditions</div><div class="weather-meta"></div></div>';
widgetContainer.appendChild(weatherWidget);

let weatherCity = localStorage.getItem("browos-weather-city") || "";
let weatherColor = localStorage.getItem("browos-widget-weather-color") || "#ffffff";
weatherWidget.style.color = weatherColor;

weatherWidget.addEventListener("dblclick", () => {
	const settings = document.getElementById("settingsWindow");
	if (settings) {
		settings.classList.add("show");
		if (typeof bringToFront === "function") bringToFront(settings);
	}
});

window.reloadWidgetWeather = function () {
	weatherCity = localStorage.getItem("browos-weather-city") || "";
	loadWeather();
};

function placeRegion(countryCode) {
	const code = (countryCode || "").toUpperCase();
	if (["AU", "NZ", "FJ", "PG", "SB", "VU", "WS", "TO", "TV", "NR", "KI", "FM", "MH", "PW"].includes(code)) return "Pacific Ocean";
	if (["JP", "CN", "IN", "ID", "SG", "TH", "KR", "VN", "MY", "PH"].includes(code)) return "Asia";
	if (["GB", "FR", "DE", "IT", "ES", "NL", "CH", "SE", "NO", "FI", "IE"].includes(code)) return "Europe";
	if (["US", "CA", "MX"].includes(code)) return "North America";
	if (["BR", "AR", "CL", "PE", "CO"].includes(code)) return "South America";
	if (["ZA", "EG", "NG", "KE", "MA"].includes(code)) return "Africa";
	return "";
}

function placeLabel(place) {
	if (!place) return "";
	return [place.name, place.admin1, place.country, placeRegion(place.country_code)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).reverse().join(" · ");
}

async function loadWeather() {
	const output = weatherWidget.querySelector(".weather-card");
	if (!output) return;
	output.querySelector(".weather-place").textContent = "Loading…";
	output.querySelector(".weather-summary").textContent = "Fetching current conditions";
	try {
		let lat, lon, place = null;
		try { place = JSON.parse(localStorage.getItem("browos-weather-location") || "null"); } catch {}
		if (place && Number.isFinite(place.latitude) && Number.isFinite(place.longitude)) {
			lat = place.latitude;
			lon = place.longitude;
		} else if (weatherCity) {
			const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(weatherCity)}&count=100&language=en&format=json`, { signal: AbortSignal.timeout(10000) });
			if (!g.ok) throw new Error("City lookup failed");
			const gj = await g.json();
			if (gj.results && gj.results[0]) {
				const result = gj.results.find(item => item.name.toLowerCase() === weatherCity.toLowerCase() && item.feature_code?.startsWith("PPL")) ||
					gj.results.find(item => item.name.toLowerCase() === weatherCity.toLowerCase()) ||
					gj.results.find(item => item.feature_code?.startsWith("PPL")) || gj.results[0];
				place = result;
				lat = result.latitude;
				lon = result.longitude;
			} else throw new Error("City not found");
		}
		if (lat == null || lon == null) {
			const locRes = await fetch("https://ipapi.co/json/", { signal: AbortSignal.timeout(10000) });
			if (!locRes.ok) throw new Error("Location lookup failed");
			const loc = await locRes.json();
			lat = loc.latitude;
			lon = loc.longitude;
			place = { name: loc.city, admin1: loc.region, country: loc.country_name, country_code: loc.country_code };
		}
		if (lat == null || lon == null) throw new Error("No location");
		const params = new URLSearchParams({ latitude: lat, longitude: lon, current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m", timezone: "auto", temperature_unit: "celsius" });
		const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(10000) });
		if (!wRes.ok) throw new Error("Weather lookup failed");
		const w = await wRes.json();
		const current = w.current;
		const temp = current?.temperature_2m;
		if (typeof temp !== "number") throw new Error("Weather unavailable");
		const codes = { 0: ["Clear sky", "☀️"], 1: ["Mainly clear", "🌤️"], 2: ["Partly cloudy", "⛅"], 3: ["Overcast", "☁️"], 45: ["Fog", "🌫️"], 48: ["Depositing rime fog", "🌫️"], 51: ["Light drizzle", "🌦️"], 53: ["Drizzle", "🌦️"], 55: ["Heavy drizzle", "🌧️"], 61: ["Light rain", "🌦️"], 63: ["Rain", "🌧️"], 65: ["Heavy rain", "🌧️"], 71: ["Light snow", "🌨️"], 73: ["Snow", "❄️"], 75: ["Heavy snow", "❄️"], 80: ["Rain showers", "🌦️"], 81: ["Rain showers", "🌧️"], 82: ["Heavy showers", "🌧️"], 95: ["Thunderstorm", "⛈️"], 96: ["Thunderstorm with hail", "⛈️"], 99: ["Thunderstorm with hail", "⛈️"] };
		const [description, icon] = codes[current.weather_code] || ["Current conditions", "🌡️"];
		output.querySelector(".weather-place").textContent = placeLabel(place) || "Weather";
		output.querySelector(".weather-icon").textContent = icon;
		output.querySelector(".weather-temp").textContent = `${Math.round(temp)}°C`;
		output.querySelector(".weather-summary").textContent = description;
		output.querySelector(".weather-meta").textContent = `Feels ${Math.round(current.apparent_temperature)}° · Humidity ${current.relative_humidity_2m}% · Wind ${Math.round(current.wind_speed_10m)} km/h`;
	} catch (e) {
		output.querySelector(".weather-place").textContent = weatherCity || "Weather";
		output.querySelector(".weather-temp").textContent = "--°";
		output.querySelector(".weather-summary").textContent = e.message === "City not found" ? "City not found" : e.name === "TimeoutError" ? "Request timed out" : "Weather unavailable";
		output.querySelector(".weather-meta").textContent = "Update the location in Settings and try again";
	}
}
loadWeather();

// Two-timezone clock widget
const tzWidget = makeWidget("tz");
tzWidget.classList.add("tz-widget");
tzWidget.innerHTML += '<div class="timezone-card"><div class="timezone-card-label">WORLD CLOCK</div><div class="timezone-local"><span>Local</span><strong class="widget-tz1"></strong></div><div class="timezone-selected"><span class="timezone-name"></span><strong class="widget-tz2"></strong></div></div>';
widgetContainer.appendChild(tzWidget);

let tzColor = localStorage.getItem("browos-widget-tz-color") || "#ffffff";
let timezone = localStorage.getItem("browos-widget-timezone") || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
tzWidget.style.color = tzColor;

tzWidget.addEventListener("dblclick", () => {
	const settings = document.getElementById("settingsWindow");
	if (settings) {
		settings.classList.add("show");
		if (typeof bringToFront === "function") bringToFront(settings);
	}
});

function updateTzWidget() {
	let place = null;
	try { place = JSON.parse(localStorage.getItem("browos-widget-timezone-location") || "null"); } catch {}
	timezone = place?.timezone || localStorage.getItem("browos-widget-timezone") || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	const now = new Date();
	const hour12 = localStorage.getItem("browos-widget-time-format") === "12";
	tzWidget.querySelector(".widget-tz1").textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12 });
	tzWidget.querySelector(".timezone-name").textContent = placeLabel(place) || timezone.replaceAll("_", " ");
	tzWidget.querySelector(".widget-tz2").textContent = now.toLocaleTimeString([], { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12 });
}
window.updateWidgetTimezone = updateTzWidget;
setInterval(updateTzWidget, 1000);
updateTzWidget();

applyWidgetVisibilityState();
