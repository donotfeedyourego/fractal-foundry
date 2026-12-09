"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { BrandMark } from "./BrandMark";
import { cx, ToastProvider } from "./ui";
import { can, currentSession, signOut, touchSession, type AppSession } from "@/lib/auth";
import { cloudEnabled, supabase } from "@/lib/supabase";
import { startSync, subscribeSync, syncNow, type SyncStatus } from "@/lib/sync";
import { useBizData, useSettings, useToday } from "@/lib/hooks";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { BASE_PATH, BRANDED, DEMO, LITE } from "@/lib/deploy";
import { ensureDemo, resetDemo } from "@/lib/demo";
import { NAV_SECTIONS, QUICK_ACTIONS, inEdition, isActivePath, type BadgeKey, type NavItem } from "@/lib/navigation";
import { buildActivity, buildAlerts as buildAllAlerts, isActiveJob, markAlertsSeen, seenAlerts, type Alert, type BizData } from "@/lib/insights";
import { getTheme, setTheme, type Theme } from "@/lib/theme";

interface Ctx {
  session: AppSession | null;
  refresh: () => Promise<void>;
}
/** Lite only knows about invoices and quotations. */
const buildAlerts = (d: BizData, today: string) => {
  const all = buildAllAlerts(d, today);
  return LITE ? all.filter((a) => a.id.startsWith("overdue:") || a.id.startsWith("quote:")) : all;
};

const SessionCtx = createContext<Ctx>({ session: null, refresh: async () => {} });
export const useSession = () => useContext(SessionCtx);

const PUBLIC = ["/login/", "/reset-password/"];
const ROLE_LABEL: Record<string, string> = { owner: "Owner · Administrator", office: "Office administrator", technician: "Technician", viewer: "Viewer (read only)" };

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() || "/";
  const normalized = path.endsWith("/") ? path : path + "/";
  const router = useRouter();
  const [session, setSession] = useState<AppSession | null>(null);
  const [checked, setChecked] = useState(false);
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
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-12 w-12 animate-pulse rounded-full bg-[linear-gradient(180deg,var(--accent-from),var(--accent-to))] shadow-[0_8px_30px_-6px_var(--accent-glow)]" />
      </div>
    );
  }
  return (
    <SessionCtx.Provider value={{ session, refresh }}>
      <ToastProvider>
        <Workspace session={session} path={normalized}>
          {children}
        </Workspace>
      </ToastProvider>
    </SessionCtx.Provider>
  );
}

// ------------------------------------------------------------------ workspace layout
function Workspace({ session, path, children }: { session: AppSession; path: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [quick, setQuick] = useState(false);
  const data = useBizData();
  const today = useToday();

  useEffect(() => {
    // Tablets start with the compact icon rail; the choice is remembered.
    const saved = localStorage.getItem("ecp_sidebar");
    setCollapsed(saved ? saved === "compact" : window.innerWidth < 1280);
  }, []);
  useEffect(() => setDrawer(false), [path]);

  const toggle = () =>
    setCollapsed((c) => {
      localStorage.setItem("ecp_sidebar", c ? "full" : "compact");
      return !c;
    });

  const badges = useMemo(() => {
    const b: Record<BadgeKey, number> = { activity: 0, today: 0, overdue: 0, quotesExpiring: 0, docsExpiring: 0 };
    if (!data) return b;
    const since = Date.now() - 24 * 3600_000;
    b.activity = buildActivity(data).filter((e) => Date.parse(e.at) > since).length;
    b.today = data.jobs.filter((j) => isActiveJob(j) && j.scheduled_date === today).length;
    for (const a of buildAlerts(data, today)) {
      if (a.id.startsWith("overdue:")) b.overdue++;
      if (a.id.startsWith("quote:")) b.quotesExpiring++;
      if (a.id.startsWith("doc:")) b.docsExpiring++;
    }
    return b;
  }, [data, today]);
  const projects = useMemo(
    () =>
      (data?.jobs || [])
        .filter(isActiveJob)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, 4),
    [data],
  );

  const sidebarProps = { session, path, badges, projects, onQuick: () => setQuick(true) };

  return (
    <div className={cx("min-h-screen transition-[padding] duration-500 ease-[var(--ease-premium)]", collapsed ? "md:pl-[120px]" : "md:pl-[120px] lg:pl-[344px]")}>
      {/* Floating sidebar (tablet & desktop) */}
      <div className={cx("fixed bottom-4 left-4 top-4 z-40 hidden transition-[width] duration-500 ease-[var(--ease-premium)] md:block", collapsed ? "w-[88px]" : "w-[88px] lg:w-[304px]")}>
        <Sidebar {...sidebarProps} compact={collapsed} responsiveCompact={!collapsed} onToggle={toggle} />
      </div>

      {/* Slide-out sidebar (phones) */}
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setDrawer(false)} />
          <div className="animate-drawer absolute bottom-3 left-3 top-[max(0.75rem,env(safe-area-inset-top))] w-[min(320px,86vw)]">
            <Sidebar {...sidebarProps} compact={false} onClose={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <TopBar session={session} path={path} onMenu={() => setDrawer(true)} onQuick={() => setQuick(true)} />

      <main className="mx-auto max-w-6xl px-4 pb-36 pt-3 md:px-8 md:pb-14 md:pt-2">
        {DEMO && <DemoBanner />}
        <div key={path} className="page-enter">
          {inEdition(path) ? children : <NotInLite />}
        </div>
      </main>

      <BottomNav path={path} session={session} onMenu={() => setDrawer(true)} onQuick={() => setQuick(true)} />
      <QuickAdd open={quick} onClose={() => setQuick(false)} session={session} />
    </div>
  );
}

