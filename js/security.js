// Local UI lock. This is a convenience barrier, not OS-level security.
(() => {
	const lockScreen = document.getElementById("browosLockScreen");
	const unlockForm = document.getElementById("browosUnlockForm");
	const unlockInput = document.getElementById("browosUnlockCredential");
	const lockError = document.getElementById("browosLockError");
	const unlockButton = unlockForm.querySelector('button[type="submit"]');
	const enabledToggle = document.getElementById("lockEnabledToggle");
	const credentialInput = document.getElementById("lockCredential");
	const methodSelect = document.getElementById("lockMethod");
	const storageKey = "browos-lock-verifier";
	const encoder = new TextEncoder();

	function configureCredentialInput(input, method) {
		input.inputMode = method === "pin" ? "numeric" : "text";
		input.autocomplete = method === "pin" ? "off" : input === unlockInput ? "current-password" : "new-password";
		input.onbeforeinput = event => {
			if (method === "pin" && event.data && /\D/.test(event.data)) event.preventDefault();
		};
		input.oninput = () => {
			if (method === "pin") input.value = input.value.replace(/\D/g, "");
		};
	}

	async function derive(value, salt) {
		const material = await crypto.subtle.importKey("raw", encoder.encode(value), "PBKDF2", false, ["deriveBits"]);
		const bits = await crypto.subtle.deriveBits(
			{ name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
			material,
			256
		);
		return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
	}

	function showLock() {
		if (!localStorage.getItem("browos-lock-enabled")) return;
		lockScreen.hidden = false;
		document.body.classList.add("browos-locked");
		unlockInput.value = "";
		lockError.textContent = "";
		requestAnimationFrame(() => unlockInput.focus());
	}

	function hideLock() {
		lockScreen.classList.add("unlocking");
		setTimeout(() => {
			lockScreen.hidden = true;
			lockScreen.classList.remove("unlocking");
			document.body.classList.remove("browos-locked");
		}, 420);
	}

	enabledToggle.checked = localStorage.getItem("browos-lock-enabled") === "true";
	methodSelect.value = localStorage.getItem("browos-lock-method") || "password";
	configureCredentialInput(credentialInput, methodSelect.value);
	configureCredentialInput(unlockInput, localStorage.getItem("browos-lock-method") || "password");
	methodSelect.addEventListener("change", () => configureCredentialInput(credentialInput, methodSelect.value));
	enabledToggle.addEventListener("change", async () => {
		if (enabledToggle.checked && !localStorage.getItem(storageKey)) {
			enabledToggle.checked = false;
			await showAlert("Set and save a password or PIN before enabling password login.");
			return;
		}
		localStorage.setItem("browos-lock-enabled", String(enabledToggle.checked));
	});

	document.getElementById("saveLockCredential").addEventListener("click", async () => {
		const value = credentialInput.value;
		if (!value) {
			await showAlert("Enter a password or PIN before saving.");
			return;
		}
		if (!crypto.subtle || !crypto.getRandomValues) {
			await showAlert("Secure credential storage requires HTTPS or a trusted local page.");
			return;
		}
		const salt = crypto.getRandomValues(new Uint8Array(16));
		const verifier = await derive(value, salt);
		localStorage.setItem(storageKey, JSON.stringify({
			salt: Array.from(salt),
			verifier,
			iterations: 310000,
		}));
		localStorage.setItem("browos-lock-method", methodSelect.value);
		configureCredentialInput(unlockInput, methodSelect.value);
		credentialInput.value = "";
		await showAlert("Login saved. BrowOS+ stores only a salted verifier; forgotten credentials cannot be recovered.");
	});

	let checkingLogin = false;
	unlockForm.addEventListener("submit", async event => {
		event.preventDefault();
		if (checkingLogin) return;
		if (!localStorage.getItem(storageKey)) {
			lockError.textContent = "No saved login was found. Clear BrowOS+ data to reset the lock.";
			return;
		}
		const lockoutUntil = Number(localStorage.getItem("browos-lockout-until") || 0);
		if (Date.now() < lockoutUntil) {
			startLockoutCountdown();
			return;
		}
		checkingLogin = true;
		unlockButton.disabled = true;
		unlockButton.textContent = "Checking…";
		lockError.textContent = "Checking…";
		try {
			const saved = JSON.parse(localStorage.getItem(storageKey));
			const candidate = await derive(unlockInput.value, new Uint8Array(saved.salt));
			if (candidate === saved.verifier) {
				localStorage.removeItem("browos-lock-failures");
				localStorage.removeItem("browos-lockout-until");
				hideLock();
				return;
			}
		} catch (_) {}
		const failures = Number(localStorage.getItem("browos-lock-failures") || 0) + 1;
		localStorage.setItem("browos-lock-failures", String(failures));
		if (failures >= 4) {
			localStorage.setItem("browos-lockout-until", String(Date.now() + 60000));
			localStorage.setItem("browos-lock-failures", "0");
			startLockoutCountdown();
		} else {
			lockError.textContent = `Incorrect password or PIN. ${4 - failures} ${4 - failures === 1 ? "attempt" : "attempts"} remaining.`;
		}
		checkingLogin = false;
		unlockButton.disabled = Date.now() < Number(localStorage.getItem("browos-lockout-until") || 0);
		unlockButton.textContent = "Unlock";
		unlockInput.select();
	});

	let lockoutTimer;
	function startLockoutCountdown() {
		clearInterval(lockoutTimer);
		const update = () => {
			const remaining = Math.max(0, Number(localStorage.getItem("browos-lockout-until") || 0) - Date.now());
			if (!remaining) {
				clearInterval(lockoutTimer);
				lockError.textContent = "";
				unlockButton.disabled = false;
				unlockButton.textContent = "Unlock";
				unlockInput.focus();
				return;
			}
			unlockButton.disabled = true;
			const seconds = Math.ceil(remaining / 1000);
			lockError.textContent = `Too many attempts. Try again in 0:${String(seconds).padStart(2, "0")}.`;
		};
		update();
		lockoutTimer = setInterval(update, 250);
	}

	if (Number(localStorage.getItem("browos-lockout-until") || 0) > Date.now()) {
		startLockoutCountdown();
	}

	document.addEventListener("keydown", event => {
		if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "l") {
			event.preventDefault();
			if (localStorage.getItem("browos-lock-enabled") === "true") showLock();
		}
		if (!lockScreen.hidden && event.key === "Escape") event.preventDefault();
	});

	const deleteButton = document.getElementById("securityClearDataButton");
	deleteButton.addEventListener("click", () => document.getElementById("clearAllDataButton").click());
	if (localStorage.getItem("browos-lock-enabled") === "true") showLock();
})();
