"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, X } from "lucide-react";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";

interface LiveNotificationItem {
  notificationId: string;
  grievanceId: string;
  eventType: string;
  title: string;
  body: string;
  url: string;
  triggeredAt: string;
}

const DISMISS_KEY = "samadhan_citizen_push_dismissed_at";
const CURSOR_KEY = "samadhan_citizen_notif_cursor";
const SEEN_KEY = "samadhan_citizen_seen_notif_ids";
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000;

const COPY = {
  en: {
    title: "Get Browser Notifications",
    subtitle: "Receive live Chrome alerts on mobile & desktop when your complaint updates.",
    enable: "Enable",
    enabling: "Enabling...",
    welcomeTitle: "SamadhanSetu Alerts Enabled",
    welcomeBody: "You will now receive browser notifications for complaint updates.",
  },
  hi: {
    title: "ब्राउज़र नोटिफिकेशन चालू करें",
    subtitle: "शिकायत के हर अपडेट का तुरंत अलर्ट मोबाइल व डेस्कटॉप Chrome पर पाएं।",
    enable: "चालू करें",
    enabling: "चालू हो रहा है...",
    welcomeTitle: "समाधान सेतु अलर्ट चालू हो गया",
    welcomeBody: "अब आपकी शिकायत के अपडेट सीधे ब्राउज़र नोटिफिकेशन में दिखेंगे।",
  },
  mr: {
    title: "ब्राउझर सूचना सुरू करा",
    subtitle: "तक्रारीच्या प्रत्येक अपडेटची तात्काळ सूचना मोबाइल व डेस्कटॉप Chrome वर मिळवा.",
    enable: "सुरू करा",
    enabling: "सुरू होत आहे...",
    welcomeTitle: "समाधान सेतू सूचना सुरू झाल्या",
    welcomeBody: "आता तुमच्या तक्रारींचे अपडेट्स थेट ब्राउझर नोटिफिकेशनमध्ये दिसतील.",
  },
} as const;

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputBuffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(outputBuffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function loadSeenSet(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenSet(set: Set<string>) {
  try {
    const arr = Array.from(set).slice(-80);
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(arr));
  } catch {
    // ignore quota issues
  }
}

async function showBrowserNotification(
  reg: ServiceWorkerRegistration | null,
  title: string,
  body: string,
  url: string,
  tag: string
) {
  try {
    if (reg && typeof reg.showNotification === "function") {
      await reg.showNotification(title, {
        body,
        icon: "/images/landing/samadhansetu-round-logo.png",
        badge: "/brand/samadhansetu-mark.png",
        tag,
        data: { url },
      });
      return;
    }
    const n = new Notification(title, {
      body,
      icon: "/images/landing/samadhansetu-round-logo.png",
      tag,
    });
    n.onclick = () => {
      window.focus();
      window.location.href = url;
    };
  } catch {
    // ignore notification blocked errors
  }
}

export function CitizenBrowserNotifications() {
  const pathname = usePathname();
  const { session, refreshSession } = usePortalSession();
  const [lang] = usePortalLang();
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [dismissed, setDismissed] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const subscribedRef = useRef(false);

  const isCitizen = Boolean(session.isAuthenticated && session.userId && session.role === "CITIZEN");

  useEffect(() => {
    void refreshSession();
  }, [pathname, refreshSession]);

  const ensurePushSubscribed = useCallback(async () => {
    if (!isCitizen || subscribedRef.current) return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      swRegRef.current = reg;

      if (!("PushManager" in window) || Notification.permission !== "granted") return;

      const metaRes = await fetch("/api/citizen/push-subscription", { cache: "no-store" });
      if (!metaRes.ok) return;
      const meta = (await metaRes.json()) as { publicKey?: string };
      if (!meta.publicKey) return;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(meta.publicKey),
        });
      }

      const json = sub.toJSON();
      if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
        await fetch("/api/citizen/push-subscription", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscription: {
              endpoint: json.endpoint,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
            },
          }),
        });
        subscribedRef.current = true;
      }
    } catch {
      // Fallback polling still delivers alerts when browser tab is open
    }
  }, [isCitizen]);

  useEffect(() => {
    if (!isCitizen || typeof window === "undefined" || !("Notification" in window)) {
      setPermission("unsupported");
      return;
    }

    setPermission(Notification.permission);
    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) || "0");
    setDismissed(Boolean(dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS));

    if (!window.localStorage.getItem(CURSOR_KEY)) {
      window.localStorage.setItem(CURSOR_KEY, new Date().toISOString());
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          swRegRef.current = reg;
        })
        .catch(() => {});
    }

    if (Notification.permission === "granted") {
      void ensurePushSubscribed();
    }
  }, [isCitizen, ensurePushSubscribed]);

  // Background poll while citizen tab is open (covers localhost & immediate tab wakeups)
  useEffect(() => {
    if (!isCitizen || permission !== "granted") return;

    let cancelled = false;

    const checkLiveNotifications = async () => {
      try {
        const cursor = window.localStorage.getItem(CURSOR_KEY) || new Date(Date.now() - 60_000).toISOString();
        const res = await fetch(`/api/citizen/notifications/live?since=${encodeURIComponent(cursor)}`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { items?: LiveNotificationItem[] };
        const items = data.items ?? [];
        if (items.length === 0) return;

        const seen = loadSeenSet();
        let newestTs = cursor;
        // Show oldest-to-newest so notification order stays chronological
        for (const item of [...items].reverse()) {
          if (item.triggeredAt > newestTs) newestTs = item.triggeredAt;
          if (seen.has(item.notificationId)) continue;
          seen.add(item.notificationId);
          await showBrowserNotification(
            swRegRef.current,
            item.title,
            item.body,
            item.url,
            item.notificationId
          );
        }
        saveSeenSet(seen);
        window.localStorage.setItem(CURSOR_KEY, newestTs);
      } catch {
        // silent retry on next tick
      }
    };

    const timer = window.setInterval(() => {
      void checkLiveNotifications();
    }, 25_000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible" || document.visibilityState === "hidden") {
        void checkLiveNotifications();
      }
    };
    window.addEventListener("focus", checkLiveNotifications);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", checkLiveNotifications);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isCitizen, permission]);

  const handleEnable = async () => {
    if (!("Notification" in window) || subscribing) return;
    setSubscribing(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        window.localStorage.setItem(CURSOR_KEY, new Date().toISOString());
        await ensurePushSubscribed();
        const t = COPY[lang] ?? COPY.en;
        await showBrowserNotification(
          swRegRef.current,
          t.welcomeTitle,
          t.welcomeBody,
          "/citizen?tab=track",
          `samadhan-enabled-${session.userId ?? "citizen"}`
        );
      } else if (result === "denied") {
        setDismissed(true);
      }
    } finally {
      setSubscribing(false);
    }
  };

  const handleDismiss = () => {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setDismissed(true);
  };

  if (!isCitizen || permission !== "default" || dismissed) {
    return null;
  }

  const t = COPY[lang] ?? COPY.en;

  return (
    <div
      role="region"
      aria-label={t.title}
      className="fixed bottom-4 left-3 sm:bottom-5 sm:left-5 z-40 max-w-[320px] rounded-2xl border border-[#E9DDD0] bg-[#FFFDFB]/95 backdrop-blur-md p-3.5 shadow-[0_12px_32px_rgba(120,80,40,0.14)] no-print"
    >
      <div className="flex items-start gap-2.5">
        <div className="h-9 w-9 rounded-xl bg-[#FCEEE5] text-[#C24A18] flex items-center justify-center shrink-0">
          <Bell className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[13px] font-bold text-[#15110E] leading-tight">{t.title}</p>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss notification prompt"
              className="text-[#78838D] hover:text-[#15110E] p-0.5 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11.5px] text-[#5C534A] mt-1 leading-snug">{t.subtitle}</p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={handleEnable}
              disabled={subscribing}
              className="px-3 py-1.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {subscribing ? t.enabling : t.enable}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
