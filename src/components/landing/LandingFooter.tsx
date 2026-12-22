"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { NAV_COPY, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";

const FOOTER_SUBTEXT: Record<LangCode, { title: string; subtitle: string }> = {
  en: {
    title: "SamadhanSetu • Nanded District Civic Portal",
    subtitle: "Agentic AI Civic Grievance Redressal • English · हिंदी · मराठी",
  },
  hi: {
    title: "समाधानसेतु • नांदेड़ जिला नागरिक पोर्टल",
    subtitle: "एजेंटिक एआई जन-शिकायत निवारण • English · हिंदी · मराठी",
  },
  mr: {
    title: "समाधानसेतू • नांदेड जिल्हा नागरी पोर्टल",
    subtitle: "एजेंटिक एआय नागरी तक्रार निवारण • English · हिंदी · मराठी",
  },
};

export function LandingFooter({ lang: propLang }: { lang?: LangCode }) {
  const [portalLang] = usePortalLang();
  const activeLang = propLang ?? portalLang;
  const navT = NAV_COPY[activeLang];
  const sub = FOOTER_SUBTEXT[activeLang];

  return (
    <footer className="bg-[#1B1612] text-[#FDF8F3] border-t border-[#2E2620]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-12 xl:px-24 py-7 sm:py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 sm:gap-6 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <Image
            src="/images/landing/samadhansetu-round-logo.png"
            alt="SamadhanSetu logo"
            width={32}
            height={32}
            className="w-8 h-8 rounded-full object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="font-semibold text-[#FDF8F3]">{sub.title}</p>
            <p className="text-[#C8BDB2]">{sub.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-[#C8BDB2]">
          <Link href="/citizen?tab=help" className="hover:text-[#FDF8F3] transition-colors">
            {navT.howItWorks}
          </Link>
          <Link href="/citizen?tab=submit" className="hover:text-[#FDF8F3] transition-colors">
            {navT.citizenLogin}
          </Link>
          <Link href="/login" className="hover:text-[#FDF8F3] transition-colors">
            {navT.staffLogin}
          </Link>
          <Link href="/signup" className="hover:text-[#FDF8F3] transition-colors">
            {navT.signUp}
          </Link>
          <Link href="/about" className="hover:text-[#FDF8F3] transition-colors">
            {navT.aboutUs}
          </Link>
        </div>
      </div>
    </footer>
  );
}
