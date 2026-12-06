import type { Metadata } from "next";
import { AppShell } from "@/components/shell";
import { GarageProvider } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "AutoLog",
  description: "A car maintenance log that stays in this browser, with receipt photos and on-device text suggestions.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <GarageProvider>
          <AppShell>{children}</AppShell>
        </GarageProvider>
      </body>
    </html>
  );
}
