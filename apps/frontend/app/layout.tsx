import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "../src/styles/globals.css";

export const metadata: Metadata = {
  title: "HollyWeather · Station intérieure",
  description: "Mesures en direct de la station environnementale de la chambre.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
