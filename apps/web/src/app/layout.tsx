import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Inter } from "next/font/google";
import { AuthProvider } from "@/components/auth/auth-provider";
import "./globals.css";

const display = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-instrument", display: "swap" });
const sans = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3400";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "NEXUS — One Platform. Infinite Ways to Play.", template: "%s · NEXUS" },
  description:
    "NEXUS réunit des jeux 3D jouables dans le navigateur, développés par un même studio : un compte, une progression, plusieurs univers.",
  openGraph: {
    type: "website",
    siteName: "NEXUS",
    locale: "fr_FR",
    images: [{ url: "/images/games/mini-golf-world.webp", width: 1600, height: 900 }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#08090D", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${display.variable} ${sans.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#contenu"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-ivory focus:px-4 focus:py-2 focus:text-void"
        >
          Aller au contenu
        </a>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
