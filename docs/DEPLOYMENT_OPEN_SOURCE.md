# SamadhanSetu Open-Source AI Virtual Interviewer — Production Deployment Guide

## 1. Service Architecture (No Gemini Runtime Dependency)
1. **Next.js Application (`:3000`)**: Citizen Portal UI, 2D rigged `Avatar2DCanvas`, session APIs (`/api/interviewer/session`, `/api/interviewer/evidence`, `/api/interviewer/speech`, `/api/interviewer/livekit`), SQLite database, and existing grievance submission (`POST /api/grievances`).
2. **FastAPI Interview Backend (`:8080`)**: Hosts ASR (`/api/asr`), AI4Bharat Indic-TTS (`/api/tts`), WebSocket (`/ws/interview/{session_id}`), and self-hosted LLM orchestration (`/api/chat`).
3. **LiveKit Server (`:7880` HTTP/WS, `:7881` TCP, `:7882/udp` dev or `50000-60000/udp` + `3478/udp` prod)**: Self-hosted WebRTC SFU for low-latency audio transport & barge-in.
4. **Open-Source LLM Server (`:11434` Ollama or `:8000` vLLM)**: Serves **Qwen3-8B-Instruct** (Apache-2.0) for multilingual (`en`, `hi`, `mr`, Romanized) interview synthesis.

## 2. Verified Model Licenses & Checkpoints
| Component | Model / Project | License | Notes |
|---|---|---|---|
| Hindi & Marathi TTS | `AI4Bharat/Indic-TTS` (`hi.zip`, `mr.zip`, `v1-checkpoints-release`) | MIT | FastPitch + HiFi-GAN V1 multi-speaker; select `female` speaker explicitly. |
| English (India) TTS | `ai4bharat/indic-parler-tts` (or Piper `en_US-amy`/`en_GB-alba`) | Apache-2.0 / MIT | Female speaker configured in `FEMALE_VOICE_CONFIG`. |
| Multilingual ASR | `ai4bharat/indic-conformer-600m-multilingual` (or `faster-whisper`) | MIT | Supports `en`, `hi`, `mr` + code-mixed speech. |
| Multilingual LLM | `Qwen/Qwen3-8B-Instruct` | Apache-2.0 | Replaceable via `LLM_BASE_URL` + `LLM_MODEL`. |
| Real-time SFU | `livekit/livekit-server` | Apache-2.0 | Self-hosted WebRTC signaling & media relay. |

## 3. Resource Requirements
- **Full GPU Production Stack (Indic-TTS + IndicConformer + Qwen3-8B)**:
  - GPU: 1× NVIDIA L4 / A10G / RTX 4090 (24 GB VRAM)
  - CPU: 8 vCPU | RAM: 32 GB | Disk: 60 GB SSD (models ~22 GB)
- **Lightweight CPU Fallback (Zero-GPU / Low-End Server)**:
  - CPU: 4 vCPU | RAM: 8 GB | Disk: 10 GB SSD
  - Uses Next.js Deterministic Context-Aware NLU + `previewTriage()` + Verified Female Browser Web Speech API (`selectFemaleBrowserVoice`) + Browser Web Audio VAD.

## 4. Environment Variables
```env
INTERVIEWER_BACKEND_URL=http://localhost:8080
LLM_BASE_URL=http://localhost:11434/v1
LLM_MODEL=qwen3:8b
LIVEKIT_URL=ws://localhost:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
```

## 5. Health Checks & Ports
- Next.js: `GET /api/meta` (`:3000`)
- FastAPI: `GET /health` (`:8080`)
- LiveKit: `:7880` (HTTPS/WSS behind Caddy/Nginx in production), `:7881` (TCP), `:3478/udp` (TURN), `50000-60000/udp` (WebRTC media).
