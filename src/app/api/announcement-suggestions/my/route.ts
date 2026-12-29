import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  listMySuggestions,
  respondToSuggestionInfoRequest,
} from "@/lib/announcement-suggestions-service";

export async function GET() {
  const session = await getSessionContext();
  const res = await listMySuggestions(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as { suggestionId?: string; responseText?: string };
  const suggestionId = (body.suggestionId ?? "").trim();
  const responseText = (body.responseText ?? "").trim();
  if (!suggestionId) {
    return NextResponse.json({ error: "suggestionId is required." }, { status: 400 });
  }
  const res = await respondToSuggestionInfoRequest(session, suggestionId, responseText);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
