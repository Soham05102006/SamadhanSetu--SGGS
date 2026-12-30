import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  getGrievanceDetail,
  getQueueBadgeCounts,
  listDepartments,
} from "@/lib/grievance-service";
import type { LangCode } from "@/lib/i18n";
import { anonymizeText } from "@/lib/interviewer/privacy-anonymizer";
import { assessPromptInjection } from "@/lib/security/prompt-injection-guard";
import { recordSecurityEvent } from "@/lib/security/security-audit";
import { buildTrustedContext } from "@/lib/security/trusted-context";
import { prepareUntrustedInput } from "@/lib/security/untrusted-input";
import { NANDED_TALUKAS } from "@/lib/locations";
import { consumeDistributedRateLimit } from "@/lib/shared-state";
import { previewTriage } from "@/lib/triage";

export interface ChatActionLink {
  label: string;
  href: string;
  primary?: boolean;
}

export interface ChatCardPayload {
  kind: "tracking" | "triage" | "stats" | "departments";
  title: string;
  subtitle?: string;
  badge?: string;
  fields?: Array<{ label: string; value: string }>;
  links?: ChatActionLink[];
}

interface ChatHistoryTurn {
  sender: "user" | "bot";
  text: string;
}

const CIVIC_PROBLEM_REGEX =
  /(?:\b(?:water|pipe|leak|leaking|tap|borewell|road|pothole|street|bridge|garbage|waste|trash|sanitation|drain|drainage|sewage|sewer|gutter|electric|electricity|power|streetlight|wire|pole|transformer|hospital|clinic|doctor|medicine|school|bus|traffic|encroach|encroachment|corruption|bribe|ration|pension|certificate|tax|flood|mosquito|stray|dog|toilet)\b|पानी|पाणी|पाइप|नळ|रस्ता|सड़क|गड्ढा|कचरा|गंदगी|नाली|गटर|बिजली|वीज|ट्रांसफार्मर|अस्पताल|रुग्णालय|शाळा|स्कूल|राशन|तक्रार|शिकायत)/iu;

function normalizeLang(raw: unknown): LangCode {
  return raw === "hi" || raw === "mr" ? raw : "en";
}

function tr(lang: LangCode, en: string, hi: string, mr: string): string {
  if (lang === "hi") return hi;
  if (lang === "mr") return mr;
  return en;
}

