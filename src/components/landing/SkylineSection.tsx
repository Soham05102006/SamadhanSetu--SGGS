import React from "react";
import { CheckCircle2, Clock, FileText, Scale, Users } from "lucide-react";
import { toLocalizedDigits, type LangCode } from "@/lib/i18n";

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
    <section className="relative z-10 w-full mt-auto pt-8 sm:pt-16 lg:pt-24">
      {/* Centered Floating Process Stepper over Full-Screen Heritage Background */}
      <div className="flex justify-center px-3 sm:px-4 pb-28 sm:pb-0">
        <ol
          aria-label="Grievance redressal workflow"
          className="w-full max-w-5xl rounded-xl sm:rounded-t-2xl sm:rounded-b-none bg-[#FFFCF8]/95 backdrop-blur-md border sm:border-b-0 border-[#E9DDD0] shadow-[0_10px_30px_rgba(120,80,40,0.12)] px-3.5 sm:px-6 py-3 sm:py-3.5 grid grid-cols-1 sm:grid-cols-2 md:flex md:items-center md:justify-between gap-2 sm:gap-3 md:gap-2 text-xs sm:text-[13px] font-medium text-[#15110E]"
        >
          {features.map((item, idx) => {
            const Icon = item.icon;
            const isActive = idx === 0;
            const stepNum = toLocalizedDigits(String(idx + 1).padStart(2, "0"), lang);
            return (
              <li
                key={item.label}
                aria-current={isActive ? "step" : undefined}
                className="flex items-center gap-2 min-w-0 flex-1"
              >
                <div
                  className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 min-w-0 w-full md:w-auto transition-colors ${
                    isActive
                      ? "bg-[#FCEEE5] border border-[#E5B89B] text-[#15110E] shadow-2xs"
                      : "text-[#4A423B]"
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center shrink-0 ${
                      isActive
                        ? "bg-[#C24A18] text-white"
                        : "bg-[#F3E7DA] text-[#6B615A] border border-[#E5D6C6]"
                    }`}
                  >
                    {stepNum}
                  </span>
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? "text-[#C24A18]" : "text-[#8A6D57]"
                    }`}
                    aria-hidden="true"
                  />
                  <span className={`md:truncate ${isActive ? "font-semibold text-[#15110E]" : ""}`}>
                    {item.label}
                  </span>
                </div>
                {idx < features.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="hidden md:block flex-1 h-px bg-[#E5D6C6] min-w-[12px]"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
