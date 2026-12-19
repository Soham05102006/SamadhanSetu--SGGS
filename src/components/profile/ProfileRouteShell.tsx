"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AdminProvider, type AdminInitialBoot } from "@/components/admin/AdminContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { UniversalProfilePage } from "@/components/profile/UniversalProfilePage";
import type { StaffNavSection } from "@/lib/navigation";
import type { SessionContext, UserAccountRecord } from "@/lib/types";

interface ProfileRouteShellProps {
  initialData: AdminInitialBoot & { session: SessionContext };
}

export function ProfileRouteShell({ initialData }: ProfileRouteShellProps) {
  const router = useRouter();
  const [session, setSession] = useState<SessionContext>(initialData.session);
  const [accounts] = useState<UserAccountRecord[]>(initialData.accounts);

  if (session.role === "ADMIN") {
    return (
      <AdminProvider initialData={{ ...initialData, session }}>
        <AdminShell>
          <UniversalProfilePage
            key={session.userId ?? "admin"}
            onNameSync={(name) =>
              setSession((prev) => ({ ...prev, actorName: name }))
            }
          />
        </AdminShell>
      </AdminProvider>
    );
  }

  async function handleSwitchAccount(userId: string) {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (res.ok) {
      const data = await res.json();
      const next = data.session as SessionContext;
      if (next.role === "CITIZEN") {
        router.replace("/citizen");
        return;
      }
      window.location.assign("/profile");
    }
  }

  function handleSelectNav(nav: StaffNavSection) {
    if (nav === "profile") return;
    router.push(`/staff?view=${encodeURIComponent(nav)}`);
  }

  return (
    <AppShell
      title="My Profile"
      subtitle="Manage your account details and security."
      session={session}
      accounts={accounts}
      activeNav="profile"
      quarantinedCount={initialData.badgeCounts?.quarantinedComplaints}
      onSelectNav={handleSelectNav}
      onSwitchAccount={handleSwitchAccount}
    >
      <UniversalProfilePage
        key={session.userId ?? "staff"}
        onNameSync={(name) => setSession((prev) => ({ ...prev, actorName: name }))}
      />
    </AppShell>
  );
}
