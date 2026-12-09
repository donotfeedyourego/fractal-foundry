"use client";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { SettingsForm } from "@/components/SettingsForm";
import { saveSettings } from "@/lib/settings";

export default function SetupPage() {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Welcome! Set up your business" subtitle="These details appear on your quotes and invoices. You can change them any time in Settings." />
      <SettingsForm
        sections={["business", "branding", "tax", "banking", "rates"]}
        saveLabel="Save and continue"
        onSaved={async () => {
          await saveSettings({ onboarded: true });
          router.replace("/");
        }}
      />
    </div>
  );
}
