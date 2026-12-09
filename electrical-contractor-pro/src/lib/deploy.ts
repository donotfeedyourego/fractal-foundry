// Build-time deployment settings.
// NEXT_PUBLIC_BASE_PATH: the sub-folder the app is served from, e.g. "/fractal-foundry/contractor" ("" at a domain root).
// NEXT_PUBLIC_DEMO=1: builds the demo edition. It opens without a password, fills itself with clearly
// labelled [SAMPLE] records, and keeps its data in a separate database from the real app.
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");
export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
/** Prefix for this edition's browser storage, so two editions on one site never share data. */
export const STORAGE_PREFIX = DEMO ? "ecp_demo" : "ecp";
/** A path inside the app's public folder, adjusted for the sub-folder. */
export const asset = (p: string) => BASE_PATH + p;
