"use client";

export const MAX_OFFLINE_RETRIES = 5;

export function computeBackoffWithJitterMs(retryCount: number): number {
  const exp = Math.min(60_000, 1500 * Math.pow(2, Math.max(0, retryCount)));
  const jitter = Math.floor(Math.random() * 750);
  return exp + jitter;
}

export function classifySyncHttpFailure(
  status: number,
  body?: { code?: string; error?: string; missingFields?: string[]; invalidFields?: Array<{ field_id: string }> }
): {
  nextState: "FAILED_RETRYABLE" | "FAILED_FINAL" | "REQUIRES_USER_ACTION";
  message: string;
  conflictFields?: string[];
} {
  if (status === 401) {
    return {
      nextState: "REQUIRES_USER_ACTION",
      message: "Your session expired. Sign in again to submit your saved complaint.",
    };
  }
  if (status === 409 && body?.code === "POLICY_VERSION_CHANGED") {
    const conflictFields = [
      ...(Array.isArray(body.missingFields) ? body.missingFields : []),
      ...(Array.isArray(body.invalidFields) ? body.invalidFields.map((x) => x.field_id) : []),
    ];
    return {
      nextState: "REQUIRES_USER_ACTION",
      message:
        body.error ||
        "The active policy changed while you were offline. Review the highlighted fields and retry.",
      conflictFields,
    };
  }
  if (status === 400 || status === 403 || status === 422) {
    return {
      nextState: "REQUIRES_USER_ACTION",
      message: body?.error || "Submission needs review before it can be accepted.",
    };
  }
  if (status === 429 || status >= 500 || status === 0) {
    return {
      nextState: "FAILED_RETRYABLE",
      message: body?.error || "Temporary connection or server error. Will retry automatically.",
    };
  }
  return {
    nextState: "FAILED_FINAL",
    message: body?.error || "Unable to submit complaint.",
  };
}
