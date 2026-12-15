import React from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  Lock,
  Search,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { listDepartments } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export default function PublicLandingPage() {
  const departments = listDepartments();
  return (
    <div className="min-h-screen flex flex-col bg-[#f4f9f6]">
      <PublicNavbar activePath="home" />

      {/* Hero Section */}
      <section className="bg-white border-b border-[#cde4d8]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="max-w-3xl space-y-5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#e8f5ee] text-[#143d2b] text-xs font-semibold border border-[#cde4d8]">
              Nanded District Civic Grievance Redressal (Demo)
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#102a1e] tracking-tight leading-tight">
              Report local civic issues clearly and track every step to resolution.
            </h1>
            <p className="text-base text-[#2f4f3f] leading-relaxed">
              SamadhanSetu helps citizens submit complaints in English, Hindi, or Marathi, review the suggested department before submitting, and follow progress with a traceable Grievance ID.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                href="/citizen?tab=submit"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-sm font-semibold shadow-sm transition"
              >
                <FileText className="w-4 h-4" />
                Submit a Complaint
              </Link>
              <Link
                href="/citizen?tab=track"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] border border-[#cde4d8] text-sm font-semibold transition"
              >
                <Search className="w-4 h-4" />
                Track a Complaint
              </Link>
              <Link
                href="/departments"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] text-sm font-semibold transition"
              >
                <Building2 className="w-4 h-4" />
                Browse 20 Departments
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold text-[#102a1e]">How It Works</h2>
          <p className="text-sm text-[#2f4f3f] mt-1">
            Three straightforward steps from reporting an issue to resolution.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#e8f5ee] text-[#143d2b] font-bold flex items-center justify-center">
              1
            </div>
            <h3 className="font-bold text-base text-[#102a1e]">Submit</h3>
            <p className="text-sm text-[#2f4f3f] leading-relaxed">
              Describe your civic issue by typing or speaking in English, Hindi, or Marathi, set your taluka and locality, and optionally attach photos or PDFs.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#e8f5ee] text-[#143d2b] font-bold flex items-center justify-center">
              2
            </div>
            <h3 className="font-bold text-base text-[#102a1e]">Review</h3>
            <p className="text-sm text-[#2f4f3f] leading-relaxed">
              Confirm the suggested category and responsible department before final submission. Sensitive or unclear cases are always routed for human review.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#e8f5ee] text-[#143d2b] font-bold flex items-center justify-center">
              3
            </div>
            <h3 className="font-bold text-base text-[#102a1e]">Track</h3>
            <p className="text-sm text-[#2f4f3f] leading-relaxed">
              Follow your case status anytime with your Grievance ID, respond if an officer requests more details, or request a review if needed.
            </p>
          </div>
        </div>
      </section>

      {/* Connected 20 Departments */}
      <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-[#102a1e]">Connected District Departments ({departments.length})</h2>
            <p className="text-xs text-[#2f4f3f]">
              Click any department to open its dedicated grievance page, policy rules, and live queue.
            </p>
          </div>
          <Link
            href="/departments"
            className="text-xs font-semibold text-[#143d2b] hover:underline"
          >
            Open Full Directory →
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
          {departments.map((d) => (
            <Link
              key={d.department_id}
              href={`/departments/${d.department_id}`}
              className="bg-white rounded-xl border border-[#cde4d8] p-3 hover:border-[#143d2b] hover:bg-[#e8f5ee]/50 transition"
            >
              <div className="text-[11px] font-mono font-bold text-[#143d2b]">{d.department_id}</div>
              <div className="text-xs font-semibold text-[#102a1e] mt-0.5 line-clamp-2">
                {d.department_name}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Compact Trust & Safety Section */}
      <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14">
        <div className="bg-[#e8f5ee] rounded-2xl border border-[#cde4d8] p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="flex items-start gap-3">
            <Globe className="w-5 h-5 text-[#143d2b] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm text-[#102a1e]">Multilingual Access</h3>
              <p className="text-xs text-[#2f4f3f] mt-1 leading-relaxed">
                Submit in English, Hindi, or Marathi. Your original complaint text is preserved verbatim.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#143d2b] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm text-[#102a1e]">Privacy &amp; Sensitive Care</h3>
              <p className="text-xs text-[#2f4f3f] mt-1 leading-relaxed">
                Sensitive reports hide citizen identity automatically and never auto-close without human review.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#143d2b] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm text-[#102a1e]">Individual Traceability</h3>
              <p className="text-xs text-[#2f4f3f] mt-1 leading-relaxed">
                Every citizen receives a separate Grievance ID and status timeline, even for shared incidents.
              </p>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
