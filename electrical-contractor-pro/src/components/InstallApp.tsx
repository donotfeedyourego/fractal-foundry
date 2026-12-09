"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as PromptEvent;
    listeners.forEach((f) => f());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((f) => f());
  });
}

/** "Install app" button: uses the browser's install prompt where there is one (Android / desktop Chrome, Edge),
 *  and shows the Add to Home Screen steps on iPhone/iPad. Hidden once the app is running installed. */
export function InstallApp({ className = "" }: { className?: string }) {
  const [, tick] = useState(0);
  const [installed, setInstalled] = useState(true);
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    listeners.add(f);
    const nav = navigator as Navigator & { standalone?: boolean };
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    return () => void listeners.delete(f);
  }, []);
  if (installed) return null;

  async function install() {
    if (deferred) {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "accepted") setInstalled(true);
      deferred = null;
      tick((n) => n + 1);
    } else setHelp((h) => !h);
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={install}
        className="press flex w-full items-center gap-3 rounded-2xl border border-electric-400/40 bg-electric-100 px-4 py-3 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(145deg,#ec9a55,#d26b2c)] text-white">
          <Icon name="download" className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">Install the app on this phone</span>
          <span className="block text-xs text-slate-500">Opens from your home screen, full-screen, and works without signal</span>
        </span>
      </button>
      {help && (
        <div className="mt-2 rounded-2xl border border-slate-200 bg-glass px-4 py-3 text-sm text-slate-700">
          {ios ? (
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open this page in <b>Safari</b> (other iPhone browsers can&apos;t install apps).</li>
              <li>Tap the <b>Share</b> button (square with an arrow up).</li>
              <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
            </ol>
          ) : (
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open this page in <b>Chrome</b> (or Samsung Internet).</li>
              <li>Tap the menu <b>⋮</b> at the top right.</li>
              <li>Tap <b>Install app</b> or <b>Add to Home screen</b>, then <b>Install</b>.</li>
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
