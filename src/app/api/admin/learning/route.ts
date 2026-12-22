import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createDatasetVersion,
  getAdminLearningDashboard,
  manageModelVersion,
  reviewLearningExample,
  triggerTrainingJob,
} from "@/lib/interviewer/learning-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSessionContext();
  const res = await getAdminLearningDashboard(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    action?: "REVIEW_EXAMPLE" | "CREATE_DATASET" | "TRIGGER_TRAINING" | "MANAGE_MODEL";
    exampleId?: string;
    reviewStatus?: "approved" | "rejected" | "needs_review";
    expectedIntent?: string;
    expectedNextQuestion?: string;
    minApprovedThreshold?: number;
    datasetVersion?: string;
    baseModel?: string;
    minExamples?: number;
    versionId?: string;
    modelAction?: "DEPLOY" | "ROLLBACK";
  };

  if (body.action === "REVIEW_EXAMPLE" && body.exampleId && body.reviewStatus) {
    const res = await reviewLearningExample(session, {
      exampleId: body.exampleId,
      reviewStatus: body.reviewStatus,
      expectedIntent: body.expectedIntent,
      expectedNextQuestion: body.expectedNextQuestion,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    return NextResponse.json(res);
  }

  if (body.action === "CREATE_DATASET") {
    const res = await createDatasetVersion(session, body.minApprovedThreshold ?? 1);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    return NextResponse.json(res, { status: 201 });
  }

  if (body.action === "TRIGGER_TRAINING" && body.datasetVersion) {
    const res = await triggerTrainingJob(session, {
      datasetVersion: body.datasetVersion,
      baseModel: body.baseModel,
      minExamples: body.minExamples ?? 20,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    return NextResponse.json(res);
  }

  if (body.action === "MANAGE_MODEL" && body.versionId && body.modelAction) {
    const res = await manageModelVersion(session, {
      versionId: body.versionId,
      action: body.modelAction,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    return NextResponse.json(res);
  }

  return NextResponse.json({ error: "Invalid learning action." }, { status: 400 });
}
