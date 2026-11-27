import type { Metadata, Viewport } from "next";
import "@fontsource/montserrat/400.css";
import "@fontsource/montserrat/500.css";
import "@fontsource/montserrat/600.css";
import "@fontsource/montserrat/700.css";
import "@fontsource/anton/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Futurex Exhibitor Connect", template: "%s · Futurex Exhibitor Connect" },
  description: "Private operations portal for confirmed exhibitors of the 5th Odisha Mining & Infrastructure International Expo 2027.",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#202222", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
