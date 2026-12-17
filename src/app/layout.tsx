import type { Metadata, Viewport } from "next";
import "./globals.css";
import { origin } from "@/lib/catalogue-seed";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
  themeColor: "#07080a",
};
export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: { default: "Hot Beam Productions", template: "%s | Hot Beam Productions" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
