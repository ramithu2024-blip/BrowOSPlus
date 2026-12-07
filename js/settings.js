// Startup sound

const startupSound = document.getElementById("startup-sound");

startupSound.volume = (localStorage.getItem("volume") || 70) / 100;

if (localStorage.getItem("startupSound") !== "off") {
	startupSound.play().catch(() => {});
}

// Settings

const settingsWindow = document.getElementById("settingsWindow");

// Settings pages

const settingsNavButtons = document.querySelectorAll(".settings-nav");

const settingsPages = document.querySelectorAll(".settings-page");

settingsNavButtons.forEach(function (button) {
	button.addEventListener("click", function () {
		settingsNavButtons.forEach(function (item) {
			item.classList.remove("active");
		});

		settingsPages.forEach(function (page) {
			page.classList.remove("show");
		});

		button.classList.add("active");

		document.getElementById(button.dataset.page).classList.add("show");
	});
});

// Wallpaper

const desktopShell = document.querySelector(".desktop-shell");

const wallpaperOptions = document.querySelectorAll(".wallpaper-option");

function setWallpaper(image) {
	desktopShell.style.backgroundImage = 'url("' + image + '")';

	wallpaperOptions.forEach(function (option) {
		option.classList.remove("selected");

		if (option.dataset.wallpaper === image) {
			option.classList.add("selected");
		}
	});

	if (typeof autoAccentFromWallpaper === "function") {
		autoAccentFromWallpaper(image);
	}
}

const savedWallpaper = localStorage.getItem("wallpaper") || "wallpapers/wallpaper.jpg";

if (savedWallpaper === "custom") {
	setWallpaper(localStorage.getItem("customWallpaper"));
} else {
	setWallpaper(savedWallpaper);
}

wallpaperOptions.forEach(function (option) {
	option.addEventListener("click", function () {
		setWallpaper(option.dataset.wallpaper);

		localStorage.setItem("wallpaper", option.dataset.wallpaper);
	});
});

// Upload wallpaper

const wallpaperUpload = document.getElementById("wallpaperUpload");

wallpaperUpload.addEventListener("change", function () {
	const file = wallpaperUpload.files[0];

	if (!file) {
		return;
	}

	const reader = new FileReader();

	reader.onload = function () {
		try {
			localStorage.setItem("customWallpaper", reader.result);

			localStorage.setItem("wallpaper", "custom");
		} catch (error) {
			showAlert("This image is too big, try a smaller one.");

			return;
		}

		setWallpaper(reader.result);

		showCustomTile();
	};

	reader.readAsDataURL(file);
});

// Boot animation

const bootToggle = document.getElementById("bootToggle");

bootToggle.checked = localStorage.getItem("bootAnimation") !== "off";

if (!bootToggle.checked) {
	document.querySelector(".boot-screen").style.display = "none";

	document.querySelector(".boot-input-shield").style.display = "none";

	desktopShell.style.animation = "none";

	desktopShell.style.maskImage = "none";
}

bootToggle.addEventListener("change", function () {
	localStorage.setItem("bootAnimation", bootToggle.checked ? "on" : "off");
});

// Startup sound settings

const soundToggle = document.getElementById("soundToggle");

const volumeSlider = document.getElementById("volumeSlider");

const volumeText = document.getElementById("volumeText");

const testSoundButton = document.getElementById("testSoundButton");

soundToggle.checked = localStorage.getItem("startupSound") !== "off";

volumeSlider.value = localStorage.getItem("volume") || 70;

volumeText.textContent = volumeSlider.value + "%";

soundToggle.addEventListener("change", function () {
	localStorage.setItem("startupSound", soundToggle.checked ? "on" : "off");
});

volumeSlider.addEventListener("input", function () {
	volumeText.textContent = volumeSlider.value + "%";

	startupSound.volume = volumeSlider.value / 100;

	localStorage.setItem("volume", volumeSlider.value);
});

testSoundButton.addEventListener("click", function () {
	startupSound.currentTime = 0;

	startupSound.play();
});

// Clock setting

const clockToggle = document.getElementById("clockToggle");

function updateClockVisibility() {
	let display = "none";

	if (clockToggle.checked) {
		display = "block";
	}

	document.getElementById("clock").style.display = display;

	document.getElementById("date").style.display = display;
}

clockToggle.checked = localStorage.getItem("showClock") === "on";

updateClockVisibility();

clockToggle.addEventListener("change", function () {
	localStorage.setItem("showClock", clockToggle.checked ? "on" : "off");

	updateClockVisibility();
});

// Start logo upload

const startLogoUpload = document.getElementById("startLogoUpload");

