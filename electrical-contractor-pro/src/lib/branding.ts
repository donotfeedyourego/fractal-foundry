import { db } from "./db";
import { loadSettings } from "./settings";
import { attachmentDataUrl } from "./hooks";
import { blobToDataURL } from "./files";
import { DEFAULT_LOGO_URL } from "./business-profile";
import type { Branding } from "./pdf";

let defaultLogo: Promise<string | null> | null = null;

/** The logo bundled with the app (precached by the service worker, so it works offline). */
export function loadDefaultLogo(): Promise<string | null> {
  if (!defaultLogo) {
    defaultLogo = fetch(DEFAULT_LOGO_URL)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b ? blobToDataURL(b) : null))
      .catch(() => null);
    defaultLogo.then((v) => {
      if (!v) defaultLogo = null; // try again next time
    });
  }
  return defaultLogo;
}

export async function getBranding(): Promise<Branding> {
  const settings = await loadSettings();
  const logo = settings.logo_id ? await db.attachments.get(settings.logo_id) : undefined;
  if (logo && !logo.deleted_at) return { settings, logo: await attachmentDataUrl(logo) };
  return { settings, logo: settings.use_default_logo !== false ? await loadDefaultLogo() : null };
}
