import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "UtpadonIndex — Verified Manufacturing Intelligence for Bangladesh",
    template: "%s | UtpadonIndex",
  },
  description:
    "Ground-truth verified Bangladesh factory registry, offline Field Agent PWA, Admin OCR audit desk, B2B Vendor lead portal (BDT), and Global Buyer AI RFQ sourcing portal (USD).",
  manifest: "/manifest.json",
  applicationName: "UtpadonIndex",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "UtpadonIndex",
  },
};

export const viewport: Viewport = {
  themeColor: "#047857",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased text-[#0d1b16] bg-[#f6f8f7]">
        {children}
      </body>
    </html>
  );
}
