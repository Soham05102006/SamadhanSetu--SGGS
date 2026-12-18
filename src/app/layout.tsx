import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: OFFICER_THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[#F8FAFC] text-[#172033] antialiased selection:bg-[#2563EB]/15 selection:text-[#142B4A]">
        {children}
      </body>
    </html>
  );
}
