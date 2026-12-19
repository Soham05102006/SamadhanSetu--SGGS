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

const OFFICER_THEME_BOOT_SCRIPT = `(function(){try{var p=window.location.pathname;if(/^\\/(admin|staff)(\\/|$)/.test(p)&&localStorage.getItem("samadhan_officer_theme")==="dark"){document.documentElement.dataset.officerTheme="dark";}else{delete document.documentElement.dataset.officerTheme;}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${manrope.variable} ${devanagari.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: OFFICER_THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[#F8FAFC] text-[#172B4D] font-sans antialiased selection:bg-[#2563EB]/15 selection:text-[#142B49]">
        {children}
      </body>
    </html>
  );
}
