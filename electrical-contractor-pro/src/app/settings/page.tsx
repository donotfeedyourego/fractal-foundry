"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, Chips, Field, PageHeader, TextInput, useToast } from "@/components/ui";
import { SettingsForm, type SettingsSection } from "@/components/SettingsForm";
import { useSession } from "@/components/AppShell";
import { can, changeLocalPassword, cloudSetPassword } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { LITE } from "@/lib/deploy";

const TABS: { value: string; label: string; sections: SettingsSection[] }[] = [
  { value: "business", label: "Business", sections: ["business", "branding"] },
  { value: "tax", label: "Tax & banking", sections: ["tax", "banking"] },
  { value: "documents", label: "Documents", sections: ["numbering", "terms"] },
  LITE ? { value: "rates", label: "Rates", sections: ["rates"] } : { value: "rates", label: "Rates & team", sections: ["rates", "team"] },
  { value: "security", label: "Security", sections: ["security"] },
];

export default function SettingsPage() {
  const { session } = useSession();
  const [tab, setTab] = useState("business");
  if (!can(session?.role, "settings")) return <p className="text-slate-600">Only the owner can change settings.</p>;
  const current = TABS.find((t) => t.value === tab)!;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" back="/more/" subtitle={session ? `${session.name} · ${ROLE_LABELS[session.role]}` : undefined} />
      <Chips value={tab} onChange={setTab} options={TABS} />
      <SettingsForm key={tab} sections={current.sections} />
      {tab === "security" && <PasswordCard />}
      {LITE && <LitePlanCard />}
      {tab === "security" && (
        <Link href="/data/" className="card mt-4 flex items-center gap-3 p-4 font-medium text-ink">
          <Icon name="shield" className="text-electric-600" /> Backups, data export and sync
          <Icon name="chevron" className="ml-auto h-4 w-4 text-slate-400" />
        </Link>
      )}
    </div>
  );
}

/** Lite: what the plan covers, and how to move up without re-typing anything. */
function LitePlanCard() {
  return (
    <Card title="Your plan: Lite" className="mt-4">
      <div id="plan" className="space-y-3 text-sm text-slate-600">
        <p>Lite covers clients, quotations, invoices, payments and your price list – everything you need to quote and get paid.</p>
        <p>
          The full Electrical Contractor Pro app adds jobs and work orders, a schedule, photos and client sign-off, expenses and profit per job, staff, suppliers, reports and
          cloud sync between phones.
        </p>
        <p className="font-medium text-ink">To upgrade, nothing is re-typed:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Download a backup under <Link href="/data/" className="font-semibold text-electric-600">Data &amp; backup</Link>.
          </li>
          <li>Open the full app link from your provider and create your login.</li>
          <li>Restore the backup there. Your clients, quotations, invoices and payments come across as they are.</li>
        </ol>
        <p>
          Ask your provider for an upgrade:{" "}
          <a href="mailto:opulonoptions@gmail.com?subject=Upgrade%20from%20Electrical%20Contractor%20Pro%20Lite" className="font-semibold text-electric-600">
            opulonoptions@gmail.com
          </a>
        </p>
      </div>
    </Card>
  );
}

function PasswordCard() {
  const { session } = useSession();
  const toast = useToast();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card title="Change password" className="mt-4">
      <div className="space-y-3">
        {session?.mode === "local" && (
          <Field label="Current password" htmlFor="cpw">
            <TextInput id="cpw" type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
          </Field>
        )}
        <Field label="New password" htmlFor="npw" hint="At least 10 characters with letters and a number.">
          <TextInput id="npw" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Button
          variant="secondary"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              if (session?.mode === "local") await changeLocalPassword(cur, next);
              else await cloudSetPassword(next);
              setCur("");
              setNext("");
              toast("Password changed");
            } catch (e) {
              toast(e instanceof Error ? e.message : String(e), "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          Change password
        </Button>
      </div>
    </Card>
  );
}
