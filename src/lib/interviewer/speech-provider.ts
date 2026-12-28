"use client";

import { textToVisemeTimeline } from "./avatar-controller";
import type { InterviewLanguage, VisemeEvent } from "./types";
import { isInterviewerV2Enabled } from "./v2/config";
import { AdaptiveTurnTakingController } from "./v2/turn-taking";

export interface SpeechSynthesisCallbacks {
  onStart?: (timeline: VisemeEvent[], voiceLabel?: string) => void;
  onAudioLevel?: (level: number) => void;
  onEnd?: () => void;
  onError?: (err: string) => void;
}

export interface SpeechRecognitionCallbacks {
  onInterim?: (text: string) => void;
  onFinal?: (text: string, confidence?: number) => void;
  onVadLevel?: (level: number) => void;
  onError?: (code: string, message: string) => void;
  onEnd?: () => void;
  v2Mode?: boolean;
}

const LANG_TO_BCP47: Record<InterviewLanguage, string> = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
};

const MALE_VOICE_BLOCKLIST =
  /\b(male|ravi|hemant|david|mark|george|daniel|james|alex|prabhat|madhur|aarav|manohar|rajesh|arjun|richard|sean)\b/i;

const FEMALE_VOICE_ALLOWLIST =
  /\b(female|zira|heera|kalpana|swara|neerja|aditi|raveena|lekha|aria|jenny|samantha|victoria|karen|veena|tessa|monica|ava|susan|hazel|libby|sonia|google हिन्दी|google मराठी|google uk english female|google us english)\b/i;

/**
 * Selects a strictly female browser SpeechSynthesisVoice for the requested language.
 * Never selects a known male voice.
 */
export function selectFemaleBrowserVoice(
  voices: SpeechSynthesisVoice[],
  language: InterviewLanguage
): { voice: SpeechSynthesisVoice | null; disclosure: string | null } {
  const prefix = language.toLowerCase();
  const nonMale = voices.filter((v) => !MALE_VOICE_BLOCKLIST.test(v.name));

  // 1. Exact language + explicit female name
  const exactFemale = nonMale.find(
    (v) => v.lang.toLowerCase().startsWith(prefix) && FEMALE_VOICE_ALLOWLIST.test(v.name)
  );
  if (exactFemale) return { voice: exactFemale, disclosure: null };

  // 2. Exact language + non-male voice (e.g., Google हिन्दी / Google मराठी are female by default)
  const exactNonMale = nonMale.find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (exactNonMale) return { voice: exactNonMale, disclosure: null };

  // 3. For Marathi on OSes without mr-IN TTS pack, try Hindi female voice for Devanagari pronunciation
  if (language === "mr") {
    const hiFemale =
      nonMale.find(
        (v) => v.lang.toLowerCase().startsWith("hi") && FEMALE_VOICE_ALLOWLIST.test(v.name)
      ) ?? nonMale.find((v) => v.lang.toLowerCase().startsWith("hi"));
    if (hiFemale) {
      return {
        voice: hiFemale,
        disclosure: `Native mr-IN voice unavailable in browser; using female ${hiFemale.name} (${hiFemale.lang}). Deploy Indic-TTS FastAPI for native Marathi.`,
      };
    }
  }

  // 4. English India/US/UK female voice fallback
  const enFemale = nonMale.find(
    (v) => v.lang.toLowerCase().startsWith("en") && FEMALE_VOICE_ALLOWLIST.test(v.name)
  );
  if (enFemale) {
    return {
      voice: enFemale,
      disclosure:
        language === "en"
          ? null
          : `Native ${language}-IN voice pack not installed in browser; using female ${enFemale.name}.`,
    };
  }

  return {
    voice: null,
    disclosure: "No verified female browser voice found; text output remains active.",
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence?: number } }>;
  }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

/**
 * Modular SpeechProvider:
 * - Calls /api/interviewer/speech (AI4Bharat Indic-TTS FastAPI backend when deployed).
 * - Falls back to verified female Browser Web Speech API voices (never male).
 * - Supports instant barge-in interruption and single-stream playback.
 */
