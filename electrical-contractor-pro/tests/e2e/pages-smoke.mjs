import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const B = "http://localhost:4321/fractal-foundry";
const SHOTS = process.argv[2];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
let offline = false;
page.on("pageerror", (e) => errors.push("pageerror " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !(offline && m.text().includes("Failed to load"))) errors.push("console " + m.text()); });
const ok = (msg) => console.log("ok  " + msg);

// Game untouched
await page.goto(B + "/");
if (!(await page.title()).includes("Fractal Foundry")) throw new Error("game missing");
ok("game still at site root");

// Demo
await page.goto(B + "/contractor-demo/");
await page.getByTestId("demo-banner").waitFor({ timeout: 20000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: SHOTS + "/demo-home.png" });
ok("demo opens without a password, url " + page.url());
await page.getByRole("link", { name: "Jobs" }).last().click();
await page.locator("main a").filter({ hasText: "[SAMPLE]" }).first().waitFor();
ok("demo jobs list shows sample records, url " + page.url());
await page.goto(B + "/contractor-demo/invoices/");
await page.locator('main a[href*="invoices/view"]').first().click();
await page.waitForURL(/invoices\/view/);
const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
await dl.saveAs(SHOTS + "/demo-invoice.pdf");
ok("demo invoice PDF downloads");
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForFunction(() => !!navigator.serviceWorker.controller);
offline = true; await ctx.setOffline(true);
await page.goto(B + "/contractor-demo/customers/");
await page.locator("main a").filter({ hasText: "[SAMPLE]" }).first().waitFor();
await ctx.setOffline(false); await page.waitForTimeout(500); offline = false;
ok("demo works offline");

// Real app: separate data, asks for an account
await page.goto(B + "/contractor/");
await page.waitForURL(/contractor\/login\//, { timeout: 20000 });
await page.getByRole("button", { name: "Create account" }).waitFor();
await page.screenshot({ path: SHOTS + "/real-login.png" });
ok("real app asks to create an owner account, url " + page.url());
await page.getByLabel("Your name", { exact: true }).fill("Owner");
await page.getByLabel("Email", { exact: true }).fill("owner@example.com");
await page.getByLabel("Password", { exact: true }).fill("Sparky2026!x");
await page.getByLabel("Confirm password", { exact: true }).fill("Sparky2026!x");
await page.getByRole("button", { name: "Create account" }).click();
await page.getByRole("button", { name: /I have saved it/ }).click();
await page.waitForURL(/contractor\/setup\//);
if ((await page.getByLabel("Business name *", { exact: true }).inputValue()) !== "Prosperous Initiative Minds cc") throw new Error("prefill");
ok("real app setup is pre-filled, url " + page.url());
await page.getByRole("button", { name: "Save and continue" }).click();
await page.waitForURL(B + "/contractor/");
await page.getByText("Get started").waitFor();
if (await page.locator("main a").filter({ hasText: "[SAMPLE]" }).count()) throw new Error("demo data leaked into real app");
ok("real app has no demo data");

// Demo still intact and game storage untouched
await page.goto(B + "/contractor-demo/jobs/");
await page.locator("main a").filter({ hasText: "[SAMPLE]" }).first().waitFor();
ok("demo data still separate");
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no browser errors");
await browser.close();
