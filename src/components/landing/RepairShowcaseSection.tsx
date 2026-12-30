"use client";

import React, { useEffect, useState } from "react";
import { Building2, Columns2, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { BeforeAfterSlider } from "@/components/shared/BeforeAfterSlider";

interface PublicShowcaseItem {
  showcase_id: string;
  title: string;
  description: string;
  department_name: string;
  category_name: string;
  locality: string;
  published_at: string | null;
  gemini_summary: string | null;
  gemini_assessment: string | null;
  gemini_model: string | null;
  before_url: string;
  after_url: string;
}

const ASSESSMENT_LABEL: Record<string, string> = {
  likely_completed: "AI Advisory: Likely Completed",
  possibly_incomplete: "AI Advisory: Possibly Incomplete",
  inconclusive: "AI Advisory: Inconclusive",
  insufficient_evidence: "AI Advisory: Insufficient Evidence",
};

export function RepairShowcaseSection() {
  const [items, setItems] = useState<PublicShowcaseItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/repair-showcases", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(Array.isArray(d?.items) ? d.items : []))
      .catch((err) => {
        if (err?.name !== "AbortError") setItems([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });
    return () => controller.abort();
  }, []);

  if (!loaded) return null;

  return (
    <section
      id="before-after-showcase"
      className="rounded-[18px] sm:rounded-[20px] bg-[#FFFDFB] border border-[#E9DDD0] p-4 sm:p-7 lg:p-9 shadow-2xs space-y-4 sm:space-y-6"
    >
      {/* Header matching About Us cards */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#C24A18]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Transparent Evidence
          </span>
          <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#15110E] leading-snug">
            See the Difference: <span className="text-[#C24A18]">Before &amp; After</span>
          </h2>
          <p className="text-[13px] sm:text-sm text-[#6B615A] max-w-2xl leading-relaxed">
            Published civic repair demonstrations reviewed by administration, featuring
            interactive visual comparisons and advisory Gemini AI summaries.
          </p>
        </div>
        <span className="self-start sm:self-end inline-flex items-center gap-1.5 rounded-full border border-[#2F6B4F]/25 bg-[#E6F4EC] px-3 py-1 text-[11px] font-semibold text-[#1F7A52] whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          AI notes are advisory only
        </span>
      </div>

      {items.length === 0 ? (
        <div className="space-y-3.5 sm:space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-5">
            {[
              {
                step: "STEP 01",
                title: "Before & After Photos",
                desc: "Original complaint photo paired with completion evidence submitted after repair.",
                badgeClass: "bg-[#FCEEE5] border-[#E9DDD0] text-[#C24A18]",
              },
              {
                step: "STEP 02",
                title: "Gemini AI Visual Check",
                desc: "Highlights visible improvements, remaining defects, and location mismatch risks.",
                badgeClass: "bg-[#FDF5ED] border-[#E9DDD0] text-[#A63D12]",
              },
              {
                step: "STEP 03",
                title: "Official Officer Approval",
                desc: "Authorized departmental officers review and make the final verified decision.",
                badgeClass: "bg-[#E6F4EC] border-[#CDE7D8] text-[#1F7A52]",
              },
            ].map((card) => (
              <div
                key={card.step}
                className="rounded-2xl bg-[#FDF8F3] border border-[#E9DDD0] p-4 sm:p-5 space-y-2 h-full"
              >
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider ${card.badgeClass}`}
                >
                  {card.step}
                </span>
                <h3 className="font-serif text-[15px] sm:text-base font-bold text-[#15110E] leading-snug">
                  {card.title}
                </h3>
                <p className="text-[13px] text-[#4A423B] leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-dashed border-[#DFCBB5] bg-[#FDF8F3] px-4 py-7 text-center space-y-2">
            <div className="mx-auto w-10 h-10 rounded-xl bg-[#FCEEE5] border border-[#E9DDD0] text-[#C24A18] flex items-center justify-center">
              <Columns2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-[15px] sm:text-base font-bold text-[#15110E]">
              No Published Repair Showcases Yet
            </h3>
            <p className="text-xs sm:text-[13px] text-[#6B615A] max-w-lg mx-auto leading-relaxed">
              Only explicitly permission-approved Before &amp; After comparisons published from
              the Admin Portal appear here. No sample or fabricated records are shown.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {items.map((item) => (
            <article
              key={item.showcase_id}
              className="rounded-2xl bg-[#FDF8F3] border border-[#E9DDD0] p-4 sm:p-5 space-y-3"
            >
              <BeforeAfterSlider
                beforeUrl={item.before_url}
                afterUrl={item.after_url}
                title={item.title}
              />
              <div className="space-y-1.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif text-base font-bold text-[#15110E]">{item.title}</h3>
                  {item.gemini_assessment && (
                    <span className="rounded-full border border-[#E9DDD0] bg-[#FCEEE5] px-2.5 py-0.5 text-[10px] font-bold text-[#C24A18]">
                      {ASSESSMENT_LABEL[item.gemini_assessment] || item.gemini_assessment}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4A423B]">
                  <span className="inline-flex items-center gap-1.5 text-[#1F7A52] font-medium">
                    <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {item.department_name}
                  </span>
                  {item.locality && (
                    <span className="inline-flex items-center gap-1.5 text-[#6B615A]">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-[#C24A18]" aria-hidden="true" />
                      {item.locality}
                    </span>
                  )}
                </div>
                {item.description && (
                  <p className="text-[13px] text-[#4A423B] leading-relaxed">{item.description}</p>
                )}
                {item.gemini_summary && (
                  <div className="rounded-xl border border-[#E9DDD0] bg-[#FFFDFB] p-3 text-xs text-[#4A423B] leading-relaxed">
                    <span className="font-semibold text-[#C24A18]">AI Comparison Summary: </span>
                    {item.gemini_summary}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
