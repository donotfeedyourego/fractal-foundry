// End-to-end test of the Lite edition on a phone-sized screen, against a Lite build in ./out.
//   NEXT_PUBLIC_EDITION=lite npm run build && NODE_PATH=$(npm root -g) node tests/e2e/lite.mjs
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const PORT = 4174;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS || "test-results/lite";
mkdirSync(SHOTS, { recursive: true });

const server = spawn("npx", ["serve", "out", "-l", String(PORT), "--no-clipboard"], { stdio: "pipe" });
for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(BASE + "/")).ok) break;
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 500));
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && !m.text().includes("favicon") && errors.push(`console: ${m.text()}`));
page.on("dialog", (d) => d.accept());

let step = 0;
async function check(name, fn) {
  step++;
  process.stdout.write(`${String(step).padStart(2)}. ${name} … `);
  try {
    await fn();
    console.log("ok");
  } catch (e) {
    console.log("FAILED");
    await page.screenshot({ path: `${SHOTS}/FAILED-${step}.png`, fullPage: true });
    throw e;
  }
}
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const field = (label) => page.getByLabel(label, { exact: true });
const sees = async (...strs) => {
  for (const x of strs) await page.getByText(x).first().waitFor({ timeout: 8000 });
};
async function moneyIs(testid, expected) {
  const loc = page.getByTestId(testid).first();
  await loc.waitFor();
  for (let i = 0; i < 50; i++) {
    if ((await loc.innerText()).replace(/\s/g, " ").includes(expected)) return;
    await page.waitForTimeout(100);
  }
  assert.equal((await loc.innerText()).replace(/\s/g, " ").trim(), expected);
}
const noOverflow = async () => assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, "page scrolls sideways");

try {
  await check("Lite sign-up and setup", async () => {
    await page.goto(BASE + "/");
    await page.waitForURL("**/login/");
    await sees("Electrical Contractor Pro Lite");
    await field("Your name").fill("Sipho Ndlovu");
    await field("Email").fill("owner@example.com");
    await field("Password").fill("Sparky2026!x");
    await field("Confirm password").fill("Sparky2026!x");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("button", { name: /I have saved it/ }).click();
    await page.waitForURL("**/setup/");
    const bn = page.locator("#bn");
    assert.equal(await bn.inputValue(), "", "Lite setup must start blank");
    assert.equal(await page.getByText("Prosperous Initiative").count(), 0);
    await bn.fill("Ndlovu Electrical");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(BASE + "/");
  });

  await check("Lite home and bottom bar show only Lite sections", async () => {
    await sees("Quote it, invoice it, get paid.", "Get started in three steps");
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const t of ["Home", "Clients", "Quotes", "Invoices"]) await nav.getByRole("link", { name: t }).waitFor();
    assert.equal(await nav.getByRole("link", { name: "Jobs" }).count(), 0);
    assert.equal(await nav.getByRole("button", { name: "Menu" }).count(), 0);
    await noOverflow();
    await shot("01-home-empty");
  });

  await check("menu lists only Lite sections", async () => {
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    for (const t of ["Home", "Clients", "Quotations", "Invoices", "Price list", "Settings", "Help & Support"]) await menu.getByRole("link", { name: t }).first().waitFor();
    for (const t of ["Jobs & Work Orders", "Schedule", "Expenses", "Reports", "Projects"]) assert.equal(await menu.getByRole("link", { name: t }).count(), 0, t);
    await shot("02-menu");
    await page.getByRole("button", { name: "Close menu" }).click();
  });

  await check("quotation for a new client", async () => {
    await page.goto(BASE + "/quotes/edit/");
    await page.getByTestId("customer-picker").click();
    await page.getByRole("button", { name: "Add new customer" }).click();
    await page.locator("#qc-name").fill("Lerato Dube");
    await page.locator("#qc-phone").fill("082 111 2222");
    await page.getByRole("button", { name: "Add customer" }).click();
    await field("Job description / scope of work").fill("Replace DB board");
    await page.getByRole("button", { name: "Material" }).click();
    const li = page.getByTestId("line-item").last();
    await li.getByLabel("Description").fill("DB board supplied and installed");
    await li.getByLabel("Quantity").fill("1");
    await li.getByLabel("Unit price").fill("4000");
    await page.getByRole("button", { name: "Save quotation" }).click();
    await page.waitForURL("**/quotes/view/**");
    await sees("QUO-0001", "turn this quotation into an invoice");
    await noOverflow();
  });

  await check("accept quote, then invoice it (no job links)", async () => {
    await page.getByRole("button", { name: "Accepted" }).click();
    await page.getByRole("button", { name: "Accept without signature" }).click();
    await sees("Accepted · ready to invoice");
    assert.equal(await page.getByRole("link", { name: /Open job/ }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Convert to job" }).count(), 0);
    await page.getByRole("link", { name: "Create invoice" }).click();
    await page.waitForURL("**/invoices/edit/**");
    await moneyIs("total", "R 4 000.00");
    await page.getByRole("button", { name: "Save invoice" }).click();
    await page.waitForURL("**/invoices/view/**");
    await sees("INV-0001");
    assert.equal(await page.locator('a[href*="/jobs/"]').count(), 0);
    await shot("03-invoice");
  });

  await check("deposit payment updates balance and home", async () => {
    await page.getByRole("button", { name: "Record payment" }).click();
    await field("Amount received").fill("1500");
    await page.getByRole("button", { name: "Save payment" }).click();
    await page.getByTestId("payment-row").waitFor();
    await moneyIs("invoice-balance", "R 2 500.00");
    await page.goto(BASE + "/");
    await moneyIs("stat-outstanding", "R 2 500.00");
    await moneyIs("stat-received", "R 1 500.00");
    await moneyIs("stat-revenue", "R 4 000.00");
    await sees("Latest invoices", "INV-0001 · Lerato Dube");
    await noOverflow();
    await shot("04-home");
  });

  await check("client profile has no job, bus or message parts", async () => {
    await page.goto(BASE + "/customers/");
    await page.getByText("Lerato Dube").first().click();
    await page.waitForURL("**/customers/view/**");
    await page.getByRole("link", { name: "Quote" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Job" }).count(), 0);
    assert.equal(await page.getByRole("link", { name: "Message" }).count(), 0);
    assert.equal(await page.getByText("Recent service history").count(), 0);
    await noOverflow();
  });

  await check("full-app pages say they are not part of Lite", async () => {
    for (const p of ["/jobs/", "/expenses/", "/reports/", "/schedule/"]) {
      await page.goto(BASE + p);
      await sees("Not part of Lite");
    }
    await page.getByRole("link", { name: "About upgrading" }).click();
    await page.waitForURL("**/settings/**");
    await sees("Your plan: Lite", "opulonoptions@gmail.com");
  });

  await check("search finds Lite records only", async () => {
    await page.goto(BASE + "/search/?q=Lerato");
    await sees("INV-0001 · Lerato Dube");
    assert.equal(await page.getByText("Job", { exact: true }).count(), 0);
  });

  await check("no uncaught errors in the browser console", async () => {
    assert.deepEqual(errors, []);
  });
  console.log(`\nALL ${step} LITE CHECKS PASSED`);
} finally {
  await browser.close();
  server.kill();
}
