import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cielora AI — One Adaptive Growth Agent for Omnichannel Marketing",
  description:
    "Cielora is one AI marketing agent that morphs into whoever your business needs and splits into a whole team across WhatsApp, Social Media, Paid Ads, Email, SMS, and CRM.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/fonts/BagelFatOne-Regular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/Figtree-Variable.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
