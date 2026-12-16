import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./globals.css";
import { AppProvider } from "@/components/provider";
import { WalletWelcome } from "@/components/wallet-welcome";
import { BRAND } from "@/brand";
import { Anuphan, Geist, Geist_Mono } from "next/font/google";

// Geist is the product font (variable, self-hosted by Next.js). Inter, already bundled above,
// is the fallback if Geist can't load; then the system UI font.
const sansFont = Geist({ subsets: ["latin"], display: "swap", variable: "--font-sans", fallback: ["Inter", "system-ui", "sans-serif"] });
// Addresses, hashes, tickers and small uppercase labels.
const monoFont = Geist_Mono({ subsets: ["latin"], display: "swap", variable: "--font-mono", fallback: ["ui-monospace", "SFMono-Regular", "Consolas", "monospace"] });
// Same wordmark face as dexponent.com's navbar logo (the logo only).
const brandFont = Anuphan({ subsets: ["latin"], weight: ["500"], display: "swap", variable: "--font-brand" });
export const metadata: Metadata = {
  title: "Dexponent — Launch, raise and run onchain funds",
  description:
    "Create, launch, manage, and explore transparent onchain Farms.",
  // icons of the active logo version (@/brand)
  icons: { icon: [{ url: BRAND.mark, type: "image/svg+xml" }], apple: [{ url: BRAND.appIcon180, sizes: "180x180" }] },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${sansFont.variable} ${monoFont.variable} ${brandFont.variable}`}>
      <body>
        <AppProvider>
          {children}
          <WalletWelcome />
        </AppProvider>
      </body>
    </html>
  );
}
