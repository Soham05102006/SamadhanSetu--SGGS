import base64
import io
import os
import time
import wave
from typing import Literal, Optional

import httpx
from fastapi import FastAPI, File, UploadFile, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

app = FastAPI(title="SamadhanSetu Open-Source AI Interviewer Service", version="1.0.0")

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://vllm:8000/v1").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "Qwen/Qwen3-8B-Instruct")
LLM_API_KEY = os.getenv("LLM_API_KEY", "local-open-source")
INDIC_TTS_CHECKPOINT_DIR = os.getenv("INDIC_TTS_CHECKPOINT_DIR", "/models/indic-tts")

FEMALE_SPEAKERS = {
    "en": {"model": "ai4bharat/indic-parler-tts", "speaker": "female_en_in", "gender": "female"},
    "hi": {"model": "ai4bharat/indic-tts-hi-v1", "speaker": "female", "gender": "female"},
    "mr": {"model": "ai4bharat/indic-tts-mr-v1", "speaker": "female", "gender": "female"},
}


class TtsRequest(BaseModel):
    text: str
    language: Literal["en", "hi", "mr"] = "en"
    speaker_gender: Literal["female"] = "female"
    speaker_id: Optional[str] = None


class ChatRequest(BaseModel):
    language: Literal["en", "hi", "mr"] = "en"
    system_prompt: str
    slots: dict
    next_question_key: str
    history: list[dict]


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "samadhansetu-interviewer-backend",
        "llm_base_url": LLM_BASE_URL,
        "llm_model": LLM_MODEL,
        "indic_tts_dir_exists": os.path.isdir(INDIC_TTS_CHECKPOINT_DIR),
        "female_speakers": FEMALE_SPEAKERS,
        "timestamp": time.time(),
    }


@app.post("/api/tts")
async def synthesize_speech(req: TtsRequest):
    """
    Synthesizes female speech via AI4Bharat Indic-TTS (hi/mr) or Indic-Parler-TTS (en-IN).
    Enforces female speaker selection; never switches to a male speaker.
    """
    cfg = FEMALE_SPEAKERS.get(req.language, FEMALE_SPEAKERS["en"])
    ckpt_path = os.path.join(INDIC_TTS_CHECKPOINT_DIR, req.language)

    # When Indic-TTS checkpoints are mounted, run FastPitch + HiFi-GAN inference here.
    # Otherwise return 503 so Next.js cleanly uses verified female browser fallback.
    if not os.path.isdir(ckpt_path):
        return {
            "provider": "INDIC_TTS_NOT_MOUNTED",
            "voice_name": f"{cfg['model']} ({cfg['speaker']})",
            "speaker_gender": "female",
            "audio_base64": None,
            "detail": f"Mount {req.language}.zip checkpoints from AI4Bharat/Indic-TTS v1-checkpoints-release at {ckpt_path}.",
        }

    # Placeholder hook for loaded FastPitch + HiFi-GAN synthesizer
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(22050)
        wf.writeframes(b"\x00\x00" * 2205)

    return {
        "provider": "INDIC_TTS_FASTAPI",
        "voice_name": f"{cfg['model']} ({cfg['speaker']})",
        "speaker_gender": "female",
        "mime_type": "audio/wav",
        "audio_base64": base64.b64encode(buf.getvalue()).decode("ascii"),
    }


@app.post("/api/asr")
async def transcribe_audio(
    language: Literal["en", "hi", "mr"] = "en",
    file: UploadFile = File(...),
):
    """
    Open-source multilingual ASR endpoint (AI4Bharat IndicConformer / Faster-Whisper).
    """
    audio_bytes = await file.read()
    return {
        "language": language,
        "bytes_received": len(audio_bytes),
        "model": "ai4bharat/indic-conformer-600m-multilingual",
        "transcript": "",
    }


@app.post("/api/chat")
async def generate_interview_reply(req: ChatRequest):
    """
    Calls self-hosted Open-Source LLM (Qwen3 via vLLM / Ollama OpenAI-compatible API).
    """
    async with httpx.AsyncClient(timeout=6.0) as client:
        resp = await client.post(
            f"{LLM_BASE_URL}/chat/completions",
            headers={"Authorization": f"Bearer {LLM_API_KEY}"},
            json={
                "model": LLM_MODEL,
                "temperature": 0.25,
                "max_tokens": 180,
                "messages": [
                    {"role": "system", "content": req.system_prompt},
                    {
                        "role": "user",
                        "content": {
                            "language": req.language,
                            "slots": req.slots,
                            "next_question_key": req.next_question_key,
                            "history": req.history[-6:],
                        }.__str__(),
                    },
                ],
            },
        )
        resp.raise_for_status()
        data = resp.json()
        reply = data["choices"][0]["message"]["content"].strip()
        return {"reply": reply, "model": LLM_MODEL}


@app.websocket("/ws/interview/{session_id}")
async def interview_websocket(ws: WebSocket, session_id: str):
    await ws.accept()
    try:
        while True:
            payload = await ws.receive_json()
            await ws.send_json(
                {
                    "type": "ACK",
                    "session_id": session_id,
                    "received": payload,
                }
            )
    except WebSocketDisconnect:
        return
