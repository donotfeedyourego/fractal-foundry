// End-to-end test of the Phase 1 workflow in a real (headless) Chromium on a
// phone-sized screen, against the production build in ./out.
//   npm run build && NODE_PATH=$(npm root -g) npm run e2e
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ExcelJS = require("exceljs");
const JSZip = require("jszip");

const PORT = 4173;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS || "test-results/screens";
mkdirSync(SHOTS, { recursive: true });
mkdirSync("test-results/downloads", { recursive: true });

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
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
// While the test deliberately cuts the network, Next.js link prefetches fail by design; ignore only those.
let offline = false;
page.on("console", (m) => {
  if (m.type() !== "error" || m.text().includes("favicon")) return;
  if (offline && m.text().includes("Failed to load resource")) return;
  errors.push(`console: ${m.text()}`);
});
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
const sees = async (...strs) => {
  for (const x of strs) await page.getByText(x).first().waitFor({ timeout: 8000 });
};
const toastGone = () => page.waitForTimeout(150);
const field = (label) => page.getByLabel(label, { exact: true });
const tinyPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==",
  "base64",
);
async function moneyIs(testid, expected) {
  const loc = page.getByTestId(testid).first();
  await loc.waitFor();
  for (let i = 0; i < 50; i++) {
    const v = (await loc.innerText()).replace(/\s/g, " ").trim();
    if (v.includes(expected)) return;
    await page.waitForTimeout(100);
  }
  assert.equal((await loc.innerText()).replace(/\s/g, " ").trim(), expected);
}
async function moneyText(testid) {
  return (await page.getByTestId(testid).first().innerText()).replace(/\s/g, " ").trim();
}

