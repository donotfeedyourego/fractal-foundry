"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { cx, ToastProvider } from "./ui";
import { can, currentSession, signOut, touchSession, type AppSession } from "@/lib/auth";
import { cloudEnabled, supabase } from "@/lib/supabase";
import { startSync, subscribeSync, syncNow, type SyncStatus } from "@/lib/sync";
import { useSettings } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/format";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { BASE_PATH, DEMO } from "@/lib/deploy";
import { ensureDemo, resetDemo } from "@/lib/demo";

interface Ctx {
  session: AppSession | null;
  refresh: () => Promise<void>;
}
const SessionCtx = createContext<Ctx>({ session: null, refresh: async () => {} });
export const useSession = () => useContext(SessionCtx);

const PUBLIC = ["/login/", "/reset-password/"];

const NAV: { href: string; label: string; icon: IconName; need?: "finance" | "customers" }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/jobs/", label: "Jobs", icon: "jobs" },
  { href: "/customers/", label: "Customers", icon: "users", need: "customers" },
  { href: "/finance/", label: "Finance", icon: "wallet", need: "finance" },
  { href: "/more/", label: "More", icon: "more" },
];

function DemoBanner() {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="demo-banner">
      <p>
        <strong>Demo version.</strong> Records marked [SAMPLE] are made up to show how the app works. Anything you add stays on this device
        only and is not sent anywhere.
      </p>
      <button
        type="button"
        className="mt-2 font-semibold text-amber-900 underline"
        onClick={() => (confirm ? void resetDemo() : setConfirm(true))}
      >
        {confirm ? "Tap again to wipe the demo and start over" : "Start the demo over"}
      </button>
    </div>
  );
}

