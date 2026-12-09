const fs = require("node:fs");
const path = require("node:path");

const [sourcePath, outputPath] = process.argv.slice(2);
if (!sourcePath || !outputPath) {
	console.error("Usage: node scripts/build-super-slim.js <index.html> <output.html>");
	process.exit(1);
}

const baseTag = '<base href="https://ramithu2024-blip.github.io/BrowOSPlus/">';
let html = fs.readFileSync(sourcePath, "utf8");
html = html.replace(/<base\b[^>]*>/i, "");
if (!/<head\b[^>]*>/i.test(html)) throw new Error("Input HTML has no <head> element.");
html = html.replace(/<head\b[^>]*>/i, match => match + baseTag);

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, html);
