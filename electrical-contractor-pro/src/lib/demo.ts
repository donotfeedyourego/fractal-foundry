// Demo edition: opens straight into the app with clearly labelled [SAMPLE] records.
// Its database is separate from the real app's (see deploy.ts), so nothing here
// can mix with real business records.
import { DEMO } from "./deploy";
import { currentSession, startDemoSession } from "./auth";
import { getMeta, setMeta } from "./db";
import { loadSettings, saveSettings } from "./settings";
import { addSampleData } from "./sample";
import { eraseLocalData } from "./repo";

let running: Promise<void> | null = null;

export function ensureDemo(): Promise<void> {
  if (!DEMO) return Promise.resolve();
  if (!running) {
    running = (async () => {
      if (!(await getMeta<boolean>("demo_seeded"))) {
        const s = await loadSettings();
        await saveSettings({ ...s, onboarded: true, auto_lock_minutes: 0 });
        await addSampleData();
        await setMeta("demo_seeded", true);
      }
      if (!(await currentSession())) startDemoSession();
    })().finally(() => {
      running = null;
    });
  }
  return running;
}

/** Wipes the demo data on this device and starts again with fresh sample records. */
export async function resetDemo() {
  await eraseLocalData();
  location.reload();
}
