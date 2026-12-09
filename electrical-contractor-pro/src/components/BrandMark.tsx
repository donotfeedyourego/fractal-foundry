"use client";
import { BRANDED, BRAND_MARK, asset } from "@/lib/deploy";
import { useAttachments, useBlobUrl, useSettings } from "@/lib/hooks";
import { cx } from "./ui";

/** The company mark: the uploaded logo, or the company initial on a warm orb. */
export function BrandMark({ size = 48, className }: { size?: number; className?: string }) {
  const s = useSettings();
  const logos = useAttachments("settings", "business");
  const logo = logos.find((a) => a.id === s.logo_id) || null;
  const url = useBlobUrl(logo);
  const initial = (s.business_name || "E").trim().charAt(0).toUpperCase();
  // The full app shows the company's built-in mark unless the owner uploads a different logo.
  const builtIn = !url && BRANDED;
  return (
    <span
      className={cx("relative flex shrink-0 items-center justify-center overflow-hidden rounded-full", className)}
      style={{
        width: size,
        height: size,
        background: url ? "rgba(255,255,255,0.92)" : builtIn ? "#0b0b0c" : "radial-gradient(circle at 30% 25%, var(--accent-from), var(--accent-to) 75%)",
        boxShadow: builtIn
          ? "0 8px 22px -8px rgba(214,166,40,0.55), inset 0 0 0 1px rgba(232,205,130,0.28)"
          : "0 8px 22px -6px var(--accent-glow), inset 0 1px 1px rgba(255,255,255,0.45)",
      }}
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full object-contain p-1" />
      ) : builtIn ? (
        <img src={asset(BRAND_MARK)} alt="" className="h-full w-full object-contain" style={{ padding: size * 0.14 }} />
      ) : (
        <span className="font-semibold text-[var(--accent-ink)]" style={{ fontSize: size * 0.46 }}>
          {initial}
        </span>
      )}
    </span>
  );
}
