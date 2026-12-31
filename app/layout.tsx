import type { Metadata } from "next";
import localFont from "next/font/local";
import { ModeIndicator } from "@/components/ModeIndicator";
import { TopNav } from "@/components/TopNav";
import { isTriageEnabled } from "@/lib/auth/config";
import "./globals.css";

// The three typefaces are self-hosted from their npm font packages
// (Latin subset), so `next build` never has to reach a font CDN.
const dmSans = localFont({
  src: "../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
  weight: "100 1000",
  style: "normal",
  variable: "--font-dm-sans",
  display: "swap",
});

const libreBaskerville = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/libre-baskerville/files/libre-baskerville-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/libre-baskerville/files/libre-baskerville-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-libre-baskerville",
  display: "swap",
});

const playfairDisplay = localFont({
  src: "../node_modules/@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2",
  weight: "400 900",
  style: "normal",
  variable: "--font-playfair-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Knot Shore Portal",
  description: "Portal for the analytics platform of Knot Shore Grocery, a fictional chain.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${libreBaskerville.variable} ${playfairDisplay.variable}`}
    >
      <body className="min-h-screen flex flex-col bg-background text-foreground antialiased">
        {/* The first stop for the Tab key: jumps past the header to the page itself. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-md focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-ring"
        >
          Skip to main content
        </a>
        {/* Read while the page is built; the same for every visitor, so public pages stay static. */}
        <TopNav showSignIn={isTriageEnabled()} />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <footer className="border-t border-border bg-card">
          <div className="mx-auto max-w-7xl px-6 py-4 flex items-center justify-between text-sm text-muted-foreground">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-base text-brand-deep-navy">
                Knot Shore Grocery
              </span>
            </div>
            <ModeIndicator />
          </div>
        </footer>
      </body>
    </html>
  );
}