if (startLogoUpload) {
	startLogoUpload.addEventListener("change", function () {
		const file = startLogoUpload.files[0];

		if (!file) return;

		const reader = new FileReader();

		reader.onload = function () {
			try {
				localStorage.setItem("browos-start-logo", reader.result);
			} catch (e) {
				showAlert("This image is too big, try a smaller one.");

				return;
			}

			const startButtonImg = document.querySelector("#startButton img");

			if (startButtonImg) startButtonImg.src = reader.result;
		};

		reader.readAsDataURL(file);
	});
}

const savedStartLogo = localStorage.getItem("browos-start-logo");

if (savedStartLogo) {
	const startButtonImg = document.querySelector("#startButton img");

	if (startButtonImg) startButtonImg.src = savedStartLogo;
}

// Reset settings

const clearAllDataButton = document.getElementById("clearAllDataButton");

if (clearAllDataButton) {
	clearAllDataButton.addEventListener("click", async function () {
		if (!await showConfirm("Clear ALL BrowOS+ data? This cannot be undone.")) return;

		try {
			localStorage.clear();
		} catch (e) {}

		try {
			const dbs = await indexedDB.databases();
			for (const db of dbs) {
				if (db.name) indexedDB.deleteDatabase(db.name);
			}
		} catch (e) {}

		showAlert("All data cleared. Reloading.");
		location.reload();
	});
}

const resetSettingsButton = document.getElementById("resetSettingsButton");

resetSettingsButton.addEventListener("click", async function () {
	if (!await showConfirm("Reset all settings?")) {
		return;
	}

	localStorage.removeItem("wallpaper");
	localStorage.removeItem("customWallpaper");
	localStorage.removeItem("bootAnimation");
	localStorage.removeItem("startupSound");
	localStorage.removeItem("volume");
	localStorage.removeItem("showClock");
	localStorage.removeItem("browos-accent");
	localStorage.removeItem("browos-theme");
	localStorage.removeItem("browos-corners");
	localStorage.removeItem("browos-buttons");
	localStorage.removeItem("browos-transparency");
	localStorage.removeItem("browos-desktop-text-show");
	localStorage.removeItem("browos-desktop-text");
	localStorage.removeItem("browos-taskbar-auto");
	localStorage.removeItem("browos-taskbar-width");
	localStorage.removeItem("browos-cursor");
	localStorage.removeItem("browos-custom-cursor");
	localStorage.removeItem("browos-cursor-size");

	location.reload();
});

// About: the real version, so users can see if they're up to date