// ------------------------------------------------------------------ sidebar
const SIDEBAR_BG: Record<Theme, string> = BRANDED
  ? {
      // Prosperous Initiative Minds: black with a gold glow at the foot, like the logo.
      night:
        "linear-gradient(180deg, rgba(40,40,44,0.66) 0%, rgba(24,24,27,0.68) 45%, rgba(30,28,22,0.66) 72%, rgba(120,92,24,0.5) 92%, rgba(170,128,30,0.52) 100%)",
      day: "linear-gradient(180deg, rgba(255,255,253,0.74) 0%, rgba(248,246,240,0.72) 55%, rgba(236,220,170,0.66) 100%)",
    }
  : {
      night:
        "linear-gradient(180deg, rgba(74,64,58,0.62) 0%, rgba(46,39,35,0.62) 38%, rgba(58,44,36,0.6) 62%, rgba(150,94,54,0.55) 88%, rgba(184,118,68,0.58) 100%)",
      day: "linear-gradient(180deg, rgba(255,252,247,0.72) 0%, rgba(250,242,232,0.7) 55%, rgba(240,206,168,0.66) 100%)",
    };
const SIDEBAR_GLOW = BRANDED ? "214,166,40" : "231,150,80";

function useThemeValue(): Theme {
  const [t, setT] = useState<Theme>("night");
  useEffect(() => {
    setT(getTheme());
    const fn = () => setT(getTheme());
    window.addEventListener("ecp-theme", fn);
    return () => window.removeEventListener("ecp-theme", fn);
  }, []);
  return t;
}

