import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "E-Learning IAI Sukabumi", template: "%s | E-Learning IAI Sukabumi" },
  description: "Sistem pembelajaran daring Institut Agama Islam Sukabumi",
  icons: { icon: "/logo-iais.png" },
};

export const viewport: Viewport = { themeColor: "#139146" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