try {
  await check("first visit redirects to device setup", async () => {
    await page.goto(BASE + "/");
    await page.waitForURL("**/login/");
    await page.getByRole("heading", { name: "Set up this device" }).waitFor();
  });

  await check("weak password is rejected", async () => {
    await field("Your name").fill("Thabo Mokoena");
    await field("Email").fill("owner@example.com");
    await field("Password").fill("short");
    await field("Confirm password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("alert").filter({ hasText: "at least 10" }).waitFor();
  });

  let recovery;
  await check("create owner account and show recovery code", async () => {
    await field("Password").fill("Sparky2026!x");
    await field("Confirm password").fill("Sparky2026!x");
    await page.getByRole("button", { name: "Create account" }).click();
    recovery = (await page.getByTestId("recovery-code").innerText()).trim();
    assert.match(recovery, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    await page.getByRole("button", { name: /I have saved it/ }).click();
    await page.waitForURL("**/setup/");
  });

  await check("business setup validates VAT number and saves", async () => {
    await shot("01-setup");
    // Business card details come pre-filled from src/lib/business-profile.ts
    assert.equal(await field("Business name *").inputValue(), "Prosperous Initiative Minds cc");
    assert.equal(await field("Company registration number").inputValue(), "2009/048826/23");
    assert.equal(await field("Contact person").inputValue(), "Nhlakaniphoyezwe Sabata Zulu");
    assert.equal(await field("Alternative phone").inputValue(), "081 593 0070");
    assert.match(await field("Supplier / vendor numbers").inputValue(), /1100 173760/);
    await page.getByText("Company logo is built in").waitFor();
    await field("Business address").fill("12 Voltage Road\nPinetown\n3610");
    await page.getByLabel("Registered for VAT").check({ force: true });
    await field("VAT registration number *").fill("123");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByText("10 digits and starts with 4").first().waitFor();
    await field("VAT registration number *").fill("4123456789");
    await field("Bank").fill("FNB");
    await field("Account number").fill("62000000000");
    await field("Branch code").fill("250655");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(BASE + "/");
    await page.getByText("Get started").waitFor();
    await shot("02-dashboard-empty");
  });

  let schoolUrl;
  await check("create a school customer with institution fields", async () => {
    await page.goto(BASE + "/customers/new/");
    await field("Customer or company name *").fill("Greenfield Primary School");
    await field("Category").selectOption("school");
    await field("Contact person").fill("Mrs N. Dlamini");
    await field("Phone").fill("082 000 1111");
    await field("Email").fill("office@greenfield.example");
    await field("Physical / site address").fill("1 School Lane, Pinetown");
    await field("Principal / administrator").fill("Mr T. Khumalo");
    await field("Default purchase order number").fill("PO-7781");
    await field("Site access requirements").fill("Sign in at security");
    await page.getByRole("button", { name: "Save customer" }).click();
    await page.waitForURL("**/customers/view/**");
    schoolUrl = page.url();
    await sees("CUS-0001");
    await sees("Mr T. Khumalo");
    await shot("03-customer");
  });

  await check("bus company with a registered bus", async () => {
    await page.goto(BASE + "/customers/new/");
    await field("Customer or company name *").fill("Metro Coaches");
    await field("Category").selectOption("bus");
    await field("Fleet manager").fill("Sipho Ndlovu");
    await page.getByRole("button", { name: "Save customer" }).click();
    await page.waitForURL("**/customers/view/**");
    await page.getByRole("button", { name: /^Buses/ }).click();
    await page.getByRole("link", { name: "Add bus / vehicle" }).click();
    await field("Registration number *").fill("nd 123-456");
    await field("Fleet number").fill("B12");
    await field("Make").fill("Volvo");
    await field("VIN").fill("yv3r9g1234");
    await page.getByRole("button", { name: "Save vehicle" }).click();
    await page.waitForURL("**/vehicles/view/**");
    await sees("ND 123-456");
  });

  let jobUrl;
  await check("create a job scheduled today with materials", async () => {
    await page.goto(schoolUrl);
    await page.getByRole("link", { name: "Job", exact: true }).click();
    await page.waitForURL("**/jobs/new/**");
    await field("Job title *").fill("DB board tripping – Block C");
    await field("Type of work").selectOption("Fault finding");
    await field("Status").selectOption("Scheduled");
    const today = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    await field("Scheduled").fill(today);
    await field("Time").fill("14:00");
    await field("Hours worked").fill("3");
    await page.getByRole("button", { name: "Add material" }).click();
    await page.getByLabel("Material description").fill("20A circuit breaker");
    await page.getByLabel("Material quantity").fill("2");
    await page.getByLabel("Material unit cost").fill("100");
    await page.getByLabel("Material used").check();
    assert.equal(await page.getByLabel("Material unit price").inputValue(), "120.00"); // 20% default markup
    await page.getByRole("button", { name: "Create job" }).click();
    await page.waitForURL("**/jobs/view/**");
    jobUrl = page.url();
    await sees("JOB-0001");
    await sees("PO-7781");
  });

  await check("job photos (before) and customer signature", async () => {
    await page.getByTestId("upload-photo_before").setInputFiles({ name: "before.png", mimeType: "image/png", buffer: tinyPng });
    await page.getByRole("button", { name: "Open before.png" }).waitFor();
    await page.getByTestId("upload-photo_after").setInputFiles({ name: "after.png", mimeType: "image/png", buffer: tinyPng });
    await page.getByRole("button", { name: "Open after.png" }).waitFor();
    await page.getByRole("button", { name: "Capture signature" }).click();
    await field("Signed by (full name)").fill("N. Dlamini");
    await page.waitForTimeout(600); // let the sheet's open animation finish before measuring the pad
    await page.getByTestId("signature-canvas").scrollIntoViewIfNeeded();
    const c = await page.getByTestId("signature-canvas").boundingBox();
    await page.mouse.move(c.x + 30, c.y + 100);
    await page.mouse.down();
    for (let i = 1; i < 12; i++) await page.mouse.move(c.x + 30 + i * 20, c.y + 100 + Math.sin(i) * 30);
    await page.mouse.up();
    await page.getByRole("button", { name: "Save signature" }).click();
    await page.getByText("Signed by N. Dlamini").waitFor();
  });

  await check("job card PDF downloads", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Job card PDF" }).click()]);
    const p = `test-results/downloads/${dl.suggestedFilename()}`;
    await dl.saveAs(p);
    const buf = readFileSync(p);
    assert.equal(buf.subarray(0, 4).toString(), "%PDF");
    assert.ok(buf.length > 3000);
  });

  await check("start job, add offline-safe note, complete -> invoice prompt", async () => {
    await page.getByRole("button", { name: "Start job" }).click();
    await page.locator("text=In Progress").first().waitFor();
    await page.getByLabel("Add a note").fill("Found loose neutral in DB");
    await page.getByRole("button", { name: "Add note" }).click();
    await page.getByText("Found loose neutral in DB").first().waitFor();
    await page.getByRole("button", { name: "Mark completed" }).click();
    await page.getByRole("dialog", { name: /Job completed/ }).waitFor();
    await shot("04-job-completed");
  });

  let invoiceUrl;
  await check("invoice generated from job without re-entry; tax invoice totals", async () => {
    await page.getByRole("link", { name: "Create invoice now" }).click();
    await page.waitForURL("**/invoices/edit/**");
    await page.getByTestId("line-item").nth(1).waitFor();
    assert.equal(await page.getByTestId("line-item").count(), 2); // labour + material
    // 3h x R450 + 2 x R120 = 1350 + 240 = 1590; VAT 238.50; total 1828.50
    await moneyIs("subtotal", "R 1 590.00");
    await moneyIs("vat", "R 238.50");
    await moneyIs("total", "R 1 828.50");
    await page.getByRole("button", { name: "Save invoice" }).click();
    await page.waitForURL("**/invoices/view/**");
    invoiceUrl = page.url();
    await sees("INV-0001");
    await sees("Tax invoice");
    await shot("05-invoice");
  });

  await check("job automatically moved to Invoiced", async () => {
    await page.goto(jobUrl);
    await page.locator("text=Invoiced").first().waitFor();
  });

  await check("partial payment updates balance and status", async () => {
    await page.goto(invoiceUrl);
    await page.getByRole("button", { name: "Record payment" }).click();
    await field("Amount received").fill("500");
    assert.equal(await field("Type").inputValue(), "Deposit");
    await page.getByRole("button", { name: "Save payment" }).click();
    await page.getByTestId("payment-row").waitFor();
    await moneyIs("invoice-balance", "R 1 328.50");
    await page.getByText("Partially Paid").first().waitFor();
  });

  await check("invoice PDF downloads", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
    const p = `test-results/downloads/${dl.suggestedFilename()}`;
    await dl.saveAs(p);
    assert.equal(readFileSync(p).subarray(0, 4).toString(), "%PDF");
  });

  await check("final payment marks invoice Paid and job Paid", async () => {
    await page.getByRole("button", { name: "Record payment" }).click();
    assert.equal(await field("Amount received").inputValue(), "1328.50");
    assert.equal(await field("Type").inputValue(), "Final payment");
    await page.getByRole("button", { name: "Save payment" }).click();
    await page.getByText("Paid", { exact: true }).first().waitFor();
    await moneyIs("invoice-balance", "R 0.00");
    await page.goto(jobUrl);
    await page.getByText("Paid", { exact: true }).first().waitFor();
  });

  let quoteUrl;
  await check("quotation with saved service, discount and VAT", async () => {
    await page.goto(BASE + "/quotes/edit/");
    await page.getByTestId("customer-picker").click();
    await page.getByRole("button", { name: "Add new customer" }).click();
    await page.locator("#qc-name").fill("J. van der Merwe");
    await page.locator("#qc-phone").fill("083 444 5555");
    await page.getByRole("button", { name: "Add customer" }).click();
    await field("Job description / scope of work").fill("Install two double plug points in kitchen");
    await page.getByRole("button", { name: "Material" }).click();
    const li = page.getByTestId("line-item").last();
    await li.getByLabel("Description").fill("Double plug point supplied and installed");
    await li.getByLabel("Quantity").fill("2");
    await li.getByLabel("Unit price").fill("650");
    await li.getByRole("button", { name: "Save as frequently used service" }).click();
    await page.getByRole("button", { name: "Labour" }).click();
    await page.getByTestId("line-item").last().getByLabel("Quantity").fill("2");
    await field("Discount type").selectOption("percent");
    await page.locator("#discount").fill("10");
    // 1300 + 900 = 2200; -10% = 1980; VAT 297; total 2277
    await moneyIs("total", "R 2 277.00");
    await page.getByRole("button", { name: "Save quotation" }).click();
    await page.waitForURL("**/quotes/view/**");
    quoteUrl = page.url();
    await sees("QUO-0001");
    await shot("06-quote");
  });

  await check("quote PDF downloads", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
    await dl.saveAs(`test-results/downloads/${dl.suggestedFilename()}`);
  });

  await check("quote opens in Word, and the quote list exports to Excel", async () => {
    const [w] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Word", exact: true }).click()]);
    assert.match(w.suggestedFilename(), /^Quotation_QUO-0001\.docx$/);
    const zip = await JSZip.loadAsync(readFileSync(await w.path()));
    const xml = await zip.file("word/document.xml").async("string");
    assert.ok(xml.includes("QUOTATION") && xml.includes("QUO-0001") && xml.includes("Prosperous Initiative Minds cc"), "Word quote is missing its content");
    assert.ok(Object.keys(zip.files).some((f) => f.startsWith("word/media/")), "Word quote has no company logo");
    await page.goto(BASE + "/quotes/");
    const [x] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as Excel" }).click()]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(await x.path()));
    const ws = wb.getWorksheet("Quotations");
    assert.ok(ws, "no Quotations sheet");
    const cells = [];
    ws.eachRow((r) => r.eachCell((c) => cells.push(String(c.value))));
    assert.ok(cells.includes("QUO-0001"), "QUO-0001 missing from Excel");
    await page.goto(quoteUrl);
    await sees("QUO-0001");
  });

  let quoteJobUrl;
  await check("accepting a quote with signature creates a job automatically", async () => {
    await page.getByRole("button", { name: "Accepted" }).click();
    await page.getByRole("button", { name: "Customer signs" }).click();
    await field("Signed by (full name)").fill("J. van der Merwe");
    await page.waitForTimeout(600); // let the sheet's open animation finish before measuring the pad
    const c = await page.getByTestId("signature-canvas").boundingBox();
    await page.mouse.move(c.x + 40, c.y + 80);
    await page.mouse.down();
    await page.mouse.move(c.x + 200, c.y + 120);
    await page.mouse.up();
    await page.getByRole("button", { name: "Save signature" }).click();
    await page.getByRole("link", { name: /Open job JOB-0002/ }).click();
    await page.waitForURL("**/jobs/view/**");
    quoteJobUrl = page.url();
    await sees("Approved");
    await sees("Double plug point supplied and installed");
  });

  await check("expense with receipt linked to job updates profitability", async () => {
    await page.getByRole("link", { name: "Record expense" }).click();
    await page.waitForURL("**/expenses/edit/**");
    await page.getByTestId("upload-receipt").setInputFiles({ name: "slip.png", mimeType: "image/png", buffer: tinyPng });
    await page.getByRole("button", { name: "Open slip.png" }).waitFor();
    await field("Amount paid *").fill("230");
    await field("What was it for? *").fill("Plug points and cable");
    await field("Supplier").fill("ACDC Dynamics");
    await page.getByLabel("Amount includes VAT (valid tax invoice received)").check({ force: true });
    await page.getByRole("button", { name: "Save expense" }).click();
    await page.waitForURL("**/jobs/view/**");
    // value from quote 1980; expense net of VAT = 230 - 30 = 200; profit 1780
    await moneyIs("job-value", "R 1 980.00");
    await moneyIs("job-profit", "R 1 780.00");
  });

  await check("invoice from accepted quote uses quote lines", async () => {
    await page.goto(quoteJobUrl);
    await page.getByRole("link", { name: "Create invoice" }).click();
    await page.waitForURL("**/invoices/edit/**");
    await page.getByTestId("total").waitFor();
    await moneyIs("total", "R 2 277.00");
    await page.getByRole("button", { name: "Save invoice" }).click();
    await page.waitForURL("**/invoices/view/**");
    await sees("INV-0002");
  });

  await check("dashboard figures come from saved records", async () => {
    await page.goto(BASE + "/");
    await page.getByTestId("stat-revenue").waitFor();
    // revenue excl VAT this month: 1590 + 1980 = 3570
    await moneyIs("stat-revenue", "R 3 570.00");
    await moneyIs("stat-expenses", "R 200.00");
    await moneyIs("stat-profit", "R 3 370.00");
    await moneyIs("stat-outstanding", "R 2 277.00");
    await shot("07-dashboard");
  });

  await check("global search finds customers, jobs, invoices and buses", async () => {
    await page.goto(BASE + "/search/");
    await page.getByPlaceholder(/Customer, job no/).fill("greenfield");
    await page.getByText("Greenfield Primary School").first().waitFor();
    await page.getByPlaceholder(/Customer, job no/).fill("ND 123");
    await page.getByText("ND 123-456 · Fleet B12").waitFor();
    await page.getByPlaceholder(/Customer, job no/).fill("INV-0002");
    await page.getByText(/INV-0002/).first().waitFor();
  });

  await check("customer statement totals", async () => {
    await page.goto(schoolUrl);
    await moneyIs("customer-balance", "R 0.00");
  });

  await check("reports + Excel export with formulas", async () => {
    await page.goto(BASE + "/reports/");
    await moneyIs("pl-income", "R 3 570.00");
    await moneyIs("pl-profit", "R 3 370.00");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel workbook" }).click()]);
    const p = `test-results/downloads/${dl.suggestedFilename()}`;
    await dl.saveAs(p);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(p);
    const names = wb.worksheets.map((w) => w.name);
    assert.deepEqual(names, ["Monthly summary", "Invoices", "Payments", "Expenses", "Jobs", "Debtors"]);
    const inv = wb.getWorksheet("Invoices");
    assert.equal(inv.getRow(4).getCell(1).value, "Invoice no.");
    assert.ok(inv.getRow(5).getCell(10).value.formula, "balance column is a formula");
    const last = inv.lastRow;
    assert.equal(last.getCell(1).value, "TOTAL");
    assert.match(last.getCell(6).value.formula, /^SUM\(F5:F6\)$/);
    const [csv] = await Promise.all([page.waitForEvent("download"), (async () => {
      await page.getByText("CSV files").click();
      await page.getByRole("button", { name: "Expenses" }).click();
    })()]);
    const cp = `test-results/downloads/${csv.suggestedFilename()}`;
    await csv.saveAs(cp);
    const csvText = readFileSync(cp, "utf8");
    assert.ok(csvText.includes("Plug points and cable"));
    assert.ok(csvText.includes("230.00"));
    await shot("08-reports");
  });

  await check("backup download and restore (no duplicates)", async () => {
    await page.goto(BASE + "/data/");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download full backup" }).click()]);
    const p = `test-results/downloads/backup.json`;
    await dl.saveAs(p);
    const json = JSON.parse(readFileSync(p, "utf8"));
    assert.equal(json.data.customers.length, 3);
    assert.ok(json.data.attachments.some((a) => a.blob && a.blob.startsWith("data:image/png")));
    await page.getByTestId("restore-input").setInputFiles(p);
    await page.getByText(/Restored 0 records/).waitFor();
    await page.goto(BASE + "/customers/");
    await page.locator('a[href^="/customers/view/"]').nth(2).waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('a[href^="/customers/view/"]').count(), 3);
  });

  await check("no way to add sample data", async () => {
    await page.goto(BASE + "/data/");
    await page.getByRole("heading", { name: /Data/ }).first().waitFor();
    assert.equal(await page.getByRole("button", { name: /sample/i }).count(), 0);
  });

  await check("works offline after first load (service worker)", async () => {
    await page.goto(BASE + "/");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    offline = true;
    await context.setOffline(true);
    await page.goto(jobUrl);
    await page.getByText("DB board tripping").first().waitFor();
    await page.getByLabel("Add a note").fill("Offline note");
    await page.getByRole("button", { name: "Add note" }).click();
    await page.getByText("Offline note").first().waitFor();
    await page.goto(BASE + "/jobs/new/");
    await page.getByRole("heading", { name: "New job" }).waitFor();
    await context.setOffline(false);
    await page.waitForTimeout(500);
    offline = false;
  });

  await check("sign out, wrong password rejected, sign back in", async () => {
    await page.goto(BASE + "/more/");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login/");
    await field("Email").fill("owner@example.com");
    await field("Password").fill("wrong-password-1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("alert").filter({ hasText: "incorrect" }).waitFor();
    await field("Password").fill("Sparky2026!x");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(BASE + "/");
  });

  await check("password reset with recovery code", async () => {
    await page.goto(BASE + "/more/");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await field("Recovery code").fill(recovery.toLowerCase());
    await field("New password").fill("NewSparky2027");
    await field("Confirm password").fill("NewSparky2027");
    await page.getByRole("button", { name: "Reset password" }).click();
    await page.getByTestId("recovery-code").waitFor();
    await page.getByRole("button", { name: /I have saved it/ }).click();
    await page.waitForURL(BASE + "/");
  });

  await check("protected pages redirect to login when signed out", async () => {
    await page.evaluate(() => localStorage.removeItem("ecp_session"));
    await page.goto(BASE + "/invoices/");
    await page.waitForURL("**/login/");
  });

  await check("no uncaught errors in the browser console", async () => {
    const real = errors.filter((e) => !e.includes("net::ERR_INTERNET_DISCONNECTED") && !e.includes("Failed to fetch"));
    assert.deepEqual(real, []);
  });

  // Screens for review (signed in again)
  await page.goto(BASE + "/login/");
  await field("Email").fill("owner@example.com");
  await field("Password").fill("NewSparky2027");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(BASE + "/");
  for (const [n, u] of [["09-jobs", "/jobs/?status=all"], ["10-finance", "/finance/"], ["11-more", "/more/"], ["12-job", jobUrl.replace(BASE, "")]]) {
    await page.goto(BASE + u);
    await page.waitForTimeout(400);
    await shot(n);
  }
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(BASE + "/");
  await page.waitForTimeout(400);
  await shot("13-desktop-dashboard");

  console.log(`\nALL ${step} E2E CHECKS PASSED`);
  writeFileSync("test-results/e2e-summary.txt", `passed ${step} checks\n`);
} finally {
  await browser.close();
  server.kill();
}
