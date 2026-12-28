import type { TriagePreviewResult } from "@/lib/types";

export type AvatarState =
  | "IDLE"
  | "SPEAKING"
  | "LISTENING"
  | "THINKING"
  | "UNDERSTANDING"
  | "ERROR"
  | "COMPLETED";

export type VisemeCode =
  | "A"
  | "E"
  | "I"
  | "O"
  | "U"
  | "M"
  | "B"
  | "P"
  | "F"
  | "V"
  | "Rest";

export interface VisemeEvent {
  viseme: VisemeCode;
  startMs: number;
  endMs: number;
  weight: number;
}

export type InterviewLanguage = "en" | "hi" | "mr";

export type InterviewLifecycleStatus =
  | "ACTIVE"
  | "AWAITING_CLARIFICATION"
  | "AWAITING_CONFIRMATION"
  | "SUBMITTED"
  | "CANCELLED"
  | "EXPIRED"
  | "IN_PROGRESS"
  | "READY_FOR_REVIEW";

export type SlotSource = "citizen" | "llm_inferred";

export interface SlotConflict {
  field: keyof InterviewSlots;
  previousValue: string;
  newValue: string;
  promptedAt: string;
}

export interface InterviewSlots {
  description: string;
  issueType: string;
  categoryClues: string;
  waterSource: string;
  publicOrPrivate: "public" | "private" | "unknown";
  taluka: string;
  locality: string;
  duration: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "";
  affectedPeople: string;
  impact: string;
  previousComplaints: string;
  evidenceNote: string;
}

export interface StructuredLlmTurnOutput {
  intent:
    | "provide_grievance_information"
    | "provide_location_only"
    | "answer_follow_up"
    | "correct_previous_answer"
    | "report_multiple_grievances"
    | "language_change"
    | "repeat_request"
    | "off_topic"
    | "unclear";
  language: InterviewLanguage;
  response_type: "follow_up" | "clarification" | "redirect" | "review_ready" | "out_of_scope";
  understood_information: string[];
  field_updates: Partial<InterviewSlots>;
  new_grievances: string[];
  missing_information: string[];
  next_question: string;
  repeat_previous_question: boolean;
  domain_allowed: boolean;
  needs_human_review: boolean;
}

export interface EvidenceAttachmentMeta {
  evidenceId: string;
  draftId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface LocationMemory {
  district: string | null;
  taluka: string | null;
  locality: string | null;
  landmarks: string[];
  raw_location_text: string[];
  verified_location: boolean;
  location_confirmation_status: "pending" | "candidate" | "confirmed";
}

export interface GrievanceDraft {
  draftId: string;
  title: string;
  slots: InterviewSlots;
  locationMemory?: LocationMemory;
  fieldSources?: Partial<Record<keyof InterviewSlots, SlotSource>>;
  unresolvedConflicts?: SlotConflict[];
  askedKeys: string[];
  skippedKeys: string[];
  triage: TriagePreviewResult | null;
  completionPct: number;
  missingFields: string[];
  status: "COLLECTING" | "READY" | "SUBMITTED";
  submittedGrievanceId?: string;
}

export interface InterviewMessage {
  id: string;
  role: "assistant" | "citizen";
  text: string;
  language: InterviewLanguage;
  timestamp: string;
  questionKey?: string;
}

export interface InterviewSessionState {
  sessionId: string;
  language: InterviewLanguage;
  status: InterviewLifecycleStatus;
  version: number;
  expiresAt: string;
  grievances: GrievanceDraft[];
  activeDraftIndex: number;
  /** Compatibility mirrors of the active grievance draft */
  slots: InterviewSlots;
  fieldSources?: Partial<Record<keyof InterviewSlots, SlotSource>>;
  unresolvedConflicts?: SlotConflict[];
  askedKeys: string[];
  skippedKeys: string[];
  triage: TriagePreviewResult | null;
  completionPct: number;
  missingFields: string[];
  currentQuestionKey: string;
  lastAskedField: string;
  lastProcessedMessageId: string | null;
  currentPrompt: string;
  messages: InterviewMessage[];
  processedMessageIds: string[];
  evidence: EvidenceAttachmentMeta[];
  lastLatencyMs: number | null;
  llmFailures?: number;
  fieldCorrections?: number;
  llmProviderUsed: string;
  updatedAt: string;
}
