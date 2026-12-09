"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Card, Field, FormActions, MoneyInput, NumberInput, Select, TextArea, TextInput, Toggle, useToast } from "./ui";
import { saveSettings } from "@/lib/settings";
import { useAttachments, useBlobUrl, useSettings } from "@/lib/hooks";
import { addAttachment } from "@/lib/repo";
import { compressImage } from "@/lib/files";
import { formatNumber } from "@/lib/calc";
import { setLockMinutes } from "@/lib/auth";
import type { Settings } from "@/lib/types";
import { DEFAULT_LOGO_URL } from "@/lib/business-profile";

export type SettingsSection = "business" | "tax" | "banking" | "numbering" | "rates" | "terms" | "team" | "branding" | "security";

export function SettingsForm({ sections, onSaved, saveLabel = "Save settings" }: { sections: SettingsSection[]; onSaved?: (s: Settings) => void; saveLabel?: string }) {
  const stored = useSettings();
  const toast = useToast();
  const [s, setS] = useState<Settings>(stored);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [techName, setTechName] = useState("");
  const logos = useAttachments("settings", "business");
  const logo = logos.find((a) => a.id === s.logo_id) || null;
  const logoUrl = useBlobUrl(logo);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!dirty) setS(stored);
  }, [stored, dirty]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    setS((cur) => ({ ...cur, [k]: v }));
    setDirty(true);
  };
  const has = (x: SettingsSection) => sections.includes(x);
  const errors: string[] = [];
  if (has("business") && !s.business_name.trim()) errors.push("Business name is required.");
  if (s.vat_registered && !s.vat_number?.trim()) errors.push("Enter your VAT registration number or switch VAT off.");
  if (s.vat_number && !/^4\d{9}$/.test(s.vat_number.replace(/\s/g, ""))) errors.push("A South African VAT number has 10 digits and starts with 4.");

  async function save() {
    if (errors.length) return toast(errors[0], "error");
    setBusy(true);
    const next = await saveSettings({ ...s, vat_number: s.vat_number?.replace(/\s/g, "") });
    setLockMinutes(next.auto_lock_minutes);
    setDirty(false);
    setBusy(false);
    toast("Settings saved");
    onSaved?.(next);
  }

  return (
    <div className="space-y-4">
      {has("business") && (
        <Card title="Business details">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business name *" htmlFor="bn" className="sm:col-span-2">
              <TextInput id="bn" value={s.business_name} onChange={(e) => set("business_name", e.target.value)} placeholder="e.g. Your Business Name cc" />
            </Field>
            <Field label="Trading as" htmlFor="ta">
              <TextInput id="ta" value={s.trading_as || ""} onChange={(e) => set("trading_as", e.target.value)} />
            </Field>
            <Field label="Company registration number" htmlFor="reg" hint="CIPC number, e.g. 2019/123456/07">
              <TextInput id="reg" value={s.registration_number || ""} onChange={(e) => set("registration_number", e.target.value)} />
            </Field>
            <Field label="Business address" htmlFor="addr" className="sm:col-span-2">
              <TextArea id="addr" rows={3} value={s.address || ""} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <Field label="Contact person" htmlFor="cp">
              <TextInput id="cp" value={s.contact_person || ""} onChange={(e) => set("contact_person", e.target.value)} />
            </Field>
            <Field label="Phone" htmlFor="ph">
              <TextInput id="ph" type="tel" value={s.phone || ""} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field label="Alternative phone" htmlFor="ph2">
              <TextInput id="ph2" type="tel" value={s.phone_alt || ""} onChange={(e) => set("phone_alt", e.target.value)} />
            </Field>
            <Field label="Email" htmlFor="em">
              <TextInput id="em" type="email" value={s.email || ""} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field label="Website" htmlFor="web">
              <TextInput id="web" value={s.website || ""} onChange={(e) => set("website", e.target.value)} />
            </Field>
            <Field label="Supplier / vendor numbers" htmlFor="vendor" className="sm:col-span-2" hint="Printed under your details on quotes and invoices, e.g. GDE or CSD supplier numbers. One per line.">
              <TextArea id="vendor" rows={2} value={s.vendor_numbers || ""} onChange={(e) => set("vendor_numbers", e.target.value)} />
            </Field>
          </div>
        </Card>
      )}

      {has("branding") && (
        <Card title="Logo and branding">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-32 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50">
              {logoUrl ? (
                <img src={logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
              ) : s.use_default_logo !== false ? (
                <img src={DEFAULT_LOGO_URL} alt="Logo" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-xs text-slate-400">No logo</span>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                {logo || s.use_default_logo !== false ? "Change logo" : "Upload logo"}
              </Button>
              {(logo || s.use_default_logo !== false) && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (logo) set("logo_id", null);
                    else set("use_default_logo", false);
                  }}
                >
                  Remove logo
                </Button>
              )}
              {!logo && s.use_default_logo === false && (
                <Button variant="ghost" onClick={() => set("use_default_logo", true)}>
                  Use company logo
                </Button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              data-testid="logo-input"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const blob = f.type === "image/png" ? f : await compressImage(f, 800, 0.9);
                const a = await addAttachment({ entity_type: "settings", entity_id: "business", kind: "logo", blob, file_name: f.name });
                set("logo_id", a.id);
                e.target.value = "";
              }}
            />
          </div>
          <Field label="Document accent colour" htmlFor="brand" className="mt-4" hint="Used on PDF quotes, invoices and reports.">
            <div className="flex items-center gap-3">
              <input id="brand" type="color" value={s.brand_color} onChange={(e) => set("brand_color", e.target.value)} className="h-12 w-16 rounded-lg border border-slate-300" />
              <span className="font-mono text-sm text-slate-600">{s.brand_color}</span>
            </div>
          </Field>
        </Card>
      )}

      {has("tax") && (
        <Card title="Tax and VAT (SARS)">
          <Toggle
            checked={s.vat_registered}
            onChange={(v) => set("vat_registered", v)}
            label="Registered for VAT"
            hint="Only switch on if SARS has registered your business for VAT. Invoices then become Tax Invoices with VAT added."
          />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {s.vat_registered && (
              <>
                <Field label="VAT registration number *" htmlFor="vatno" hint="10 digits starting with 4">
                  <TextInput id="vatno" inputMode="numeric" value={s.vat_number || ""} onChange={(e) => set("vat_number", e.target.value)} />
                </Field>
                <Field label="VAT rate (%)" htmlFor="vatrate" hint="Standard rate is 15%">
                  <NumberInput id="vatrate" value={s.vat_rate} onChange={(v) => set("vat_rate", v)} />
                </Field>
              </>
            )}
            <Field label="Income tax reference number" htmlFor="itr">
              <TextInput id="itr" value={s.income_tax_number || ""} onChange={(e) => set("income_tax_number", e.target.value)} />
            </Field>
          </div>
        </Card>
      )}

      {has("banking") && (
        <Card title="Banking details (shown on invoices)">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bank" htmlFor="bank">
              <TextInput id="bank" value={s.bank_name || ""} onChange={(e) => set("bank_name", e.target.value)} placeholder="e.g. FNB, Capitec, Standard Bank" />
            </Field>
            <Field label="Account holder" htmlFor="acn">
              <TextInput id="acn" value={s.bank_account_name || ""} onChange={(e) => set("bank_account_name", e.target.value)} />
            </Field>
            <Field label="Account number" htmlFor="acno">
              <TextInput id="acno" inputMode="numeric" value={s.bank_account_number || ""} onChange={(e) => set("bank_account_number", e.target.value)} />
            </Field>
            <Field label="Branch code" htmlFor="br">
              <TextInput id="br" inputMode="numeric" value={s.bank_branch_code || ""} onChange={(e) => set("bank_branch_code", e.target.value)} />
            </Field>
            <Field label="Account type" htmlFor="act">
              <Select id="act" value={s.bank_account_type || ""} onChange={(e) => set("bank_account_type", e.target.value)} options={["", "Cheque / Current", "Savings", "Business"]} />
            </Field>
          </div>
        </Card>
      )}

      {has("numbering") && (
        <Card title="Document numbering">
          <div className="grid grid-cols-2 gap-4">
            {(["invoice", "quote", "job", "customer"] as const).map((k) => (
              <div key={k} className="col-span-2 grid grid-cols-2 gap-3 sm:col-span-1">
                <Field label={`${k[0].toUpperCase() + k.slice(1)} prefix`} htmlFor={`${k}-prefix`}>
                  <TextInput id={`${k}-prefix`} value={s[`${k}_prefix`]} onChange={(e) => set(`${k}_prefix`, e.target.value)} />
                </Field>
                <Field label="Next number" htmlFor={`${k}-next`} hint={`Next: ${formatNumber(s[`${k}_prefix`], s[`${k}_next`], s.number_padding)}`}>
                  <NumberInput id={`${k}-next`} value={s[`${k}_next`]} onChange={(v) => set(`${k}_next`, Math.max(1, Math.floor(v)))} />
                </Field>
              </div>
            ))}
            <Field label="Digits" htmlFor="pad">
              <NumberInput id="pad" value={s.number_padding} onChange={(v) => set("number_padding", Math.min(8, Math.max(1, Math.floor(v))))} />
            </Field>
          </div>
        </Card>
      )}

      {has("rates") && (
        <Card title="Rates and defaults">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Standard labour rate (per hour)" htmlFor="lr">
              <MoneyInput id="lr" value={s.labour_rate} onChange={(v) => set("labour_rate", v)} />
            </Field>
            <Field label="Internal labour cost (per hour)" htmlFor="lcr" hint="What labour costs you (wages). Used for job profit; never shown to customers.">
              <MoneyInput id="lcr" value={s.labour_cost_rate} onChange={(v) => set("labour_cost_rate", v)} />
            </Field>
            <Field label="Standard call-out fee" htmlFor="co">
              <MoneyInput id="co" value={s.call_out_fee} onChange={(v) => set("call_out_fee", v)} />
            </Field>
            <Field label="Default material markup (%)" htmlFor="mk">
              <NumberInput id="mk" value={s.material_markup} onChange={(v) => set("material_markup", v)} />
            </Field>
            <Field label="Invoice payment terms (days)" htmlFor="ptd">
              <NumberInput id="ptd" value={s.payment_terms_days} onChange={(v) => set("payment_terms_days", Math.max(0, Math.floor(v)))} />
            </Field>
            <Field label="Quotation valid for (days)" htmlFor="qvd">
              <NumberInput id="qvd" value={s.quote_validity_days} onChange={(v) => set("quote_validity_days", Math.max(1, Math.floor(v)))} />
            </Field>
          </div>
        </Card>
      )}

      {has("terms") && (
        <Card title="Document text">
          <div className="space-y-4">
            <Field label="Payment terms" htmlFor="ptt">
              <TextArea id="ptt" rows={2} value={s.payment_terms_text} onChange={(e) => set("payment_terms_text", e.target.value)} />
            </Field>
            <Field label="Quotation terms and conditions" htmlFor="qt">
              <TextArea id="qt" rows={4} value={s.quote_terms} onChange={(e) => set("quote_terms", e.target.value)} />
            </Field>
            <Field label="Invoice terms" htmlFor="it">
              <TextArea id="it" rows={3} value={s.invoice_terms} onChange={(e) => set("invoice_terms", e.target.value)} />
            </Field>
          </div>
        </Card>
      )}

      {has("team") && (
        <Card title="Technicians">
          <p className="mb-3 text-sm text-slate-500">Names you can assign to jobs. (User logins with roles are managed in cloud mode.)</p>
          <ul className="mb-3 space-y-2">
            {s.technicians.map((t) => (
              <li key={t} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <span className="font-medium">{t}</span>
                <button type="button" className="text-sm font-medium text-red-600" onClick={() => set("technicians", s.technicians.filter((x) => x !== t))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <TextInput aria-label="Technician name" placeholder="Technician name" value={techName} onChange={(e) => setTechName(e.target.value)} />
            <Button
              variant="secondary"
              onClick={() => {
                const n = techName.trim();
                if (n && !s.technicians.includes(n)) set("technicians", [...s.technicians, n]);
                setTechName("");
              }}
            >
              Add
            </Button>
          </div>
        </Card>
      )}

      {has("security") && (
        <Card title="Security">
          <Field label="Lock the app after inactivity (minutes)" htmlFor="lock" hint="0 = never lock (not recommended on a shared phone).">
            <NumberInput id="lock" value={s.auto_lock_minutes} onChange={(v) => set("auto_lock_minutes", Math.max(0, Math.floor(v)))} />
          </Field>
        </Card>
      )}

      {errors.length > 0 && dirty && (
        <ul className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <FormActions>
        <Button className="flex-1" onClick={save} busy={busy} disabled={!dirty && !onSaved}>
          {saveLabel}
        </Button>
      </FormActions>
    </div>
  );
}
