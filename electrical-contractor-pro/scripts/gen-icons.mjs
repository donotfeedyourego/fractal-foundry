// Renders the app icons from an SVG using the pre-installed Playwright Chromium.
import { createRequire } from "node:module";
// Playwright is pre-installed globally in CI/dev containers; run with NODE_PATH=$(npm root -g)
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a211c"/><stop offset="0.6" stop-color="#1a1411"/><stop offset="1" stop-color="#4a2e1c"/></linearGradient>
  <radialGradient id="orb" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#ffb27a"/><stop offset="0.55" stop-color="#e8692a"/><stop offset="1" stop-color="#b9461a"/></radialGradient>
  <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#e8692a" stop-opacity="0.45"/><stop offset="1" stop-color="#e8692a" stop-opacity="0"/></radialGradient>
</defs>
<rect width="512" height="512" rx="${pad ? 0 : 112}" fill="url(#bg)"/>
<circle cx="256" cy="256" r="${pad ? 210 : 250}" fill="url(#glow)"/>
<circle cx="256" cy="256" r="${pad ? 150 : 185}" fill="url(#orb)"/>
<circle cx="256" cy="256" r="${pad ? 150 : 185}" fill="none" stroke="#fff" stroke-opacity="0.25" stroke-width="3"/>
<path transform="translate(256 256) scale(${pad ? 7.5 : 9.2}) translate(-12 -12)" d="M13 2 4 14h7l-1 8 9-12h-7z" fill="#fff"/>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, maskable] of [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
  ["apple-touch-icon.png", 180, true],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg(maskable).replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: true });
}
await browser.close();
console.log("icons written");
