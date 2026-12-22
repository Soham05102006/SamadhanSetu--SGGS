import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { invalidateAllOperationalCaches } from "@/lib/server-cache";
import {
  getCitizenProfile,
  moderateCitizenAccount,
  moderateCitizenVerification,
  updateCitizenProfile,
} from "@/lib/user-management-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const res = await getCitizenProfile(session, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const body = (await req.json()) as {
    kind?: "verification" | "moderation" | "edit";
    decision?: "Verified" | "Rejected" | "Additional Information Required";
    action?: "FLAG" | "CLEAR_FLAG" | "WARN" | "SUSPEND" | "REINSTATE" | "DISABLE";
    reason?: string;
    suspensionType?: "Temporary" | "Indefinite" | "Permanent";
    durationDays?: number;
    evidenceIds?: string[];
    fullName?: string;
    email?: string;
    district?: string;
    taluka?: string;
  };

  if (body.kind === "edit") {
    const res = await updateCitizenProfile(session, id, {
      fullName: body.fullName,
      email: body.email,
      district: body.district,
      taluka: body.taluka,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    invalidateAllOperationalCaches();
    return NextResponse.json(res);
  }

  if (body.kind === "verification" && body.decision) {
    const res = await moderateCitizenVerification(session, id, {
      decision: body.decision,
      reason: body.reason,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    invalidateAllOperationalCaches();
    return NextResponse.json(res);
  }

  if (body.kind === "moderation" && body.action) {
    const res = await moderateCitizenAccount(session, id, {
      action: body.action,
      reason: body.reason ?? "",
      suspensionType: body.suspensionType,
      durationDays: body.durationDays,
      evidenceIds: body.evidenceIds,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    invalidateAllOperationalCaches();
    return NextResponse.json(res);
  }

  return NextResponse.json({ error: "Invalid moderation payload." }, { status: 400 });
}
