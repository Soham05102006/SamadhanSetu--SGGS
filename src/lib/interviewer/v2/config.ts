export type InterviewerVersion = "v1" | "v2";

/**
 * Feature-flagged version selector.
 * Production remains pinned to "v1" unless INTERVIEWER_VERSION=v2 (server)
 * or NEXT_PUBLIC_INTERVIEWER_V2=true (client) is explicitly set in staging/dev.
 */
export function getInterviewerVersion(): InterviewerVersion {
  if (typeof window !== "undefined") {
    return process.env.NEXT_PUBLIC_INTERVIEWER_V2 === "true" ? "v2" : "v1";
  }
  return process.env.INTERVIEWER_VERSION === "v2" ||
    process.env.NEXT_PUBLIC_INTERVIEWER_V2 === "true"
    ? "v2"
    : "v1";
}

export function isInterviewerV2Enabled(): boolean {
  return getInterviewerVersion() === "v2";
}

export const INTERVIEWER_V2_PATHS = {
  datasetsDir: "datasets/interviewer-v2",
  modelsDir: "models/interviewer-v2",
  evidencePrefix: "v2-staging-evidence",
} as const;
