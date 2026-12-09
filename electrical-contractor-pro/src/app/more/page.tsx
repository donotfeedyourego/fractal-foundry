"use client";
import Link from "next/link";
import { InstallApp } from "@/components/InstallApp";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { useSession } from "@/components/AppShell";
import { can, signOut } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/types";
import { NAV_SECTIONS } from "@/lib/navigation";

/** Every section of the app in one list (also reachable from the phone menu). */
export default function MorePage() {
  const { session } = useSession();
  const router = useRouter();
  return (
    <div>
      <PageHeader title="All sections" subtitle={session ? `${session.name} · ${ROLE_LABELS[session.role]}` : undefined} />
      <div className="space-y-5">
        {NAV_SECTIONS.map((s) => {
          const items = s.items.filter((i) => !i.need || can(session?.role, i.need));
          if (!items.length) return null;
          return (
            <section key={s.title}>
              <h2 className="eyebrow mb-2 px-2">{s.title}</h2>
              <div className="card divide-y divide-slate-100 overflow-hidden">
                {items.map((i) => (
                  <Link key={i.href} href={i.href} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-slate-100">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-electric-50 text-electric-600">
                      <Icon name={i.icon} />
                    </span>
                    <span className="min-w-0 flex-1 font-semibold text-ink">{i.label}</span>
                    <Icon name="chevron" className="h-4 w-4 text-slate-400" />
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <InstallApp className="mt-5" />
      <button
        type="button"
        onClick={async () => {
          await signOut();
          router.replace("/login/");
        }}
        className="card mt-5 flex w-full items-center gap-3 px-5 py-4 font-semibold text-red-700"
      >
        <Icon name="logout" /> Sign out
      </button>
    </div>
  );
}
