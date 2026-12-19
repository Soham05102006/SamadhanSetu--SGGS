"use client";

import React from "react";
import { BadgeCheck, Briefcase, Building2, Calendar, IdCard, Mail } from "lucide-react";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import type { StaffProfileData } from "@/lib/types";

interface ProfileOverviewCardProps {
  profile: StaffProfileData;
  labels: {
    overviewDesc: string;
    uploadPhoto: string;
    changePhoto: string;
    removePhoto: string;
    savePhoto: string;
    cancelPhoto: string;
    photoHint: string;
    deptLabel: string;
    empCodeLabel: string;
    positionLabel: string;
    memberSinceLabel: string;
  };
  onUploadAvatar: (file: File) => Promise<void>;
  onRemoveAvatar: () => Promise<void>;
}

export function ProfileOverviewCard({
  profile,
  labels,
  onUploadAvatar,
  onRemoveAvatar,
}: ProfileOverviewCardProps) {
  const memberSince = new Date(profile.created_at).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const summaryCards = [
    {
      label: labels.deptLabel,
      value: profile.department_label,
      icon: Building2,
    },
    {
      label: labels.empCodeLabel,
      value: profile.user_id,
      icon: IdCard,
      mono: true,
    },
    {
      label: labels.positionLabel,
      value: profile.designation,
      icon: Briefcase,
    },
    {
      label: labels.memberSinceLabel,
      value: memberSince,
      icon: Calendar,
    },
  ];

  return (
    <section
      aria-label="Profile overview"
      className="bg-white rounded-xl border border-[#E2E8F0] p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)]"
    >
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
        {/* Left Section: Avatar, Identity, Status, Email & Bio */}
        <div className="xl:col-span-6 space-y-4">
          <ProfileAvatar
            fullName={profile.full_name}
            avatarUrl={profile.avatar_url}
            readOnly={profile.read_only_supervisory}
            labels={{
              uploadPhoto: labels.uploadPhoto,
              changePhoto: labels.changePhoto,
              removePhoto: labels.removePhoto,
              savePhoto: labels.savePhoto,
              cancelPhoto: labels.cancelPhoto,
              photoHint: labels.photoHint,
            }}
            onUpload={onUploadAvatar}
            onRemove={onRemoveAvatar}
          />

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-xl font-bold text-[#172B4D]">
                {profile.full_name}
              </h2>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200 text-[11px] font-semibold">
                {profile.designation}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  profile.is_active
                    ? "bg-emerald-50 text-[#059669] border-emerald-200"
                    : "bg-slate-100 text-[#64748B] border-[#E2E8F0]"
                }`}
              >
                <BadgeCheck className="w-3 h-3" aria-hidden="true" />
                {profile.account_status}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#334155]">
              <Mail className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
              <span className="font-mono">{profile.email_demo}</span>
            </div>

            <p className="text-xs text-[#64748B] leading-relaxed max-w-xl">
              {labels.overviewDesc}
            </p>
          </div>
        </div>

        {/* Right Section: 4 Compact Information Cards */}
        <div className="xl:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-lg bg-white border border-[#E2E8F0] text-[#142B49] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    {card.label}
                  </div>
                  <div
                    className={`text-xs sm:text-sm font-semibold text-[#172B4D] mt-0.5 break-words ${
                      card.mono ? "font-mono" : ""
                    }`}
                  >
                    {card.value}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
