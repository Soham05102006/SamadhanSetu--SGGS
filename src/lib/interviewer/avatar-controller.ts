import type { AvatarState, VisemeCode, VisemeEvent } from "./types";

export interface AvatarPoseSnapshot {
  state: AvatarState;
  blinkLeft: number;
  blinkRight: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  neckPitch: number;
  breathingOffset: number;
  gazeX: number;
  gazeY: number;
  happyWeight: number;
  concernedWeight: number;
  attentiveWeight: number;
  visemes: Record<VisemeCode, number>;
  jawOpen: number;
  mouthWidth: number;
  mouthRound: number;
  lipPress: number;
}

const ALL_VISEMES: VisemeCode[] = [
  "A",
  "E",
  "I",
  "O",
  "U",
  "M",
  "B",
  "P",
  "F",
  "V",
  "Rest",
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function createEmptyVisemes(): Record<VisemeCode, number> {
  return {
    A: 0,
    E: 0,
    I: 0,
    O: 0,
    U: 0,
    M: 0,
    B: 0,
    P: 0,
    F: 0,
    V: 0,
    Rest: 1,
  };
}

/**
 * Maps English / Devanagari text into a timed sequence of viseme events.
 * Supports A, E, I, O, U, M, B, P, F, V, Rest.
 */
export function textToVisemeTimeline(
  text: string,
  estimatedDurationMs?: number
): VisemeEvent[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const chars = Array.from(cleaned);
  const totalMs =
    estimatedDurationMs ?? Math.max(1200, Math.min(18000, chars.length * 62));
  const stepMs = totalMs / Math.max(1, chars.length);
  const events: VisemeEvent[] = [];

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i].toLowerCase();
    let viseme: VisemeCode = "Rest";

    if ("aáàâäअआा".includes(ch)) viseme = "A";
    else if ("eéèêëएऐेै".includes(ch)) viseme = "E";
    else if ("iíìîïइईिीy".includes(ch)) viseme = "I";
    else if ("oóòôöओऔोौ".includes(ch)) viseme = "O";
    else if ("uúùûüउऊुूw".includes(ch)) viseme = "U";
    else if ("mम".includes(ch)) viseme = "M";
    else if ("bबभ".includes(ch)) viseme = "B";
    else if ("pपफ".includes(ch)) viseme = "P";
    else if ("f".includes(ch)) viseme = "F";
    else if ("vव".includes(ch)) viseme = "V";
    else if (/[a-z\u0900-\u097f]/.test(ch)) {
      // Other consonants alternate lightly between E/A
      viseme = i % 2 === 0 ? "E" : "A";
    } else if (/[\s,.;:!?।]/.test(ch)) {
      viseme = "Rest";
    }

    const startMs = i * stepMs;
    const endMs = (i + 1) * stepMs;
    const prev = events[events.length - 1];
    if (prev && prev.viseme === viseme) {
      prev.endMs = endMs;
    } else {
      events.push({
        viseme,
        startMs,
        endMs,
        weight: viseme === "Rest" ? 0.0 : 0.85,
      });
    }
  }

  return events;
}

/**
 * Independent 60fps AvatarController managing state transitions, blinking,
 * breathing, head/eye motion, and viseme-based lip synchronization.
 */
export class AvatarController {
  private state: AvatarState = "IDLE";
  private elapsedSec = 0;
  private nextBlinkAt = 2.4;
  private blinkTimer = -1;

  private timeline: VisemeEvent[] = [];
  private speechStartedAtMs = 0;
  private speechActive = false;
  private audioEnvelopeLevel = 0;

  private pose: AvatarPoseSnapshot = {
    state: "IDLE",
    blinkLeft: 0,
    blinkRight: 0,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    neckPitch: 0,
    breathingOffset: 0,
    gazeX: 0,
    gazeY: 0,
    happyWeight: 0.15,
    concernedWeight: 0,
    attentiveWeight: 0,
    visemes: createEmptyVisemes(),
    jawOpen: 0,
    mouthWidth: 0,
    mouthRound: 0,
    lipPress: 0,
  };

  public setState(nextState: AvatarState): void {
    this.state = nextState;
    this.pose.state = nextState;
    if (nextState !== "SPEAKING") {
      this.stopSpeaking();
    }
  }

  public getState(): AvatarState {
    return this.state;
  }

  public startSpeaking(timeline: VisemeEvent[]): void {
    this.timeline = timeline;
    this.speechStartedAtMs = performance.now();
    this.speechActive = true;
    this.state = "SPEAKING";
    this.pose.state = "SPEAKING";
  }

  public setAudioEnvelopeLevel(level: number): void {
    this.audioEnvelopeLevel = Math.max(0, Math.min(1, level));
  }

  public stopSpeaking(): void {
    this.speechActive = false;
    this.timeline = [];
    this.audioEnvelopeLevel = 0;
  }

