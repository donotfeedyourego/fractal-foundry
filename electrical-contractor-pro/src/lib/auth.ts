// Authentication.
// - Cloud mode (Supabase configured): Supabase Auth with email + password,
//   password reset by email, and a role from the `profiles` table.
// - Device mode (no Supabase): a single owner account protected by a password
//   hashed with PBKDF2 (WebCrypto) and a one-time recovery code for resets.
import { getMeta, setMeta } from "./db";
import { cloudEnabled, supabase } from "./supabase";
import { loadSettings } from "./settings";
import { uuid } from "./format";
import type { Role } from "./types";
import { STORAGE_PREFIX } from "./deploy";

export interface AppSession {
  mode: "local" | "cloud";
  userId: string;
  name: string;
  email: string;
  role: Role;
  businessId?: string;
}

interface LocalAccount {
  id: string;
  name: string;
  email: string;
  salt: string;
  hash: string;
  recoverySalt: string;
  recoveryHash: string;
  iterations: number;
}

const SESSION_KEY = `${STORAGE_PREFIX}_session`;
const ITERATIONS = 210_000;

function b64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}
function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  return b64(bits);
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return "Use at least 10 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use letters and at least one number.";
  return null;
}

function newRecoveryCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

// ------------------------------------------------------------------ local
export async function hasLocalAccount(): Promise<boolean> {
  return Boolean(await getMeta<LocalAccount>("local_account"));
}

/** Creates the device owner account; returns the recovery code to show once. */
export async function createLocalAccount(name: string, email: string, password: string): Promise<string> {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if (await hasLocalAccount()) throw new Error("An owner account already exists on this device.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const recoverySalt = crypto.getRandomValues(new Uint8Array(16));
  const code = newRecoveryCode();
  const acct: LocalAccount = {
    id: uuid(),
    name,
    email: email.trim().toLowerCase(),
    salt: b64(salt),
    hash: await pbkdf2(password, salt, ITERATIONS),
    recoverySalt: b64(recoverySalt),
    recoveryHash: await pbkdf2(code.replace(/-/g, ""), recoverySalt, ITERATIONS),
    iterations: ITERATIONS,
  };
  await setMeta("local_account", acct);
  await startLocalSession(acct);
  return code;
}

async function startLocalSession(acct: LocalAccount) {
  const s = await loadSettings();
  const session: AppSession = { mode: "local", userId: acct.id, name: acct.name, email: acct.email, role: "owner" };
  localStorage.setItem(SESSION_KEY, JSON.stringify({ session, lastActive: Date.now(), lockMinutes: s.auto_lock_minutes }));
}

export async function localSignIn(email: string, password: string): Promise<void> {
  const acct = await getMeta<LocalAccount>("local_account");
  if (!acct) throw new Error("No account on this device.");
  const hash = await pbkdf2(password, unb64(acct.salt), acct.iterations);
  if (acct.email !== email.trim().toLowerCase() || !constantTimeEqual(hash, acct.hash)) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    throw new Error("Email or password is incorrect.");
  }
  await startLocalSession(acct);
}

