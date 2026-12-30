"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, CheckCircle2, AlertCircle } from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function PushNotificationToggle() {
  const [supported, setSupported] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;
    setSupported(ok);
    if (!ok) return;

    setPermission(Notification.permission);
    fetch("/api/push/subscribe", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setConfigured(Boolean(d.configured));
        setPublicKey(d.publicKey || null);
      })
      .catch(() => {});

    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => {});
  }, []);

  const handleEnable = async () => {
    if (!supported || !configured || !publicKey) return;
    setBusy(true);
    setMessage(null);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setMessage("Notification permission denied. Enable it in browser site settings.");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SUBSCRIBE", subscription: sub.toJSON() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setMessage(err.error || "Unable to save push subscription.");
        return;
      }
      setSubscribed(true);
      setMessage("Push notifications enabled.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to enable notifications.");
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) await sub.unsubscribe();
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      setSubscribed(false);
      setMessage("Push notifications disabled.");
    } finally {
      setBusy(false);
    }
  };

  if (!supported) {
    return (
      <div className="flex items-center gap-2 text-xs text-[#64748B] px-3 py-2 rounded-lg border border-slate-200 bg-slate-50">
        <BellOff className="w-4 h-4 shrink-0" />
        Browser push notifications are not supported on this device.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#142B4A] dark:text-blue-400" />
          <div>
            <div className="font-semibold text-[#0F172A] dark:text-slate-100">
              Real-Time Browser Push Alerts
            </div>
            <div className="text-[11px] text-[#64748B] dark:text-slate-400">
              {!configured
                ? "Server VAPID keys not configured yet (set NEXT_PUBLIC_VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY)."
                : permission === "denied"
                  ? "Blocked in browser settings — please allow notifications to receive live alerts."
                  : subscribed
                    ? "Active — you will receive instant grievance status updates."
                    : "Get notified immediately when complaints are assigned, updated, or resolved."}
            </div>
          </div>
        </div>

        {subscribed ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleDisable}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-[#334155] font-semibold hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
          >
            Disable
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || !configured || permission === "denied"}
            onClick={handleEnable}
            className="px-3 py-1.5 rounded-lg bg-[#142B4A] text-white font-semibold hover:bg-[#1E3A5F] disabled:opacity-50 cursor-pointer"
          >
            {busy ? "Enabling..." : "Enable Alerts"}
          </button>
        )}
      </div>

      {message && (
        <div className="flex items-center gap-1.5 text-[11px] text-[#334155] dark:text-slate-300">
          {subscribed ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
          )}
          {message}
        </div>
      )}
    </div>
  );
}
