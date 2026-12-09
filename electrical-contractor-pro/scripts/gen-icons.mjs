// Renders the app icons from an SVG using the pre-installed Playwright Chromium.
import { createRequire } from "node:module";
// Playwright is pre-installed globally in CI/dev containers; run with NODE_PATH=$(npm root -g)
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="${pad ? 0 : 112}" fill="#0f1b33"/>
<circle cx="256" cy="256" r="${pad ? 150 : 190}" fill="#1f7cf0"/>
<path transform="translate(256 256) scale(${pad ? 7.5 : 9.5}) translate(-12 -12)" d="M13 2 4 14h7l-1 8 9-12h-7z" fill="#fff"/>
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
