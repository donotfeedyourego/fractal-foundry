"use client";
import { useAttachments, useBlobUrl, useSettings } from "@/lib/hooks";
import { cx } from "./ui";

/** The company mark: the uploaded logo, or the company initial on a warm orb. */
export function BrandMark({ size = 48, className }: { size?: number; className?: string }) {
  const s = useSettings();
  const logos = useAttachments("settings", "business");
  const logo = logos.find((a) => a.id === s.logo_id) || null;
  const url = useBlobUrl(logo);
  const initial = (s.business_name || "E").trim().charAt(0).toUpperCase();
  return (
    <span
      className={cx("relative flex shrink-0 items-center justify-center overflow-hidden rounded-full", className)}
      style={{
        width: size,
        height: size,
        background: url ? "rgba(255,255,255,0.92)" : "radial-gradient(circle at 30% 25%, #ffb27a, #e8692a 55%, #b9461a)",
        boxShadow: "0 8px 22px -6px rgba(232,105,42,0.6), inset 0 1px 1px rgba(255,255,255,0.45)",
      }}
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full object-contain p-1" />
      ) : (
        <span className="font-semibold text-white" style={{ fontSize: size * 0.46 }}>
          {initial}
        </span>
      )}
    </span>
  );
}
