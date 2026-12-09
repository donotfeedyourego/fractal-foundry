// End-to-end test of the generic full app (the product any electrician signs up to), on a phone-sized screen.
//   npm run build && NODE_PATH=$(npm root -g) node tests/e2e/pro.mjs
// (tests/e2e/run.mjs covers the same app built for Prosperous Initiative Minds: NEXT_PUBLIC_CLIENT=pim)
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ExcelJS = require("exceljs");
const JSZip = require("jszip");

const PORT = 4175;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS || "test-results/pro";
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
  await check("sign-up and a blank setup (no other company's details)", async () => {
    await page.goto(BASE + "/");
    await page.waitForURL("**/login/");
    await sees("Electrical Contractor Pro", "by Opulon Options International");
    assert.equal(await page.getByText(/Prosperous|PIM/).count(), 0);
    await field("Your name").fill("Lindiwe Khumalo");
    await field("Email").fill("owner@example.com");
    await field("Password").fill("Sparky2026!x");
    await field("Confirm password").fill("Sparky2026!x");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("button", { name: /I have saved it/ }).click();
    await page.waitForURL("**/setup/");
    const bn = page.locator("#bn");
    assert.equal(await bn.inputValue(), "", "setup must start blank");
    await sees("No logo");
    await bn.fill("Khumalo Electrical");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(BASE + "/");
    await sees("What would you like to do?", "Get started");
    assert.equal(await page.locator("html[data-brand]").count(), 0);
    await noOverflow();
    await shot("01-home");
  });

  await check("menu: everyday items first, the rest under More tools", async () => {
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    for (const t of ["Home", "Jobs", "Schedule", "Clients", "Quotations", "Invoices", "Payments", "Expenses"]) await menu.getByRole("link", { name: t, exact: true }).first().waitFor();
    const more = menu.getByRole("button", { name: /More tools/ });
    assert.equal(await more.getAttribute("aria-expanded"), "false", "More tools should start folded");
    await more.click();
    assert.equal(await more.getAttribute("aria-expanded"), "true");
    await menu.getByRole("link", { name: "Teams & Staff" }).waitFor();
    await page.getByRole("button", { name: "Close menu" }).click();
  });

  await check("quotation downloads as Word with the right content", async () => {
    await page.goto(BASE + "/quotes/edit/");
    await page.getByTestId("customer-picker").click();
    await page.getByRole("button", { name: "Add new customer" }).click();
    await page.locator("#qc-name").fill("Sizwe Dlamini");
    await page.locator("#qc-phone").fill("083 555 0101");
    await page.getByRole("button", { name: "Add customer" }).click();
    await field("Job description / scope of work").fill("Install outdoor lights");
    await page.getByRole("button", { name: "Material" }).click();
    const li = page.getByTestId("line-item").last();
    await li.getByLabel("Description").fill("LED flood light");
    await li.getByLabel("Quantity").fill("4");
    await li.getByLabel("Unit price").fill("350");
    await page.getByRole("button", { name: "Save quotation" }).click();
    await page.waitForURL("**/quotes/view/**");
    const [w] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Word", exact: true }).click()]);
    const xml = await (await JSZip.loadAsync(readFileSync(await w.path()))).file("word/document.xml").async("string");
    assert.ok(xml.includes("QUO-0001") && xml.includes("Khumalo Electrical") && xml.includes("LED flood light"));
    assert.ok(!xml.includes("Prosperous"), "another company's name is on the document");
    await noOverflow();
  });

  await check("all records download as one Excel workbook", async () => {
    await page.goto(BASE + "/data/");
    const [x] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download all records (Excel)" }).click()]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(await x.path()));
    assert.deepEqual(wb.worksheets.map((s) => s.name), ["Clients", "Quotations", "Invoices", "Payments", "Expenses", "Jobs"]);
    const cells = [];
    wb.getWorksheet("Clients").eachRow((r) => r.eachCell((c) => cells.push(String(c.value))));
    assert.ok(cells.includes("Sizwe Dlamini"));
  });

  await check("no uncaught errors in the browser console", async () => {
    assert.deepEqual(errors, []);
  });
  console.log(`\nALL ${step} PRO CHECKS PASSED`);
} finally {
  await browser.close();
  server.kill();
}
