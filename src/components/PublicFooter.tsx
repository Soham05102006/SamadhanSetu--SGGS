import React from "react";
import Image from "next/image";
import Link from "next/link";

export function PublicFooter() {
  return (
    <footer className="bg-[#142B40] text-[#F6F8FA] border-t border-[#1C3A53] mt-auto no-print">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Column 1: Brand & Disclaimer */}
          <div className="md:col-span-5 space-y-3.5">
            <Link href="/" className="inline-flex items-center gap-3 group">
              <div className="h-10 w-12 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
                <Image
                  src="/brand/samadhansetu-mark.png"
                  alt="SamadhanSetu Official Logo"
                  width={44}
                  height={28}
                  className="h-7 w-auto object-contain"
                />
              </div>
              <div>
                <div className="font-heading font-bold text-[15px] text-[#F6F8FA] tracking-tight leading-none">
                  SamadhanSetu
                </div>
                <div className="text-[11px] text-[#B8C7D6] mt-1">
                  समाधान सेतु • Demo project – Nanded District
                </div>
              </div>
            </Link>

            <p className="text-xs text-[#B8C7D6] leading-relaxed max-w-sm">
              Transparent multilingual grievance submission, 6-agent policy-gated AI triage, and traceable case monitoring for Nanded District.
            </p>

            <div className="rounded-[10px] bg-[#1C3A53] border border-white/10 px-3.5 py-2.5 text-[11px] text-[#F6F8FA]/90 leading-relaxed max-w-sm">
              Hackathon Demo Portal • Synthetic Nanded district data &amp; mocked dispatch channels. No real government systems are connected.
            </div>
          </div>

          {/* Columns 2, 3, 4 */}
          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-6 text-xs">
            <div className="space-y-3">
              <div className="font-semibold uppercase tracking-wider text-[11px] text-[#E59866]">
                CITIZEN PORTAL
              </div>
              <ul className="space-y-2.5 text-[#F6F8FA]/90">
                <li>
                  <Link href="/citizen?tab=submit" className="hover:text-white hover:underline transition-colors">
                    Submit Complaint
                  </Link>
                </li>
                <li>
                  <Link href="/citizen?tab=track" className="hover:text-white hover:underline transition-colors">
                    Track Complaint
                  </Link>
                </li>
                <li>
                  <Link href="/citizen?tab=help" className="hover:text-white hover:underline transition-colors">
                    Help &amp; Support
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-semibold uppercase tracking-wider text-[11px] text-[#E59866]">
                PLATFORM
              </div>
              <ul className="space-y-2.5 text-[#F6F8FA]/90">
                <li>
                  <Link href="/" className="hover:text-white hover:underline transition-colors">
                    Home
                  </Link>
                </li>
                <li>
                  <Link href="/departments" className="hover:text-white hover:underline transition-colors">
                    Departments
                  </Link>
                </li>
                <li>
                  <Link href="/citizen?tab=help" className="hover:text-white hover:underline transition-colors">
                    How It Works
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-semibold uppercase tracking-wider text-[11px] text-[#E59866]">
                ADMINISTRATION
              </div>
              <ul className="space-y-2.5 text-[#F6F8FA]/90">
                <li>
                  <Link href="/login" className="hover:text-white hover:underline transition-colors">
                    Demo Sign-In
                  </Link>
                </li>
                <li>
                  <Link href="/staff" className="hover:text-white hover:underline transition-colors">
                    Staff Workbench
                  </Link>
                </li>
                <li>
                  <Link href="/admin" className="hover:text-white hover:underline transition-colors">
                    Admin Command Center
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
