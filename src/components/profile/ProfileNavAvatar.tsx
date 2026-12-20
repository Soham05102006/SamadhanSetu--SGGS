"use client";

import React, { useEffect, useState } from "react";

export const PROFILE_AVATAR_EVENT = "samadhan:profile-avatar-updated";

export interface ProfileAvatarEventDetail {
  userId: string;
  avatarUrl: string | null;
}

export function dispatchProfileAvatarUpdate(userId: string, avatarUrl: string | null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ProfileAvatarEventDetail>(PROFILE_AVATAR_EVENT, {
      detail: { userId, avatarUrl },
    })
  );
}

function getInitials(name?: string): string {
  if (!name) return "U";
  const clean =
    name
      .replace(/profile picture$/i, "")
      .split(/\s*[—–]\s*/)[0]
      ?.replace(/\s*\(Demo\)\s*/gi, "")
      .trim() || name;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface ProfileNavAvatarProps {
  userId?: string | null;
  name?: string;
  alt?: string;
  className?: string;
  fallbackClassName?: string;
}

export function ProfileNavAvatar({
  userId,
  name,
  alt = "Profile picture",
  className = "w-8 h-8",
  fallbackClassName = "bg-[#142B49] text-white text-xs font-semibold",
}: ProfileNavAvatarProps) {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setAvatarUrl(null);
    setImgFailed(false);
    if (!userId) return;

    let active = true;
    const controller = new AbortController();

    fetch("/api/profile", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.profile) return;
        // Strict ownership check against the active authenticated user
        if (data.profile.user_id === userId) {
          setAvatarUrl(data.profile.avatar_url ?? null);
          setImgFailed(false);
        }
      })
      .catch(() => {
        // Gracefully fall back to default circular avatar on network/abort errors
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const onAvatarUpdated = (ev: Event) => {
      const custom = ev as CustomEvent<ProfileAvatarEventDetail>;
      if (!custom.detail || custom.detail.userId !== userId) return;
      setAvatarUrl(custom.detail.avatarUrl ?? null);
      setImgFailed(false);
    };

    window.addEventListener(PROFILE_AVATAR_EVENT, onAvatarUpdated);
    return () => {
      window.removeEventListener(PROFILE_AVATAR_EVENT, onAvatarUpdated);
    };
  }, [userId]);

  if (!avatarUrl || imgFailed) {
    return (
      <span
        className={`${className} rounded-full inline-flex items-center justify-center shrink-0 select-none ${fallbackClassName}`}
        aria-hidden="true"
      >
        {getInitials(name || alt)}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={avatarUrl}
      alt={alt}
      onError={() => setImgFailed(true)}
      className={`${className} rounded-full object-cover shrink-0`}
    />
  );
}
