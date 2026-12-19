import type { Metadata } from "next";
import { Inter, Manrope, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-manrope",
  display: "swap",
});

const devanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SamadhanSetu | Agentic AI-Powered Grievance Redressal",
  description:
    "SamadhanSetu citizen grievance submission, transparent AI triage, tracking, and role-based governance portal.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${manrope.variable} ${devanagari.variable}`}
    >
      <body className="min-h-screen bg-[#F8FAFC] text-[#172B4D] font-sans antialiased selection:bg-[#2563EB]/15 selection:text-[#142B49]">
        {children}
      </body>
    </html>
  );
}
