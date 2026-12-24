import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
import "@fontsource-variable/space-grotesk";
import "./globals.css";
import { I18nProvider } from "@/i18n/provider";
import { getServerLocale } from "@/i18n/server";
import { ToastProvider } from "@/components/ui/toast";
import { Atmosphere } from "@/components/layout/atmosphere";
import { NetworkStatus } from "@/components/layout/network-status";

export const viewport: Viewport = {
  themeColor: "#f2f1ee",
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const isDe = locale === "de";
  return {
    title: isDe
      ? "PostAI — Brief versenden ohne Drucker | CollaBrains"
      : "PostAI — Brief versturen zonder printer | CollaBrains",
    description: isDe
      ? "Kein Drucker? Keine Postfiliale? Lade dein Dokument hoch, wir drucken und versenden deinen Brief mit Deutsche Post und PostNL. Du prüfst erst den Probedruck. Ab 4,95 € inkl. MwSt."
      : "Geen printer? Geen postkantoor? Upload je document, wij printen en versturen je brief via Deutsche Post en PostNL. Jij controleert eerst de drukproef. Vanaf €4,95 incl. btw.",
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "PostAI",
    },
    other: {
      "apple-mobile-web-app-capable": "yes",
    },
    icons: {
      icon: [
        { url: "/logo/icons/icon-192.png", type: "image/png", sizes: "192x192" },
        { url: "/logo/icons/icon-512.png", type: "image/png", sizes: "512x512" },
      ],
      apple: [{ url: "/logo/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getServerLocale();

  return (
    <html lang={locale} data-scroll-behavior="smooth">
      <body className="min-h-screen bg-canvas font-sans text-ink-2 antialiased">
        <Atmosphere />
        <I18nProvider initialLocale={locale}>
          <NetworkStatus />
          <ToastProvider>{children}</ToastProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
