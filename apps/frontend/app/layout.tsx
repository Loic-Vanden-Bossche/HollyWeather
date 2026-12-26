import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "../src/styles/globals.css";

export const metadata: Metadata = {
  applicationName: "HollyWeather",
  title: "HollyWeather · Météo et station",
  description: "Prévisions locales, radar des précipitations et mesures en direct de la station intérieure.",
  appleWebApp: { capable: true, title: "HollyWeather", statusBarStyle: "black" },
  icons: {
    icon: { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0c1421",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body>{children}</body>
    </html>
  );
}
