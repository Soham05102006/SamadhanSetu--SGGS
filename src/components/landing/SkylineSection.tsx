import React from "react";
import Image from "next/image";
import { CheckCircle2, Clock, FileText, Scale, Users } from "lucide-react";
import type { LangCode } from "@/lib/i18n";

const SKYLINE_FEATURES: Record<
  LangCode,
  Array<{ label: string; icon: typeof FileText }>
> = {
  en: [
    { label: "File Grievance", icon: FileText },
    { label: "AI Verification", icon: CheckCircle2 },
    { label: "Real-time Tracking", icon: Clock },
    { label: "Transparent Redressal", icon: Scale },
    { label: "Community Impact", icon: Users },
  ],
  hi: [
    { label: "शिकायत दर्ज करें", icon: FileText },
    { label: "एआई सत्यापन", icon: CheckCircle2 },
    { label: "रियल-टाइम ट्रैकिंग", icon: Clock },
    { label: "पारदर्शी निवारण", icon: Scale },
    { label: "सामुदायिक प्रभाव", icon: Users },
  ],
  mr: [
    { label: "तक्रार नोंदवा", icon: FileText },
    { label: "एआय पडताळणी", icon: CheckCircle2 },
    { label: "थेट ट्रॅकिंग", icon: Clock },
    { label: "पारदर्शक निवारण", icon: Scale },
    { label: "सामाजिक परिणाम", icon: Users },
  ],
};

export function SkylineSection({ lang = "en" }: { lang?: LangCode }) {
  const features = SKYLINE_FEATURES[lang];

  return (
    <section className="relative w-full mt-2 overflow-hidden">
      <div className="relative w-full overflow-hidden">
        <Image
          src="/images/landing/nanded-skyline.jpg"
          alt="Nanded District heritage skyline featuring Takht Sachkhand Sri Hazur Sahib, fortresses, and civic landmarks"
          width={1920}
          height={760}
          className="w-full h-auto -mt-[12%] block object-cover"
          priority
        />
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-[#FAEFE4]/70 to-transparent"
          aria-hidden="true"
        />
      </div>

      {/* Centered Floating Feature Bar */}
      <div className="relative z-20 -mt-2 sm:-mt-7 flex justify-center px-4 pb-4 sm:pb-0">
        <div className="w-full max-w-4xl rounded-xl sm:rounded-t-2xl sm:rounded-b-none bg-[#FFFCF8]/95 backdrop-blur-md border sm:border-b-0 border-[#E9DDD0] shadow-[0_10px_30px_rgba(120,80,40,0.10)] px-5 sm:px-7 py-3.5 grid grid-cols-2 sm:grid-cols-3 md:flex md:items-center md:justify-between gap-3 md:gap-5 text-xs sm:text-[13px] font-medium text-[#15110E]">
          {features.map((item, idx) => {
            const Icon = item.icon;
            return (
              <span
                key={item.label}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                  idx === features.length - 1 ? "col-span-2 sm:col-span-1" : ""
                }`}
              >
                <Icon className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
}
