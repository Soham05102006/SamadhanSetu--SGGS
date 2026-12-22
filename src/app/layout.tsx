import type { Metadata } from "next";
import { Inter, Noto_Sans_Devanagari, Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-playfair",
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

const THEME_BOOT_SCRIPT = `(function(){try{var p=window.location.pathname;var t=localStorage.getItem("samadhansetu_theme");var ot=localStorage.getItem("samadhan_officer_theme");var isDark=t==="dark"||(!t&&ot==="dark");if(isDark){document.documentElement.dataset.theme="dark";document.documentElement.style.colorScheme="dark";}else{delete document.documentElement.dataset.theme;document.documentElement.style.colorScheme="light";}if(/^\\/(admin|staff)(\\/|$)/.test(p)&&isDark){document.documentElement.dataset.officerTheme="dark";}else{delete document.documentElement.dataset.officerTheme;}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jakarta.variable} ${playfair.variable} ${devanagari.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[#F7F8FA] text-[#17212B] font-sans antialiased selection:bg-[#173B5E]/15 selection:text-[#17212B]">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
