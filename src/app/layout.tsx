import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en">
      <body className="min-h-screen bg-[#F8FAFC] text-[#172033] antialiased selection:bg-[#2563EB]/15 selection:text-[#142B4A]">
        {children}
      </body>
    </html>
  );
}
