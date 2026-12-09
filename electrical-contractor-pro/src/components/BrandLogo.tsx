import { BRAND_LOGO_DARK, BRAND_LOGO_PAPER, asset } from "@/lib/deploy";
import { cx } from "./ui";

/** The full Prosperous Initiative Minds logo: silver letters at night, dark letters by day. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cx("block", className)}>
      <img src={asset(BRAND_LOGO_DARK)} alt="Prosperous Initiative Minds" className="logo-night block h-auto w-full" />
      <img src={asset(BRAND_LOGO_PAPER)} alt="Prosperous Initiative Minds" className="logo-day block h-auto w-full" />
    </span>
  );
}
