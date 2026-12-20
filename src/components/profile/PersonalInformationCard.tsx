"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Lock, Mail, Phone, Save, User } from "lucide-react";
import { validatePersonalInfoFields } from "@/components/profile/ProfileValidation";
import type { LangCode } from "@/lib/i18n";
import type { StaffProfileData } from "@/lib/types";

interface PersonalInformationCardProps {
  profile: StaffProfileData;
  labels: {
    personalTitle: string;
    personalSubtitle: string;
    firstName: string;
    lastName: string;
    emailAddress: string;
    phoneNumber: string;
    preferredLang: string;
    saveChanges: string;
    savingChanges: string;
    readOnlyNote: string;
  };
  onSave: (payload: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    preferred_language: LangCode;
  }) => Promise<void>;
}

export function PersonalInformationCard({
  profile,
  labels,
  onSave,
}: PersonalInformationCardProps) {
  const [firstName, setFirstName] = useState(profile.first_name);
  const [lastName, setLastName] = useState(profile.last_name);
  const [email, setEmail] = useState(profile.email_demo);
  const [phone, setPhone] = useState(profile.phone);
  const [preferredLanguage, setPreferredLanguage] = useState<LangCode>(
    profile.preferred_language
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFirstName(profile.first_name);
    setLastName(profile.last_name);
    setEmail(profile.email_demo);
    setPhone(profile.phone);
    setPreferredLanguage(profile.preferred_language);
    setFieldErrors({});
  }, [profile]);

  const isDirty =
    firstName !== profile.first_name ||
    lastName !== profile.last_name ||
    email !== profile.email_demo ||
    phone !== profile.phone ||
    preferredLanguage !== profile.preferred_language;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (profile.read_only_supervisory || saving) return;

    const errors = validatePersonalInfoFields({
      first_name: firstName,
      last_name: lastName,
      email,
      phone,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      await onSave({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        preferred_language: preferredLanguage,
      });
    } catch (err) {
      const apiErr = err as Error & { fieldErrors?: Record<string, string> };
      if (apiErr.fieldErrors) {
        setFieldErrors(apiErr.fieldErrors);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label={labels.personalTitle}
      className="bg-white rounded-xl border border-[#E2E8F0] p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] flex flex-col justify-between"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="flex items-start gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-heading text-base font-bold text-[#172B4D]">
              {labels.personalTitle}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">{labels.personalSubtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="profile-first-name"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.firstName} <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="profile-first-name"
              type="text"
              disabled={profile.read_only_supervisory || saving}
              value={firstName}
              onChange={(e) => {
                setFirstName(e.target.value);
                setFieldErrors((p) => ({ ...p, first_name: "" }));
              }}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#172B4D] bg-[#F8FAFC] focus:bg-white transition-colors disabled:opacity-60 ${
                fieldErrors.first_name
                  ? "border-[#DC2626]"
                  : "border-[#E2E8F0] focus:border-[#2563EB]"
              }`}
            />
            {fieldErrors.first_name && (
              <p className="text-[11px] font-medium text-[#DC2626] mt-1">
                {fieldErrors.first_name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-last-name"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.lastName}
            </label>
            <input
              id="profile-last-name"
              type="text"
              disabled={profile.read_only_supervisory || saving}
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                setFieldErrors((p) => ({ ...p, last_name: "" }));
              }}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#172B4D] bg-[#F8FAFC] focus:bg-white transition-colors disabled:opacity-60 ${
                fieldErrors.last_name
                  ? "border-[#DC2626]"
                  : "border-[#E2E8F0] focus:border-[#2563EB]"
              }`}
            />
            {fieldErrors.last_name && (
              <p className="text-[11px] font-medium text-[#DC2626] mt-1">
                {fieldErrors.last_name}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="profile-email"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.emailAddress} <span className="text-[#DC2626]">*</span>
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="profile-email"
                type="email"
                disabled={profile.read_only_supervisory || saving}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldErrors((p) => ({ ...p, email: "" }));
                }}
                className={`h-10 w-full rounded-lg border pl-9 pr-3 text-sm text-[#172B4D] bg-[#F8FAFC] focus:bg-white transition-colors disabled:opacity-60 ${
                  fieldErrors.email
                    ? "border-[#DC2626]"
                    : "border-[#E2E8F0] focus:border-[#2563EB]"
                }`}
              />
            </div>
            {fieldErrors.email && (
              <p className="text-[11px] font-medium text-[#DC2626] mt-1">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-phone"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.phoneNumber}
            </label>
            <div className="relative">
              <Phone
                className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="profile-phone"
                type="tel"
                disabled={profile.read_only_supervisory || saving}
                value={phone}
                placeholder="+91 9800000000"
                onChange={(e) => {
                  setPhone(e.target.value);
                  setFieldErrors((p) => ({ ...p, phone: "" }));
                }}
                className={`h-10 w-full rounded-lg border pl-9 pr-3 text-sm text-[#172B4D] bg-[#F8FAFC] focus:bg-white transition-colors disabled:opacity-60 ${
                  fieldErrors.phone
                    ? "border-[#DC2626]"
                    : "border-[#E2E8F0] focus:border-[#2563EB]"
                }`}
              />
            </div>
            {fieldErrors.phone && (
              <p className="text-[11px] font-medium text-[#DC2626] mt-1">{fieldErrors.phone}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-language"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.preferredLang}
            </label>
            <select
              id="profile-language"
              disabled={profile.read_only_supervisory || saving}
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as LangCode)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white focus:border-[#2563EB] px-3 text-sm text-[#172B4D] disabled:opacity-60"
            >
              <option value="en">English (en)</option>
              <option value="hi">हिन्दी / Hindi (hi)</option>
              <option value="mr">मराठी / Marathi (mr)</option>
            </select>
          </div>
        </div>

        <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-[#64748B]">
          <Lock className="w-3.5 h-3.5 text-[#142B49] shrink-0 mt-0.5" aria-hidden="true" />
          <span>{labels.readOnlyNote}</span>
        </div>

        <div className="pt-1 flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={profile.read_only_supervisory || saving || !isDirty}
            className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>{labels.savingChanges}</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{labels.saveChanges}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