/** Resets the device password using the recovery code; returns a new code. */
export async function localResetPassword(code: string, newPassword: string): Promise<string> {
  const acct = await getMeta<LocalAccount>("local_account");
  if (!acct) throw new Error("No account on this device.");
  const problem = passwordProblem(newPassword);
  if (problem) throw new Error(problem);
  const h = await pbkdf2(code.toUpperCase().replace(/[^A-Z0-9]/g, ""), unb64(acct.recoverySalt), acct.iterations);
  if (!constantTimeEqual(h, acct.recoveryHash)) {
    await new Promise((r) => setTimeout(r, 600));
    throw new Error("That recovery code is not valid.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const recoverySalt = crypto.getRandomValues(new Uint8Array(16));
  const nextCode = newRecoveryCode();
  const updated: LocalAccount = {
    ...acct,
    salt: b64(salt),
    hash: await pbkdf2(newPassword, salt, acct.iterations),
    recoverySalt: b64(recoverySalt),
    recoveryHash: await pbkdf2(nextCode.replace(/-/g, ""), recoverySalt, acct.iterations),
  };
  await setMeta("local_account", updated);
  await startLocalSession(updated);
  return nextCode;
}

export async function changeLocalPassword(current: string, next: string) {
  const acct = await getMeta<LocalAccount>("local_account");
  if (!acct) throw new Error("No account on this device.");
  const hash = await pbkdf2(current, unb64(acct.salt), acct.iterations);
  if (!constantTimeEqual(hash, acct.hash)) throw new Error("Current password is incorrect.");
  const problem = passwordProblem(next);
  if (problem) throw new Error(problem);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await setMeta("local_account", { ...acct, salt: b64(salt), hash: await pbkdf2(next, salt, acct.iterations) });
}

// ------------------------------------------------------------------ cloud
export async function cloudSignIn(email: string, password: string): Promise<void> {
  const { error } = await supabase().auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  await loadCloudProfile();
}

export async function cloudSignUp(name: string, businessName: string, email: string, password: string): Promise<boolean> {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const { data, error } = await supabase().auth.signUp({
    email,
    password,
    options: { data: { full_name: name, business_name: businessName }, emailRedirectTo: `${location.origin}/login/` },
  });
  if (error) throw new Error(error.message);
  // When email confirmation is on, there is no session yet.
  if (!data.session) return false;
  await loadCloudProfile();
  return true;
}

export async function cloudResetRequest(email: string) {
  const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password/` });
  if (error) throw new Error(error.message);
}

export async function cloudSetPassword(password: string) {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const { error } = await supabase().auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

/** Loads (or on first sign-in creates) the business profile; cached for offline use. */
export async function loadCloudProfile(): Promise<AppSession | null> {
  const sb = supabase();
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const cached = await getMeta<AppSession>("cloud_profile");
  try {
    let { data: prof, error } = await sb.from("profiles").select("id, business_id, role, full_name").eq("id", user.id).maybeSingle();
    if (error) throw error;
    if (!prof) {
      const meta = user.user_metadata || {};
      const { error: e2 } = await sb.rpc("create_business", {
        p_business_name: meta.business_name || "My electrical business",
        p_full_name: meta.full_name || user.email,
      });
      if (e2) throw e2;
      ({ data: prof } = await sb.from("profiles").select("id, business_id, role, full_name").eq("id", user.id).maybeSingle());
    }
    const session: AppSession = {
      mode: "cloud",
      userId: user.id,
      email: user.email || "",
      name: prof?.full_name || user.email || "",
      role: (prof?.role as Role) || "viewer",
      businessId: prof?.business_id,
    };
    if (cached?.businessId && cached.businessId !== session.businessId) {
      throw new Error("This device holds data for a different business. Export a backup and erase the device first.");
    }
    await setMeta("cloud_profile", session);
    return session;
  } catch (e) {
    if (cached && cached.userId === user.id && !navigator.onLine) return cached; // offline: use cached profile
    if (cached && cached.userId === user.id && e instanceof TypeError) return cached; // network failure
    throw e;
  }
}

// ------------------------------------------------------------------ common
export async function currentSession(): Promise<AppSession | null> {
  if (cloudEnabled) {
    const { data } = await supabase().auth.getSession();
    if (!data.session) return null;
    return (await getMeta<AppSession>("cloud_profile")) || (await loadCloudProfile());
  }
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const { session, lastActive, lockMinutes } = JSON.parse(raw);
    if (lockMinutes > 0 && Date.now() - lastActive > lockMinutes * 60_000) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return session as AppSession;
  } catch {
    return null;
  }
}

/** Called on user activity so the device session only locks when idle. */
export function touchSession() {
  if (cloudEnabled) return;
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return;
  try {
    const v = JSON.parse(raw);
    v.lastActive = Date.now();
    localStorage.setItem(SESSION_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

export function setLockMinutes(minutes: number) {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return;
  try {
    const v = JSON.parse(raw);
    v.lockMinutes = minutes;
    localStorage.setItem(SESSION_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

/** Demo edition only: a password-free owner session that never locks. */
export function startDemoSession() {
  const session: AppSession = { mode: "local", userId: "demo", name: "Demo user", email: "", role: "owner" };
  localStorage.setItem(SESSION_KEY, JSON.stringify({ session, lastActive: Date.now(), lockMinutes: 0 }));
}

export async function signOut() {
  if (cloudEnabled) await supabase().auth.signOut();
  localStorage.removeItem(SESSION_KEY);
}

// ------------------------------------------------------------------ permissions
export type Action = "finance" | "settings" | "edit" | "delete" | "customers";
export function can(role: Role | undefined, action: Action): boolean {
  switch (role) {
    case "owner":
      return true;
    case "office":
      return action !== "settings";
    case "technician":
      return action === "edit"; // limited to assigned jobs (enforced by RLS in cloud mode)
    case "viewer":
      return action === "finance" || action === "customers";
    default:
      return false;
  }
}
