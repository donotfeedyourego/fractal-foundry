"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Button, Field, TextInput } from "@/components/ui";
import {
  cloudResetRequest,
  cloudSignIn,
  cloudSignUp,
  createLocalAccount,
  currentSession,
  hasLocalAccount,
  localResetPassword,
  localSignIn,
} from "@/lib/auth";
import { cloudEnabled } from "@/lib/supabase";
import { BrandMark } from "@/components/BrandMark";
import { InstallApp } from "@/components/InstallApp";
import { APP_NAME, BRANDED, DEMO } from "@/lib/deploy";
import { BrandLogo } from "@/components/BrandLogo";
import { ensureDemo } from "@/lib/demo";

type Mode = "signin" | "create" | "reset" | "recovery";

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode | null>(null);
  const [name, setName] = useState("");
  const [business, setBusiness] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      if (DEMO) await ensureDemo();
      if (await currentSession().catch(() => null)) return router.replace("/");
      if (cloudEnabled) setMode("signin");
      else setMode((await hasLocalAccount()) ? "signin" : "create");
    })();
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if ((mode === "create" || mode === "recovery") && password !== password2) return setError("The passwords do not match.");
    setBusy(true);
    try {
      if (mode === "signin") {
        if (cloudEnabled) await cloudSignIn(email, password);
        else await localSignIn(email, password);
        router.replace("/");
      } else if (mode === "create") {
        if (cloudEnabled) {
          const active = await cloudSignUp(name, business, email, password);
          if (!active) {
            setInfo("Check your email to confirm your address, then sign in.");
            setMode("signin");
          } else router.replace("/setup/");
        } else {
          setRecovery(await createLocalAccount(name, email, password));
        }
      } else if (mode === "reset") {
        await cloudResetRequest(email);
        setInfo("If an account exists for that email, a reset link has been sent.");
      } else if (mode === "recovery") {
        setRecovery(await localResetPassword(code, password));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (recovery) {
    return (
      <Shell>
        <h1 className="text-xl font-bold text-ink">Save your recovery code</h1>
        <p className="mt-2 text-sm text-slate-600">
          This is the only way to reset your password on this device. Write it down or store it in a password manager. It will not be shown again.
        </p>
        <div data-testid="recovery-code" className="my-5 select-all rounded-xl border-2 border-dashed border-electric-400 bg-electric-50 p-4 text-center font-mono text-lg font-bold tracking-wider text-ink">
          {recovery}
        </div>
        <Button className="w-full" onClick={() => router.replace("/")}>
          I have saved it – continue
        </Button>
      </Shell>
    );
  }

  if (!mode) return <Shell><div className="h-40" /></Shell>;

  return (
    <Shell>
      <h1 className="text-xl font-bold text-ink">
        {mode === "signin" ? "Sign in" : mode === "create" ? (cloudEnabled ? "Create your account" : "Set up this device") : "Reset password"}
      </h1>
      {params.get("locked") && mode === "signin" && <p className="mt-1 text-sm text-slate-500">Locked after inactivity. Sign in again to continue.</p>}
      {mode === "create" && !cloudEnabled && (
        <p className="mt-1 text-sm text-slate-500">Your business data will be stored securely on this device. Create the owner login.</p>
      )}
      <form onSubmit={submit} className="mt-5 space-y-4">
        {mode === "create" && (
          <Field label="Your name" htmlFor="name">
            <TextInput id="name" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
        )}
        {mode === "create" && cloudEnabled && (
          <Field label="Business name" htmlFor="business">
            <TextInput id="business" required value={business} onChange={(e) => setBusiness(e.target.value)} />
          </Field>
        )}
        {mode !== "recovery" && (
          <Field label="Email" htmlFor="email">
            <TextInput id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
        )}
        {mode === "recovery" && (
          <Field label="Recovery code" htmlFor="code">
            <TextInput id="code" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" />
          </Field>
        )}
        {mode !== "reset" && (
          <Field label={mode === "recovery" ? "New password" : "Password"} htmlFor="password" hint={mode !== "signin" ? "At least 10 characters with letters and a number." : undefined}>
            <TextInput
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
            />
          </Field>
        )}
        {(mode === "create" || mode === "recovery") && (
          <Field label="Confirm password" htmlFor="password2">
            <TextInput id="password2" type="password" required value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
          </Field>
        )}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
        {info && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">{info}</p>}
        <Button type="submit" className="w-full" busy={busy}>
          {mode === "signin" ? "Sign in" : mode === "create" ? "Create account" : mode === "reset" ? "Send reset link" : "Reset password"}
        </Button>
      </form>
      <div className="mt-5 flex flex-col items-center gap-2 text-sm">
        {mode === "signin" && (
          <button type="button" className="font-medium text-electric-600" onClick={() => setMode(cloudEnabled ? "reset" : "recovery")}>
            Forgot password?
          </button>
        )}
        {mode === "signin" && cloudEnabled && (
          <button type="button" className="font-medium text-electric-600" onClick={() => setMode("create")}>
            New business? Create an account
          </button>
        )}
        {(mode === "reset" || mode === "recovery" || (mode === "create" && cloudEnabled)) && (
          <button type="button" className="font-medium text-electric-600" onClick={() => setMode("signin")}>
            Back to sign in
          </button>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      {BRANDED ? (
        <div className="page-enter mb-6 flex w-full max-w-sm flex-col items-center">
          <h1 className="sr-only">{APP_NAME}</h1>
          <BrandLogo className="w-64 max-w-full" />
        </div>
      ) : (
        <div className="page-enter mb-7 flex items-center gap-3.5">
          <BrandMark size={52} />
          <div>
            <div className="text-lg font-semibold leading-tight tracking-tight text-ink">{APP_NAME}</div>
            <div className="text-sm text-slate-500">Business management workspace</div>
          </div>
        </div>
      )}
      <InstallApp className="mb-4 w-full max-w-sm" />
      <div className="card w-full max-w-sm rounded-[2rem] p-7">{children}</div>
      <p className="mt-6 max-w-sm text-center text-xs text-slate-400">
        {cloudEnabled ? "Cloud sync enabled. Data is encrypted in transit and access-controlled per business." : "Device mode: data stays on this device. Export regular backups from Settings → Data."}
      </p>
      {!BRANDED && <p className="mt-2 text-center text-[11px] uppercase tracking-[0.24em] text-slate-400">by Opulon Options International</p>}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