function Sidebar({
  session,
  path,
  badges,
  projects,
  compact,
  responsiveCompact,
  onToggle,
  onClose,
}: {
  session: AppSession;
  path: string;
  badges: Record<BadgeKey, number>;
  projects: { id: string; title: string; status: string }[];
  compact: boolean;
  /** Full sidebar that still shows as an icon rail below the lg breakpoint. */
  responsiveCompact?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
  onQuick?: () => void;
}) {
  const settings = useSettings();
  const theme = useThemeValue();
  const router = useRouter();
  const [q, setQ] = useState("");
  // Folded sections start closed unless you are on one of their pages.
  const [closed, setClosed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(NAV_SECTIONS.filter((s) => s.folded && !s.items.some((i) => isActivePath(path, i))).map((s) => [s.title, true])),
  );
  const [projectsOpen, setProjectsOpen] = useState(true);
  // Labels hide when compact, or (for the responsive variant) below lg.
  const label = compact ? "hidden" : responsiveCompact ? "hidden lg:block" : "";
  const labelFlex = compact ? "hidden" : responsiveCompact ? "hidden lg:flex" : "flex";

  const sections = NAV_SECTIONS.map((s) => ({ ...s, items: s.items.filter((i) => !i.need || can(session.role, i.need)) })).filter((s) => s.items.length);

  return (
    <aside
      className="glow-edge relative flex h-full flex-col rounded-[2.5rem] border text-ink"
      style={{
        background: SIDEBAR_BG[theme],
        borderColor: theme === "night" ? (BRANDED ? "rgba(232,205,130,0.16)" : "rgba(255,236,212,0.18)") : "rgba(150,110,60,0.18)",
        boxShadow:
          theme === "night"
            ? `inset 0 1px 0 rgba(255,244,228,0.14), inset 0 -40px 60px -30px rgba(${SIDEBAR_GLOW},0.35), 0 30px 60px -20px rgba(0,0,0,0.7)`
            : `inset 0 1px 0 rgba(255,255,255,0.9), inset 0 -40px 60px -30px rgba(${SIDEBAR_GLOW},0.25), 0 30px 60px -24px rgba(80,50,20,0.3)`,
        backdropFilter: "blur(30px) saturate(150%)",
        WebkitBackdropFilter: "blur(30px) saturate(150%)",
      }}
      aria-label="Main navigation"
    >
      {/* Collapse / close button, sitting on the panel edge like the reference */}
      {(onToggle || onClose) && (
        <button
          type="button"
          onClick={onClose || onToggle}
          aria-label={onClose ? "Close menu" : compact ? "Expand sidebar" : "Collapse sidebar"}
          className={cx(
            "press absolute -right-3 top-7 z-10 h-9 w-9 items-center justify-center rounded-full bg-white text-[#2a211c] shadow-[0_6px_18px_rgba(0,0,0,0.35)] transition hover:scale-105",
            onClose ? "flex" : responsiveCompact ? "hidden lg:flex" : "flex",
          )}
        >
          <Icon name={onClose ? "x" : "back"} className={cx("h-4 w-4 transition-transform duration-300", compact && !onClose && "rotate-180")} strokeWidth={2.4} />
        </button>
      )}

      {/* Company */}
      <Link href="/" className={cx("flex items-center gap-3 px-5 pb-4 pt-6", (compact || responsiveCompact) && "justify-center lg:justify-start", compact && "!justify-center")}>
        <BrandMark size={compact ? 46 : 48} />
        <span className={cx("min-w-0", label)}>
          <span className="line-clamp-2 block text-[16px] font-semibold leading-tight tracking-tight">{settings.business_name || "Your business"}</span>
          <span className="block truncate text-[13px] text-slate-500">Business management workspace</span>
        </span>
      </Link>

      {/* Search */}
      <form
        className={cx("mx-4 mb-2", label)}
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/search/?q=${encodeURIComponent(q)}`);
          setQ("");
        }}
        role="search"
      >
        <label className="flex items-center gap-2.5 rounded-full border border-slate-300 bg-slate-100 px-4 py-2.5 transition focus-within:border-electric-400 focus-within:bg-slate-200">
          <Icon name="search" className="h-[18px] w-[18px] shrink-0 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search anything…" aria-label="Search anything" className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-slate-500" />
        </label>
      </form>
      {(compact || responsiveCompact) && (
        <Link href="/search/" aria-label="Search" className={cx("mx-auto mb-1 h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100", compact ? "flex" : "flex lg:hidden")}>
          <Icon name="search" />
        </Link>
      )}

      {/* Navigation */}
      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-2 [scrollbar-width:none]">
        {sections.map((s) => {
          const isClosed = closed[s.title];
          return (
            <div key={s.title} className="mt-3">
              <button
                type="button"
                onClick={() => setClosed((c) => ({ ...c, [s.title]: !c[s.title] }))}
                className={cx("group w-full items-center justify-between px-3 pb-1.5 pt-1 text-left", labelFlex)}
                aria-expanded={!isClosed}
              >
                <span className="eyebrow !text-slate-500">{s.title}</span>
                <Icon name="chevronDown" className={cx("h-3.5 w-3.5 text-slate-500 opacity-0 transition group-hover:opacity-100", isClosed && "-rotate-90 opacity-100")} />
              </button>
              {(compact || responsiveCompact) && <div className={cx("mx-auto my-2 h-px w-8 bg-slate-300", compact ? "block" : "lg:hidden")} />}
              <div className={cx("grid transition-[grid-template-rows] duration-300 ease-[var(--ease-premium)]", isClosed && !compact ? "grid-rows-[0fr]" : "grid-rows-[1fr]")}>
                <ul className="space-y-1 overflow-hidden">
                  {s.items.map((item) => (
                    <NavRow
                      key={item.href}
                      item={item}
                      active={isActivePath(path, item)}
                      count={item.badge ? badges[item.badge] : 0}
                      dot={item.dot ? badges[item.dot] > 0 : false}
                      label={label}
                      compact={compact}
                      responsiveCompact={responsiveCompact}
                      expanded={projectsOpen}
                      onExpand={item.expandable ? () => setProjectsOpen((o) => !o) : undefined}
                    >
                      {item.expandable === "projects" && projectsOpen && projects.length > 0 && (
                        <ul className={cx("relative ml-[26px] mt-1 space-y-0.5 border-l border-slate-300 pl-4", label)}>
                          {projects.map((p, i) => (
                            <li key={p.id}>
                              <Link href={`/jobs/view/?id=${p.id}`} className="flex items-center gap-2.5 rounded-full px-3 py-2 text-[14px] text-slate-600 transition hover:bg-slate-100 hover:text-ink">
                                <span className={cx("h-2 w-2 shrink-0 rounded-[3px]", ["bg-emerald-400", "bg-electric-400", "bg-violet-400", "bg-amber-400"][i % 4])} />
                                <span className="truncate">{p.title}</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </NavRow>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}

        {/* Night mode */}
        <div className="mt-4 border-t border-slate-200 pt-3">
          <button
            type="button"
            role="switch"
            aria-checked={theme === "night"}
            onClick={() => setTheme(theme === "night" ? "day" : "night")}
            className={cx("flex w-full items-center gap-3 rounded-full px-3 py-2.5 text-[15px] transition hover:bg-slate-100", (compact || responsiveCompact) && "justify-center lg:justify-start", compact && "!justify-center")}
            title="Night mode"
          >
            <Icon name={theme === "night" ? "moon" : "sun"} className="h-[20px] w-[20px] shrink-0" />
            <span className={cx("flex-1 text-left", label)}>Night mode</span>
            <span className={cx("relative h-7 w-12 shrink-0 rounded-full border transition", label, theme === "night" ? "border-electric-500 bg-electric-500/80" : "border-slate-300 bg-slate-200")}>
              <span className={cx("absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all duration-300", theme === "night" ? "left-[23px]" : "left-[3px]")} />
            </span>
          </button>
        </div>
      </nav>

      <ProfileMenu session={session} compact={compact} responsiveCompact={responsiveCompact} label={label} />
    </aside>
  );
}

function NavRow({
  item,
  active,
  count,
  dot,
  label,
  compact,
  responsiveCompact,
  expanded,
  onExpand,
  children,
}: {
  item: NavItem;
  active: boolean;
  count: number;
  dot: boolean;
  label: string;
  compact: boolean;
  responsiveCompact?: boolean;
  expanded: boolean;
  onExpand?: () => void;
  children?: ReactNode;
}) {
  return (
    <li>
      <div className="relative">
        <Link
          href={item.href}
          title={item.label}
          aria-current={active ? "page" : undefined}
          className={cx(
            "group relative flex items-center gap-3 rounded-full px-3.5 py-[11px] text-[15px] font-medium transition-all duration-300",
            (compact || responsiveCompact) && "justify-center lg:justify-start",
            compact && "!justify-center",
            active ? "text-ink" : "text-slate-700 hover:bg-slate-100 hover:text-ink",
          )}
          style={
            active
              ? {
                  // Glass "lens" highlight from the reference design
                  background: "linear-gradient(180deg, rgba(255,250,243,0.2), rgba(255,250,243,0.05) 60%, rgba(255,250,243,0.1))",
                  boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,0.55), inset 0 1px 6px rgba(255,255,255,0.18), 0 10px 24px -10px rgba(0,0,0,0.45)",
                }
              : undefined
          }
        >
          <span className="relative">
            <Icon name={item.icon} className={cx("h-[20px] w-[20px] shrink-0 transition-transform duration-300", active ? "scale-110" : "group-hover:scale-105")} strokeWidth={active ? 2 : 1.7} />
            {count > 0 && (compact || responsiveCompact) && (
              <span className={cx("animate-pop absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full bg-electric-500 ring-2 ring-black/20", compact ? "block" : "lg:hidden")} />
            )}
          </span>
          <span className={cx("min-w-0 flex-1 truncate", label)}>{item.label}</span>
          {count > 0 && (
            <span
              className={cx("animate-pop min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-bold text-white", label)}
              style={{ background: "radial-gradient(circle at 35% 30%, #ff9d63, #e2572a)", boxShadow: "0 4px 12px -2px rgba(226,87,42,0.6)" }}
            >
              {count > 99 ? "99+" : count}
            </span>
          )}
          {dot && !count && <span className={cx("h-2 w-2 rounded-full bg-electric-500 shadow-[0_0_10px_rgba(226,110,50,0.8)]", label)} />}
          {onExpand && <span className={cx("w-6", label)} />}
        </Link>
        {onExpand && (
          <button
            type="button"
            onClick={onExpand}
            aria-label={expanded ? "Hide projects" : "Show projects"}
            className={cx("absolute right-2 top-1/2 h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-ink", compact ? "hidden" : responsiveCompact ? "hidden lg:flex" : "flex")}
          >
            <Icon name={expanded ? "chevronUp" : "chevronDown"} className="h-4 w-4" />
          </button>
        )}
      </div>
      {children}
    </li>
  );
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

function useOnline() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(navigator.onLine);
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return on;
}

function Avatar({ name, size = 44, online }: { name: string; size?: number; online?: boolean }) {
  return (
    <span className="relative shrink-0">
      <span
        className="flex items-center justify-center rounded-full font-semibold text-white"
        style={{ width: size, height: size, fontSize: size * 0.36, background: "linear-gradient(145deg,#6b5a4e,#3a302a)", boxShadow: "inset 0 1px 1px rgba(255,255,255,0.25), 0 0 0 2px rgba(255,244,228,0.35)" }}
      >
        {initials(name)}
      </span>
      {online !== undefined && (
        <span
          className={cx("absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-[#2a211c]", online ? "bg-emerald-400" : "bg-slate-400")}
          title={online ? "Online" : "Offline – changes are saved on this device"}
        />
      )}
    </span>
  );
}

function ProfileMenu({ session, compact, responsiveCompact, label }: { session: AppSession; compact: boolean; responsiveCompact?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const online = useOnline();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  return (
    <div ref={ref} className="relative mx-3 mb-3 border-t border-slate-200 pt-3">
      {open && (
        <div className="glass-strong animate-slide-in absolute bottom-full left-0 right-0 mb-2 min-w-[220px] overflow-hidden rounded-3xl p-1.5" role="menu">
          <MenuLink href="/settings/" icon="settings" onClick={() => setOpen(false)} show={can(session.role, "settings")}>
            Settings
          </MenuLink>
          <MenuLink href="/data/" icon="cloud" onClick={() => setOpen(false)}>
            Data & backup
          </MenuLink>
          <MenuLink href="/help/" icon="help" onClick={() => setOpen(false)}>
            Help & support
          </MenuLink>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              await signOut();
              router.replace("/login/");
            }}
            className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-[15px] text-red-700 hover:bg-red-50"
          >
            <Icon name="logout" className="h-[18px] w-[18px]" /> Sign out
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account"
        className={cx("flex w-full items-center gap-3 rounded-full p-1.5 pr-3 text-left transition hover:bg-slate-100", (compact || responsiveCompact) && "justify-center lg:justify-start", compact && "!justify-center !pr-1.5")}
      >
        <Avatar name={session.name || session.email} online={online} />
        <span className={cx("min-w-0 flex-1", label)}>
          <span className="block truncate text-[15px] font-semibold leading-tight">{session.name || "Owner"}</span>
          <span className="block truncate text-[13px] text-slate-500">{ROLE_LABEL[session.role] || session.role}</span>
        </span>
        <Icon name="updown" className={cx("h-4 w-4 text-slate-500", label)} />
      </button>
    </div>
  );
}

function MenuLink({ href, icon, children, onClick, show = true }: { href: string; icon: IconName; children: ReactNode; onClick: () => void; show?: boolean }) {
  if (!show) return null;
  return (
    <Link href={href} onClick={onClick} role="menuitem" className="flex items-center gap-3 rounded-2xl px-3.5 py-3 text-[15px] text-ink hover:bg-slate-100">
      <Icon name={icon} className="h-[18px] w-[18px] text-slate-500" /> {children}
    </Link>
  );
}

function useOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && fn();
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [ref, fn]);
}

// ------------------------------------------------------------------ top bar
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function TopBar({ session, path, onMenu, onQuick }: { session: AppSession; path: string; onMenu: () => void; onQuick: () => void }) {
  const settings = useSettings();
  const today = useToday();
  const router = useRouter();
  const [q, setQ] = useState("");
  const first = (session.name || "").split(" ")[0];
  return (
    <header className="sticky top-0 z-30 px-3 pt-[max(0.6rem,env(safe-area-inset-top))] md:px-8 md:pt-4">
      <div className="glass mx-auto flex h-16 max-w-6xl items-center gap-2 rounded-full pl-2 pr-2 md:h-[68px] md:pl-6">
        {/* Phone: menu + company */}
        <button type="button" onClick={onMenu} aria-label="Open menu" className="press flex h-12 w-12 shrink-0 items-center justify-center rounded-full md:hidden">
          <BrandMark size={40} />
        </button>
        <Link href="/" className="min-w-0 flex-1 md:hidden">
          <span className="block truncate text-[15px] font-semibold leading-tight">{settings.business_name || "Your business"}</span>
          <span className="block truncate text-xs text-slate-500">{fmtDate(today)}</span>
        </Link>

        {/* Tablet/desktop: greeting + date + search */}
        <div className="hidden min-w-0 flex-1 md:block">
          <div className="truncate text-[15px] font-semibold tracking-tight">
            {path === "/" ? (settings.business_name || "Dashboard") : `${greeting()}${first ? `, ${first}` : ""}`}
          </div>
          <div className="truncate text-xs text-slate-500">{new Date(today + "T12:00:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        </div>
        <form
          role="search"
          className="hidden w-72 lg:block"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/search/?q=${encodeURIComponent(q)}`);
            setQ("");
          }}
        >
          <label className="flex items-center gap-2 rounded-full border border-slate-300 bg-slate-100 px-4 py-2.5 focus-within:border-electric-400">
            <Icon name="search" className="h-4 w-4 text-slate-500" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={LITE ? "Search clients, quotes, invoices…" : "Search clients, jobs, invoices…"} aria-label="Global search" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500" />
          </label>
        </form>
        <Link href="/search/" aria-label="Search" className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-slate-100 lg:hidden">
          <Icon name="search" />
        </Link>
        <SyncIndicator compact />
        <Notifications />
        <button
          type="button"
          onClick={onQuick}
          aria-label="Quick add"
          className="press hidden h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold text-[var(--accent-ink)] md:flex"
          style={{ background: "linear-gradient(180deg,var(--accent-from),var(--accent-to))", boxShadow: "0 8px 20px -8px var(--accent-glow), inset 0 1px 0 rgba(255,255,255,0.25)" }}
        >
          <Icon name="plus" className="h-4 w-4" strokeWidth={2.4} /> New
        </button>
        <Link href={can(session.role, "settings") ? "/settings/" : "/help/"} aria-label="Profile" className="press hidden shrink-0 md:block">
          <Avatar name={session.name || session.email} size={40} />
        </Link>
      </div>
      {path === "/" ? null : <div className="h-2" />}
    </header>
  );
}

