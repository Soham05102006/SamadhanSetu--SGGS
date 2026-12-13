import crypto from "node:crypto";

export function generateTraceId(): string {
  return `TRC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

export function getObservabilityConfig() {
  const platformName =
    process.env.OBSERVABILITY_PLATFORM_NAME || "SamadhanSetu Local Trace";
  const externalTemplate = process.env.OBSERVABILITY_TRACE_URL_TEMPLATE || "";
  return {
    platformName,
    externalConfigured: Boolean(externalTemplate),
    externalTemplate,
  };
}

export function buildTraceLinks(traceId: string | null | undefined) {
  if (!traceId) return null;
  const cfg = getObservabilityConfig();
  const localUrl = `/api/traces/${encodeURIComponent(traceId)}`;
  const externalUrl = cfg.externalTemplate
    ? cfg.externalTemplate.replace("{traceId}", encodeURIComponent(traceId))
    : null;
  return {
    traceId,
    platformName: cfg.platformName,
    localUrl,
    externalUrl,
  };
}

