import "@fontsource-variable/roboto/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./globals.css";
import "./print.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

// Rendered per request so that scripts receive the Content-Security-Policy nonce.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Parchi",
  description:
    "Messy medical paperwork in, a structured record traced to its sources out.",
  icons: { icon: "data:," },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <noscript>
          <p>Parchi requires JavaScript. Enable it and reload the page.</p>
        </noscript>
        {children}
      </body>
    </html>
  );
}
