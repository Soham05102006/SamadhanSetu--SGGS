import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  collectLearningExample,
  withdrawLearningConsent,
} from "@/lib/interviewer/learning-service";

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    sessionId?: string;
    consentGranted?: boolean;
    citizenRating?: string;
    feedbackNotes?: string;
    source?: "citizen_interview" | "error_detector" | "citizen_feedback";
  };

  if (!body.sessionId?.trim()) {
    return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  }

  const res = await collectLearningExample({
    sessionId: body.sessionId.trim(),
    userId: session.userId,
    consentGranted: Boolean(body.consentGranted),
    citizenRating: body.citizenRating,
    feedbackNotes: body.feedbackNotes,
    source: body.source,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: res.collected ? 201 : 200 });
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("sessionId")?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  }

  const res = await withdrawLearningConsent({
    sessionId,
    userId: session.userId,
  });
  return NextResponse.json(res);
}