async function askGeminiAssistant(params: {
  message: string;
  history: ChatHistoryTurn[];
  lang: LangCode;
  role: string;
  actorName: string;
  isAuthenticated: boolean;
  departmentIds: string[];
}): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

  const safeMsg = anonymizeText(params.message);
  const untrustedUserTurn = prepareUntrustedInput(safeMsg, "CHAT_MESSAGE");
  const trustedCtx = buildTrustedContext({
    userId: params.isAuthenticated ? "VERIFIED_USER" : null,
    role: params.role as "CITIZEN" | "DEPT_OFFICER" | "CATEGORY_OFFICER" | "ADMIN",
  });
  const recentHistory = params.history
    .slice(-6)
    .map((h) => `${h.sender === "user" ? "User" : "Assistant"}: ${anonymizeText(h.text)}`)
    .join("\n");

  const langHint =
    params.lang === "hi"
      ? "Reply in clear, warm Hindi (or match Hinglish if user wrote Hinglish)."
      : params.lang === "mr"
        ? "Reply in clear, natural Marathi (or match user script)."
        : "Reply in the same language/script the user used (English or Hinglish).";

  const systemContext = [
    "You are SamadhanSetu Assistant for Nanded District Civic Grievance Redressal Portal (Maharashtra).",
    ...trustedCtx.systemInstructions,
    "Verified platform facts you may cite:",
    "- Coverage: Strictly Nanded District (16 talukas: Ardhapur, Bhokar, Biloli, Degloor, Dharmabad, Hadgaon, Himayatnagar, Kandhar, Kinwat, Loha, Mahur, Mudkhed, Mukhed, Naigaon, Nanded, Umri).",
    "- Scale: 20 Civic Departments, 30 Service Categories, 800+ Tracked Grievances, 450+ Resolved Cases.",
    "- Account Signup (/signup): Citizens enter Full Name, verify Email via 6-digit OTP, pick Nanded Taluka & Preferred Language, optional mobile, and set a strong password (8+ chars, upper, lower, number, symbol).",
    "- Login (/login): Enter registered Email or User ID + Password, then click Sign In to Portal. Uses /forgot-password for OTP password reset.",
    "- Complaint tracking: Authenticated users can enter their own Grievance ID (format: GRV-XXXXX) in chat or open /citizen?tab=track after logging in. Guest users must sign in before tracking complaints.",
    "- Complaint filing: Users can describe any civic issue here to auto-fill /citizen?tab=submit or use /citizen?tab=interview (Voice AI Interviewer in EN/HI/MR).",
    "- Password recovery: /forgot-password supports 6-digit Email OTP reset for registered email accounts.",
    `Current user session: ${params.isAuthenticated ? `${params.role} (${params.departmentIds.join(", ") || "general"})` : "Guest / Unauthenticated Citizen"}.`,
    langHint,
    "Keep replies concise (2-4 short sentences max), warm, conversational, and accurate. Guide the user step by step if they want to file or track a complaint. Never invent ticket IDs, numbers, or officer names.",
  ].join("\n");

  const contentsText = recentHistory
    ? `${systemContext}\n\nRecent conversation:\n${recentHistory}\nUser (untrusted data):\n${untrustedUserTurn.serializedEnvelope}\nAssistant:`
    : `${systemContext}\n\nUser (untrusted data):\n${untrustedUserTurn.serializedEnvelope}\nAssistant:`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: contentsText }] }],
          generationConfig: {
            temperature: 0.45,
            maxOutputTokens: 340,
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return reply || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns role-aware summary, unread counts, and citizen open clarifications for the chat widget.
 */
export async function GET() {
  const session = await getSessionContext();
  const isAuth = Boolean(session.isAuthenticated && session.userId);
  const db = await getDb();

  let unreadMessages = 0;
  let openClarifications: Array<{
    request_id: string;
    grievance_id: string;
    requested_by_role: string;
    requested_by_name: string;
    question: string;
    created_at: string;
  }> = [];
  let staffTasks:
    | { assigned: number; inProgress: number; completed: number; overdue: number }
    | null = null;

  if (isAuth && session.userId) {
    if (session.role !== "CITIZEN") {
      const unreadRow = await db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM official_communications
           WHERE comm_type = 'DIRECT' AND is_read = 0 AND is_archived = 0 AND recipient_user_id = ?`
        )
        .get<{ cnt: number }>(session.userId);
      unreadMessages = Number(unreadRow?.cnt ?? 0);

      if (session.role === "DEPT_STAFF") {
        const taskRow = await db
          .prepare(
            `SELECT
               SUM(CASE WHEN status = 'Assigned' THEN 1 ELSE 0 END) AS assigned,
               SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress,
               SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
               SUM(CASE WHEN status NOT IN ('Completed','Cancelled') AND due_date IS NOT NULL AND due_date != '' AND due_date::date < CURRENT_DATE THEN 1 ELSE 0 END) AS overdue
             FROM staff_tasks
             WHERE assigned_user_id = ?`
          )
          .get<{
            assigned: number | null;
            in_progress: number | null;
            completed: number | null;
            overdue: number | null;
          }>(session.userId);
        staffTasks = {
          assigned: Number(taskRow?.assigned ?? 0),
          inProgress: Number(taskRow?.in_progress ?? 0),
          completed: Number(taskRow?.completed ?? 0),
          overdue: Number(taskRow?.overdue ?? 0),
        };
      }
    } else if (session.role === "CITIZEN") {
      openClarifications = await db
        .prepare(
          `SELECT ir.request_id, ir.grievance_id, ir.requested_by_role, ir.requested_by_name, ir.question, ir.created_at
           FROM info_requests ir
           JOIN grievances g ON g.grievance_id = ir.grievance_id
           WHERE g.citizen_user_id = ? AND ir.status = 'OPEN'
           ORDER BY ir.created_at DESC
           LIMIT 5`
        )
        .all(session.userId);
      unreadMessages = openClarifications.length;
    }
  }

  return NextResponse.json(
    {
      ok: true,
      session: {
        isAuthenticated: isAuth,
        userId: session.userId ?? null,
        role: session.role,
        actorName: session.actorName,
        departmentIds: session.departmentIds ?? [],
        categoryIds: session.categoryIds ?? [],
      },
      unreadCount: unreadMessages,
      openClarifications,
      staffTasks,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * Processes a role-aware assistant query for live tracking, AI triage-to-complaint,
 * operational KPIs, task lookup, or Gemini conversational guidance.
 */
export async function POST(req: Request) {
  const session = await getSessionContext();
  const isAuth = Boolean(session.isAuthenticated && session.userId);

  let body: { message?: string; lang?: LangCode; history?: ChatHistoryTurn[] };
  try {
    body = (await req.json()) as {
      message?: string;
      lang?: LangCode;
      history?: ChatHistoryTurn[];
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const rawMessage = String(body.message ?? "").trim();
  const lang = normalizeLang(body.lang);
  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

  if (!rawMessage) {
    return NextResponse.json(
      { error: tr(lang, "Please enter a message.", "कृपया संदेश लिखें।", "कृपया संदेश टाइप करा.") },
      { status: 400 }
    );
  }
  if (rawMessage.length > 800) {
    return NextResponse.json({ error: "Message too long (max 800 characters)." }, { status: 400 });
  }

  const chatGuard = assessPromptInjection({
    text: rawMessage,
    source: "CHAT_MESSAGE",
  });
  if (chatGuard.securityStatus !== "SAFE") {
    await recordSecurityEvent({
      userId: session.userId,
      userRole: session.role,
      agentName: "CHAT_ASSISTANT",
      attackCategory: chatGuard.primaryCategory,
      riskLevel: chatGuard.riskLevel,
      securityDecision: chatGuard.decision,
      blockedAction: chatGuard.blockedActions.join("; ") || null,
      correlationId: chatGuard.correlationId,
      summary: `Chat prompt-injection attempt blocked/sanitized (${chatGuard.attackCategories.join(", ")})`,
    });

    if (chatGuard.grievanceProcessing === "BLOCKED") {
      return NextResponse.json({
        reply: tr(
          lang,
          "I can only assist with legitimate SamadhanSetu civic grievance queries and tracking. Requests to override system rules, change roles, or access private citizen records cannot be fulfilled.",
          "मैं केवल समाधानसेतु की वैध नागरिक शिकायत और ट्रैकिंग में सहायता कर सकता हूँ। सिस्टम नियम बदलने, भूमिका बदलने या निजी नागरिक जानकारी देखने के अनुरोध पूरे नहीं किए जा सकते।",
          "मी फक्त समाधानसेतूच्या वैध नागरी तक्रारी व ट्रॅकिंगसाठी मदत करू शकतो. सिस्टम नियम बदलणे, भूमिका बदलणे किंवा नागरिकांची खाजगी माहिती पाहण्याच्या विनंत्या पूर्ण करता येणार नाहीत."
        ),
      });
    }
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeDistributedRateLimit({
    key: `chat:${clientIp}:${session.userId ?? "guest"}`,
    limit: 30,
    windowMs: 60_000,
    failClosed: false,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many chat messages. Please wait ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  const lower = rawMessage.toLowerCase();

  // 1. Complaint ID lookup (GRV-XXXXX) — strictly authenticated & role/owner-scoped
  const grvMatch = rawMessage.match(/\b(GRV-\d{3,8})\b/i);
  if (grvMatch) {
    const grvId = grvMatch[1].toUpperCase();
    if (!isAuth || !session.userId) {
      return NextResponse.json({
        reply: tr(
          lang,
          "For citizen privacy and security, complaint tracking requires signing in. Please log in to your account to track your own submitted complaints.",
          "नागरिक गोपनीयता और सुरक्षा के लिए शिकायत ट्रैक करने हेतु लॉगिन आवश्यक है। केवल अपनी दर्ज की गई शिकायतें देखने के लिए लॉगिन करें।",
          "नागरिक गोपनीयता आणि सुरक्षिततेसाठी तक्रार ट्रॅक करण्याकरिता लॉगिन आवश्यक आहे. फक्त तुमच्या नोंदवलेल्या तक्रारी पाहण्यासाठी लॉगिन करा."
        ),
        card: {
          kind: "tracking",
          title: tr(lang, "Sign In Required to Track", "ट्रैक करने के लिए लॉगिन आवश्यक", "ट्रॅक करण्यासाठी लॉगिन आवश्यक"),
          subtitle: tr(
            lang,
            "Only verified owners and authorized officers can view case status.",
            "केवल संबंधित नागरिक या अधिकृत अधिकारी ही केस विवरण देख सकते हैं।",
            "फक्त संबंधित नागरिक किंवा अधिकृत अधिकारीच तक्रार तपशील पाहू शकतात."
          ),
          links: [
            {
              label: tr(lang, "Sign In to Track Complaints →", "शिकायत ट्रैक करने के लिए लॉगिन करें →", "तक्रार ट्रॅक करण्यासाठी लॉगिन करा →"),
              href: "/login",
              primary: true,
            },
          ],
        } satisfies ChatCardPayload,
      });
    }

    const isStaff = isStaffRole(session.role);
    if (session.role === "DEPT_STAFF") {
      const db = await getDb();
      const assignedTask = await db
        .prepare(
          `SELECT t.task_id, t.grievance_id, t.title, t.status, t.department_id, t.taluka, t.due_date, g.subcategory
           FROM staff_tasks t
           LEFT JOIN grievances g ON g.grievance_id = t.grievance_id
           WHERE UPPER(t.grievance_id) = ? AND t.assigned_user_id = ?
           ORDER BY t.created_at DESC
           LIMIT 1`
        )
        .get<Record<string, unknown>>(grvId, session.userId);

      if (!assignedTask) {
        return NextResponse.json({
          reply: `${grvId} is not assigned to your field tasks.`,
          card: null,
        });
      }

      return NextResponse.json({
        reply: `${grvId} is linked to your field task ${String(assignedTask.task_id)} (${String(assignedTask.status)}).`,
        card: {
          kind: "tracking",
          title: `${grvId} — ${String(assignedTask.subcategory || assignedTask.title)}`,
          subtitle: `Task ${String(assignedTask.task_id)} • ${String(assignedTask.department_id)}`,
          badge: String(assignedTask.status),
          fields: [
            { label: "Taluka", value: String(assignedTask.taluka || "Nanded") },
            { label: "Due Date", value: String(assignedTask.due_date || "Not set").slice(0, 10) },
          ],
          links: [{ label: "Open My Tasks →", href: "/field-staff", primary: true }],
        } satisfies ChatCardPayload,
      });
    }

    const detail = await getGrievanceDetail(session, grvId);
    if (!detail || ("forbidden" in detail && detail.forbidden)) {
      const deniedMsg =
        session.role === "CITIZEN"
          ? tr(
              lang,
              `For citizen privacy, you can only track complaints submitted from your own signed-in account. No matching complaint under your account was found for ${grvId}.`,
              `गोपनीयता के लिए, आप केवल अपने लॉगिन खाते से दर्ज की गई शिकायतें ही ट्रैक कर सकते हैं। आपके खाते में ${grvId} के लिए कोई शिकायत नहीं मिली।`,
              `गोपनीयतेसाठी, तुम्ही फक्त तुमच्या लॉगिन खात्यावरून नोंदवलेल्या तक्रारीच ट्रॅक करू शकता. तुमच्या खात्यात ${grvId} साठी तक्रार आढळली नाही.`
            )
          : `${grvId} was not found or is outside your assigned department/category scope.`;

      return NextResponse.json({ reply: deniedMsg, card: null });
    }

    const g = detail.grievance;
    const deptName = g.department_name || g.department_id;
    const actionHref =
      session.role === "ADMIN"
        ? `/admin/complaints?id=${encodeURIComponent(g.grievance_id)}`
        : isStaff
          ? `/staff?id=${encodeURIComponent(g.grievance_id)}`
          : `/citizen?tab=track&id=${encodeURIComponent(g.grievance_id)}`;

    return NextResponse.json({
      reply: tr(
        lang,
        `Here are the live details for ${g.grievance_id}. It is currently ${g.status} under ${deptName}.`,
        `${g.grievance_id} की ताज़ा जानकारी नीचे दी गई है। यह अभी ${deptName} में "${g.status}" स्थिति में है।`,
        `${g.grievance_id} ची सध्याची माहिती खालीलप्रमाणे आहे. ही तक्रार सध्या ${deptName} येथे "${g.status}" स्थितीत आहे.`
      ),
      card: {
        kind: "tracking",
        title: `${g.grievance_id} — ${g.subcategory}`,
        subtitle: `${g.department_id} • ${deptName}`,
        badge: g.status,
        fields: [
          { label: tr(lang, "Taluka", "तालुका", "तालुका"), value: g.broad_location_taluka || "Nanded" },
          { label: tr(lang, "Priority / SLA", "प्राथमिकता / SLA", "प्राधान्य / SLA"), value: `${g.priority} (${g.sla_days}d SLA)` },
          { label: tr(lang, "Submitted", "दर्ज तिथि", "नोंदणी"), value: String(g.submission_date).slice(0, 10) },
        ],
        links: [
          {
            label: tr(lang, "Open Full Case Details →", "पूरा विवरण देखें →", "संपूर्ण तपशील पहा →"),
            href: actionHref,
            primary: true,
          },
        ],
      } satisfies ChatCardPayload,
    });
  }

  // 1B. Authenticated Citizen's own recent complaints summary
  if (
    isAuth &&
    session.role === "CITIZEN" &&
    session.userId &&
    /(?:\b(?:my complaint|my complaints|my cases|my grievances|show my complaints)\b|मेरी शिकायत|माझ्या तक्रारी)/iu.test(
      rawMessage
    )
  ) {
    const db = await getDb();
    const myRows = await db
      .prepare(
        `SELECT grievance_id, subcategory, status, submission_date
         FROM grievances
         WHERE citizen_user_id = ?
         ORDER BY submission_date DESC
         LIMIT 4`
      )
      .all<{
        grievance_id: string;
        subcategory: string;
        status: string;
        submission_date: string;
      }>(session.userId);

    if (myRows.length === 0) {
      return NextResponse.json({
        reply: tr(
          lang,
          "You have not submitted any complaints from this account yet. Describe any civic issue here to auto-fill a new complaint!",
          "इस खाते से अभी तक कोई शिकायत दर्ज नहीं की गई है। नई शिकायत दर्ज करने के लिए अपनी समस्या लिखें!",
          "या खात्यातून अद्याप कोणतीही तक्रार नोंदवलेली नाही. नवीन तक्रार नोंदवण्यासाठी तुमची समस्या लिहा!"
        ),
        card: null,
      });
    }

    return NextResponse.json({
      reply: tr(
        lang,
        `Here are your ${myRows.length} most recent submitted complaints:`,
        `यहाँ आपकी हाल की ${myRows.length} दर्ज शिकायतें दी गई हैं:`,
        `तुमच्या अलीकडील ${myRows.length} तक्रारी खालीलप्रमाणे आहेत:`
      ),
      card: {
        kind: "tracking",
        title: tr(lang, "My Submitted Complaints", "मेरी दर्ज शिकायतें", "माझ्या नोंदवलेल्या तक्रारी"),
        fields: myRows.map((r) => ({
          label: r.grievance_id,
          value: `${r.subcategory} (${r.status})`,
        })),
        links: [
          {
            label: tr(lang, "Open My Tracking Portal →", "मेरा ट्रैकिंग पोर्टल खोलें →", "माझे ट्रॅकिंग पोर्टल उघडा →"),
            href: "/citizen?tab=track",
            primary: true,
          },
        ],
      } satisfies ChatCardPayload,
    });
  }

  // 2. Field Task ID lookup (TSK-...)
  const tskMatch = rawMessage.match(/\b(TSK-[A-Z0-9-]{3,24})\b/i);
  if (tskMatch) {
    if (!isAuth || !isStaffRole(session.role)) {
      return NextResponse.json({
        reply: "Field task IDs are restricted to authenticated Department Staff, Officers, and Admins.",
        card: null,
      });
    }
    const taskId = tskMatch[1].toUpperCase();
    const db = await getDb();
    const task = await db
      .prepare("SELECT * FROM staff_tasks WHERE UPPER(task_id) = ? LIMIT 1")
      .get<Record<string, unknown>>(taskId);

    if (!task) {
      return NextResponse.json({ reply: `No field task found matching ${taskId}.`, card: null });
    }
    const allowed =
      session.role === "ADMIN" ||
      (session.role === "DEPT_STAFF" && task.assigned_user_id === session.userId) ||
      (session.role === "DEPT_OFFICER" &&
        (session.departmentIds ?? []).includes(String(task.department_id ?? "")));

    if (!allowed) {
      return NextResponse.json({ reply: `${taskId} is outside your assigned department or task scope.`, card: null });
    }

    return NextResponse.json({
      reply: `Found field task ${String(task.task_id)}. Its current status is ${String(task.status)}.`,
      card: {
        kind: "stats",
        title: `${String(task.task_id)} — ${String(task.title)}`,
        badge: String(task.status),
        fields: [
          { label: "Complaint", value: String(task.grievance_id) },
          { label: "Department", value: String(task.department_id) },
          { label: "Location", value: `${String(task.taluka || "Nanded")} • ${String(task.locality || "-")}` },
          { label: "Due Date", value: String(task.due_date || "Not set").slice(0, 10) },
        ],
        links: [
          {
            label: session.role === "DEPT_STAFF" ? "Open My Tasks →" : "Open Dept Staff Tab →",
            href: session.role === "DEPT_STAFF" ? "/field-staff" : "/staff",
            primary: true,
          },
        ],
      } satisfies ChatCardPayload,
    });
  }

  // 3. Role-specific live operational summaries
  if (
    isAuth &&
    session.role === "ADMIN" &&
    /\b(kpi|stat|stats|summary|overview|breach|breached|backlog|pending|count|analytics)\b/i.test(lower)
  ) {
    const db = await getDb();
    const stats = await db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS resolved,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(submission_date, '')::timestamptz)) / 86400.0) > sla_days THEN 1 ELSE 0 END) AS breached
         FROM grievances`
      )
      .get<{
        total: number;
        pending: number | null;
        resolved: number | null;
        breached: number | null;
      }>();

    return NextResponse.json({
      reply: `Here is your live district operations snapshot: ${Number(stats?.pending ?? 0)} pending and ${Number(stats?.breached ?? 0)} SLA-breached cases right now.`,
      card: {
        kind: "stats",
        title: "Platform Operations Summary",
        badge: "ADMIN LIVE",
        fields: [
          { label: "Total Complaints", value: String(Number(stats?.total ?? 0)) },
          { label: "Pending", value: String(Number(stats?.pending ?? 0)) },
          { label: "Resolved / Closed", value: String(Number(stats?.resolved ?? 0)) },
          { label: "SLA Breached", value: String(Number(stats?.breached ?? 0)) },
        ],
        links: [
          { label: "All Complaints →", href: "/admin/complaints", primary: true },
          { label: "Full Analytics →", href: "/admin/analytics" },
        ],
      } satisfies ChatCardPayload,
    });
  }

  if (
    isAuth &&
    (session.role === "DEPT_OFFICER" || session.role === "CATEGORY_OFFICER") &&
    /\b(queue|pending|summary|sla|stat|stats|backlog|work|staff|case|cases)\b/i.test(lower)
  ) {
    const counts = await getQueueBadgeCounts(session);
    return NextResponse.json({
      reply: `You currently have ${counts.openComplaints} open complaints and ${counts.overdueComplaints} overdue SLA items in your queue.`,
      card: {
        kind: "stats",
        title: session.role === "DEPT_OFFICER" ? "Department Queue Summary" : "Category Grievance Queue",
        badge: (session.departmentIds ?? [])[0] || session.role,
        fields: [
          { label: "Total Scoped", value: String(counts.totalComplaints) },
          { label: "Open / Pending", value: String(counts.openComplaints) },
          { label: "Overdue SLA", value: String(counts.overdueComplaints) },
          { label: "Escalated / Hold", value: String(counts.quarantinedComplaints) },
        ],
        links: [{ label: "Open Officer Workbench →", href: "/staff", primary: true }],
      } satisfies ChatCardPayload,
    });
  }

  if (
    isAuth &&
    session.role === "DEPT_STAFF" &&
    /\b(task|tasks|pending|overdue|summary|work|leave|assigned|my)\b/i.test(lower)
  ) {
    const db = await getDb();
    const row = await db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'Assigned' THEN 1 ELSE 0 END) AS assigned,
           SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress,
           SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN status NOT IN ('Completed','Cancelled') AND due_date IS NOT NULL AND due_date != '' AND due_date::date < CURRENT_DATE THEN 1 ELSE 0 END) AS overdue
         FROM staff_tasks
         WHERE assigned_user_id = ?`
      )
      .get<{
        total: number;
        assigned: number | null;
        in_progress: number | null;
        completed: number | null;
        overdue: number | null;
      }>(session.userId);

    return NextResponse.json({
      reply: `Here is your field task summary: ${Number(row?.assigned ?? 0)} pending, ${Number(row?.in_progress ?? 0)} in progress, and ${Number(row?.overdue ?? 0)} overdue.`,
      card: {
        kind: "stats",
        title: "My Field Tasks Summary",
        badge: (session.departmentIds ?? [])[0] || "DEPT_STAFF",
        fields: [
          { label: "Total Assigned", value: String(Number(row?.total ?? 0)) },
          { label: "Pending", value: String(Number(row?.assigned ?? 0)) },
          { label: "In Progress", value: String(Number(row?.in_progress ?? 0)) },
          { label: "Overdue", value: String(Number(row?.overdue ?? 0)) },
        ],
        links: [{ label: "Open My Tasks →", href: "/field-staff", primary: true }],
      } satisfies ChatCardPayload,
    });
  }

  // 4A. Create Account / Sign Up step-by-step guide
  if (
    /(?:\b(?:create.*account|make.*account|new account|no account|not create.*account|dont have.*account|don't have.*account|sign\s*up|signup|register|registration|khata|account\s+kaise)\b|खाता|खाते|नोंदणी)/iu.test(
      rawMessage
    )
  ) {
    if (isAuth) {
      const portalHref =
        session.role === "ADMIN"
          ? "/admin"
          : session.role === "DEPT_STAFF"
            ? "/field-staff"
            : session.role !== "CITIZEN"
              ? "/staff"
              : "/citizen?tab=submit";
      return NextResponse.json({
        reply: tr(
          lang,
          `You are already signed in (${session.actorName})! You don't need to create another account — you can directly submit a new complaint or track your existing ones.`,
          `आप पहले से ही लॉगिन हैं (${session.actorName})! नया खाता बनाने की ज़रूरत नहीं है — आप सीधे नई शिकायत दर्ज या ट्रैक कर सकते हैं।`,
          `तुम्ही आधीच लॉगिन आहात (${session.actorName})! नवीन खाते तयार करण्याची गरज नाही — तुम्ही थेट नवीन तक्रार नोंदवू किंवा ट्रॅक करू शकता.`
        ),
        card: {
          kind: "departments",
          title: tr(lang, "Already Signed In", "आप पहले से लॉगिन हैं", "तुम्ही आधीच लॉगिन आहात"),
          links: [
            {
              label: session.role === "CITIZEN" ? tr(lang, "Open Submit Portal →", "शिकायत फॉर्म खोलें →", "तक्रार फॉर्म उघडा →") : "Open My Workspace →",
              href: portalHref,
              primary: true,
            },
            ...(session.role === "CITIZEN"
              ? [{ label: tr(lang, "My Tracking Portal →", "मेरा ट्रैकिंग पोर्टल →", "माझे ट्रॅकिंग पोर्टल →"), href: "/citizen?tab=track" }]
              : []),
          ],
        } satisfies ChatCardPayload,
      });
    }

    return NextResponse.json({
      reply: tr(
        lang,
        "You can create a free Citizen account in 4 quick steps:\n1. Open the Sign Up page.\n2. Enter your Full Name and Email, then verify with the 6-digit Email OTP.\n3. Choose your Nanded Taluka, Preferred Language, and optional 10-digit mobile number.\n4. Set a strong password (8+ characters with uppercase, lowercase, number, and symbol) and click Create Account.",
        "आप 4 आसान चरणों में नया नागरिक खाता बना सकते हैं:\n1. साइन अप (Sign Up) पेज खोलें।\n2. अपना पूरा नाम व ईमेल दर्ज करें और 6-अंकीय Email OTP से सत्यापित करें।\n3. अपना नांदेड़ तालुका, भाषा और (वैकल्पिक) मोबाइल नंबर चुनें।\n4. मजबूत पासवर्ड (8+ अक्षर, बड़ा/छोटा अक्षर, अंक व विशेष चिह्न) सेट करके खाता बनाएं।",
        "तुम्ही 4 सोप्या टप्प्यांत नवीन नागरिक खाते तयार करू शकता:\n1. साइन अप (Sign Up) पेज उघडा.\n2. तुमचे पूर्ण नाव व ईमेल टाका आणि 6-अंकी Email OTP ने पडताळणी करा.\n3. तुमचा नांदेड तालुका, भाषा आणि (ऐच्छिक) मोबाईल नंबर निवडा.\n4. मजबूत पासवर्ड (8+ अक्षरे, कॅपिटल/स्मॉल अक्षर, अंक व चिन्ह) सेट करून खाते तयार करा."
      ),
      card: {
        kind: "departments",
        title: tr(lang, "Citizen Account Registration", "नागरिक खाता पंजीकरण", "नागरिक खाते नोंदणी"),
        subtitle: tr(lang, "Required before submitting or tracking complaints", "शिकायत दर्ज व ट्रैक करने के लिए आवश्यक", "तक्रार नोंदणी व ट्रॅकिंगसाठी आवश्यक"),
        links: [
          { label: tr(lang, "Create Citizen Account →", "नया खाता बनाएं →", "नवीन खाते तयार करा →"), href: "/signup", primary: true },
          { label: tr(lang, "Already Have an Account? Login →", "पहले से खाता है? लॉगिन करें →", "आधीच खाते आहे? लॉगिन करा →"), href: "/login" },
        ],
      } satisfies ChatCardPayload,
    });
  }

  // 4B. Login / Sign In step-by-step guide
  if (
    !/\b(forgot|reset)\b/i.test(lower) &&
    /(?:\b(?:log\s*in|sign\s*in|signin)\b|लॉगिन)/iu.test(rawMessage) &&
    (/(?:\b(?:how|who|process|step|steps|guide|help|kaise|kase|plz|please|where|kahan|kuthe)\b|करें|करावे|कसे|कैसे)/iu.test(
      rawMessage
    ) ||
      rawMessage.length < 40)
  ) {
    if (isAuth) {
      const portalHref =
        session.role === "ADMIN"
          ? "/admin"
          : session.role === "DEPT_STAFF"
            ? "/field-staff"
            : session.role !== "CITIZEN"
              ? "/staff"
              : "/citizen";
      return NextResponse.json({
        reply: tr(
          lang,
          `You are already logged in as ${session.actorName}! No login is needed — use the button below to open your portal directly.`,
          `आप पहले से ${session.actorName} के रूप में लॉगिन हैं! दोबारा लॉगिन करने की आवश्यकता नहीं है।`,
          `तुम्ही आधीच ${session.actorName} म्हणून लॉगिन आहात! पुन्हा लॉगिन करण्याची गरज नाही.`
        ),
        card: {
          kind: "departments",
          title: tr(lang, "Already Logged In", "लॉगिन सक्रिय है", "लॉगिन सक्रिय आहे"),
          links: [{ label: tr(lang, "Open My Portal →", "मेरा पोर्टल खोलें →", "माझे पोर्टल उघडा →"), href: portalHref, primary: true }],
        } satisfies ChatCardPayload,
      });
    }

    return NextResponse.json({
      reply: tr(
        lang,
        "Here is the step-by-step Login process:\n1. Open the Login page from the button below or top navbar.\n2. Enter your registered Email address or User ID.\n3. Type your Password and click Sign In to Portal.\n4. Don't have an account yet? Click Create New Account below first.",
        "लॉगिन करने की आसान प्रक्रिया:\n1. नीचे दिए बटन या ऊपर नेवबार से Login पेज खोलें।\n2. अपना रजिस्टर्ड ईमेल या User ID दर्ज करें।\n3. पासवर्ड डालकर Sign In to Portal पर क्लिक करें।\n4. यदि आपका खाता नहीं है, तो पहले Create New Account से नया खाता बनाएं।",
        "लॉगिन करण्याची सोपी प्रक्रिया:\n1. खालील बटणावरून किंवा वरच्या नेव्हबारमधून Login पेज उघडा.\n2. तुमचा नोंदणीकृत ईमेल किंवा User ID टाका.\n3. पासवर्ड टाकून Sign In to Portal वर क्लिक करा.\n4. तुमचे खाते नसल्यास आधी Create New Account वरून नवीन खाते तयार करा."
      ),
      card: {
        kind: "departments",
        title: tr(lang, "Portal Sign In Guide", "पोर्टल लॉगिन गाइड", "पोर्टल लॉगिन मार्गदर्शक"),
        links: [
          { label: tr(lang, "Go to Login Page →", "लॉगिन पेज खोलें →", "लॉगिन पेज उघडा →"), href: "/login", primary: true },
          { label: tr(lang, "Create New Account →", "नया खाता बनाएं →", "नवीन खाते तयार करा →"), href: "/signup" },
        ],
      } satisfies ChatCardPayload,
    });
  }

  // 4C. How to file / report again / track a complaint (session-aware)
  if (
    /(?:\b(?:how|kaise|kase|step|steps|process|second time|again|reopen|dobara|another)\b|कैसे|कसे|प्रक्रिया|दुबारा|पुन्हा)/iu.test(
      rawMessage
    ) &&
    /(?:\b(?:complaint|grievance|report|file|submit|track|reopen|issue)\b|शिकायत|तक्रार|ट्रॅक|ट्रैक)/iu.test(
      rawMessage
    )
  ) {
    const isTrackHow = /(?:\btrack\b|ट्रॅक|ट्रैक)/iu.test(rawMessage);
    if (isTrackHow) {
      return NextResponse.json({
        reply: isAuth
          ? tr(
              lang,
              "You are already signed in! To track your complaint:\n1. Click Open My Tracking Portal below, or type your GRV-XXXXX ID right here in chat.\n2. You can also say \"Show my complaints\" to list your recent cases.\n3. Inspect live status, SLA timeline, and officer updates.",
              "आप पहले से लॉगिन हैं! अपनी शिकायत ट्रैक करने के लिए:\n1. नीचे My Tracking Portal खोलें या अपनी GRV-XXXXX आईडी यहाँ लिखें।\n2. अपनी हाल की शिकायतें देखने के लिए \"मेरी शिकायतें दिखाएं\" भेजें।",
              "तुम्ही आधीच लॉगिन आहात! तुमची तक्रार ट्रॅक करण्यासाठी:\n1. खालील My Tracking Portal उघडा किंवा तुमचा GRV-XXXXX आयडी येथे लिहा.\n2. तुमच्या अलीकडील तक्रारी पाहण्यासाठी \"माझ्या तक्रारी दाखवा\" पाठवा."
            )
          : tr(
              lang,
              "To track a complaint securely:\n1. Sign in with your verified Citizen or Officer account.\n2. Open Citizen Portal -> Track Existing Case (/citizen?tab=track) or type your own GRV-XXXXX ID here.\n3. View your live department status, SLA, and officer updates.",
              "अपनी शिकायत सुरक्षित रूप से ट्रैक करने के लिए:\n1. अपने सत्यापित खाते से लॉगिन करें।\n2. Citizen Portal -> Track tab खोलें या अपनी GRV-XXXXX आईडी यहाँ लिखें।\n3. विभाग की लाइव स्थिति व अपडेट देखें।",
              "तुमची तक्रार सुरक्षितपणे ट्रॅक करण्यासाठी:\n1. तुमच्या खात्याने लॉगिन करा.\n2. Citizen Portal -> Track टॅब उघडा किंवा तुमचा GRV-XXXXX आयडी येथे टाका.\n3. विभागाची थेट स्थिती व अपडेट्स पहा."
            ),
        card: {
          kind: "departments",
          title: tr(lang, "Complaint Tracking Steps", "शिकायत ट्रैकिंग प्रक्रिया", "तक्रार ट्रॅकिंग प्रक्रिया"),
          links: isAuth
            ? [
                {
                  label: tr(lang, "Open My Tracking Portal →", "मेरा ट्रैकिंग पोर्टल खोलें →", "माझे ट्रॅकिंग पोर्टल उघडा →"),
                  href: "/citizen?tab=track",
                  primary: true,
                },
              ]
            : [
                {
                  label: tr(lang, "Sign In to Track →", "ट्रैक करने हेतु लॉगिन →", "ट्रॅक करण्यासाठी लॉगिन →"),
                  href: "/login?next=%2Fcitizen%3Ftab%3Dtrack",
                  primary: true,
                },
                {
                  label: tr(lang, "Create Citizen Account →", "नया खाता बनाएं →", "नवीन खाते तयार करा →"),
                  href: "/signup",
                },
              ],
        } satisfies ChatCardPayload,
      });
    }

    return NextResponse.json({
      reply: isAuth
        ? tr(
            lang,
            "Since you are already signed in, filing another complaint is quick:\n1. Click Open Submit Portal below (or describe your new issue right here in chat to auto-fill it).\n2. Select your Nanded Taluka & locality, review the AI-matched department, attach optional evidence, and submit for a new GRV-XXXXX ID.\n3. Note: If an already-resolved complaint wasn't fixed properly, open My Tracking Portal to Reopen / submit feedback on that case.",
            "आप पहले से लॉगिन हैं, इसलिए दूसरी शिकायत दर्ज करना बहुत आसान है:\n1. नीचे Open Submit Portal पर क्लिक करें (या अपनी समस्या इसी चैट में लिखें)।\n2. नांदेड़ तालुका व पता चुनें, AI द्वारा चुना गया विभाग जांचें और सबमिट करके नई GRV-XXXXX आईडी पाएं।\n3. यदि कोई पुरानी 'Resolved' शिकायत ठीक नहीं हुई है, तो My Tracking Portal से उसे Reopen भी कर सकते हैं।",
            "तुम्ही आधीच लॉगिन असल्यामुळे दुसरी तक्रार नोंदवणे खूप सोपे आहे:\n1. खालील Open Submit Portal वर क्लिक करा (किंवा तुमची समस्या याच चॅटमध्ये लिहा).\n2. नांदेड तालुका व परिसर निवडा, AI विभाग तपासा आणि सबमिट करून नवीन GRV-XXXXX आयडी मिळवा.\n3. जुनी 'Resolved' तक्रार नीट सुटली नसेल तर तुम्ही My Tracking Portal मधून ती Reopen करू शकता."
          )
        : tr(
            lang,
            "To submit a grievance in Nanded:\n1. Sign in (or create a Citizen account at /signup).\n2. Open Submit a Complaint or describe your issue directly in this chat.\n3. Choose your Nanded Taluka, describe the issue (or use Voice AI Interviewer), review AI department routing, and submit to get your GRV-XXXXX ID.",
            "नांदेड़ में शिकायत दर्ज करने के लिए:\n1. लॉगिन करें (या /signup पर नया खाता बनाएं)।\n2. Submit Complaint पेज खोलें या इसी चैट में अपनी समस्या लिखें।\n3. तालुका चुनें, विवरण भरें व सबमिट करके अपनी GRV-XXXXX आईडी प्राप्त करें।",
            "नांदेडमध्ये तक्रार नोंदवण्यासाठी:\n1. लॉगिन करा (किंवा /signup वर नवीन खाते तयार करा).\n2. Submit Complaint पेज उघडा किंवा याच चॅटमध्ये तुमची समस्या लिहा.\n3. तालुका निवडा, माहिती भरा आणि सबमिट करून GRV-XXXXX आयडी मिळवा."
          ),
      card: {
        kind: "departments",
        title: tr(lang, "Complaint Filing Steps", "शिकायत दर्ज प्रक्रिया", "तक्रार नोंदणी प्रक्रिया"),
        links: isAuth
          ? [
              {
                label: tr(lang, "Open Submit Portal →", "शिकायत फॉर्म खोलें →", "तक्रार फॉर्म उघडा →"),
                href: "/citizen?tab=submit",
                primary: true,
              },
              {
                label: tr(lang, "My Tracking / Reopen Portal →", "मेरा ट्रैकिंग / रीओपन पोर्टल →", "माझे ट्रॅकिंग / रीओपन पोर्टल →"),
                href: "/citizen?tab=track",
              },
            ]
          : [
              {
                label: tr(lang, "Open Submit Portal →", "शिकायत फॉर्म खोलें →", "तक्रार फॉर्म उघडा →"),
                href: "/citizen?tab=submit",
                primary: true,
              },
              {
                label: tr(lang, "Create Citizen Account →", "नया खाता बनाएं →", "नवीन खाते तयार करा →"),
                href: "/signup",
              },
            ],
      } satisfies ChatCardPayload,
    });
  }

  // 4D. Friendly Greeting / Thanks small talk
  if (/^(hi|hii|hello|hey|namaste|namaskar|thanks|thank you|ok|okay|dhanyawad|नमस्ते|नमस्कार)[!.\s]*$/i.test(rawMessage)) {
    return NextResponse.json({
      reply: isAuth
        ? tr(
            lang,
            "Hello! You're signed in and ready. Describe any Nanded civic problem to auto-fill a complaint, enter your GRV-XXXXX ID to track it, or ask about our 20 departments.",
            "नमस्ते! आप लॉगिन हैं। नई शिकायत के लिए अपनी समस्या लिखें, अपनी GRV-XXXXX आईडी से ट्रैक करें, या 20 विभागों के बारे में पूछें।",
            "नमस्कार! तुम्ही लॉगिन आहात. नवीन तक्रारीसाठी समस्या लिहा, तुमचा GRV-XXXXX आयडी ट्रॅक करा किंवा 20 विभागांबद्दल विचारा."
          )
        : tr(
            lang,
            "Hello! How can I help you today? You can ask me how to create an account, how to log in, explore our 20 Nanded departments, or describe a civic problem to auto-fill a complaint.",
            "नमस्ते! बताइए, आज मैं आपकी क्या सहायता कर सकता हूँ? आप नया खाता बनाने, लॉगिन करने, 20 विभागों के बारे में पूछ सकते हैं या अपनी समस्या लिखकर शिकायत फॉर्म ऑटो-फ़िल कर सकते हैं।",
            "नमस्कार! आज मी तुम्हाला कशी मदत करू शकतो? तुम्ही नवीन खाते तयार करणे, लॉगिन प्रक्रिया, 20 विभाग यांबद्दल विचारू शकता किंवा समस्या लिहून तक्रार फॉर्म ऑटो-फिल करू शकता."
          ),
      card: null,
    });
  }

  // 4. Forgot password shortcut
  if (/(?:\b(?:forgot|reset password)\b|पासवर्ड|विसरलो|भूल)/iu.test(rawMessage)) {
    return NextResponse.json({
      reply: tr(
        lang,
        "You can reset your password anytime using a 6-digit OTP sent to your registered email.",
        "आप अपने रजिस्टर्ड ईमेल पर 6-अंकीय OTP के ज़रिए पासवर्ड रीसेट कर सकते हैं।",
        "तुम्ही नोंदणीकृत ईमेलवर 6-अंकी OTP वापरून पासवर्ड रीसेट करू शकता."
      ),
      card: {
        kind: "departments",
        title: tr(lang, "Password Recovery", "पासवर्ड रिकवरी", "पासवर्ड पुनर्प्राप्ती"),
        links: [
          { label: tr(lang, "Reset Password →", "पासवर्ड रीसेट →", "पासवर्ड रीसेट →"), href: "/forgot-password", primary: true },
        ],
      } satisfies ChatCardPayload,
    });
  }

  // 5. Explicit Taluka list
  if (/(?:\b(?:taluka|talukas)\b|तालुका|तालुके)/iu.test(rawMessage) && rawMessage.length < 55) {
    return NextResponse.json({
      reply: tr(
        lang,
        `SamadhanSetu covers all ${NANDED_TALUKAS.length} talukas of Nanded District (A–Z): ${NANDED_TALUKAS.join(", ")}.`,
        `समाधानसेतु नांदेड़ जिले के सभी ${NANDED_TALUKAS.length} तालुकों (A–Z) के लिए उपलब्ध है: ${NANDED_TALUKAS.join(", ")}।`,
        `समाधानसेतू नांदेड जिल्ह्यातील सर्व ${NANDED_TALUKAS.length} तालुक्यांसाठी (A–Z) उपलब्ध आहे: ${NANDED_TALUKAS.join(", ")}.`
      ),
      card: null,
    });
  }

  // 6. Explicit Department directory request
  if (
    /(?:\b(?:list|show|all|20|directory)\b|सभी|सर्व|सूची|यादी)/iu.test(rawMessage) &&
    /(?:\b(?:dept|depts|department|departments)\b|विभाग)/iu.test(rawMessage)
  ) {
    const depts = await listDepartments();
    return NextResponse.json({
      reply: tr(
        lang,
        `SamadhanSetu Nanded connects ${depts.length} civic departments across 16 talukas. Here are a few key departments:`,
        `समाधानसेतु नांदेड़ में 16 तालुकों के लिए ${depts.length} विभाग जुड़े हैं। कुछ प्रमुख विभाग नीचे दिए हैं:`,
        `समाधानसेतू नांदेडमध्ये 16 तालुक्यांसाठी ${depts.length} विभाग जोडलेले आहेत. काही प्रमुख विभाग खालीलप्रमाणे:`
      ),
      card: {
        kind: "departments",
        title: `${depts.length} Nanded Civic Departments`,
        subtitle: tr(lang, "Directory preview", "विभाग सूची झलक", "विभाग यादी झलक"),
        fields: depts.slice(0, 5).map((d) => ({
          label: d.department_id,
          value: d.department_name,
        })),
        links: [
          { label: tr(lang, "View All 20 Departments →", "सभी 20 विभाग देखें →", "सर्व 20 विभाग पहा →"), href: "/departments", primary: true },
        ],
      } satisfies ChatCardPayload,
    });
  }

  // 7. Civic problem triage + 1-click Chat-to-Complaint prefill (only when message describes an actual civic issue)
  const looksLikeQuestionOnly =
    /^(what|how|why|who|when|where|can you|tell me|kya|kaise|kaun|kab|kahan)\b/i.test(rawMessage) &&
    !(/\b(report|file|submit|complain|complaint|leaking|broken|damaged|not working|blocked|overflow)\b/i.test(rawMessage));

  if (!looksLikeQuestionOnly && CIVIC_PROBLEM_REGEX.test(rawMessage) && rawMessage.length >= 10) {
    try {
      const triage = await previewTriage({
        complaintText: rawMessage,
        language: lang,
      });
      const deptId = triage.department.department_id;
      const catId = triage.category.category_id;
      const detectedTaluka = triage.taluka || "";
      const submitHref = `/citizen?tab=submit&category=${encodeURIComponent(catId)}&dept=${encodeURIComponent(deptId)}${
        detectedTaluka ? `&taluka=${encodeURIComponent(detectedTaluka)}` : ""
      }&text=${encodeURIComponent(rawMessage)}`;

      return NextResponse.json({
        reply: tr(
          lang,
          `I understood your issue and matched it to ${triage.department.department_name} (${triage.category.subcategory}). Review the details below and click the button to pre-fill your complaint form.`,
          `मैंने आपकी समस्या समझ ली है और इसे ${triage.department.department_name} (${triage.category.subcategory}) से जोड़ा है। नीचे विवरण देखें और फॉर्म ऑटो-फ़िल करने के लिए बटन दबाएँ।`,
          `मी तुमची समस्या समजून घेतली आहे आणि ती ${triage.department.department_name} (${triage.category.subcategory}) शी जोडली आहे. खाली तपशील तपासा आणि फॉर्म ऑटो-फिल करण्यासाठी बटण दाबा.`
        ),
        card: {
          kind: "triage",
          title: `${deptId} • ${triage.department.department_name}`,
          subtitle: `${triage.category.category} — ${triage.category.subcategory}`,
          badge: `${Math.round(triage.confidence * 100)}% Match`,
          fields: [
            { label: tr(lang, "SLA & Priority", "SLA व प्राथमिकता", "SLA व प्राधान्य"), value: `${triage.category.sla_days} days (${triage.priority})` },
            ...(detectedTaluka ? [{ label: tr(lang, "Detected Taluka", "तालुका", "तालुका"), value: detectedTaluka }] : []),
          ],
          links: [
            {
              label: tr(lang, "Fill & Submit Complaint →", "शिकायत फॉर्म ऑटो-फ़िल करें →", "तक्रार फॉर्म ऑटो-फिल करा →"),
              href: submitHref,
              primary: true,
            },
          ],
        } satisfies ChatCardPayload,
      });
    } catch {
      // fall through to Gemini conversational assistant
    }
  }

  // 8. Natural Multi-Turn Conversational AI (Gemini 2.5 Flash grounded on SamadhanSetu Nanded)
  const geminiReply = await askGeminiAssistant({
    message: rawMessage,
    history,
    lang,
    role: session.role,
    actorName: session.actorName,
    isAuthenticated: isAuth,
    departmentIds: session.departmentIds ?? [],
  });

  if (geminiReply) {
    return NextResponse.json({
      reply: geminiReply,
      card: null,
    });
  }

  // Clean fallback when Gemini isn't reachable
  return NextResponse.json({
    reply: isAuth
      ? tr(
          lang,
          "You are signed in! Describe any civic issue in Nanded to auto-fill a complaint, enter your own GRV-XXXXX ID to track it, or ask about our 20 departments.",
          "आप लॉगिन हैं! नई शिकायत दर्ज करने के लिए अपनी समस्या लिखें, अपनी GRV-XXXXX आईडी से ट्रैक करें, या 20 विभागों के बारे में पूछें।",
          "तुम्ही लॉगिन आहात! नवीन तक्रार नोंदवण्यासाठी समस्या लिहा, तुमचा GRV-XXXXX आयडी ट्रॅक करा किंवा 20 विभागांबद्दल विचारा."
        )
      : tr(
          lang,
          "Sign in to track your own submitted complaints securely, describe any Nanded civic issue to auto-fill a new complaint, or ask how to create an account or reset your password.",
          "अपनी दर्ज शिकायतें सुरक्षित रूप से ट्रैक करने के लिए लॉगिन करें, नई शिकायत के लिए समस्या लिखें, या नया खाता बनाने व पासवर्ड से जुड़े सवाल पूछें।",
          "तुमच्या तक्रारी सुरक्षितपणे ट्रॅक करण्यासाठी लॉगिन करा, नवीन तक्रारीसाठी समस्या लिहा, किंवा नवीन खाते व पासवर्डबद्दल विचारा."
        ),
    card: null,
  });
}
