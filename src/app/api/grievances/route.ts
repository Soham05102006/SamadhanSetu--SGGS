import { NextResponse } from "next/server";

export const maxDuration = 60;
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { validateComplaintServiceArea } from "@/lib/city-service";
import { getDb } from "@/lib/db";
import {
  createConfirmedGrievance,
  listGrievances,
  PolicyAnswerValidationError,
  PolicyVersionConflictError,
} from "@/lib/grievance-service";
import { consumeDistributedRateLimit } from "@/lib/shared-state";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json(
      { error: "Staff role required to view the staff queue." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const result = await listGrievances(session, {
    status: searchParams.get("status") ?? undefined,
    departmentId: searchParams.get("departmentId") ?? undefined,
    categoryId: searchParams.get("categoryId") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    slaRisk: searchParams.get("slaRisk") ?? undefined,
    taluka: searchParams.get("taluka") ?? undefined,
    language: searchParams.get("language") ?? undefined,
    groupingFilter:
      (searchParams.get("groupingFilter") as
        | "ALL"
        | "INDIVIDUAL"
        | "CONFIRMED_GROUPS"
        | "POSSIBLE_MATCHES"
        | null) ?? undefined,
    quarantined:
      searchParams.get("quarantined") === "true"
        ? true
        : searchParams.get("quarantined") === "false"
          ? false
          : undefined,
    incidentId: searchParams.get("incidentId") ?? undefined,
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
    humanReviewOnly: searchParams.get("humanReviewOnly") === "true" ? true : undefined,
    search: searchParams.get("search") ?? undefined,
    overdueOnly: searchParams.get("overdueOnly") === "true" ? true : undefined,
    wrongRoutedOnly: searchParams.get("wrongRoutedOnly") === "true" ? true : undefined,
    sort: (searchParams.get("sort") as "priority_desc" | "newest" | "oldest" | "longest_pending" | "overdue_first" | null) ?? undefined,
    page: Number(searchParams.get("page") ?? 1),
    pageSize: Number(searchParams.get("pageSize") ?? 20),
  });

  return NextResponse.json(result);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json(
      { error: "Please sign in or create a citizen account before submitting a complaint." },
      { status: 401 }
    );
  }
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeDistributedRateLimit({
    key: `submit:${session.userId}:${clientIp}`,
    limit: 25,
    windowMs: 10 * 60_000,
    failClosed: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many complaint submissions in a short window. Please wait a few minutes." },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  let complaintText = "";
  let language = "en";
  let taluka = "";
  let locality = "";
  let categoryId: string | undefined;
  let citizenName: string | undefined;
  let citizenContact: string | undefined;
  let submissionDate: string | undefined;
  let confirmed = false;
  let files: File[] = [];

  let lat: number | null = null;
  let lng: number | null = null;
  let resolvedAddress: string | null = null;
  let wardName: string | null = null;
  let locationMethod: string | null = null;
  let locationSelectedAt: string | null = null;
  let clientPolicyVersionId: string | null = null;
  let clientSubmissionId: string | null = null;
  let answersJson: Record<string, unknown> = {};

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    complaintText = String(form.get("complaintText") ?? "");
    language = String(form.get("language") ?? "en");
    taluka = String(form.get("taluka") ?? "");
    locality = String(form.get("locality") ?? "");
    const latRaw = form.get("lat");
    const lngRaw = form.get("lng");
    lat = latRaw !== null && latRaw !== "" ? Number(latRaw) : null;
    lng = lngRaw !== null && lngRaw !== "" ? Number(lngRaw) : null;
    resolvedAddress = form.get("resolvedAddress") ? String(form.get("resolvedAddress")) : null;
    wardName = form.get("wardName") ? String(form.get("wardName")) : null;
    locationMethod = form.get("locationMethod") ? String(form.get("locationMethod")) : null;
    locationSelectedAt = form.get("locationSelectedAt") ? String(form.get("locationSelectedAt")) : null;
    clientPolicyVersionId = form.get("policyVersionId") ? String(form.get("policyVersionId")) : null;
    clientSubmissionId = form.get("clientSubmissionId") ? String(form.get("clientSubmissionId")) : null;
    const rawAns = form.get("answersJson");
    if (typeof rawAns === "string" && rawAns.trim()) {
      try {
        answersJson = JSON.parse(rawAns) as Record<string, unknown>;
      } catch {
        return NextResponse.json({ error: "Invalid answersJson payload." }, { status: 400 });
      }
    }
    const cat = form.get("categoryId");
    categoryId = cat ? String(cat) : undefined;
    citizenName = form.get("citizenName") ? String(form.get("citizenName")) : undefined;
    citizenContact = form.get("citizenContact") ? String(form.get("citizenContact")) : undefined;
    submissionDate = form.get("submissionDate") ? String(form.get("submissionDate")) : undefined;
    confirmed = String(form.get("confirmed") ?? "") === "true";
    files = form.getAll("attachments").filter((v): v is File => v instanceof File);
  } else {
    const body = (await req.json()) as Record<string, unknown>;
    complaintText = String(body.complaintText ?? "");
    language = String(body.language ?? "en");
    taluka = String(body.taluka ?? "");
    locality = String(body.locality ?? "");
    lat = typeof body.lat === "number" ? body.lat : null;
    lng = typeof body.lng === "number" ? body.lng : null;
    resolvedAddress = typeof body.resolvedAddress === "string" ? body.resolvedAddress : null;
    wardName = typeof body.wardName === "string" ? body.wardName : null;
    locationMethod = typeof body.locationMethod === "string" ? body.locationMethod : null;
    locationSelectedAt = typeof body.locationSelectedAt === "string" ? body.locationSelectedAt : null;
    clientPolicyVersionId = typeof body.policyVersionId === "string" ? body.policyVersionId : null;
    clientSubmissionId = typeof body.clientSubmissionId === "string" ? body.clientSubmissionId : null;
    if (body.answersJson && typeof body.answersJson === "object" && !Array.isArray(body.answersJson)) {
      answersJson = body.answersJson as Record<string, unknown>;
    }
    categoryId = body.categoryId ? String(body.categoryId) : undefined;
    citizenName = body.citizenName ? String(body.citizenName) : undefined;
    citizenContact = body.citizenContact ? String(body.citizenContact) : undefined;
    submissionDate = body.submissionDate ? String(body.submissionDate) : undefined;
    confirmed = Boolean(body.confirmed);
  }

  if (!confirmed) {
    return NextResponse.json(
      { error: "Citizen confirmation of the structured complaint is required before submission." },
      { status: 400 }
    );
  }

  if (complaintText.trim().length < 5) {
    return NextResponse.json({ error: "Complaint text is required." }, { status: 400 });
  }

  const areaCheck = await validateComplaintServiceArea({
    cityOrTaluka: taluka,
    locality,
    lat,
    lng,
  });
  if (!areaCheck.ok) {
    return NextResponse.json({ error: areaCheck.error }, { status: 400 });
  }
  taluka = areaCheck.normalizedTaluka;

  const db = await getDb();
  const userStatus = (await db
    .prepare("SELECT account_status FROM users WHERE user_id = ?")
    .get(session.userId)) as { account_status?: string } | undefined;
  if (userStatus?.account_status === "Suspended" || userStatus?.account_status === "Disabled") {
    return NextResponse.json(
      {
        error: `Account is ${userStatus.account_status.toLowerCase()} and cannot submit new complaints. Existing complaints remain preserved for review.`,
      },
      { status: 403 }
    );
  }
  try {
    const created = await createConfirmedGrievance({
      complaintText,
      language,
      taluka,
      locality,
      categoryId,
      citizenName,
      citizenContact,
      citizenUserId: session.userId,
      submissionDate,
      files,
      latitude: lat,
      longitude: lng,
      resolvedAddress,
      wardName,
      locationMethod,
      locationSelectedAt,
      clientPolicyVersionId,
      answersJson,
      clientSubmissionId,
    });
    return NextResponse.json(created, { status: created.deduplicated ? 200 : 201 });
  } catch (err) {
    if (err instanceof PolicyVersionConflictError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          activeVersionId: err.activeVersionId,
          clientVersionId: err.clientVersionId,
          missingFields: err.missingFields,
          invalidFields: err.invalidFields,
        },
        { status: 409 }
      );
    }
    if (err instanceof PolicyAnswerValidationError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          missingFields: err.missingFields,
          invalidFields: err.invalidFields,
        },
        { status: 400 }
      );
    }
    const msg = err instanceof Error ? err.message : "";
    if (
      /Unsupported attachment format|Attachment .* exceeds|Maximum \d+ attachments|Invalid .* attachment|Attachment .* content does not match|Attachment .* is not a valid|Complaint text is required/i.test(
        msg
      )
    ) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    throw err;
  }
}

