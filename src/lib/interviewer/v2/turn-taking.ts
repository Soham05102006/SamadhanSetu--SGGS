import { normalizeDisfluentTranscript } from "./disfluency-normalizer";

export interface TurnTakingConfig {
  baseSilenceMs: number;
  extendedSilenceMs: number;
  lowConfidenceThreshold: number;
  maxConsecutiveAsrFailures: number;
}

export const DEFAULT_TURN_TAKING_CONFIG: TurnTakingConfig = {
  baseSilenceMs: 1800,
  extendedSilenceMs: 3400,
  lowConfidenceThreshold: 0.48,
  maxConsecutiveAsrFailures: 2,
};

export interface TurnEvaluation {
  shouldCommit: boolean;
  silenceWindowMs: number;
  needsConfidenceClarification: boolean;
  suggestTextFallback: boolean;
  isDuplicate: boolean;
}

/**
 * Adaptive turn-taking state for citizens who pause, stutter, speak slowly,
 * or experience noisy/low-volume microphone conditions.
 */
export class AdaptiveTurnTakingController {
  private readonly cfg: TurnTakingConfig;
  private consecutiveAsrFailures = 0;
  private lastCommittedNormalized = "";

  constructor(config: Partial<TurnTakingConfig> = {}) {
    this.cfg = { ...DEFAULT_TURN_TAKING_CONFIG, ...config };
  }

  public getAdaptiveSilenceMs(partialTranscript: string): number {
    const { signals } = normalizeDisfluentTranscript(partialTranscript);
    if (signals.isIncomplete || signals.hasHesitation || signals.hasStutter) {
      return this.cfg.extendedSilenceMs;
    }
    return this.cfg.baseSilenceMs;
  }

  public recordAsrFailure(): { suggestTextFallback: boolean; failureCount: number } {
    this.consecutiveAsrFailures += 1;
    return {
      suggestTextFallback: this.consecutiveAsrFailures >= this.cfg.maxConsecutiveAsrFailures,
      failureCount: this.consecutiveAsrFailures,
    };
  }

  public recordAsrSuccess(): void {
    this.consecutiveAsrFailures = 0;
  }

  public evaluateTranscript(
    transcript: string,
    confidence?: number
  ): TurnEvaluation {
    const { normalizedText, signals } = normalizeDisfluentTranscript(transcript);
    const lowConf =
      typeof confidence === "number" &&
      Number.isFinite(confidence) &&
      confidence > 0 &&
      confidence < this.cfg.lowConfidenceThreshold;

    const isDuplicate =
      Boolean(normalizedText) &&
      normalizedText.toLowerCase() === this.lastCommittedNormalized.toLowerCase();

    if (lowConf) {
      this.consecutiveAsrFailures += 1;
    } else if (normalizedText) {
      this.consecutiveAsrFailures = 0;
    }

    if (normalizedText && !lowConf) {
      this.lastCommittedNormalized = normalizedText;
    }

    return {
      shouldCommit: Boolean(normalizedText) && !isDuplicate,
      silenceWindowMs:
        signals.isIncomplete || signals.hasHesitation || signals.hasStutter
          ? this.cfg.extendedSilenceMs
          : this.cfg.baseSilenceMs,
      needsConfidenceClarification: lowConf,
      suggestTextFallback: this.consecutiveAsrFailures >= this.cfg.maxConsecutiveAsrFailures,
      isDuplicate,
    };
  }
}