export class ModularSpeechProvider {
  private activeAudio: HTMLAudioElement | null = null;
  private activeRecognition: BrowserSpeechRecognition | null = null;
  private micStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private vadRafId = 0;
  private muted = false;
  private activeSpeechToken = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopSpeaking();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public stopSpeaking(): void {
    this.activeSpeechToken += 1;
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.src = "";
      this.activeAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  public async speak(
    text: string,
    language: InterviewLanguage,
    callbacks: SpeechSynthesisCallbacks
  ): Promise<void> {
    this.stopSpeaking();
    const token = this.activeSpeechToken;
    const cleaned = text.trim();
    if (!cleaned) {
      callbacks.onEnd?.();
      return;
    }

    const timeline = textToVisemeTimeline(cleaned);
    if (this.muted) {
      callbacks.onStart?.(timeline, "Muted");
      setTimeout(() => {
        if (this.activeSpeechToken === token) callbacks.onEnd?.();
      }, Math.min(3500, Math.max(900, cleaned.length * 35)));
      return;
    }

    // 1. Try self-hosted Indic-TTS FastAPI backend
    try {
      const res = await fetch("/api/interviewer/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TTS", text: cleaned, language }),
      });
      if (this.activeSpeechToken !== token) return;
      if (res.ok) {
        const data = (await res.json()) as {
          provider?: string;
          voiceName?: string;
          audioBase64?: string;
          mimeType?: string;
        };
        if (data.provider === "INDIC_TTS_FASTAPI" && data.audioBase64) {
          const audio = new Audio(
            `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`
          );
          this.activeAudio = audio;
          audio.onplay = () => callbacks.onStart?.(timeline, data.voiceName);
          audio.onended = () => {
            this.activeAudio = null;
            if (this.activeSpeechToken === token) callbacks.onEnd?.();
          };
          audio.onerror = () => {
            this.activeAudio = null;
            if (this.activeSpeechToken === token) callbacks.onEnd?.();
          };
          await audio.play();
          return;
        }
      }
    } catch {
      // Fall through to verified female browser voice
    }

    if (this.activeSpeechToken !== token) return;

    // 2. Fallback: Verified Female Browser Web Speech API
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      let voices = window.speechSynthesis.getVoices();
      if (voices.length === 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 250);
          window.speechSynthesis.onvoiceschanged = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        voices = window.speechSynthesis.getVoices();
      }
      if (this.activeSpeechToken !== token) return;

      const { voice, disclosure } = selectFemaleBrowserVoice(voices, language);
      if (!voice) {
        callbacks.onStart?.(timeline, disclosure ?? "Silent (No Female Voice)");
        setTimeout(() => {
          if (this.activeSpeechToken === token) callbacks.onEnd?.();
        }, Math.max(1500, cleaned.length * 50));
        return;
      }

      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.voice = voice;
      utterance.lang = voice.lang || LANG_TO_BCP47[language];
      utterance.rate = 0.98;
      utterance.pitch = 1.06;

      let finished = false;
      const finishOnce = () => {
        if (finished) return;
        finished = true;
        if (this.activeSpeechToken === token) callbacks.onEnd?.();
      };

      const label = disclosure ? `${voice.name} (${disclosure})` : `${voice.name} (Female)`;
      utterance.onstart = () => {
        if (this.activeSpeechToken === token) callbacks.onStart?.(timeline, label);
      };
      utterance.onend = finishOnce;
      utterance.onerror = finishOnce;

      window.speechSynthesis.speak(utterance);
      setTimeout(finishOnce, Math.max(4500, cleaned.length * 115));
      return;
    }

    callbacks.onStart?.(timeline, "Visual Only");
    setTimeout(() => {
      if (this.activeSpeechToken === token) callbacks.onEnd?.();
    }, Math.max(1500, cleaned.length * 55));
  }

  public async startListening(
    language: InterviewLanguage,
    callbacks: SpeechRecognitionCallbacks
  ): Promise<void> {
    this.stopListening();
    this.stopSpeaking(); // Barge-in: stop AI speech immediately when citizen speaks

    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        this.micStream = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          this.audioCtx = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const tickVad = () => {
            if (!this.micStream) return;
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i += 1) sum += dataArray[i];
            const avg = sum / dataArray.length / 255;
            callbacks.onVadLevel?.(Math.min(1, avg * 2.4));
            this.vadRafId = requestAnimationFrame(tickVad);
          };
          this.vadRafId = requestAnimationFrame(tickVad);
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : "PermissionError";
        callbacks.onError?.(
          name,
          "Microphone permission was denied or unavailable. You can type your response below."
        );
        return;
      }
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const RecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      callbacks.onError?.(
        "UNSUPPORTED",
        "Voice recognition is not supported in this browser. Please type your response below."
      );
      this.stopListening();
      return;
    }

    const useV2 = callbacks.v2Mode ?? isInterviewerV2Enabled();
    const rec = new RecognitionCtor();
    rec.lang = LANG_TO_BCP47[language];
    rec.interimResults = true;
    rec.continuous = useV2;
    rec.maxAlternatives = useV2 ? 3 : 1;

    const turnCtrl = useV2 ? new AdaptiveTurnTakingController() : null;
    let silenceTimer: ReturnType<typeof setTimeout> | null = null;
    let finalTranscript = "";
    let lastConfidence: number | undefined;

    const flushV2Turn = () => {
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      const trimmed = finalTranscript.trim();
      if (trimmed) {
        finalTranscript = "";
        callbacks.onFinal?.(trimmed, lastConfidence);
      }
    };

    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        const txt = res[0]?.transcript ?? "";
        if (typeof res[0]?.confidence === "number") {
          lastConfidence = res[0].confidence;
        }
        if (res.isFinal) {
          finalTranscript += (finalTranscript ? " " : "") + txt;
        } else {
          interim += txt;
        }
      }
      if (interim.trim()) callbacks.onInterim?.(interim.trim());

      if (useV2 && turnCtrl) {
        if (silenceTimer) clearTimeout(silenceTimer);
        const combined = `${finalTranscript} ${interim}`.trim();
        const waitMs = turnCtrl.getAdaptiveSilenceMs(combined);
        silenceTimer = setTimeout(() => {
          flushV2Turn();
          try {
            rec.stop();
          } catch {
            // Ignore already stopped
          }
        }, waitMs);
      } else if (finalTranscript.trim()) {
        callbacks.onFinal?.(finalTranscript.trim(), lastConfidence);
      }
    };

    rec.onerror = (ev) => {
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      if (useV2) {
        const failure = turnCtrl?.recordAsrFailure();
        const msg =
          ev.error === "no-speech"
            ? "Take your time — I did not catch any speech yet. You can keep speaking or type below."
            : failure?.suggestTextFallback
              ? "Voice recognition is having trouble right now. You can continue by typing below without restarting."
              : "I had trouble hearing that clearly. Please try again at your own pace, or type below.";
        callbacks.onError?.(ev.error || "RECOGNITION_ERROR", msg);
        return;
      }
      callbacks.onError?.(
        ev.error || "RECOGNITION_ERROR",
        ev.error === "no-speech"
          ? "I did not hear anything. Please speak clearly or type your response."
          : "Voice recognition encountered an issue. You can try again or type below."
      );
    };

    rec.onend = () => {
      if (useV2) flushV2Turn();
      this.stopListening();
      callbacks.onEnd?.();
    };

    this.activeRecognition = rec;
    rec.start();
  }

  public stopListening(): void {
    if (this.vadRafId) {
      cancelAnimationFrame(this.vadRafId);
      this.vadRafId = 0;
    }
    if (this.activeRecognition) {
      try {
        this.activeRecognition.stop();
      } catch {
        // Ignore already stopped
      }
      this.activeRecognition = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
  }

  public dispose(): void {
    this.stopSpeaking();
    this.stopListening();
  }
}
