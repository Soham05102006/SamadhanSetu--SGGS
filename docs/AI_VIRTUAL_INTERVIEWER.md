# SamadhanSetu AI Virtual Grievance Interviewer

## 1. Architecture Overview
- **3D Character & `AvatarController`** (`src/lib/interviewer/avatar-controller.ts`, `src/components/citizen/interviewer/AvatarCanvas.tsx`):
  - Independent 60fps animation loop decoupled from backend API latency.
  - States: `IDLE`, `SPEAKING`, `LISTENING`, `THINKING`, `ERROR`, `COMPLETED`.
  - Viseme-based lip synchronization (`A, E, I, O, U, M, B, P, F, V, Rest`) with smooth interpolation and automatic return to `Rest` on speech end.
  - Supports loading a rigged VRM 0.x/1.0 character model at `/public/models/interviewer.vrm` via `@pixiv/three-vrm`, with a built-in rigged 3D Procedural Indian Help-Desk Representative fallback when no external VRM file is present.
- **VRM Asset Requirements** (to upgrade from built-in rigged 3D character):
  - Place a licensed, front-facing Indian help-desk representative `.vrm` file at `public/models/interviewer.vrm`.
  - Required VRM expression blendshapes: `blinkLeft`, `blinkRight`, `aa`, `ee`, `ih`, `oh`, `ou`, `happy`, `sad`.
  - Required humanoid bones: `head`, `neck`, `spine`.
- **Voice Interaction (`src/lib/interviewer/speech-provider.ts`, `src/app/api/interviewer/speech/route.ts`)**:
  - Supports **English (`en`)**, **Hindi (`hi`)**, and **Marathi (`mr`)**.
  - Never requests camera access (`video: false`). Only optional microphone access (`audio: true`), with text input always available.
  - Uses **BHASHINI** server-side proxy when `BHASHINI_USER_ID`, `BHASHINI_API_KEY`, and `BHASHINI_PIPELINE_ID` are set in `.env.local`; otherwise seamlessly falls back to Browser Web Speech API + Web Audio VAD & viseme estimation.
- **Dynamic Interview Engine & ML Triage (`src/lib/interviewer/interview-engine.ts`, `src/app/api/interviewer/session/route.ts`)**:
  - Slot-filling conversation persisted in SQLite `interviewer_sessions`.
  - Reuses `previewTriage()` (`src/lib/triage.ts`) across all 30 categories & 20 departments.
  - Requires explicit citizen confirmation before calling `POST /api/grievances`.
