import dns from "node:dns/promises";
import net from "node:net";
import { NextResponse } from "next/server";
import type { InterviewLanguage } from "@/lib/interviewer/types";

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
    if (normalized.startsWith("fe80:")) return true;
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function isSafeOutboundUrl(rawUrl: string): Promise<boolean> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "metadata.google.internal" || host.endsWith(".internal")) return false;
    const allowLocal = process.env.INTERVIEWER_ALLOW_LOCALHOST === "true";
    if (net.isIP(host)) {
      if (allowLocal && (host === "127.0.0.1" || host === "::1")) return true;
      return !isPrivateOrReservedIp(host);
    }
    if (allowLocal && host === "localhost") return true;
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved.length) return false;
    return resolved.every((entry) => !isPrivateOrReservedIp(entry.address));
  } catch {
    return false;
  }
}

/**
 * Verified Female Voice Mapping per Language.
 * - Hindi & Marathi: AI4Bharat Indic-TTS (FastPitch + HiFi-GAN V1) female speaker.
 * - English (India): AI4Bharat Indic-Parler-TTS / Piper female speaker.
 * Never selects a male speaker.
 */
const FEMALE_VOICE_CONFIG: Record<
  InterviewLanguage,
  {
    langCode: string;
    indicTtsModel: string;
    speakerGender: "female";
    speakerId: string;
    bhashiniGender: "female";
  }
> = {
  en: {
    langCode: "en",
    indicTtsModel: "ai4bharat/indic-parler-tts",
    speakerGender: "female",
    speakerId: "female_en_in",
    bhashiniGender: "female",
  },
  hi: {
    langCode: "hi",
    indicTtsModel: "ai4bharat/indic-tts-hi-v1",
    speakerGender: "female",
    speakerId: "female",
    bhashiniGender: "female",
  },
  mr: {
    langCode: "mr",
    indicTtsModel: "ai4bharat/indic-tts-mr-v1",
    speakerGender: "female",
    speakerId: "female",
    bhashiniGender: "female",
  },
};

export async function POST(req: Request) {
  const body = (await req.json()) as {
    action?: "TTS" | "ASR_CONFIG";
    text?: string;
    language?: InterviewLanguage;
  };

  const lang: InterviewLanguage =
    body.language === "hi" || body.language === "mr" ? body.language : "en";
  const voiceCfg = FEMALE_VOICE_CONFIG[lang];

  // 1. Primary Open-Source Backend: Self-hosted FastAPI Indic-TTS service
  const fastapiUrl = process.env.INTERVIEWER_BACKEND_URL?.trim();
  const safeText = typeof body.text === "string" ? body.text.trim().slice(0, 1000) : "";
  const validFastapiOrigin = fastapiUrl ? await isSafeOutboundUrl(fastapiUrl) : false;
  if (validFastapiOrigin && fastapiUrl && body.action === "TTS" && safeText) {
    try {
      const resp = await fetch(`${fastapiUrl.replace(/\/$/, "")}/api/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
        body: JSON.stringify({
          text: safeText,
          language: lang,
          speaker_gender: "female",
          speaker_id: voiceCfg.speakerId,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          audio_base64?: string;
          mime_type?: string;
          voice_name?: string;
        };
        if (json.audio_base64) {
          return NextResponse.json({
            provider: "INDIC_TTS_FASTAPI",
            voiceName: json.voice_name ?? `${voiceCfg.indicTtsModel} (${voiceCfg.speakerId})`,
            speakerGender: "female",
            audioBase64: json.audio_base64,
            mimeType: json.mime_type || "audio/wav",
          });
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  // 2. Fallback: Browser Female Web Speech API with explicit female voice config
  return NextResponse.json({
    provider: "BROWSER_FEMALE_FALLBACK",
    speakerGender: "female",
    voiceConfig: voiceCfg,
    language: lang,
  });
}
