# Samadhan Setu Virtual Interviewer V2.0 — Speech Recognition (ASR) & Voice Audit

**Branch:** `feature/virtual-interviewer-v2`  
**Scope:** Independent evaluation of Layer 1 (Hearing / ASR) for `en-IN`, `hi-IN`, `mr-IN`, code-switching, slow/disfluent speech, and noisy environments.

---

## 1. Current V1 ASR Limitations Identified
- `src/lib/interviewer/speech-provider.ts` used Browser Web Speech API with `continuous = false` and `maxAlternatives = 1`.
- Short hesitation pauses (~500 ms) triggered `onend`, cutting off citizens who stutter or speak slowly.
- `SpeechRecognitionAlternative.confidence` was not surfaced to trigger confidence-based clarification.
- Error messaging (`"Please speak clearly"`) was not accessibility-friendly.

## 2. Candidate Open-Source ASR Models Evaluated
| Model | Languages | Strengths for Samadhan Setu | Limitations | Recommendation |
|---|---|---|---|---|
| **AI4Bharat `IndicConformer` (600M RNNT/CTC)** | `hi`, `mr`, `en-IN` | Strong Marathi/Hindi regional accent & Devanagari accuracy; handles Indian English | Requires dedicated GPU/CPU FastAPI worker (`INTERVIEWER_BACKEND_URL`) | **Primary Staging/Prod ASR** when FastAPI GPU/CPU host is provisioned |
| **Systran `faster-whisper-large-v3`** | Multilingual (`en`, `hi`, `mr`, code-switching) | Good Hinglish code-switching & punctuation; supports VAD (`silero-vad`) | Higher Marathi WER on rural dialects than IndicConformer; heavier VRAM | **Secondary Fallback** for mixed-language utterances |
| **Browser Web Speech API (V2 tuned)** | `en-IN`, `hi-IN`, `mr-IN` | Zero server cost, works client-side in Chrome/Android | Requires internet; browser-dependent `mr-IN` quality; no offline VAD | **Client-side V2 fallback** with `continuous=true`, `maxAlternatives=3`, adaptive silence (`1800–3400ms`), and text fallback |

## 3. Evaluation Metrics Tracked in V2
- **Word Error Rate (WER)** & **Character Error Rate (CER)** per language (`en-IN`, `hi-IN`, `mr-IN`) and per speech-variation group (`stutter`, `slow_speech`, `background_noise`, `code_switching`, `low_volume`).
- **Confidence-Based Clarification:** Transcripts below `lowConfidenceThreshold` (`0.48`) trigger short, polite confirmation instead of inventing locations or complaint details.
- **Separated ASR Manifest (`datasets/interviewer-v2/asr_speech_manifest.jsonl`):** 60 schema-validated manifest records (`audio_consented: false`, `data_type: "asr_eval_manifest_only"`) ready for consented audio evaluation without confusing generated text with real audio training data.
