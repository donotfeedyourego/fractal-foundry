"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { BASE_PATH } from "@/lib/deploy";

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
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    listeners.add(f);
    const nav = navigator as Navigator & { standalone?: boolean };
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    return () => void listeners.delete(f);
  }, []);
  if (installed) return null;

  async function copy() {
    const url = window.location.origin + BASE_PATH + "/";
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link:", url);
    }
    setCopied(true);
  }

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
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(145deg,var(--accent-from),var(--accent-to))] text-[var(--accent-ink)]">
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
            <>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>
                  Make sure this page is open in <b>Safari</b>. If you tapped the link in WhatsApp, email or Facebook, tap <b>Open in Safari</b> (the compass icon or the
                  <b> •••</b> menu), or copy the link below and paste it into Safari.
                </li>
                <li>
                  Tap the <b>•••</b> button next to the address bar, then tap <b>Share</b>. (On older iPhones, tap the <b>Share</b> button — the square with an arrow — at the
                  bottom of the screen.)
                </li>
                <li>
                  Scroll down and tap <b>Add to Home Screen</b>. If you don&apos;t see it, tap <b>View More</b> or <b>Edit Actions</b> at the bottom of the list.
                </li>
                <li>
                  Leave <b>Open as Web App</b> switched on (if shown) and tap <b>Add</b>.
                </li>
              </ol>
              <p className="mt-2 text-xs text-slate-500">
                On iPhone the installed app keeps its own storage, separate from Safari. Open it from the Home Screen and create your login there. If you already captured work
                in Safari, download a backup from Data &amp; backup first, then restore it in the installed app.
              </p>
              <button type="button" onClick={copy} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-ink">
                {copied ? "Link copied — paste it into Safari" : "Copy link to open in Safari"}
              </button>
            </>
          ) : (
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open this page in <b>Chrome</b> (or Samsung Internet). If you tapped the link inside WhatsApp or email, use <b>⋮ → Open in Chrome</b> first.</li>
              <li>Tap the menu <b>⋮</b> at the top right.</li>
              <li>Tap <b>Install app</b> or <b>Add to Home screen</b>, then <b>Install</b>.</li>
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
