import { NextResponse } from "next/server";
import { submitCitizenInfoResponse } from "@/lib/grievance-service";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await req.json()) as { requestId?: string; responseText?: string };

  if (!body.requestId || !body.responseText?.trim()) {
    return NextResponse.json(
      { error: "requestId and responseText are required" },
      { status: 400 }
    );
  }

  const result = submitCitizenInfoResponse(id, body.requestId, body.responseText);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true });
}