function isActive(path: string, href: string) {
  if (href === "/") return path === "/";
  const groups: Record<string, string[]> = {
    "/finance/": ["/finance/", "/invoices/", "/quotes/", "/expenses/", "/reports/", "/payments/"],
    "/customers/": ["/customers/", "/vehicles/"],
    "/more/": ["/more/", "/settings/", "/documents/", "/services/", "/data/"],
  };
  return (groups[href] || [href]).some((p) => path.startsWith(p));
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() || "/";
  const normalized = path.endsWith("/") ? path : path + "/";
  const router = useRouter();
  const [session, setSession] = useState<AppSession | null>(null);
  const [checked, setChecked] = useState(false);
  const settings = useSettings();
  // undefined while loading, null when the business has not been set up yet
  const stored = useLiveQuery(async () => (await db.settings.get("business")) ?? null, []);
  const isPublic = PUBLIC.includes(normalized);

  const refresh = useCallback(async () => {
    try {
      await ensureDemo();
      setSession(await currentSession());
    } catch {
      setSession(null);
    }
    setChecked(true);
  }, []);

  useEffect(() => {
    void refresh();
    if (cloudEnabled) {
      const { data } = supabase().auth.onAuthStateChange(() => void refresh());
      return () => data.subscription.unsubscribe();
    }
  }, [refresh, normalized]);

  // Auto-lock (device mode) and activity tracking
  useEffect(() => {
    const touch = () => touchSession();
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    const i = setInterval(async () => {
      if (isPublic) return;
      const s = await currentSession();
      if (!s) {
        setSession(null);
        router.replace("/login/?locked=1");
      }
    }, 30_000);
    return () => {
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      clearInterval(i);
    };
  }, [isPublic, router]);

  useEffect(() => {
    if (!checked) return;
    if (!session && !isPublic) router.replace("/login/");
    else if (session && !isPublic && stored !== undefined && !stored?.onboarded && normalized !== "/setup/" && session.role === "owner") {
      // Re-read from the database: the live query can lag just after setup is saved.
      void db.settings.get("business").then((cur) => {
        if (!cur?.onboarded) router.replace("/setup/");
      });
    }
  }, [checked, session, isPublic, router, stored, normalized]);

  useEffect(() => {
    if (session) startSync();
  }, [session]);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` }).catch(() => {});
    }
  }, []);

  if (isPublic) return <ToastProvider>{children}</ToastProvider>;
  if (!checked || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-900">
        <Icon name="bolt" className="h-10 w-10 animate-pulse text-electric-400" />
      </div>
    );
  }
  const nav = NAV.filter((n) => !n.need || can(session.role, n.need));

  return (
    <SessionCtx.Provider value={{ session, refresh }}>
      <ToastProvider>
        <div className="min-h-screen md:pl-60">
          {/* Desktop sidebar */}
          <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-navy-900 text-white md:flex">
            <Brand name={settings.business_name} />
            <nav className="flex-1 space-y-1 px-3 py-2">
              {nav.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cx(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition",
                    isActive(normalized, n.href) ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white",
                  )}
                >
                  <Icon name={n.icon} />
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="border-t border-white/10 p-3">
              <SyncIndicator dark />
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  router.replace("/login/");
                }}
                className="mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-300 hover:bg-white/5"
              >
                <Icon name="logout" className="h-4 w-4" /> Sign out
              </button>
            </div>
          </aside>

          {/* Mobile top bar */}
          <header className="sticky top-0 z-30 bg-navy-900 text-white md:hidden" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <div className="flex h-14 items-center gap-2 px-4">
              <Link href="/" className="flex min-w-0 flex-1 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-electric-500">
                  <Icon name="bolt" className="h-5 w-5 text-white" />
                </span>
                <span className="truncate font-semibold">{settings.business_name || "Electrical Contractor Pro"}</span>
              </Link>
              <SyncIndicator dark compact />
              <Link href="/search/" aria-label="Search" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10">
                <Icon name="search" />
              </Link>
            </div>
          </header>

          <main className="mx-auto max-w-5xl px-4 pb-32 pt-4 md:pb-12 md:pt-8">
            <div className="mb-4 hidden justify-end md:flex">
              <Link href="/search/" className="flex w-72 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-500 hover:border-slate-400">
                <Icon name="search" className="h-4 w-4" /> Search everything…
              </Link>
            </div>
            {DEMO && <DemoBanner />}
            {children}
          </main>

          {/* Mobile bottom navigation */}
          <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden" aria-label="Main">
            <div className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
              {nav.map((n) => {
                const active = isActive(normalized, n.href);
                return (
                  <Link key={n.href} href={n.href} className={cx("flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold", active ? "text-electric-600" : "text-slate-500")}>
                    <span className={cx("flex h-8 w-14 items-center justify-center rounded-full transition", active && "bg-electric-50")}>
                      <Icon name={n.icon} className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.8} />
                    </span>
                    {n.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      </ToastProvider>
    </SessionCtx.Provider>
  );
}

function Brand({ name }: { name: string }) {
  return (
    <Link href="/" className="flex items-center gap-3 px-5 py-5">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-electric-500 shadow-lg shadow-electric-500/30">
        <Icon name="bolt" className="h-6 w-6 text-white" />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-bold leading-tight">{name || "Electrical Contractor"}</span>
        <span className="block text-xs text-slate-400">Contractor Pro</span>
      </span>
    </Link>
  );
}

export function SyncIndicator({ dark, compact }: { dark?: boolean; compact?: boolean }) {
  const [s, setS] = useState<SyncStatus | null>(null);
  useEffect(() => subscribeSync(setS), []);
  if (!s) return null;
  let icon: IconName = "cloud";
  let label = "";
  let color = "";
  if (s.phase === "local-only") {
    icon = "lock";
    label = "Saved on this device";
    color = "text-emerald-400";
  } else if (s.phase === "syncing") {
    icon = "refresh";
    label = "Syncing…";
    color = "text-electric-400";
  } else if (s.phase === "offline") {
    icon = "cloudOff";
    label = s.pending ? `Offline · ${s.pending} pending` : "Offline · saved";
    color = "text-amber-400";
  } else if (s.phase === "error" || s.failed) {
    icon = "alert";
    label = s.failed ? `${s.failed} failed to sync` : "Sync error";
    color = "text-red-400";
  } else if (s.pending) {
    icon = "cloud";
    label = `${s.pending} pending`;
    color = "text-amber-400";
  } else {
    icon = "check";
    label = "All synced";
    color = "text-emerald-400";
  }
  const title = `${label}${s.lastSync ? ` · last sync ${fmtDateTime(s.lastSync)}` : ""}${s.message ? ` · ${s.message}` : ""}`;
  return (
    <Link
      href="/data/"
      title={title}
      aria-label={title}
      onClick={() => cloudEnabled && void syncNow()}
      className={cx("flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium", dark ? "hover:bg-white/10" : "hover:bg-slate-100", color)}
    >
      <Icon name={icon} className={cx("h-4 w-4", s.phase === "syncing" && "animate-spin")} />
      {!compact && <span className={dark ? "text-slate-200" : "text-slate-600"}>{label}</span>}
    </Link>
  );
}
