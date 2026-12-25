import type { Metadata } from "next";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Playfair+Display:wght@600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap";

export const metadata: Metadata = {
  title: "SamadhanSetu | Agentic AI-Powered Grievance Redressal",
  description:
    "SamadhanSetu citizen grievance submission, transparent AI triage, tracking, and role-based governance portal.",
};

const THEME_AND_FONT_BOOT_SCRIPT = `(function(){try{var p=window.location.pathname;var t=localStorage.getItem("samadhansetu_theme");var ot=localStorage.getItem("samadhan_officer_theme");var isDark=t==="dark"||(!t&&ot==="dark");if(isDark){document.documentElement.dataset.theme="dark";document.documentElement.style.colorScheme="dark";}else{delete document.documentElement.dataset.theme;document.documentElement.style.colorScheme="light";}if(/^\\/(admin|staff)(\\/|$)/.test(p)&&isDark){document.documentElement.dataset.officerTheme="dark";}else{delete document.documentElement.dataset.officerTheme;}}catch(e){}try{var l=document.getElementById("samadhan-google-fonts");if(!l){l=document.createElement("link");l.id="samadhan-google-fonts";l.rel="stylesheet";l.media="print";l.href=${JSON.stringify(GOOGLE_FONTS_URL)};l.onload=function(){this.media="all";};document.head.appendChild(l);}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: THEME_AND_FONT_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[#F7F8FA] text-[#17212B] font-sans antialiased selection:bg-[#173B5E]/15 selection:text-[#17212B]">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
