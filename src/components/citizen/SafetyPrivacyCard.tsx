"use client";

import React, { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  EyeOff,
  FileCheck2,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { UI_COPY } from "@/lib/i18n";

type CopyType = (typeof UI_COPY)["en"];

interface SafetyPrivacyCardProps {
  t: CopyType;
}

export function SafetyPrivacyCard({ t }: SafetyPrivacyCardProps) {
  const [expanded, setExpanded] = useState(false);

  const pillars = [
    { icon: Lock, title: t.privacyBullet1Title, desc: t.privacyBullet1Desc },
    { icon: EyeOff, title: t.privacyBullet2Title, desc: t.privacyBullet2Desc },
    { icon: FileCheck2, title: t.privacyBullet3Title, desc: t.privacyBullet3Desc },
    { icon: UserCheck, title: t.privacyBullet4Title, desc: t.privacyBullet4Desc },
  ];

  return (
    <section
      aria-label={t.privacyTitle}
      className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-[#E3EFE6] border border-[#CBE0D1] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5 text-[#2F6B4F]" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-serif font-bold text-sm text-[#15110E]">{t.privacyTitle}</h2>
          <p className="text-xs text-[#6B615A] leading-relaxed mt-0.5">{t.privacyBrief}</p>
        </div>
      </div>

      <div className="space-y-2.5 pt-1">
        {pillars.map((p) => {
          const Icon = p.icon;
          return (
            <div
              key={p.title}
              className="flex items-start gap-2.5 rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] px-3 py-2.5"
            >
              <Icon className="w-4 h-4 text-[#C24A18] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#15110E]">{p.title}</div>
                <p className="text-[11px] text-[#6B615A] leading-snug mt-0.5">{p.desc}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-1 border-t border-[#EFE5DA]">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="w-full flex items-center justify-between py-1.5 text-xs font-semibold text-[#C24A18] hover:underline transition-colors cursor-pointer"
        >
          <span>{expanded ? t.privacyLessBtn : t.privacyMoreBtn}</span>
          {expanded ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        {expanded && (
          <ul className="mt-2 pt-2.5 border-t border-[#EFE5DA] space-y-2 text-[11px] text-[#6B615A] leading-relaxed animate-fade-slide-up">
            <li>
              • <strong className="text-[#15110E]">Mandatory Confirmation:</strong> You always review and confirm the AI-structured category before submission.
            </li>
            <li>
              • <strong className="text-[#15110E]">Sensitive Case Protection:</strong> Women safety, child protection, public safety threats, exposed wires, and confidential medical cases hide your identity automatically and never auto-close.
            </li>
            <li>
              • <strong className="text-[#15110E]">Traceable Individual Records:</strong> Each citizen keeps a unique Grievance ID and private status, even when clustered under an incident group.
            </li>
            <li>
              • <strong className="text-[#15110E]">No Silent Deletion:</strong> Flagged or unclear reports enter human officer verification rather than being discarded.
            </li>
          </ul>
        )}
      </div>
    </section>
  );
}
