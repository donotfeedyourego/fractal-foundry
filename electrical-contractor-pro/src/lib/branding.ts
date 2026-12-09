import { db } from "./db";
import { loadSettings } from "./settings";
import { attachmentDataUrl } from "./hooks";
import type { Branding } from "./pdf";

export async function getBranding(): Promise<Branding> {
  const settings = await loadSettings();
  const logo = settings.logo_id ? await db.attachments.get(settings.logo_id) : undefined;
  return { settings, logo: logo && !logo.deleted_at ? await attachmentDataUrl(logo) : null };
}
