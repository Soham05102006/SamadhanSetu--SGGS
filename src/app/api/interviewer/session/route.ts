import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getInterviewSession,
  markInterviewSubmitted,
  processInterviewTurn,
  startInterviewSession,
  switchInterviewLanguage,
} from "@/lib/interviewer/interview-engine";
import type { InterviewLanguage } from "@/lib/interviewer/types";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("sessionId")?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  }

  const state = await getInterviewSession(sessionId);
  if (!state) {
    return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
  }

  return NextResponse.json({ state });
}

export async function POST(req: Request) {
  const authSession = await getSessionContext();
  const body = (await req.json()) as {
    action?: "START" | "TURN" | "SWITCH_LANGUAGE" | "MARK_SUBMITTED";
    sessionId?: string;
    language?: InterviewLanguage;
    citizenText?: string;
    messageId?: string;
    draftId?: string;
    submittedGrievanceId?: string;
    skip?: boolean;
  };

  const lang: InterviewLanguage =
    body.language === "hi" || body.language === "mr" ? body.language : "en";

  if (body.action === "START") {
    const state = await startInterviewSession({
      language: lang,
      userId: authSession.userId,
    });
    return NextResponse.json({ state }, { status: 201 });
  }

  if (!body.sessionId?.trim()) {
    return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  }

  if (body.action === "TURN") {
    const state = await processInterviewTurn({
      sessionId: body.sessionId.trim(),
      citizenText: body.citizenText ?? "",
      messageId: body.messageId,
      skip: Boolean(body.skip),
      language: body.language,
      userId: authSession.userId,
    });
    if (!state) {
      return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
    }
    return NextResponse.json({ state });
  }

  if (body.action === "SWITCH_LANGUAGE") {
    const state = await switchInterviewLanguage({
      sessionId: body.sessionId.trim(),
      language: lang,
      userId: authSession.userId,
    });
    if (!state) {
      return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
    }
    return NextResponse.json({ state });
  }

  if (body.action === "MARK_SUBMITTED") {
    const state = await markInterviewSubmitted(
      body.sessionId.trim(),
      authSession.userId,
      body.draftId,
      body.submittedGrievanceId
    );
    if (!state) {
      return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
    }
    return NextResponse.json({ state });
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400 });
}
