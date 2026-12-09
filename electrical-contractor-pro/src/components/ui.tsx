"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { centsToInput, money, parseMoney } from "@/lib/format";
import type { SyncState } from "@/lib/types";
import { cloudEnabled } from "@/lib/supabase";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

// ------------------------------------------------------------------ buttons
type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
const variants: Record<Variant, string> = {
  primary:
    "text-[var(--accent-ink)] bg-[linear-gradient(180deg,var(--accent-from),var(--accent-to))] shadow-[0_8px_20px_-8px_var(--accent-glow),inset_0_1px_0_rgba(255,255,255,0.25)] hover:brightness-110",
  secondary: "bg-slate-100 text-ink border border-slate-300 hover:bg-slate-200 backdrop-blur",
  ghost: "text-ink hover:bg-slate-100",
  danger: "bg-red-50 text-red-700 border border-red-200 hover:bg-red-200/40",
  success: "text-white bg-[linear-gradient(180deg,#3aa577,#2a8560)] shadow-[0_8px_20px_-8px_rgba(47,148,104,0.6),inset_0_1px_0_rgba(255,255,255,0.2)] hover:brightness-110",
};
const base =
  "press inline-flex items-center justify-center gap-2 rounded-2xl px-5 min-h-12 text-[15px] font-semibold transition duration-200 disabled:opacity-50 disabled:pointer-events-none select-none";

