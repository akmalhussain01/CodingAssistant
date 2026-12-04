# Offline Voice-Driven AI Coding Assistant

Speak an instruction, and a local AI model creates, edits, runs and deletes code files on your own computer.
Speech recognition and the language model both run **locally**, so no cloud service is used after setup.

**Final Year Project, Department of Software Engineering, Karakoram International University (KIU)**

```
Browser (React) ──audio──▶ FastAPI backend ──▶ faster-whisper (speech to text)
       ▲                         │
       └──── reply + steps ◀─────┴──▶ Ollama (local model) ──▶ file/run tools ──▶ backend/workspace/
```

---

## 1. What you need

| Software | Version | Check with |
|---|---|---|
| Python | 3.10 or newer (tested on 3.12) | `python3 --version` |
| Node.js | 20.19+ or 22.12+ (tested on 24) | `node --version` |
| Ollama | latest | `ollama --version` |
| Browser with a microphone | Chrome or Edge recommended | |
| RAM | 8 GB minimum | |

**Internet is needed only once**, to install packages and download the two models (Whisper about 500 MB, Ollama model about 2 GB).
After that the application works fully offline.

---

## 2. One-time setup

### 2.1 Install the tools

**Ubuntu / Debian**
```bash
sudo apt update
sudo apt install -y python3 python3-pip python3-venv unzip curl
curl -fsSL https://ollama.com/install.sh | sh
```
Install Node.js from https://nodejs.org (LTS version) if `node --version` fails.

**Windows**
- Python: https://www.python.org/downloads/ (tick **Add python.exe to PATH**)
- Node.js: https://nodejs.org (LTS)
- Ollama: https://ollama.com/download

**macOS**
```bash
brew install python node ollama
```

### 2.2 Download the AI model
```bash
ollama pull qwen2.5-coder:3b
```
Make sure Ollama is running:
```bash
curl http://localhost:11434
```
It should print `Ollama is running`. If it does not, run `ollama serve` in a separate terminal.

### 2.3 Get the project
```bash
git clone <your-repository-url>
cd <repository-folder>
```
The folder should contain `backend/` and `frontend/`.

### 2.4 Set up the backend
```bash
cd backend
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
```
You should see `(venv)` at the start of your terminal line.

### 2.5 Set up the frontend
Open a **second terminal**:
```bash
cd frontend
npm install
```

---

## 3. Run the application

You need **three things running**: Ollama, the backend, and the frontend.

**Terminal 1: backend** (from the project folder)
```bash
cd backend
source venv/bin/activate          # Windows: venv\Scripts\activate
uvicorn app.main:app --reload --reload-dir app --port 8000
```
Wait for `Application startup complete`.

**Terminal 2: frontend**
```bash
cd frontend
npm run dev
```

**Open** http://localhost:5173 and allow the microphone when the browser asks.

Check the backend any time at http://localhost:8000/api/health (it shows the model name) and http://localhost:8000/docs (interactive API page).

> The first voice request is slow because the Whisper model downloads and loads once.
> The first AI answer is also slow while Ollama loads the model. Later requests are faster.

### Run fully offline (after the first successful run)

Stops the speech library from contacting the internet at all.

```bash
# Linux / macOS
HF_HUB_OFFLINE=1 uvicorn app.main:app --reload --reload-dir app --port 8000
```
```bat
:: Windows (cmd)
set HF_HUB_OFFLINE=1
uvicorn app.main:app --reload --reload-dir app --port 8000
```
```powershell
# Windows (PowerShell)
$env:HF_HUB_OFFLINE=1
uvicorn app.main:app --reload --reload-dir app --port 8000
```

---

## 4. How to use it

1. Click the microphone, speak, then click it again to stop. English only.
2. Your words appear as **You said**. The assistant's answer appears below, with the tools it used (🛠, click one to see its result).
3. The **Workspace files** panel shows the code the assistant wrote.

