import { NextResponse } from "next/server";
import type { InterviewLanguage } from "@/lib/interviewer/types";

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
  if (fastapiUrl && body.action === "TTS" && body.text?.trim()) {
    try {
      const resp = await fetch(`${fastapiUrl.replace(/\/$/, "")}/api/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: body.text.trim(),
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
