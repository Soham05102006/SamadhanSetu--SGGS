import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  cancelInterviewSession,
  getAuthorizedInterviewSession,
  markInterviewSubmitted,
  processInterviewTurn,
  startInterviewSession,
  submitInterviewComplaint,
  switchInterviewLanguage,
} from "@/lib/interviewer/interview-engine";
import { getInterviewerAvatarStatus } from "@/lib/interviewer/avatar-config";
import {
  GUEST_INTERVIEW_COOKIE,
  resolveInterviewOwner,
} from "@/lib/interviewer/session-auth";
import type { InterviewLanguage } from "@/lib/interviewer/types";

function attachGuestCookie(res: NextResponse, newGuestCookieValue?: string) {
  if (newGuestCookieValue) {
    res.cookies.set(GUEST_INTERVIEW_COOKIE, newGuestCookieValue, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
  }
  return res;
}

function handleEngineError(err: unknown): NextResponse | null {
  if (!(err instanceof Error)) return null;
  if (err.message === "FORBIDDEN_SESSION") {
    return NextResponse.json(
      { error: "Forbidden: you do not have access to this interview session." },
      { status: 403 }
    );
  }
  if (err.message === "CONCURRENT_UPDATE") {
    return NextResponse.json(
      { error: "Conflict: a newer message was already processed for this session. Please refresh." },
      { status: 409 }
    );
  }
  if (
    err.message === "SESSION_SUBMITTED" ||
    err.message === "SESSION_CANCELLED" ||
    err.message === "SESSION_EXPIRED"
  ) {
    return NextResponse.json(
      { error: `Interview session is ${err.message.replace("SESSION_", "").toLowerCase()} and cannot be modified.` },
      { status: 409 }
    );
  }
  return null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("sessionId")?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  }

  const authSession = await getSessionContext();
  const cookieStore = await cookies();
  const guestCookie = cookieStore.get(GUEST_INTERVIEW_COOKIE)?.value;
  const { ownerToken } = resolveInterviewOwner({
    userId: authSession.userId,
    guestCookie,
    issueGuestIfMissing: false,
  });

  if (!ownerToken) {
    return NextResponse.json(
      { error: "Unauthorized: valid citizen or guest interview session required." },
      { status: 401 }
    );
  }

  const check = await getAuthorizedInterviewSession(sessionId, ownerToken);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  return NextResponse.json({ state: check.state });
}

