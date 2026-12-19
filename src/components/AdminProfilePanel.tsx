"use client";

import React from "react";
import { UniversalProfilePage } from "@/components/profile/UniversalProfilePage";
import type { LangCode } from "@/lib/i18n";

export function AdminProfilePanel({
  onLanguageSync,
  onNameSync,
}: {
  onLanguageSync?: (lang: LangCode) => void;
  onNameSync?: (name: string) => void;
}) {
  return (
    <UniversalProfilePage
      onLanguageSync={onLanguageSync}
      onNameSync={onNameSync}
    />
  );
}
