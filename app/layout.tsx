import type { Metadata } from "next";
import localFont from "next/font/local";
import SiteTopBar from "@/components/layout/SiteTopBar";
import "./globals.css";

const workSans = localFont({
  src: "./fonts/WorkSans-VariableFont_wght.ttf",
  variable: "--font-work-sans",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ReleaseBud",
  description: "ReleaseBud helps musicians build their artist identity and manage music releases.",
  metadataBase: new URL("https://releasebud.com"),
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.svg",
    apple: [
      { url: "/apple-touch-icon.svg", type: "image/svg+xml" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${workSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SiteTopBar />
        {children}
      </body>
    </html>
  );
}
