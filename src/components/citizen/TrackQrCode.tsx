"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

interface TrackQrCodeProps {
  grievanceId: string;
  size?: number;
  className?: string;
}

export function buildTrackUrl(grievanceId: string): string {
  const path = `/citizen?tab=track&id=${encodeURIComponent(grievanceId)}`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

export function TrackQrCode({ grievanceId, size = 128, className = "" }: TrackQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const targetUrl = buildTrackUrl(grievanceId);
    QRCode.toDataURL(targetUrl, {
      width: size * 2,
      margin: 1,
      color: {
        dark: "#15110E",
        light: "#FFFDFB",
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [grievanceId, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] flex items-center justify-center text-[10px] font-mono text-[#6B615A] ${className}`}
      >
        {grievanceId}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={dataUrl}
      alt={`QR code to track ${grievanceId}`}
      width={size}
      height={size}
      className={`rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] p-1 ${className}`}
    />
  );
}
