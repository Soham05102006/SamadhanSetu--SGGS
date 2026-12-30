"use client";

import { textToVisemeTimeline } from "./avatar-controller";
import type { InterviewLanguage, VisemeEvent } from "./types";
import { isInterviewerV2Enabled } from "./v2/config";
import { AdaptiveTurnTakingController } from "./v2/turn-taking";

export interface SpeechSynthesisCallbacks {
  onPreparing?: () => void;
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
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private activeRecognition: BrowserSpeechRecognition | null = null;
  private micStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private vadRafId = 0;
  private muted = false;
  private audioUnlocked = false;
  private speechBackendAvailable: boolean | null = null;
  private voicesChecked = false;
  private activeSpeechToken = 0;

  /**
   * Synchronously unlocks Web Audio and SpeechSynthesis inside a user click/tap
   * so subsequent async AI questions can speak audibly on Android Chrome & iOS.
   */
  public unlockAudio(): boolean {
    if (typeof window === "undefined") return false;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 120);
      }
    } catch {
      // ignore WebAudio unlock errors
    }

    try {
      if ("speechSynthesis" in window) {
        const u = new SpeechSynthesisUtterance(" ");
        u.volume = 0;
        u.rate = 10;
        window.speechSynthesis.speak(u);
      }
    } catch {
      // ignore speechSynthesis unlock errors
    }

    this.audioUnlocked = true;
    return true;
  }

  public isAudioUnlocked(): boolean {
    return this.audioUnlocked;
  }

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
    this.activeUtterance = null;
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.src = "";
      this.activeAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    }
  }

  public async speak(
    text: string,
    language: InterviewLanguage,
    callbacks: SpeechSynthesisCallbacks
  ): Promise<void> {
    // Enforce strict half-duplex: stop mic/ASR before AI speaks
    this.stopListening();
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

    callbacks.onPreparing?.();

    // 1. Try self-hosted Indic-TTS FastAPI backend (skip immediately if already known unavailable)
    if (this.speechBackendAvailable !== false) {
      try {
        const res = await fetch("/api/interviewer/speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(1800),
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
            this.speechBackendAvailable = true;
            const audio = new Audio(
              `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`
            );
            audio.volume = 1.0;
            this.activeAudio = audio;
            audio.onplay = () => {
              this.audioUnlocked = true;
              callbacks.onStart?.(timeline, data.voiceName);
            };
            audio.onended = () => {
              this.activeAudio = null;
              if (this.activeSpeechToken === token) callbacks.onEnd?.();
            };
            audio.onerror = () => {
              this.activeAudio = null;
              if (this.activeSpeechToken === token) {
                callbacks.onError?.("AUDIO_PLAYBACK_ERROR");
              }
            };
            try {
              await audio.play();
              return;
            } catch (err) {
              this.activeAudio = null;
              const errName = err instanceof Error ? err.name : "";
              if (errName === "NotAllowedError") {
                callbacks.onError?.("AUTOPLAY_BLOCKED");
                return;
              }
              // Otherwise fall through to Browser Web Speech API
            }
          } else {
            this.speechBackendAvailable = false;
          }
        }
      } catch {
        this.speechBackendAvailable = false;
        // Fall through to Browser Web Speech API
      }
    }

    if (this.activeSpeechToken !== token) return;

    // 2. Fallback: Browser Web Speech API (Android Chrome Google TTS + Desktop voices)
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      let voices = window.speechSynthesis.getVoices();
      if (voices.length === 0 && !this.voicesChecked) {
        this.voicesChecked = true;
        await new Promise<void>((resolve) => {
          const onVoices = () => {
            clearTimeout(timer);
            window.speechSynthesis.removeEventListener?.("voiceschanged", onVoices);
            resolve();
          };
          const timer = setTimeout(() => {
            window.speechSynthesis.removeEventListener?.("voiceschanged", onVoices);
            resolve();
          }, 120);
          window.speechSynthesis.addEventListener?.("voiceschanged", onVoices);
        });
        voices = window.speechSynthesis.getVoices();
      }
      if (this.activeSpeechToken !== token) return;

      // Wait briefly if cancel() just ran so Android Chrome doesn't drop the new utterance
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
        await new Promise((r) => setTimeout(r, 70));
      }
      if (this.activeSpeechToken !== token) return;

      const { voice } = selectFemaleBrowserVoice(voices, language);
      const utterance = new SpeechSynthesisUtterance(cleaned);
      this.activeUtterance = utterance;
      if (voice) {
        utterance.voice = voice;
      }
      utterance.lang = voice?.lang || LANG_TO_BCP47[language];
      utterance.volume = 1.0;
      utterance.rate = 0.96;
      utterance.pitch = 1.04;

      let finished = false;
      let started = false;
      let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

      const cleanupTimers = () => {
        if (keepAliveTimer) {
          clearInterval(keepAliveTimer);
          keepAliveTimer = null;
        }
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
      };

      const finishOnce = (isError = false, errCode = "") => {
        if (finished) return;
        finished = true;
        cleanupTimers();
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
        if (this.activeSpeechToken !== token) return;
        if (isError && errCode !== "interrupted" && errCode !== "canceled") {
          callbacks.onError?.(errCode || "TTS_ERROR");
        } else {
          callbacks.onEnd?.();
        }
      };

      const label = voice
        ? `${voice.name}`
        : `Browser TTS (${LANG_TO_BCP47[language]})`;

      utterance.onstart = () => {
        if (this.activeSpeechToken !== token) return;
        started = true;
        this.audioUnlocked = true;
        callbacks.onStart?.(timeline, label);
      };
      utterance.onend = () => finishOnce(false);
      utterance.onerror = (ev) => {
        const err = (ev as unknown as { error?: string })?.error || "TTS_ERROR";
        if (err === "not-allowed") {
          finishOnce(true, "AUTOPLAY_BLOCKED");
        } else {
          finishOnce(true, err);
        }
      };

      // Chrome/Android workaround for long utterance pause bug
      keepAliveTimer = setInterval(() => {
        if (
          typeof window !== "undefined" &&
          "speechSynthesis" in window &&
          window.speechSynthesis.speaking &&
          !window.speechSynthesis.paused
        ) {
          window.speechSynthesis.resume();
        }
      }, 5000);

      // Optimistically start lip-sync if onstart is delayed on mobile; cancel if blocked
      window.speechSynthesis.speak(utterance);
      setTimeout(() => {
        if (!started && !finished && this.activeSpeechToken === token) {
          if (window.speechSynthesis.speaking) {
            started = true;
            callbacks.onStart?.(timeline, label);
          }
        }
      }, 280);

      fallbackTimer = setTimeout(
        () => finishOnce(false),
        Math.max(6000, cleaned.length * 130)
      );
      return;
    }

    callbacks.onError?.("TTS_UNSUPPORTED");
  }

  public async startListening(
    language: InterviewLanguage,
    callbacks: SpeechRecognitionCallbacks
  ): Promise<void> {
    this.stopListening();
    this.stopSpeaking(); // Barge-in: stop AI speech immediately when citizen speaks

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
      return;
    }

    const isAndroid =
      typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

    // On desktop browsers, open getUserMedia for live VAD meter; on Android skip simultaneous
    // getUserMedia so it never conflicts with Google Speech Recognition or audio focus.
    if (!isAndroid && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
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

    const useV2 = callbacks.v2Mode ?? isInterviewerV2Enabled();
    const rec = new RecognitionCtor();
    rec.lang = LANG_TO_BCP47[language];
    rec.interimResults = true;
    rec.continuous = isAndroid ? false : useV2;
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
