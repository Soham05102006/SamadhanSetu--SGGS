import React from "react";
import Link from "next/link";
import { Landmark, ShieldCheck } from "lucide-react";

export function PublicFooter() {
  return (
    <footer className="bg-[#0B192C] text-slate-300 border-t border-slate-800 mt-auto no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Brand & Demo Description */}
          <div className="md:col-span-6 space-y-3">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="relative w-9 h-9 rounded-xl bg-[#142B4A] border border-slate-700 flex items-center justify-center">
                <Landmark className="w-4 h-4 text-white" aria-hidden="true" />
                <ShieldCheck
                  className="w-2.5 h-2.5 text-[#0D9488] absolute bottom-1 right-1 bg-[#142B4A] rounded-full"
                  aria-hidden="true"
                />
              </div>
              <div>
                <div className="font-bold text-base text-white tracking-tight leading-none">
                  SamadhanSetu
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Agentic AI-Powered Civic Grievance Redressal
                </div>
              </div>
            </Link>
            <p className="text-xs text-slate-400 leading-relaxed max-w-md">
              Transparent multilingual grievance submission, 6-agent policy-gated AI triage, and traceable case monitoring for Nanded District.
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#142B4A] border border-slate-700 text-[11px] text-slate-300">
              <span>
                Hackathon Demo Portal • Synthetic Nanded district data &amp; mocked dispatch channels. No real government systems are contacted.
              </span>
            </div>
          </div>

          {/* Quick Links */}
          <div className="md:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-6 text-xs">
            <div className="space-y-2.5">
              <div className="font-semibold uppercase tracking-wider text-[11px] text-teal-400">
                Citizen Portal
              </div>
              <ul className="space-y-2 text-slate-300">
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
              <div className="font-semibold uppercase tracking-wider text-[11px] text-teal-400">
                Platform
              </div>
              <ul className="space-y-2 text-slate-300">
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

            <div className="space-y-2.5">
              <div className="font-semibold uppercase tracking-wider text-[11px] text-teal-400">
                Administration
              </div>
              <ul className="space-y-2 text-slate-300">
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
