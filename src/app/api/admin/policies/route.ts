import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { activatePolicyVersion } from "@/lib/policy-engine/policy-activation";
import { generateCitizenImpactPreview } from "@/lib/policy-engine/citizen-impact-preview";
import {
  listDigitalTwinScenarios,
  runPolicyDigitalTwin,
  saveDigitalTwinScenario,
  type DigitalTwinConfig,
} from "@/lib/policy-engine/policy-digital-twin";
import { reevaluateOpenGrievancesUnderActivePolicy } from "@/lib/policy-engine/policy-evaluation";
import { analyzePolicyFairness } from "@/lib/policy-engine/policy-fairness-detector";
import {
  configurePolicyRollout,
  listPolicyApprovalRequests,
  markPolicyValidated,
  reviewPolicyApproval,
  schedulePolicyActivation,
  submitPolicyForApproval,
} from "@/lib/policy-engine/policy-governance";
import {
  evaluatePolicyGuardian,
  getGuardianConfig,
  updateGuardianConfig,
} from "@/lib/policy-engine/policy-guardian";
import { predictPolicyImpact } from "@/lib/policy-engine/policy-impact-predictor";
import { computePolicyMonitoringMetrics } from "@/lib/policy-engine/policy-monitoring";
import {
  rollbackPolicyVersion,
  rollbackToPreviousActiveVersion,
} from "@/lib/policy-engine/policy-rollback";
import {
  simulateBatchComplaints,
  simulateSingleComplaint,
  type SimulatedComplaintInput,
} from "@/lib/policy-engine/policy-simulation";
import { getPolicyExplainabilityTimeline } from "@/lib/policy-engine/policy-timeline";
import type {
  PolicyPackageRawFiles,
  PolicyRolloutMode,
} from "@/lib/policy-engine/policy-types";
import {
  getActivePolicySnapshot,
  getPolicyActivationLogs,
  listPolicyVersions,
  previewPolicyDiff,
  uploadAndValidatePolicyVersion,
} from "@/lib/policy-engine/policy-version-service";

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const previewVersionId = searchParams.get("preview");
  const againstVersionId = searchParams.get("against");
  const exportFormat = searchParams.get("export");

  if (searchParams.get("fairness") === "1") {
    const minSample = Number(searchParams.get("minSample") || "5");
    return NextResponse.json(
      await analyzePolicyFairness(session, Number.isFinite(minSample) ? minSample : 5),
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (searchParams.get("timeline") === "1") {
    const timeline = await getPolicyExplainabilityTimeline(session, {
      versionId: searchParams.get("versionId") || undefined,
      actor: searchParams.get("actor") || undefined,
      eventType: searchParams.get("eventType") || undefined,
      from: searchParams.get("from") || undefined,
      to: searchParams.get("to") || undefined,
    });
    if (exportFormat === "csv") {
      const header = ["event_id", "timestamp", "source", "event_type", "version_id", "from_version_id", "actor_name", "summary"].join(",");
      const rows = timeline.events.map((e) =>
        [e.eventId, e.timestamp, e.source, e.eventType, e.versionId, e.fromVersionId ?? "", e.actorName, e.summary]
          .map(escapeCsvCell)
          .join(",")
      );
      return new NextResponse([header, ...rows].join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="policy-explainability-timeline.csv"',
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json(timeline, { headers: { "Cache-Control": "no-store" } });
  }

  if (searchParams.get("guardian") === "1") {
    return NextResponse.json(
      { config: await getGuardianConfig(session) },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (searchParams.get("digitalTwin") === "1") {
    return NextResponse.json(
      { scenarios: await listDigitalTwinScenarios(session) },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (previewVersionId) {
    try {
      const preview = await previewPolicyDiff(previewVersionId, againstVersionId);
      if (exportFormat === "csv") {
        const header = [
          "policy_id",
          "item_type",
          "change_type",
          "category_name",
          "old_department",
          "new_department",
          "old_sla_days",
          "new_sla_days",
          "old_evidence",
          "new_evidence",
          "old_priority",
          "new_priority",
          "old_human_review",
          "new_human_review",
          "risk_level",
          "production_impact",
        ].join(",");
        const lines = preview.items.map((item) =>
          [
            item.policyId,
            item.itemType,
            item.changeType,
            item.categoryName,
            item.oldDepartment ?? "",
            item.newDepartment ?? "",
            item.oldSlaDays ?? "",
            item.newSlaDays ?? "",
            item.oldEvidenceMode ?? "",
            item.newEvidenceMode ?? "",
            item.oldPriority ?? "",
            item.newPriority ?? "",
            item.oldHumanReview ?? "",
            item.newHumanReview ?? "",
            item.riskLevel,
            item.productionImpact,
          ]
            .map(escapeCsvCell)
            .join(",")
        );
        const csv = [header, ...lines].join("\n");
        return new NextResponse(csv, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="policy-diff-${preview.newVersionId}-vs-${preview.oldVersionId ?? "baseline"}.csv"`,
            "Cache-Control": "no-store",
          },
        });
      }
      return NextResponse.json({ preview }, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Preview failed." },
        { status: 404 }
      );
    }
  }

  const [versions, active, logs, approvalRequests, monitoring] = await Promise.all([
    listPolicyVersions(),
    getActivePolicySnapshot(),
    getPolicyActivationLogs(50),
    listPolicyApprovalRequests(),
    computePolicyMonitoringMetrics(),
  ]);

  const environment =
    process.env.NODE_ENV === "production" && process.env.POLICY_ENV === "PRODUCTION"
      ? "PRODUCTION"
      : "STAGING";

  return NextResponse.json(
    {
      environment,
      activeVersionId: active?.version.version_id ?? null,
      versions,
      logs,
      approvalRequests,
      monitoring,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required for policy management." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as {
    action?:
      | "UPLOAD_VALIDATE"
      | "VALIDATE_POLICY"
      | "SUBMIT_APPROVAL"
      | "REVIEW_APPROVAL"
      | "SCHEDULE_ACTIVATION"
      | "CONFIGURE_ROLLOUT"
      | "ACTIVATE"
      | "ROLLBACK"
      | "ROLLBACK_PREVIOUS"
      | "REEVALUATE_OPEN"
      | "SIMULATE_SINGLE"
      | "SIMULATE_BATCH"
      | "PREDICT_IMPACT"
      | "CITIZEN_IMPACT_PREVIEW"
      | "GUARDIAN_CONFIGURE"
      | "GUARDIAN_EMERGENCY_DISABLE"
      | "GUARDIAN_EVALUATE"
      | "DIGITAL_TWIN_RUN"
      | "DIGITAL_TWIN_SAVE";
    versionId?: string;
    versionName?: string;
    description?: string;
    reason?: string;
    comment?: string;
    decision?: "APPROVE" | "REJECT" | "REQUEST_CHANGES";
    scheduledFor?: string;
    rolloutMode?: PolicyRolloutMode;
    rolloutPercentage?: number;
    autoRollbackThreshold?: number | null;
    candidateVersionId?: string;
    baselineVersionId?: string | null;
    complaint?: SimulatedComplaintInput;
    samples?: SimulatedComplaintInput[];
    filters?: { departmentId?: string; categoryId?: string; taluka?: string };
    guardianConfig?: Record<string, unknown>;
    digitalTwinConfig?: DigitalTwinConfig;
    scenarioName?: string;
    files?: Partial<PolicyPackageRawFiles>;
  };

  try {
    if (body.action === "UPLOAD_VALIDATE") {
      if (
        !body.versionId ||
        !body.files?.department_directory_csv ||
        !body.files?.grievance_category_master_csv ||
        !body.files?.local_rules_csv ||
        !body.files?.fields_csv
      ) {
        return NextResponse.json(
          {
            error:
              "versionId and all four CSVs (department_directory_csv, grievance_category_master_csv, local_rules_csv, fields_csv) are required.",
          },
          { status: 400 }
        );
      }
      const res = await uploadAndValidatePolicyVersion({
        versionId: body.versionId,
        versionName: body.versionName || body.versionId,
        description: body.description,
        files: {
          department_directory_csv: body.files.department_directory_csv,
          grievance_category_master_csv: body.files.grievance_category_master_csv,
          local_rules_csv: body.files.local_rules_csv,
          fields_csv: body.files.fields_csv,
        },
        session,
      });
      return NextResponse.json(res, { status: res.report.valid ? 201 : 422 });
    }

    if (body.action === "VALIDATE_POLICY") {
      if (!body.versionId) return NextResponse.json({ error: "versionId is required." }, { status: 400 });
      return NextResponse.json(await markPolicyValidated(body.versionId, session));
    }

    if (body.action === "SUBMIT_APPROVAL") {
      if (!body.versionId) return NextResponse.json({ error: "versionId is required." }, { status: 400 });
      return NextResponse.json(
        await submitPolicyForApproval(body.versionId, body.comment || "Submitted for governance review", session)
      );
    }

    if (body.action === "REVIEW_APPROVAL") {
      if (!body.versionId || !body.decision || !body.comment?.trim()) {
        return NextResponse.json(
          { error: "versionId, decision, and review comment are required." },
          { status: 400 }
        );
      }
      return NextResponse.json(
        await reviewPolicyApproval(
          { versionId: body.versionId, decision: body.decision, comment: body.comment },
          session
        )
      );
    }

    if (body.action === "SCHEDULE_ACTIVATION") {
      if (!body.versionId || !body.scheduledFor) {
        return NextResponse.json({ error: "versionId and scheduledFor are required." }, { status: 400 });
      }
      return NextResponse.json(
        await schedulePolicyActivation(body.versionId, body.scheduledFor, body.reason || "", session)
      );
    }

    if (body.action === "CONFIGURE_ROLLOUT") {
      if (!body.versionId || !body.rolloutMode || body.rolloutPercentage === undefined) {
        return NextResponse.json(
          { error: "versionId, rolloutMode, and rolloutPercentage are required." },
          { status: 400 }
        );
      }
      return NextResponse.json(
        await configurePolicyRollout(
          {
            versionId: body.versionId,
            rolloutMode: body.rolloutMode,
            rolloutPercentage: body.rolloutPercentage,
            autoRollbackThreshold: body.autoRollbackThreshold,
            reason: body.reason,
          },
          session
        )
      );
    }

    if (body.action === "ACTIVATE") {
      if (!body.versionId) return NextResponse.json({ error: "versionId is required." }, { status: 400 });
      return NextResponse.json(
        await activatePolicyVersion(body.versionId, session, undefined, body.reason)
      );
    }

    if (body.action === "ROLLBACK") {
      if (!body.versionId) return NextResponse.json({ error: "versionId is required." }, { status: 400 });
      return NextResponse.json(await rollbackPolicyVersion(body.versionId, session, body.reason));
    }

    if (body.action === "ROLLBACK_PREVIOUS") {
      return NextResponse.json(await rollbackToPreviousActiveVersion(session, body.reason));
    }

    if (body.action === "REEVALUATE_OPEN") {
      return NextResponse.json(await reevaluateOpenGrievancesUnderActivePolicy(session));
    }

    if (body.action === "SIMULATE_SINGLE") {
      if (!body.candidateVersionId || !body.complaint?.description?.trim()) {
        return NextResponse.json(
          { error: "candidateVersionId and complaint.description are required." },
          { status: 400 }
        );
      }
      return NextResponse.json(
        await simulateSingleComplaint(body.complaint, body.candidateVersionId, body.baselineVersionId)
      );
    }

    if (body.action === "SIMULATE_BATCH") {
      if (!body.candidateVersionId) {
        return NextResponse.json({ error: "candidateVersionId is required." }, { status: 400 });
      }
      return NextResponse.json(
        await simulateBatchComplaints(body.candidateVersionId, body.baselineVersionId, body.samples)
      );
    }

    if (body.action === "PREDICT_IMPACT") {
      if (!body.candidateVersionId) {
        return NextResponse.json({ error: "candidateVersionId is required." }, { status: 400 });
      }
      return NextResponse.json(
        await predictPolicyImpact(body.candidateVersionId, session, body.baselineVersionId)
      );
    }

    if (body.action === "CITIZEN_IMPACT_PREVIEW") {
      if (!body.candidateVersionId) {
        return NextResponse.json({ error: "candidateVersionId is required." }, { status: 400 });
      }
      return NextResponse.json(
        await generateCitizenImpactPreview(
          body.candidateVersionId,
          session,
          body.baselineVersionId,
          body.filters
        )
      );
    }

    if (body.action === "GUARDIAN_CONFIGURE") {
      return NextResponse.json(await updateGuardianConfig(body.guardianConfig ?? {}, session));
    }

    if (body.action === "GUARDIAN_EMERGENCY_DISABLE") {
      return NextResponse.json(
        await updateGuardianConfig({ emergencyDisabled: true, autoRollbackEnabled: false }, session)
      );
    }

    if (body.action === "GUARDIAN_EVALUATE") {
      return NextResponse.json(await evaluatePolicyGuardian(session));
    }

    if (body.action === "DIGITAL_TWIN_RUN") {
      if (!body.digitalTwinConfig?.candidateVersionId) {
        return NextResponse.json({ error: "digitalTwinConfig.candidateVersionId is required." }, { status: 400 });
      }
      return NextResponse.json(await runPolicyDigitalTwin(body.digitalTwinConfig, session));
    }

    if (body.action === "DIGITAL_TWIN_SAVE") {
      if (!body.scenarioName?.trim() || !body.digitalTwinConfig?.candidateVersionId) {
        return NextResponse.json(
          { error: "scenarioName and digitalTwinConfig.candidateVersionId are required." },
          { status: 400 }
        );
      }
      return NextResponse.json(
        await saveDigitalTwinScenario(body.scenarioName, body.digitalTwinConfig, session),
        { status: 201 }
      );
    }

    return NextResponse.json({ error: "Unsupported policy action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Policy action failed." },
      { status: 400 }
    );
  }
}
