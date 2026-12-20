import React from "react";
import Image from "next/image";
import Link from "next/link";

export function LandingFooter() {
  return (
    <footer className="bg-[#1B1612] text-[#FDF8F3] border-t border-[#2E2620]">
      <div className="max-w-[1440px] mx-auto px-6 md:px-16 xl:px-32 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs">
        <div className="flex items-center gap-3">
          <Image
            src="/images/landing/samadhansetu-round-logo.png"
            alt="SamadhanSetu logo"
            width={32}
            height={32}
            className="w-8 h-8 rounded-full object-contain shrink-0"
          />
          <div>
            <p className="font-semibold text-[#FDF8F3]">
              SamadhanSetu • Demo project – Nanded District
            </p>
            <p className="text-[#C8BDB2]">
              Agentic AI Civic Grievance Redressal • English · हिंदी · मराठी
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-[#C8BDB2]">
          <Link href="/citizen?tab=help" className="hover:text-[#FDF8F3] transition-colors">
            How It Works
          </Link>
          <Link href="/departments" className="hover:text-[#FDF8F3] transition-colors">
            Departments
          </Link>
          <Link href="/citizen?tab=track" className="hover:text-[#FDF8F3] transition-colors">
            Track Complaint
          </Link>
          <Link href="/citizen?tab=submit" className="hover:text-[#FDF8F3] transition-colors">
            Submit Complaint
          </Link>
          <Link href="/citizen?tab=help" className="hover:text-[#FDF8F3] transition-colors">
            About Us
          </Link>
        </div>
      </div>
    </footer>
  );
}