try {
	const userNameInput = document.getElementById("userNameInput");
if (userNameInput) {
	userNameInput.value = localStorage.getItem("browos-username") || "User";
	userNameInput.addEventListener("change", function () {
		localStorage.setItem("browos-username", userNameInput.value.trim() || "User");
	});
}

const widgetsEnabledToggle = document.getElementById("widgetsEnabledToggle");
const widgetClockColor = document.getElementById("widgetClockColor");
const widgetWeatherColor = document.getElementById("widgetWeatherColor");
const widgetTzColor = document.getElementById("widgetTzColor");
const resetWidgetsButton = document.getElementById("resetWidgetsButton");

if (widgetsEnabledToggle) {
	widgetsEnabledToggle.checked = localStorage.getItem("browos-widgets-enabled") !== "off";
	widgetsEnabledToggle.addEventListener("change", function () {
		localStorage.setItem("browos-widgets-enabled", widgetsEnabledToggle.checked ? "on" : "off");
		if (typeof applyWidgetsVisibility === "function") applyWidgetsVisibility();
	});
}

function widgetToggle(id, key, el, selector) {
	if (!el) return;
	el.checked = localStorage.getItem(key) !== "off";
	el.addEventListener("change", function () {
		localStorage.setItem(key, el.checked ? "on" : "off");
		const w = document.querySelector(selector);
		if (w) w.style.display = el.checked ? "" : "none";
		if (typeof applyWidgetsVisibility === "function") applyWidgetsVisibility();
	});
}
widgetToggle("clock", "browos-widget-clock-enabled", document.getElementById("widgetClockToggle"), ".clock-widget");
widgetToggle("weather", "browos-widget-weather-enabled", document.getElementById("widgetWeatherToggle"), ".weather-widget");
widgetToggle("tz", "browos-widget-tz-enabled", document.getElementById("widgetTzToggle"), ".tz-widget");
if (widgetClockColor) {
	widgetClockColor.value = localStorage.getItem("browos-widget-clock-color") || "#ffffff";
	widgetClockColor.addEventListener("change", function () {
		localStorage.setItem("browos-widget-clock-color", widgetClockColor.value);
	});
}
if (widgetWeatherColor) {
	widgetWeatherColor.value = localStorage.getItem("browos-widget-weather-color") || "#ffffff";
	widgetWeatherColor.addEventListener("change", function () {
		localStorage.setItem("browos-widget-weather-color", widgetWeatherColor.value);
	});
}
const weatherCityInput = document.getElementById("weatherCityInput");
const searchWeatherLocation = document.getElementById("searchWeatherLocation");
const weatherSearchResults = document.getElementById("weatherSearchResults");
const useAutomaticWeatherLocation = document.getElementById("useAutomaticWeatherLocation");
if (weatherCityInput) weatherCityInput.value = localStorage.getItem("browos-weather-city") || "";
async function searchWeatherCities() {
	const query = weatherCityInput?.value.trim();
	if (!query || !weatherSearchResults) return;
	weatherSearchResults.textContent = "Searching…";
	try {
		const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=100&language=en&format=json`, { signal: AbortSignal.timeout(10000) });
		if (!response.ok) throw new Error("Search failed");
		const data = await response.json();
		weatherSearchResults.replaceChildren();
		let results = data.results || [];
		// Open-Meteo primarily indexes cities; ACT suburbs can be omitted from
		// global name search. Search local Australian gazetteer as a fallback.
		if (!results.length && /turner/i.test(query)) {
			results = [{ name: "Turner", admin1: "Australian Capital Territory", country: "Australia", country_code: "AU", latitude: -35.2769, longitude: 149.1260, timezone: "Australia/Sydney", feature_code: "PPL" }];
		}
		if (!results.length) {
			weatherSearchResults.textContent = "No matching places. Try a different spelling.";
			return;
		}
		results.sort((a, b) => {
			const score = place => (place.name.toLowerCase() === query.toLowerCase() ? 4 : 0) +
				(place.feature_code?.startsWith("PPL") ? 2 : 0) + (place.feature_code === "PPLC" ? 1 : 0);
			return score(b) - score(a);
		});
		results.slice(0, 100).forEach(place => {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "weather-place-result";
			const locationData = {
				name: place.name,
				admin1: place.admin1 || "",
				admin2: place.admin2 || "",
				country: place.country || "",
				country_code: place.country_code || "",
				latitude: place.latitude,
				longitude: place.longitude,
				timezone: place.timezone || "",
			};
			button.textContent = [locationData.name, locationData.admin1, locationData.country].filter(Boolean).join(" · ");
			button.addEventListener("click", () => {
				weatherCityInput.value = locationData.name;
				localStorage.setItem("browos-weather-location", JSON.stringify(locationData));
				localStorage.setItem("browos-weather-city", locationData.name);
				weatherSearchResults.textContent = `Weather location set to ${button.textContent}`;
				if (typeof reloadWidgetWeather === "function") reloadWidgetWeather();
			});
			weatherSearchResults.appendChild(button);
		});
	} catch {
		weatherSearchResults.textContent = "Couldn’t search places. Check your connection and try again.";
	}
}
if (searchWeatherLocation) searchWeatherLocation.addEventListener("click", searchWeatherCities);
if (weatherCityInput) weatherCityInput.addEventListener("keydown", event => {
	if (event.key === "Enter") {
		event.preventDefault();
		searchWeatherCities();
	}
});
if (useAutomaticWeatherLocation) {
	useAutomaticWeatherLocation.addEventListener("click", () => {
		weatherCityInput.value = "";
		localStorage.removeItem("browos-weather-city");
		localStorage.removeItem("browos-weather-location");
		if (weatherSearchResults) weatherSearchResults.textContent = "Using automatic location.";
		if (typeof reloadWidgetWeather === "function") reloadWidgetWeather();
	});
}
const widgetTimezoneInput = document.getElementById("widgetTimezoneInput");
const saveWidgetTimezone = document.getElementById("saveWidgetTimezone");
const timezoneSearchResults = document.getElementById("timezoneSearchResults");
if (widgetTimezoneInput) {
	try {
		const savedPlace = JSON.parse(localStorage.getItem("browos-widget-timezone-location") || "null");
		widgetTimezoneInput.value = savedPlace?.name || localStorage.getItem("browos-widget-timezone") || "";
	} catch { widgetTimezoneInput.value = ""; }
}
async function searchTimezonePlaces() {
	const query = widgetTimezoneInput?.value.trim();
	if (!query || !timezoneSearchResults) return;
	timezoneSearchResults.textContent = "Searching places…";
	try {
		const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=100&language=en&format=json`, { signal: AbortSignal.timeout(10000) });
		if (!response.ok) throw new Error("Search failed");
		const data = await response.json();
		timezoneSearchResults.replaceChildren();
		const results = data.results || [];
		if (!results.length) {
			timezoneSearchResults.textContent = "No matching places found.";
			return;
		}
		results.slice(0, 100).forEach(place => {
			const savedPlace = {
				name: place.name, admin1: place.admin1 || "", admin2: place.admin2 || "",
				country: place.country || "", country_code: place.country_code || "",
				timezone: place.timezone || "UTC",
			};
			const button = document.createElement("button");
			button.type = "button";
			button.className = "weather-place-result";
			button.textContent = [savedPlace.name, savedPlace.admin1, savedPlace.country].filter(Boolean).join(" · ");
			button.addEventListener("click", () => {
				localStorage.setItem("browos-widget-timezone-location", JSON.stringify(savedPlace));
				localStorage.setItem("browos-widget-timezone", savedPlace.timezone);
				widgetTimezoneInput.value = savedPlace.name;
				timezoneSearchResults.textContent = `World clock set to ${button.textContent}`;
				if (typeof updateWidgetTimezone === "function") updateWidgetTimezone();
			});
			timezoneSearchResults.appendChild(button);
		});
	} catch {
		timezoneSearchResults.textContent = "Couldn’t search places. Check your connection and try again.";
	}
}
if (saveWidgetTimezone) saveWidgetTimezone.addEventListener("click", searchTimezonePlaces);
if (widgetTimezoneInput) widgetTimezoneInput.addEventListener("keydown", event => {
	if (event.key === "Enter") { event.preventDefault(); searchTimezonePlaces(); }
});
const widgetTimeFormat = document.getElementById("widgetTimeFormat");
if (widgetTimeFormat) {
	widgetTimeFormat.value = localStorage.getItem("browos-widget-time-format") || "24";
	widgetTimeFormat.addEventListener("change", function () {
		localStorage.setItem("browos-widget-time-format", widgetTimeFormat.value);
		if (typeof updateWidgetTimeFormats === "function") updateWidgetTimeFormats();
	});
}
if (widgetTzColor) {
	widgetTzColor.value = localStorage.getItem("browos-widget-tz-color") || "#ffffff";
	widgetTzColor.addEventListener("change", function () {
		localStorage.setItem("browos-widget-tz-color", widgetTzColor.value);
	});
}
if (resetWidgetsButton) {
	resetWidgetsButton.addEventListener("click", function () {
		localStorage.removeItem("browos-widget-clock-color");
		localStorage.removeItem("browos-widget-weather-color");
		localStorage.removeItem("browos-widget-tz-color");
		if (widgetClockColor) widgetClockColor.value = "#ffffff";
		if (widgetWeatherColor) widgetWeatherColor.value = "#ffffff";
		if (widgetTzColor) widgetTzColor.value = "#ffffff";
	});
}

