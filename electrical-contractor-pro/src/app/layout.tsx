import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { DEMO, asset } from "@/lib/deploy";

export const metadata: Metadata = {
  title: DEMO ? "Electrical Contractor Pro – Demo" : "Electrical Contractor Pro",
  description: "Jobs, quotes, invoices, expenses and customers for an electrical contracting business.",
  manifest: asset("/manifest.webmanifest"),
  appleWebApp: { capable: true, title: "Contractor Pro", statusBarStyle: "black-translucent" },
  icons: { icon: asset("/icons/icon-192.png"), apple: asset("/icons/apple-touch-icon.png") },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f1b33",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-ZA">
      <body className="antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