export function Button({
  variant = "primary",
  icon,
  className,
  children,
  busy,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} className={cx(base, variants[variant], className)}>
      {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  variant = "primary",
  icon,
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  icon?: IconName;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={cx(base, variants[variant], className)}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

// ------------------------------------------------------------------ layout
export function PageHeader({ title, subtitle, back, actions }: { title: string; subtitle?: ReactNode; back?: string | true; actions?: ReactNode }) {
  const router = useRouter();
  return (
    <div className="page-enter mb-5 flex items-start gap-2">
      {back && (
        <button
          type="button"
          aria-label="Back"
          onClick={() => (back === true ? router.back() : router.push(back))}
          className="press -ml-1 mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-ink backdrop-blur hover:bg-slate-200"
        >
          <Icon name="back" className="h-6 w-6" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[26px] font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <div className="mt-0.5 text-sm text-slate-500">{subtitle}</div>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx("card p-5", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ icon = "file", title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-electric-100 bg-electric-50 text-electric-600">
        <Icon name={icon} className="h-6 w-6" />
      </div>
      <p className="font-semibold text-ink">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-slate-500">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ListRow({ href, title, subtitle, right, badge, onClick }: { href?: string; title: ReactNode; subtitle?: ReactNode; right?: ReactNode; badge?: ReactNode; onClick?: () => void }) {
  const inner = (
    <div className="flex items-center gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="truncate font-semibold text-ink">{title}</div>
          {badge}
        </div>
        {subtitle && <div className="mt-0.5 truncate text-sm text-slate-500">{subtitle}</div>}
      </div>
      {right && <div className="shrink-0 text-right">{right}</div>}
      {(href || onClick) && <Icon name="chevron" className="h-4 w-4 shrink-0 text-slate-400" />}
    </div>
  );
  if (href)
    return (
      <Link href={href} className="block transition duration-200 hover:bg-slate-100 active:bg-slate-200">
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className="block w-full text-left transition hover:bg-slate-50 active:bg-slate-100">
        {inner}
      </button>
    );
  return inner;
}

export function List({ children }: { children: ReactNode }) {
  return <div className="card divide-y divide-slate-100 overflow-hidden">{children}</div>;
}

export function KV({ label, children }: { label: string; children: ReactNode }) {
  if (children === undefined || children === null || children === "") return null;
  return (
    <div className="flex justify-between gap-4 py-2 text-[15px]">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 whitespace-pre-line break-words text-right font-medium text-ink">{children}</dd>
    </div>
  );
}

// ------------------------------------------------------------------ forms
export function Field({ label, hint, error, children, className, htmlFor }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx("input", props.className)} />;
}
export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx("input", props.className)} />;
}
export function Select({ options, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: readonly (string | { value: string; label: string })[] }) {
  return (
    <select {...props} className={cx("input", props.className)}>
      {options.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}

/** Rand amount input; value/onChange use cents. */
export function MoneyInput({ value, onChange, id, placeholder = "0.00", ...rest }: { value: number; onChange: (cents: number) => void; id?: string; placeholder?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(centsToInput(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(centsToInput(value));
  }, [value, focused]);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500">R</span>
      <input
        {...rest}
        id={id}
        inputMode="decimal"
        className="input pl-8 tabular"
        placeholder={placeholder}
        value={text}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseMoney(e.target.value));
        }}
        onBlur={() => {
          setFocused(false);
          setText(centsToInput(parseMoney(text)));
        }}
      />
    </div>
  );
}

export function NumberInput({ value, onChange, ...rest }: { value: number; onChange: (n: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(value ? String(value) : "");
  useEffect(() => {
    if (Number(text.replace(",", ".")) !== value) setText(value ? String(value) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      {...rest}
      inputMode="decimal"
      className={cx("input tabular", rest.className)}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value.replace(",", "."));
        onChange(Number.isFinite(n) ? n : 0);
      }}
    />
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
        <span className="h-7 w-12 rounded-full border border-slate-300 bg-slate-200 transition peer-checked:border-electric-500 peer-checked:bg-electric-500" />
        <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition duration-300 peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function Chips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            "shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium transition",
            value === o.value ? "border-electric-400 bg-electric-100 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]" : "border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200",
          )}
        >
          {o.label}
          {o.count !== undefined && <span className={cx("ml-1.5", value === o.value ? "text-electric-700" : "text-slate-400")}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative mb-3">
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
      <input type="search" className="input rounded-full pl-11" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

// ------------------------------------------------------------------ status
const tone: Record<string, string> = {
  gray: "bg-slate-100 text-slate-700",
  blue: "bg-electric-50 text-electric-700",
  amber: "bg-amber-50 text-amber-800",
  green: "bg-emerald-50 text-emerald-700",
  red: "bg-red-50 text-red-700",
  violet: "bg-violet-50 text-violet-700",
};
const statusTone: Record<string, keyof typeof tone> = {
  "New Request": "blue",
  "Site Inspection Required": "violet",
  "Quotation Pending": "violet",
  "Awaiting Customer Approval": "amber",
  Approved: "blue",
  Scheduled: "blue",
  "In Progress": "amber",
  "Awaiting Materials": "red",
  "Awaiting Inspection": "violet",
  Completed: "green",
  Invoiced: "violet",
  Paid: "green",
  Cancelled: "gray",
  Draft: "gray",
  Sent: "blue",
  Viewed: "violet",
  Accepted: "green",
  Rejected: "red",
  Expired: "gray",
  Unpaid: "amber",
  "Partially Paid": "blue",
  Overdue: "red",
};
export function Badge({ children, color }: { children: ReactNode; color?: keyof typeof tone }) {
  const c = color || statusTone[String(children)] || "gray";
  return <span className={cx("inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", tone[c])}>{children}</span>;
}

export function SyncBadge({ state }: { state?: SyncState }) {
  // In device-only mode everything is saved locally; there is nothing to sync.
  if (!state || !cloudEnabled) return null;
  const map = { pending: ["Pending sync", "amber"], synced: ["Synced", "green"], failed: ["Sync failed", "red"] } as const;
  const [label, color] = map[state];
  return <Badge color={color}>{label}</Badge>;
}

export function Money({ cents, className }: { cents: number; className?: string }) {
  return <span className={cx("tabular whitespace-nowrap", className)}>{money(cents)}</span>;
}

// ------------------------------------------------------------------ modal
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fn);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", fn);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="glass-strong animate-sheet flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-[2rem] sm:rounded-[2rem]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100">
            <Icon name="x" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="safe-bottom flex gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ toasts
interface Toast {
  id: number;
  text: string;
  kind: "ok" | "error";
}
const ToastCtx = createContext<(text: string, kind?: "ok" | "error") => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cx(
              "glass-strong animate-slide-in pointer-events-auto flex max-w-md items-center gap-2 rounded-full px-4 py-3 text-sm font-medium",
              t.kind === "ok" ? "text-ink" : "border-red-200 text-red-700",
            )}
          >
            <Icon name={t.kind === "ok" ? "check" : "alert"} className={cx("h-4 w-4", t.kind === "ok" ? "text-emerald-400" : "text-red-400")} />
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Sticky save bar for long forms on phones. */
export function FormActions({ children }: { children: ReactNode }) {
  return (
    <div className="glass-strong sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mt-6 flex gap-2 rounded-3xl p-2.5 md:bottom-4">
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} aria-hidden="true" />;
}

/** Shown while records load from the device database. */
export function LoadingList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="card space-y-4 p-5" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