Example instructions:
- "Create a file called numbers.py that prints the numbers from 1 to 10 and run it."
- "Change numbers.py so it prints 1 to 5."
- "Delete numbers.py."

Use **New chat** to clear the conversation memory.

---

## 5. Safety

- All files are created, read, edited and deleted only inside `backend/workspace/`. Paths outside it are refused.
- Deleted files are moved to `backend/workspace/.trash/`, not erased.
- Only `python`, `python3`, `node` and `pytest` can be run. No shell is used, and each command stops after 30 seconds.
- The AI can use at most 6 tools per request.
- Commands run with the same permissions as the user who started the backend, so this is not a full sandbox. Do not use it on untrusted prompts or sensitive folders.

---

## 6. Project structure

```
.
├── backend/
│   ├── app/
│   │   ├── main.py        API routes (transcribe, chat, files)
│   │   ├── stt.py         faster-whisper speech to text (English)
│   │   ├── agent.py       model + tool-calling loop
│   │   └── tools.py       file and command tools, locked to the workspace
│   ├── workspace/         files created by the assistant (not committed to Git)
│   └── requirements.txt
└── frontend/
    └── src/
        ├── App.tsx        page layout
        ├── VoiceInput.tsx microphone, chat bubbles, tool steps
        └── Workspace.tsx  file list and code viewer
```

### API endpoints

| Method | URL | Purpose |
|---|---|---|
| GET | /api/health | Status and model name |
| POST | /api/transcribe | Form field `audio` returns `{"text": "..."}` |
| POST | /api/chat | `{"session_id", "message"}` returns `{"reply", "steps"}` |
| GET | /api/files | List workspace files |
| GET | /api/file?path=... | Read one workspace file |
| POST | /api/reset | Clear conversation memory |

---

## 7. Settings you may want to change

| What | Where | Default |
|---|---|---|
| Ollama model | `MODEL` in `backend/app/agent.py` | `qwen2.5-coder:3b` |
| Whisper model size | `WhisperModel("small", ...)` in `backend/app/stt.py` | `small` (use `base` if slow) |
| Frontend address allowed by the backend | `allow_origins` in `backend/app/main.py` | `http://localhost:5173` |
| Backend address used by the frontend | `API` in `frontend/src/VoiceInput.tsx` and `Workspace.tsx` | `http://localhost:8000` |
| Allowed programs | `ALLOWED_COMMANDS` in `backend/app/tools.py` | python, python3, node, pytest |

With more RAM, try a larger model: `ollama pull qwen2.5-coder:7b` and change `MODEL`.

---

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `externally-managed-environment` when running `pip` | You are not inside the virtual environment. Run `source venv/bin/activate` first. |
| `Address already in use` (port 8000) | An old backend is still running. Stop it with `Ctrl+C`, or run `fuser -k 8000/tcp`. |
| `TypeError: open() got an unexpected keyword argument 'metadata_errors'` | Wrong `av` version. Run `pip install "av>=15,<18"`. |
| Error 503 "Could not get an answer from Ollama" | Ollama is not running or the model is missing. Run `ollama serve`, then `ollama list`. |
| Microphone blocked | Click the lock icon in the address bar and allow the microphone. Use `localhost`, not an IP address. |
| "Failed to fetch" or a CORS error | The backend is not running, or the frontend is not on port 5173. |
| Hugging Face "unauthenticated requests" warning | Harmless. The model still downloads. No token is needed. |
| The assistant answers in text but creates no file | The small model skipped the tool. Say the full request, for example "create a file called test.py that prints hello". |
| Very slow answers | Normal on a CPU-only laptop. Use `base` for Whisper and keep the 3b model. |
| Old answers confuse the model after a restart | Click **New chat** in the page. |

---

## 9. Known limitations

- English speech only (Urdu recognition was poor in testing).
- There is no accept/reject confirmation before file changes yet.
- Results depend on the local model. A 3B model can ignore a tool or choose the wrong one.
- Chat history is kept in memory and is lost when the backend restarts.