import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  listAdminSuggestions,
  reviewCitizenSuggestion,
  type AdminSuggestionActionInput,
} from "@/lib/announcement-suggestions-service";

export async function GET() {
  const session = await getSessionContext();
  const res = await listAdminSuggestions(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as AdminSuggestionActionInput;
  if (!body.suggestionId || !body.action) {
    return NextResponse.json(
      { error: "suggestionId and action are required." },
      { status: 400 }
    );
  }
  const res = await reviewCitizenSuggestion(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
