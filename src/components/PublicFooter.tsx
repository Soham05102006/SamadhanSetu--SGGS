import React from "react";
import Link from "next/link";
import { Landmark, ShieldCheck } from "lucide-react";

export function PublicFooter() {
  return (
    <footer className="bg-[#0f3323] text-[#cde4d8] border-t border-emerald-900/70 mt-auto no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Brand & Demo Description */}
          <div className="md:col-span-6 space-y-3">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="relative w-9 h-9 rounded-xl bg-[#1b4d36] border border-emerald-400/30 flex items-center justify-center">
                <Landmark className="w-4 h-4 text-emerald-200" aria-hidden="true" />
                <ShieldCheck
                  className="w-2.5 h-2.5 text-emerald-400 absolute bottom-1 right-1 bg-[#1b4d36] rounded-full"
                  aria-hidden="true"
                />
              </div>
              <div>
                <div className="font-bold text-base text-white tracking-tight leading-none">
                  SamadhanSetu
                </div>
                <div className="text-[11px] text-emerald-200/80 mt-0.5">
                  Agentic AI-Powered Civic Grievance Redressal
                </div>
              </div>
            </Link>
            <p className="text-xs text-[#a3d1ba] leading-relaxed max-w-md">
              Transparent multilingual grievance submission, policy-verified AI triage, and traceable case monitoring for Nanded District.
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0a2318] border border-emerald-800/70 text-[11px] text-emerald-200">
              <span>
                Hackathon Demo Portal • Synthetic Nanded district data &amp; mocked dispatch channels. No real government systems are contacted.
              </span>
            </div>
          </div>

          {/* Quick Links */}
          <div className="md:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-6 text-xs">
            <div className="space-y-2.5">
              <div className="font-bold uppercase tracking-wider text-[11px] text-emerald-300">
                Citizen Portal
              </div>
              <ul className="space-y-2 text-[#e8f5ee]">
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

            <div className="space-y-2.5">
              <div className="font-bold uppercase tracking-wider text-[11px] text-emerald-300">
                Directory
              </div>
              <ul className="space-y-2 text-[#e8f5ee]">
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
                  <Link href="/#how-it-works" className="hover:text-white hover:underline transition-colors">
                    How It Works
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <div className="font-bold uppercase tracking-wider text-[11px] text-emerald-300">
                Staff Access
              </div>
              <ul className="space-y-2 text-[#e8f5ee]">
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
              </ul>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
