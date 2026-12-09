// Build-time deployment settings.
// NEXT_PUBLIC_BASE_PATH: the sub-folder the app is served from, e.g. "/fractal-foundry/contractor" ("" at a domain root).
// NEXT_PUBLIC_DEMO=1: builds the demo edition. It opens without a password, fills itself with clearly
// labelled [SAMPLE] records, and keeps its data in a separate database from the real app.
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");
export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
// NEXT_PUBLIC_EDITION=lite: the Lite edition – clients, quotations, invoices, payments and a price list only.
// Everything else stays in the code but is hidden, so upgrading is a backup restored into the full app.
export const LITE = process.env.NEXT_PUBLIC_EDITION === "lite";
// NEXT_PUBLIC_CLIENT=pim: the full app as Prosperous Initiative Minds' own system, with their logo, colours and
// business details built in. Without it the full app is the generic product any electrician signs up to.
export const CLIENT = process.env.NEXT_PUBLIC_CLIENT || "";
export const BRANDED = !LITE && !DEMO && CLIENT === "pim";
export const APP_NAME = LITE ? "Electrical Contractor Pro Lite" : BRANDED ? "Prosperous Initiative Minds" : "Electrical Contractor Pro";
export const APP_SHORT_NAME = LITE ? "Contractor Lite" : BRANDED ? "PIM" : "Contractor Pro";
/** Prefix for this edition's browser storage, so two editions on one site never share data. */
export const STORAGE_PREFIX = DEMO ? "ecp_demo" : LITE ? "ecp_lite" : BRANDED ? "ecp" : "ecp_pro";
/** A path inside the app's public folder, adjusted for the sub-folder. */
export const asset = (p: string) => BASE_PATH + p;
/** Built-in logo files (full app only). */
export const BRAND_LOGO_DARK = "/brand/pim-logo-dark.png";
export const BRAND_LOGO_PAPER = "/brand/pim-logo-paper.png";
export const BRAND_MARK = "/brand/pim-mark.png";
