import { db } from "./db";
import { loadSettings } from "./settings";
import { attachmentDataUrl } from "./hooks";
import { BRANDED, BRAND_LOGO_PAPER, asset } from "./deploy";
import type { Branding } from "./pdf";
import { BUSINESS_PROFILE } from "./business-profile";

let builtIn: Promise<string | null> | null = null;
/** The company logo that ships with the full app, made for white paper. Cached by the offline service worker. */
function builtInLogo(): Promise<string | null> {
  if (!BRANDED) return Promise.resolve(null);
  builtIn ??= fetch(asset(BRAND_LOGO_PAPER))
    .then((r) => (r.ok ? r.blob() : null))
    .then(
      (b) =>
        b &&
        new Promise<string>((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result));
          fr.onerror = rej;
          fr.readAsDataURL(b);
        }),
    )
    .catch(() => {
      builtIn = null;
      return null;
    });
  return builtIn;
}

/** The document colour the full app used before the company logo was built in. */
const OLD_DEFAULT_COLOUR = "#2a4a68";

export async function getBranding(): Promise<Branding> {
  let settings = await loadSettings();
  // Owners who never changed the old default get the black that matches the logo.
  if (BRANDED && settings.brand_color === OLD_DEFAULT_COLOUR) settings = { ...settings, brand_color: BUSINESS_PROFILE.brand_color || settings.brand_color };
  const logo = settings.logo_id ? await db.attachments.get(settings.logo_id) : undefined;
  const uploaded = logo && !logo.deleted_at ? await attachmentDataUrl(logo) : null;
  return { settings, logo: uploaded || (await builtInLogo()) };
}
