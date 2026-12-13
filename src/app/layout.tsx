import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SamadhanSetu | Agentic Grievance Redressal",
  description:
    "SamadhanSetu citizen grievance submission, tracking, and role-based staff redressal portal (HackFusion Demo).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4f9f6] text-[#102a1e] antialiased">
        {children}
      </body>
    </html>
  );
}