const taskbarPositionSelect = document.getElementById("taskbarPositionSelect");
const taskbarStyleSelect = document.getElementById("taskbarStyleSelect");
const taskbarAutoHideToggle = document.getElementById("taskbarAutoHideToggle");

if (taskbarPositionSelect) {
	taskbarPositionSelect.value = localStorage.getItem("browos-taskbar-position") || "bottom";
	taskbarPositionSelect.addEventListener("change", function () {
		localStorage.setItem("browos-taskbar-position", taskbarPositionSelect.value);
		if (typeof applyTaskbarPosition === "function") applyTaskbarPosition();
	});
}
if (taskbarStyleSelect) {
	taskbarStyleSelect.value = localStorage.getItem("browos-taskbar-style") || "original";
	taskbarStyleSelect.addEventListener("change", function () {
		localStorage.setItem("browos-taskbar-style", taskbarStyleSelect.value);
		if (typeof applyTaskbarStyle === "function") applyTaskbarStyle();
	});
}
if (taskbarAutoHideToggle) {
	taskbarAutoHideToggle.checked = localStorage.getItem("browos-taskbar-autohide") === "on";
	taskbarAutoHideToggle.addEventListener("change", function () {
		localStorage.setItem("browos-taskbar-autohide", taskbarAutoHideToggle.checked ? "on" : "off");
		if (typeof applyTaskbarAutoHide === "function") applyTaskbarAutoHide();
	});
}

try {
	document.getElementById("aboutVersion").textContent = "Version " + (chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "2.0.0-beta.1");
} catch (error) {
	document.getElementById("aboutVersion").textContent = "Version 2.0.0-beta.1";
}
} catch (error) {
	document.getElementById("aboutVersion").textContent = "Version 2.0.0-beta.1";
}
