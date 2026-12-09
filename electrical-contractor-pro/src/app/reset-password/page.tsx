"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, TextInput } from "@/components/ui";
import { cloudSetPassword } from "@/lib/auth";
import { cloudEnabled } from "@/lib/supabase";

// Landing page for the Supabase password-reset email link.
export default function ResetPasswordPage() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!cloudEnabled) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <p>Password reset links are used in cloud mode only. On this device use “Forgot password?” with your recovery code.</p>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-900 p-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw !== pw2) return setError("The passwords do not match.");
          setBusy(true);
          try {
            await cloudSetPassword(pw);
            router.replace("/");
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="text-xl font-bold text-navy-900">Choose a new password</h1>
        <Field label="New password" htmlFor="pw">
          <TextInput id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" />
        </Field>
        <Field label="Confirm password" htmlFor="pw2">
          <TextInput id="pw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} required autoComplete="new-password" />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" className="w-full" busy={busy}>
          Save password
        </Button>
      </form>
    </div>
  );
}