  public update(dtSec: number): AvatarPoseSnapshot {
    const dt = Math.min(0.1, Math.max(0.001, dtSec));
    this.elapsedSec += dt;
    const t = this.elapsedSec;

    // 1. Natural random eye blinking (independent of backend)
    if (this.blinkTimer >= 0) {
      this.blinkTimer += dt;
      const blinkDuration = 0.16;
      if (this.blinkTimer >= blinkDuration) {
        this.blinkTimer = -1;
        this.nextBlinkAt = t + 2.2 + Math.random() * 2.8;
        this.pose.blinkLeft = 0;
        this.pose.blinkRight = 0;
      } else {
        const phase = this.blinkTimer / blinkDuration;
        const blinkVal = Math.sin(phase * Math.PI);
        this.pose.blinkLeft = blinkVal;
        this.pose.blinkRight = blinkVal;
      }
    } else if (t >= this.nextBlinkAt) {
      this.blinkTimer = 0;
    }

    // 2. Subtle breathing
    this.pose.breathingOffset = Math.sin(t * 1.55) * 0.006;

    // 3. Target head, gaze, and facial expression per state
    let targetYaw = Math.sin(t * 0.45) * 0.03;
    let targetPitch = Math.sin(t * 0.65) * 0.015;
    let targetRoll = Math.sin(t * 0.35) * 0.012;
    let targetGazeX = Math.sin(t * 0.3) * 0.04;
    let targetGazeY = Math.cos(t * 0.4) * 0.02;
    let targetHappy = 0.15;
    let targetConcerned = 0;
    let targetAttentive = 0;

    switch (this.state) {
      case "SPEAKING":
        targetYaw = Math.sin(t * 1.4) * 0.045;
        targetPitch = Math.sin(t * 2.1) * 0.028;
        targetRoll = Math.cos(t * 1.1) * 0.02;
        targetGazeX = 0;
        targetGazeY = 0;
        targetHappy = 0.28;
        break;
      case "LISTENING":
        targetYaw = 0.03;
        targetPitch = 0.04 + Math.sin(t * 0.9) * 0.01;
        targetRoll = -0.045;
        targetGazeX = 0;
        targetGazeY = 0.01;
        targetHappy = 0.18;
        targetAttentive = 0.7;
        break;
      case "THINKING":
        targetYaw = -0.08 + Math.sin(t * 0.8) * 0.03;
        targetPitch = -0.045;
        targetRoll = 0.06;
        targetGazeX = 0.14;
        targetGazeY = 0.1;
        targetHappy = 0.05;
        break;
      case "UNDERSTANDING":
        targetYaw = 0.02;
        targetPitch = 0.06 + Math.sin(t * 5.2) * 0.035;
        targetRoll = -0.02;
        targetGazeX = 0;
        targetGazeY = 0;
        targetHappy = 0.42;
        targetAttentive = 0.85;
        break;
      case "ERROR":
        targetYaw = Math.sin(t * 2.4) * 0.04;
        targetPitch = 0.03;
        targetRoll = 0.05;
        targetConcerned = 0.75;
        targetHappy = 0;
        break;
      case "COMPLETED":
        targetYaw = Math.sin(t * 0.6) * 0.025;
        targetPitch = 0.035;
        targetRoll = 0;
        targetHappy = 0.72;
        break;
      case "IDLE":
      default:
        break;
    }

    const smooth = dt * 6.5;
    this.pose.headYaw = lerp(this.pose.headYaw, targetYaw, smooth);
    this.pose.headPitch = lerp(this.pose.headPitch, targetPitch, smooth);
    this.pose.headRoll = lerp(this.pose.headRoll, targetRoll, smooth);
    this.pose.neckPitch = lerp(this.pose.neckPitch, targetPitch * 0.45, smooth);
    this.pose.gazeX = lerp(this.pose.gazeX, targetGazeX, smooth);
    this.pose.gazeY = lerp(this.pose.gazeY, targetGazeY, smooth);
    this.pose.happyWeight = lerp(this.pose.happyWeight, targetHappy, smooth);
    this.pose.concernedWeight = lerp(this.pose.concernedWeight, targetConcerned, smooth);
    this.pose.attentiveWeight = lerp(this.pose.attentiveWeight, targetAttentive, smooth);

    // 4. Viseme-based lip synchronization (active ONLY when SPEAKING)
    const targetVisemes = createEmptyVisemes();
    if (this.state === "SPEAKING" && this.speechActive) {
      const elapsedMs = performance.now() - this.speechStartedAtMs;
      let activeViseme: VisemeCode = "Rest";
      let activeWeight = 0;

      if (this.timeline.length > 0) {
        for (const ev of this.timeline) {
          if (elapsedMs >= ev.startMs && elapsedMs <= ev.endMs) {
            activeViseme = ev.viseme;
            activeWeight = ev.weight;
            break;
          }
        }
        const lastEnd = this.timeline[this.timeline.length - 1].endMs;
        if (elapsedMs > lastEnd) {
          // Audio-envelope fallback if TTS lasts slightly longer than estimate
          if (this.audioEnvelopeLevel > 0.08) {
            activeViseme = "A";
            activeWeight = this.audioEnvelopeLevel;
          }
        }
      } else if (this.audioEnvelopeLevel > 0.05) {
        activeViseme = this.audioEnvelopeLevel > 0.45 ? "A" : "E";
        activeWeight = this.audioEnvelopeLevel;
      }

      if (activeViseme !== "Rest" && activeWeight > 0) {
        targetVisemes.Rest = 0;
        targetVisemes[activeViseme] = activeWeight;
      }
    }

    const lipSmooth = dt * 18;
    for (const code of ALL_VISEMES) {
      this.pose.visemes[code] = lerp(
        this.pose.visemes[code],
        targetVisemes[code],
        lipSmooth
      );
    }

    // Derive articulated jaw/mouth parameters from blended visemes
    const v = this.pose.visemes;
    this.pose.jawOpen =
      v.A * 0.85 + v.O * 0.65 + v.E * 0.45 + v.I * 0.25 + v.U * 0.35 + v.F * 0.15 + v.V * 0.15;
    this.pose.mouthWidth = v.E * 0.85 + v.I * 0.95 - v.O * 0.45 - v.U * 0.6;
    this.pose.mouthRound = v.O * 0.85 + v.U * 0.95;
    this.pose.lipPress = v.M * 0.95 + v.B * 0.9 + v.P * 0.95 + v.F * 0.55 + v.V * 0.55;

    return this.pose;
  }
}
