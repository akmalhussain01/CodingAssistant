from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import agent, tools
from app.stt import transcribe_audio

app = FastAPI(title="Offline Voice Coding Assistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    session_id: str = "default"
    message: str


@app.get("/api/health")
def health():
    return {"status": "ok", "model": agent.MODEL}


@app.post("/api/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    data = await audio.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty audio file.")
    suffix = "." + (audio.filename or "speech.webm").rsplit(".", 1)[-1]
    try:
        text = transcribe_audio(data, suffix)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {e}")
    return {"text": text}


@app.post("/api/chat")
def chat(req: ChatRequest):
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="Message is empty.")
    try:
        return agent.run_agent(
            req.session_id, req.message
        )  # {"reply": ..., "steps": [...]}
    except Exception as e:
        raise HTTPException(
            status_code=503,
            detail=f"Could not get an answer from Ollama ({agent.MODEL}). "
            f"Is Ollama running and the model downloaded? Details: {e}",
        )


@app.get("/api/files")
def files():
    return {"files": tools.list_all_files()}


@app.get("/api/file")
def file(path: str):
    try:
        f = tools._safe_path(path)
    except tools.ToolError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not f.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    return {"path": path, "content": f.read_text(encoding="utf-8", errors="replace")}


@app.post("/api/reset")
def reset(session_id: str = "default"):
    agent.reset(session_id)
    return {"status": "cleared"}
