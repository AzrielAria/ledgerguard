import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  variable: "--font-ibm-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "LedgerGuard — Payment Reliability & Observability Studio",
    template: "%s · LedgerGuard",
  },
  description:
    "Interactive payment reliability sandbox with double-entry accounting, race-safe Idempotency-Key coalescing, Transaction Trace Explorer, and HMAC-SHA256 webhook verification.",
};

export const viewport: Viewport = {
  themeColor: "#EEF2F0",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} h-full`}
    >
      <body className="min-h-full flex flex-col bg-ground text-ink font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
