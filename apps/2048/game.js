(() => {
	const boardElement = document.getElementById("board");
	const scoreElement = document.getElementById("score");
	const messageElement = document.getElementById("message");
	let board, score, over;
	function addTile() {
		const empty = [];
		board.forEach((row, y) => row.forEach((value, x) => { if (!value) empty.push([x, y]); }));
		if (!empty.length) return;
		const [x, y] = empty[Math.floor(Math.random() * empty.length)];
		board[y][x] = Math.random() < 0.9 ? 2 : 4;
	}
	function render() {
		boardElement.replaceChildren();
		board.forEach(row => row.forEach(value => {
			const tile = document.createElement("div");
			tile.className = "tile";
			tile.dataset.value = value || "";
			tile.textContent = value || "";
			tile.setAttribute("role", "gridcell");
			boardElement.appendChild(tile);
		}));
		scoreElement.textContent = score;
	}
	function start() {
		board = Array.from({ length: 4 }, () => Array(4).fill(0));
		score = 0; over = false;
		messageElement.textContent = "Use arrow keys or swipe";
		addTile(); addTile(); render();
	}
	function move(direction) {
		if (over) return;
		const before = JSON.stringify(board);
		for (let line = 0; line < 4; line++) {
			const coords = Array.from({ length: 4 }, (_, i) => direction === "left" || direction === "right"
				? [direction === "left" ? i : 3 - i, line]
				: [line, direction === "up" ? i : 3 - i]);
			const values = coords.map(([x, y]) => board[y][x]).filter(Boolean);
			for (let i = 0; i < values.length - 1; i++) {
				if (values[i] === values[i + 1]) {
					values[i] *= 2; score += values[i]; values.splice(i + 1, 1);
				}
			}
			while (values.length < 4) values.push(0);
			coords.forEach(([x, y], i) => { board[y][x] = values[i]; });
		}
		if (JSON.stringify(board) === before) return;
		addTile(); render();
		if (board.some(row => row.includes(2048))) messageElement.textContent = "You reached 2048! Keep going!";
		if (!board.some(row => row.includes(0)) && !["left", "right", "up", "down"].some(dir => canMove(dir))) {
			over = true; messageElement.textContent = "Game over — start a new game.";
		}
	}
	function canMove(direction) {
		const copy = board.map(row => row.slice());
		const before = JSON.stringify(copy);
		for (let line = 0; line < 4; line++) {
			const coords = Array.from({ length: 4 }, (_, i) => direction === "left" || direction === "right"
				? [direction === "left" ? i : 3 - i, line]
				: [line, direction === "up" ? i : 3 - i]);
			const values = coords.map(([x, y]) => copy[y][x]).filter(Boolean);
			for (let i = 0; i < values.length - 1; i++) if (values[i] === values[i + 1]) { values[i] *= 2; values.splice(i + 1, 1); }
			while (values.length < 4) values.push(0);
			coords.forEach(([x, y], i) => { copy[y][x] = values[i]; });
		}
		return JSON.stringify(copy) !== before;
	}
	document.addEventListener("keydown", event => {
		const key = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" }[event.key];
		if (key) { event.preventDefault(); move(key); }
	});
	let touchStart = null;
	boardElement.addEventListener("touchstart", event => { const t = event.changedTouches[0]; touchStart = [t.clientX, t.clientY]; }, { passive: true });
	boardElement.addEventListener("touchend", event => {
		if (!touchStart) return;
		const t = event.changedTouches[0], dx = t.clientX - touchStart[0], dy = t.clientY - touchStart[1];
		if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) move(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down"));
		touchStart = null;
	}, { passive: true });
	document.getElementById("newGame").addEventListener("click", start);
	start();
})();
