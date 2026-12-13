import React from "react";
import Link from "next/link";

export function PublicFooter() {
  return (
    <footer className="bg-[#143d2b] text-[#cde4d8] border-t border-[#236145] mt-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
        <div className="space-y-1">
          <div className="font-bold text-sm text-white">SamadhanSetu</div>
          <p className="text-[#a3d1ba]">
            Hackathon Demo Portal • Synthetic Nanded district data &amp; mocked dispatch channels. No real government systems are contacted.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 font-semibold text-[#e8f5ee]">
          <Link href="/" className="hover:underline">
            Home
          </Link>
          <Link href="/citizen?tab=submit" className="hover:underline">
            Submit Complaint
          </Link>
          <Link href="/citizen?tab=track" className="hover:underline">
            Track Complaint
          </Link>
          <Link href="/login" className="hover:underline">
            Demo Sign-In
          </Link>
        </div>
      </div>
    </footer>
  );
}

