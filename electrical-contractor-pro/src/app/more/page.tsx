"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { PageHeader } from "@/components/ui";
import { Icon, type IconName } from "@/components/Icon";
import { useSession } from "@/components/AppShell";
import { can, signOut } from "@/lib/auth";
import { db } from "@/lib/db";
import { addDays, todayISO } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/types";

export default function MorePage() {
  const { session } = useSession();
  const router = useRouter();
  const expiring = useLiveQuery(async () => {
    const limit = addDays(todayISO(), 30);
    return (await db.documents.toArray()).filter((d) => !d.deleted_at && d.expiry_date && d.expiry_date <= limit).length;
  }, []);
  const items: { href: string; icon: IconName; label: string; sub: string; show?: boolean; badge?: number }[] = [
    { href: "/jobs/?status=week", icon: "calendar", label: "Schedule", sub: "Jobs booked for the next 7 days" },
    { href: "/documents/", icon: "shield", label: "Documents & compliance", sub: "CoCs, insurance, licences, POs – with expiry reminders", badge: expiring || 0 },
    { href: "/reports/", icon: "chart", label: "Reports & exports", sub: "Profit and loss, debtors, VAT, Excel / CSV / PDF", show: can(session?.role, "finance") },
    { href: "/services/", icon: "star", label: "Saved services", sub: "Frequently used quote and invoice lines", show: can(session?.role, "finance") },
    { href: "/expenses/", icon: "wallet", label: "Expenses", sub: "Receipts and business costs", show: can(session?.role, "finance") },
    { href: "/data/", icon: "cloud", label: "Data, backup & sync", sub: "Export everything, restore, sync status" },
    { href: "/settings/", icon: "settings", label: "Settings", sub: "Business details, VAT, banking, numbering, rates", show: can(session?.role, "settings") },
  ];
  return (
    <div>
      <PageHeader title="More" subtitle={session ? `${session.name} · ${ROLE_LABELS[session.role]}` : undefined} />
      <div className="card divide-y divide-slate-100 overflow-hidden">
        {items
          .filter((i) => i.show !== false)
          .map((i) => (
            <Link key={i.href} href={i.href} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-electric-50 text-electric-600">
                <Icon name={i.icon} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-navy-900">{i.label}</span>
                <span className="block truncate text-sm text-slate-500">{i.sub}</span>
              </span>
              {!!i.badge && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">{i.badge}</span>}
              <Icon name="chevron" className="h-4 w-4 text-slate-400" />
            </Link>
          ))}
      </div>
      <div className="card mt-4 p-4">
        <p className="text-sm font-semibold text-navy-900">Coming in the next phases</p>
        <p className="mt-1 text-sm text-slate-500">
          Inventory &amp; suppliers, school asset registers, recurring maintenance plans, full fleet servicing, safety checklists, calendar views and the AI assistant.
          Bus and school details are already captured on customer profiles.
        </p>
      </div>
      <button
        type="button"
        onClick={async () => {
          await signOut();
          router.replace("/login/");
        }}
        className="card mt-4 flex w-full items-center gap-3 px-4 py-3.5 font-semibold text-red-700"
      >
        <Icon name="logout" /> Sign out
      </button>
    </div>
  );
}