function Notifications() {
  const data = useBizData();
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  useEffect(() => setSeen(seenAlerts()), []);
  const alerts: Alert[] = useMemo(() => (data ? buildAlerts(data, today) : []), [data, today]);
  const unread = alerts.filter((a) => !seen.has(a.id)).length;
  const toggle = () => {
    setOpen((o) => !o);
    if (!open && alerts.length) {
      const ids = [...seen, ...alerts.map((a) => a.id)];
      markAlertsSeen(ids);
      setTimeout(() => setSeen(new Set(ids)), 1200);
    }
  };
  const toneCls = { red: "bg-red-50 text-red-700", amber: "bg-amber-50 text-amber-700", blue: "bg-electric-50 text-electric-700" };
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" onClick={toggle} aria-label={`Notifications${unread ? `, ${unread} new` : ""}`} aria-expanded={open} className="press relative flex h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100">
        <Icon name="bell" className={cx("h-5 w-5", unread > 0 && "origin-top animate-[wiggle_1s_ease-in-out_1]")} />
        {unread > 0 && (
          <span className="animate-pop absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: "radial-gradient(circle at 35% 30%, #ff9d63, #e2572a)" }}>
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="glass-strong animate-slide-in fixed inset-x-3 top-[5.2rem] z-50 max-h-[70vh] overflow-y-auto rounded-[1.75rem] p-2 md:absolute md:inset-x-auto md:right-0 md:top-14 md:w-[380px]" role="dialog" aria-label="Notifications">
          <div className="flex items-center justify-between px-3 pb-2 pt-2">
            <span className="text-[15px] font-semibold">Notifications</span>
            <span className="text-xs text-slate-500">{alerts.length ? `${alerts.length} need attention` : ""}</span>
          </div>
          {alerts.length === 0 ? (
            <div className="px-4 pb-6 pt-4 text-center text-sm text-slate-500">
              <Icon name="check" className="mx-auto mb-2 h-6 w-6 text-emerald-400" />
              You&apos;re all caught up. {LITE ? "Overdue invoices and quotations about to expire show here." : "Overdue invoices, quotations about to expire, jobs booked for today or tomorrow and expiring documents show here."}
            </div>
          ) : (
            <ul className="space-y-1">
              {alerts.map((a) => (
                <li key={a.id}>
                  <Link href={a.href} onClick={() => setOpen(false)} className="flex items-start gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-slate-100">
                    <span className={cx("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full", toneCls[a.tone])}>
                      <Icon name={a.icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        {a.title}
                        {!seen.has(a.id) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-electric-500" />}
                      </span>
                      <span className="block truncate text-xs text-slate-500">{a.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ phone bottom navigation
function BottomNav({ path, session, onMenu, onQuick }: { path: string; session: AppSession; onMenu: () => void; onQuick: () => void }) {
  const items: { href: string; label: string; icon: IconName; need?: "customers" | "finance" }[] = LITE
    ? [
        { href: "/", label: "Home", icon: "grid" },
        { href: "/customers/", label: "Clients", icon: "users", need: "customers" },
        { href: "/quotes/", label: "Quotes", icon: "quote", need: "finance" },
        { href: "/invoices/", label: "Invoices", icon: "receipt", need: "finance" },
      ]
    : [
        { href: "/", label: "Home", icon: "grid" },
        { href: "/jobs/", label: "Jobs", icon: "jobs" },
        { href: "/customers/", label: "Clients", icon: "users", need: "customers" },
      ];
  const shown = items.filter((i) => !i.need || can(session.role, i.need));
  const tab = (i: (typeof items)[number]) => {
    const active = i.href === "/" ? path === "/" : path.startsWith(i.href);
    return (
      <Link key={i.href} href={i.href} className={cx("press flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold", active ? "text-ink" : "text-slate-500")}>
        <span
          className={cx("flex h-9 w-12 items-center justify-center rounded-full transition")}
          style={active ? { background: "linear-gradient(180deg, rgba(255,250,243,0.18), rgba(255,250,243,0.05))", boxShadow: "inset 0 0 0 1.2px rgba(255,255,255,0.5)" } : undefined}
        >
          <Icon name={i.icon} className="h-[21px] w-[21px]" strokeWidth={active ? 2.1 : 1.8} />
        </span>
        {i.label}
      </Link>
    );
  };
  return (
    <nav className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 md:hidden" aria-label="Main">
      <div className="glass-strong mx-auto flex max-w-md items-center rounded-full px-2 py-1.5">
        {shown.slice(0, 2).map(tab)}
        <button
          type="button"
          onClick={onQuick}
          aria-label="Quick add"
          className="press mx-1 flex h-14 w-14 shrink-0 -translate-y-3 items-center justify-center rounded-full text-[var(--accent-ink)]"
          style={{ background: "radial-gradient(circle at 35% 30%, var(--accent-from), var(--accent-to) 75%)", boxShadow: "0 12px 28px -8px var(--accent-glow), inset 0 1px 1px rgba(255,255,255,0.4)" }}
        >
          <Icon name="plus" className="h-6 w-6" strokeWidth={2.4} />
        </button>
        {shown.slice(2).map(tab)}
        {!LITE && <button type="button" onClick={onMenu} className="press flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold text-slate-500" aria-label="Menu">
          <span className="flex h-9 w-12 items-center justify-center rounded-full">
            <Icon name="more" className="h-[21px] w-[21px]" />
          </span>
          Menu
        </button>}
      </div>
    </nav>
  );
}

function QuickAdd({ open, onClose, session }: { open: boolean; onClose: () => void; session: AppSession }) {
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [open, onClose]);
  if (!open) return null;
  const actions = QUICK_ACTIONS.filter((a) => !a.need || can(session.role, a.need));
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm md:items-start md:pt-24" onClick={onClose} role="dialog" aria-modal="true" aria-label="Quick add">
      <div className="glass-strong animate-sheet m-3 w-full max-w-md rounded-[2rem] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-3 pb-2 pt-1">
          <span className="text-[15px] font-semibold">Create something new</span>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-slate-100">
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} onClick={onClose} className="press flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-100 px-3.5 py-3.5 text-sm font-semibold transition hover:border-electric-400 hover:bg-slate-200">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-electric-50 text-electric-600">
                <Icon name={a.icon} className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 leading-tight">{a.label}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Shown in Lite for a page that belongs to the full app. */
function NotInLite() {
  return (
    <div className="card mx-auto mt-6 max-w-lg p-7 text-center">
      <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-electric-50 text-electric-600">
        <Icon name="lock" className="h-6 w-6" />
      </span>
      <h1 className="text-xl font-semibold text-ink">Not part of Lite</h1>
      <p className="mt-2 text-sm text-slate-600">
        Lite covers clients, quotations, invoices and payments. Jobs, scheduling, expenses, staff and reports come with the full Electrical Contractor Pro app. See Settings to
        upgrade – your clients, quotes and invoices come with you.
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <Link href="/" className="press rounded-2xl border border-slate-300 px-4 py-3 text-sm font-semibold text-ink">
          Back home
        </Link>
        <Link href="/settings/#plan" className="press rounded-2xl px-4 py-3 text-sm font-semibold text-[var(--accent-ink)]" style={{ background: "linear-gradient(180deg,var(--accent-from),var(--accent-to))" }}>
          About upgrading
        </Link>
      </div>
    </div>
  );
}

function DemoBanner() {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="card mb-4 border-amber-300 px-5 py-4 text-sm text-amber-800" data-testid="demo-banner">
      <p>
        <strong>Demo version.</strong> Try it with your own jobs, quotes and invoices. Anything you add stays on this device only and is not sent anywhere.
      </p>
      <button type="button" className="mt-2 font-semibold underline" onClick={() => (confirm ? void resetDemo() : setConfirm(true))}>
        {confirm ? "Tap again to wipe the demo and start over" : "Start the demo over"}
      </button>
    </div>
  );
}

export function SyncIndicator({ compact }: { dark?: boolean; compact?: boolean }) {
  const [s, setS] = useState<SyncStatus | null>(null);
  useEffect(() => subscribeSync(setS), []);
  // Device-only mode: nothing to sync, so no indicator to clutter the bar.
  if (!s || s.phase === "local-only") return null;
  let icon: IconName = "cloud";
  let label = "";
  let color = "";
  if (s.phase === "syncing") {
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
    <Link href="/data/" title={title} aria-label={title} onClick={() => cloudEnabled && void syncNow()} className={cx("flex h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium hover:bg-slate-100", color)}>
      <Icon name={icon} className={cx("h-4 w-4", s.phase === "syncing" && "animate-spin")} />
      {!compact && <span className="text-slate-600">{label}</span>}
    </Link>
  );
}
