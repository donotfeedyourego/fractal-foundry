import type { IconName } from "@/components/Icon";
import type { Action } from "./auth";
import { LITE } from "./deploy";

export type BadgeKey = "activity" | "today" | "overdue" | "quotesExpiring" | "docsExpiring";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  need?: Action;
  badge?: BadgeKey;
  dot?: BadgeKey;
  /** Extra path prefixes that count as "inside" this item. */
  also?: string[];
  expandable?: "projects";
}
export interface NavSection {
  title: string;
  items: NavItem[];
  /** Starts folded in the menu (opens by itself when you are on one of its pages). */
  folded?: boolean;
}

/** Everyday work up front; the rest folded away under "More tools" so the menu stays simple. */
const FULL_SECTIONS: NavSection[] = [
  {
    title: "Everyday",
    items: [
      { href: "/", label: "Home", icon: "grid" },
      { href: "/jobs/", label: "Jobs", icon: "jobs", badge: "today", also: ["/projects/"] },
      { href: "/schedule/", label: "Schedule", icon: "calendar", dot: "today" },
      { href: "/customers/", label: "Clients", icon: "users", need: "customers", also: ["/vehicles/"] },
      { href: "/quotes/", label: "Quotations", icon: "quote", need: "finance", badge: "quotesExpiring" },
      { href: "/invoices/", label: "Invoices", icon: "receipt", need: "finance", badge: "overdue" },
      { href: "/payments/", label: "Payments", icon: "card", need: "finance" },
      { href: "/expenses/", label: "Expenses", icon: "wallet", need: "finance" },
    ],
  },
  {
    title: "More tools",
    folded: true,
    items: [
      { href: "/reports/", label: "Reports & Excel", icon: "chart", need: "finance" },
      { href: "/finance/", label: "Financial Overview", icon: "pie", need: "finance" },
      { href: "/performance/", label: "Business Performance", icon: "trend", need: "finance" },
      { href: "/activity/", label: "Activity", icon: "activity", badge: "activity" },
      { href: "/projects/", label: "Projects", icon: "layers" },
      { href: "/sites/", label: "Sites & Locations", icon: "map", need: "customers" },
      { href: "/team/", label: "Teams & Staff", icon: "team" },
      { href: "/suppliers/", label: "Suppliers", icon: "truck", need: "finance" },
      { href: "/materials/", label: "Equipment & Materials", icon: "box", also: ["/services/"] },
      { href: "/documents/", label: "Documents", icon: "file", badge: "docsExpiring" },
      { href: "/messages/", label: "Messages", icon: "message", need: "customers" },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/settings/", label: "Settings", icon: "settings", need: "settings", also: ["/data/"] },
      { href: "/help/", label: "Help & Support", icon: "help" },
    ],
  },
];

const FULL_QUICK_ACTIONS: { href: string; label: string; icon: IconName; need?: Action }[] = [
  { href: "/quotes/edit/", label: "Create quotation", icon: "quote", need: "finance" },
  { href: "/invoices/edit/", label: "Generate invoice", icon: "receipt", need: "finance" },
  { href: "/customers/new/", label: "Add new client", icon: "users", need: "customers" },
  { href: "/jobs/new/", label: "Create work order", icon: "jobs" },
  { href: "/jobs/new/?status=Scheduled", label: "Schedule appointment", icon: "calendar" },
  { href: "/expenses/edit/", label: "Record expense", icon: "wallet", need: "finance" },
];

/** Lite: quote, invoice, get paid. */
const LITE_SECTIONS: NavSection[] = [
  {
    title: "Main",
    items: [
      { href: "/", label: "Home", icon: "grid" },
      { href: "/customers/", label: "Clients", icon: "users", need: "customers" },
      { href: "/quotes/", label: "Quotations", icon: "quote", need: "finance", badge: "quotesExpiring" },
      { href: "/invoices/", label: "Invoices", icon: "receipt", need: "finance", badge: "overdue" },
      { href: "/services/", label: "Price list", icon: "star", need: "finance" },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/settings/", label: "Settings", icon: "settings", need: "settings", also: ["/data/"] },
      { href: "/help/", label: "Help & Support", icon: "help" },
    ],
  },
];
const LITE_QUICK_ACTIONS: typeof FULL_QUICK_ACTIONS = [
  { href: "/quotes/edit/", label: "Create quotation", icon: "quote", need: "finance" },
  { href: "/invoices/edit/", label: "Generate invoice", icon: "receipt", need: "finance" },
  { href: "/customers/new/", label: "Add new client", icon: "users", need: "customers" },
];

export const NAV_SECTIONS = LITE ? LITE_SECTIONS : FULL_SECTIONS;
export const QUICK_ACTIONS = LITE ? LITE_QUICK_ACTIONS : FULL_QUICK_ACTIONS;

/** Pages that exist in Lite. Anything else shows an "available in the full app" card. */
const LITE_PATHS = ["/customers/", "/quotes/", "/invoices/", "/services/", "/settings/", "/data/", "/help/", "/search/", "/setup/", "/more/", "/login/", "/reset-password/"];
export function inEdition(path: string): boolean {
  if (!LITE) return true;
  const p = path.endsWith("/") ? path : path + "/";
  return p === "/" || LITE_PATHS.some((x) => p.startsWith(x));
}

export function isActivePath(path: string, item: NavItem): boolean {
  if (item.href === "/") return path === "/";
  return [item.href, ...(item.also || [])].some((p) => path.startsWith(p));
}
