export interface SpeechVariationSignals {
  hasStutter: boolean;
  hasRepetition: boolean;
  hasHesitation: boolean;
  isIncomplete: boolean;
  hasCodeSwitching: boolean;
}

export interface NormalizedTranscriptResult {
  rawText: string;
  normalizedText: string;
  signals: SpeechVariationSignals;
}

const ENGLISH_HESITATION_RE = /\b(?:um+|uh+|uhh+|er+|erm+|hmm+)\b[,.…]*/gi;
const DEVANAGARI_HESITATION_RE = /(?:^|\s)(?:अं+|उं+|हं+|हम्+)\.{0,3}(?=\s|$|[,.!?।])/gu;

// Syllable-level stutter patterns: "Th-th-there", "h-house", "पा... पा... पानी", "प-प-पानी"
const LATIN_STUTTER_RE = /\b([a-zA-Z]{1,3})(?:-\1){0,4}-([a-zA-Z]+)/gi;
const DEVANAGARI_ELLIPSIS_STUTTER_RE = /([\u0900-\u097F]{1,4})\.{2,3}\s*(?:\1\.{2,3}\s*)*([\u0900-\u097F]{2,})/gu;
const DEVANAGARI_HYPHEN_STUTTER_RE = /([\u0900-\u097F]{1,3})(?:-\1){0,4}-([\u0900-\u097F]{2,})/gu;

// Immediate word/phrase repetitions (excluding meaningful numeric or emphasis tokens)
const DUPLICATE_PHRASE_RE =
  /(?<![\p{L}\p{M}])([\p{L}\p{M}]{2,}(?:\s+[\p{L}\p{M}]{2,}){0,2})\s*[,.]?\s+\1(?![\p{L}\p{M}])/giu;

const INCOMPLETE_TRAILING_RE =
  /(?:\.{2,}|…|\b(?:and|or|but|near|from|with|because|actually|that)\s*$|(?:\s|^)(?:आणि|पण|किंवा|जवळ|म्हणजे|और|लेकिन|या|के पास|से)\s*$)/iu;

/**
 * Normalizes stuttering, hesitation fillers, and repeated phrases for downstream NLU
 * while preserving the raw transcript untouched and never inventing missing words.
 */
export function normalizeDisfluentTranscript(rawText: string): NormalizedTranscriptResult {
  const raw = rawText.trim();
  if (!raw) {
    return {
      rawText: "",
      normalizedText: "",
      signals: {
        hasStutter: false,
        hasRepetition: false,
        hasHesitation: false,
        isIncomplete: false,
        hasCodeSwitching: false,
      },
    };
  }

  let text = raw;
  let hasStutter = false;
  let hasRepetition = false;
  let hasHesitation = false;

  if (ENGLISH_HESITATION_RE.test(text) || DEVANAGARI_HESITATION_RE.test(text)) {
    hasHesitation = true;
    text = text
      .replace(ENGLISH_HESITATION_RE, " ")
      .replace(DEVANAGARI_HESITATION_RE, " ");
  }

  const afterStutter = text
    .replace(LATIN_STUTTER_RE, (full, prefix: string, word: string) => {
      if (word.toLowerCase().startsWith(prefix.toLowerCase())) {
        hasStutter = true;
        return word;
      }
      return full;
    })
    .replace(DEVANAGARI_ELLIPSIS_STUTTER_RE, (full, prefix: string, word: string) => {
      if (word.startsWith(prefix)) {
        hasStutter = true;
        return word;
      }
      return full;
    })
    .replace(DEVANAGARI_HYPHEN_STUTTER_RE, (full, prefix: string, word: string) => {
      if (word.startsWith(prefix)) {
        hasStutter = true;
        return word;
      }
      return full;
    });
  text = afterStutter;

  let prev = "";
  while (prev !== text) {
    prev = text;
    text = text.replace(DUPLICATE_PHRASE_RE, (_m, phrase: string) => {
      hasRepetition = true;
      return phrase;
    });
  }

  const isIncomplete = INCOMPLETE_TRAILING_RE.test(raw);
  const hasLatin = /[a-zA-Z]{2,}/.test(text);
  const hasDevanagari = /[\u0900-\u097F]{2,}/.test(text);
  const hasCodeSwitching = hasLatin && hasDevanagari;

  const normalizedText = text
    .replace(/\.{3,}/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^\s*[,;.]+\s*/g, "")
    .trim();

  return {
    rawText: raw,
    normalizedText: normalizedText || raw,
    signals: {
      hasStutter,
      hasRepetition,
      hasHesitation,
      isIncomplete,
      hasCodeSwitching,
    },
  };
}