export async function POST(req: Request) {
  const authSession = await getSessionContext();
  const cookieStore = await cookies();
  const guestCookie = cookieStore.get(GUEST_INTERVIEW_COOKIE)?.value;

  const contentType = req.headers.get("content-type") ?? "";
  let action: string | undefined;
  let sessionId: string | undefined;
  let language: InterviewLanguage = "en";
  let citizenText = "";
  let messageId: string | undefined;
  let draftId: string | undefined;
  let submittedGrievanceId: string | undefined;
  let skip = false;
  let complaintText: string | undefined;
  let taluka: string | undefined;
  let locality: string | undefined;
  let categoryId: string | undefined;
  let files: File[] = [];

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    action = String(form.get("action") ?? "SUBMIT");
    sessionId = String(form.get("sessionId") ?? "").trim();
    draftId = String(form.get("draftId") ?? "").trim() || undefined;
    complaintText = String(form.get("complaintText") ?? "").trim() || undefined;
    taluka = String(form.get("taluka") ?? "").trim() || undefined;
    locality = String(form.get("locality") ?? "").trim() || undefined;
    categoryId = String(form.get("categoryId") ?? "").trim() || undefined;
    const rawLang = String(form.get("language") ?? "en");
    language = rawLang === "hi" || rawLang === "mr" ? rawLang : "en";
    files = form.getAll("attachments").filter((f): f is File => f instanceof File && f.size > 0);
  } else {
    const body = (await req.json()) as {
      action?:
        | "START"
        | "TURN"
        | "SWITCH_LANGUAGE"
        | "MARK_SUBMITTED"
        | "CANCEL"
        | "SUBMIT";
      sessionId?: string;
      language?: InterviewLanguage;
      citizenText?: string;
      messageId?: string;
      draftId?: string;
      submittedGrievanceId?: string;
      skip?: boolean;
      complaintText?: string;
      taluka?: string;
      locality?: string;
      categoryId?: string;
    };
    action = body.action;
    sessionId = body.sessionId?.trim();
    language = body.language === "hi" || body.language === "mr" ? body.language : "en";
    citizenText = body.citizenText ?? "";
    messageId = body.messageId;
    draftId = body.draftId;
    submittedGrievanceId = body.submittedGrievanceId;
    skip = Boolean(body.skip);
    complaintText = body.complaintText;
    taluka = body.taluka;
    locality = body.locality;
    categoryId = body.categoryId;
  }

  if (action === "START") {
    try {
      const avatarStatus = await getInterviewerAvatarStatus();
      if (!avatarStatus.valid) {
        return NextResponse.json(
          { error: avatarStatus.error || "AI Interviewer Avatar Image Required — Please Upload the Girl Avatar Image.", code: "AVATAR_REQUIRED" },
          { status: 412 }
        );
      }
      const { ownerToken, newGuestCookieValue } = resolveInterviewOwner({
        userId: authSession.userId,
        guestCookie,
        issueGuestIfMissing: true,
      });
      const state = await startInterviewSession({
        language,
        userId: authSession.userId,
        ownerToken,
      });
      return attachGuestCookie(NextResponse.json({ state }, { status: 201 }), newGuestCookieValue);
    } catch (err) {
      console.error("[interviewer/session START] failed:", err);
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to start interview session." },
        { status: 500 }
      );
    }
  }

  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  }

  const { ownerToken } = resolveInterviewOwner({
    userId: authSession.userId,
    guestCookie,
    issueGuestIfMissing: false,
  });
  if (!ownerToken) {
    return NextResponse.json(
      { error: "Unauthorized: valid citizen or guest interview session required." },
      { status: 401 }
    );
  }

  try {
    if (action === "TURN") {
      const state = await processInterviewTurn({
        sessionId,
        citizenText,
        messageId,
        skip,
        language,
        userId: authSession.userId,
        ownerToken,
      });
      if (!state) {
        return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
      }
      return NextResponse.json({ state });
    }

    if (action === "SWITCH_LANGUAGE") {
      const state = await switchInterviewLanguage({
        sessionId,
        language,
        userId: authSession.userId,
        ownerToken,
      });
      if (!state) {
        return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
      }
      return NextResponse.json({ state });
    }

    if (action === "CANCEL") {
      const state = await cancelInterviewSession({
        sessionId,
        userId: authSession.userId,
        ownerToken,
      });
      if (!state) {
        return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
      }
      return NextResponse.json({ state });
    }

    if (action === "SUBMIT") {
      if (!authSession.isAuthenticated || !authSession.userId) {
        return NextResponse.json(
          { error: "Please sign in as a citizen before submitting your grievance." },
          { status: 401 }
        );
      }
      const res = await submitInterviewComplaint({
        sessionId,
        userId: authSession.userId,
        ownerToken,
        draftId,
        complaintText,
        taluka,
        locality,
        categoryId,
        citizenName: authSession.actorName,
        files,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
      }
      return NextResponse.json(res, { status: res.duplicatePrevented ? 200 : 201 });
    }

    if (action === "MARK_SUBMITTED") {
      const state = await markInterviewSubmitted(
        sessionId,
        authSession.userId,
        draftId,
        submittedGrievanceId,
        ownerToken
      );
      if (!state) {
        return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
      }
      return NextResponse.json({ state });
    }
  } catch (err) {
    const mapped = handleEngineError(err);
    if (mapped) return mapped;
    console.error(`[interviewer/session ${action}] failed:`, err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Interview session request failed." },
      { status: 500 }
    );
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400 });
}
