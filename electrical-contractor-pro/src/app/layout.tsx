import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { APP_NAME, DEMO, asset } from "@/lib/deploy";
import { THEME_BOOT } from "@/lib/theme";

export const metadata: Metadata = {
  title: DEMO ? "Electrical Contractor Pro – Demo" : APP_NAME,
  description: "Jobs, quotes, invoices, expenses and customers for an electrical contracting business.",
  manifest: asset("/manifest.webmanifest"),
  appleWebApp: { capable: true, title: APP_NAME === "Electrical Contractor Pro" ? "Contractor Pro" : "Contractor Lite", statusBarStyle: "black-translucent" },
  icons: { icon: asset("/icons/icon-192.png"), apple: asset("/icons/apple-touch-icon.png") },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0d0b0a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-ZA" data-theme="night" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
