import { useRef, useState } from "react";

const API = "http://localhost:8000";
const SESSION_ID = "default";

type Step = {
  tool: string;
  arguments: Record<string, unknown>;
  result: string;
};

type Message = {
  id: number;
  text: string;
  time: string;
  reply?: string;
  steps?: Step[];
  thinking: boolean;
  replyError?: string;
};

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function lastWrittenPath(steps: Step[]): string | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const st = steps[i];
    if (
      (st.tool === "write_file" || st.tool === "replace_in_file") &&
      typeof st.arguments.path === "string"
    ) {
      return st.arguments.path;
    }
  }
  return null;
}

function stepTarget(s: Step): string {
  const a = s.arguments;
  return String(a.path ?? a.command ?? "");
}

export default function VoiceInput({
  onWorkspaceChange,
}: {
  onWorkspaceChange?: (openPath: string | null) => void;
}) {
  const [recording, setRecording] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false); // speech -> text
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState<string>("");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const thinking = messages.some((m) => m.thinking);
  const busy = loading || thinking;

  async function start() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); // turns the mic off
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType });
        await send(blob);
      };

      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch (e) {
      setError("Microphone blocked or not found: " + errorMessage(e));
    }
  }

  function stop() {
    recorderRef.current?.stop();
    setRecording(false);
  }

  function updateMessage(id: number, changes: Partial<Message>) {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...changes } : m)),
    );
  }

  // Step 1: audio -> text, Step 2: text -> assistant reply
  async function send(blob: Blob) {
    setLoading(true);
    let id = 0;
    let text = "";
    try {
      const ext = blob.type.includes("ogg") ? "ogg" : "webm";
      const form = new FormData();
      form.append("audio", blob, `speech.${ext}`);

      const res = await fetch(`${API}/api/transcribe`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const err: { detail?: string } = await res.json().catch(() => ({}));
        throw new Error(err.detail || res.statusText);
      }
      const data: { text: string } = await res.json();
      text = data.text.trim();
      if (!text) {
        setError("I could not hear any speech. Try again closer to the mic.");
        return;
      }

      id = Date.now();
      setMessages((prev) => [
        ...prev,
        {
          id,
          text,
          time: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          thinking: true,
        },
      ]);
    } catch (e) {
      setError(errorMessage(e));
      return;
    } finally {
      setLoading(false);
    }

    let openPath: string | null = null;
    try {
      const res = await fetch(`${API}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: SESSION_ID, message: text }),
      });
      if (!res.ok) {
        const err: { detail?: string } = await res.json().catch(() => ({}));
        throw new Error(err.detail || res.statusText);
      }
      const data: { reply: string; steps: Step[] } = await res.json();
      openPath = lastWrittenPath(data.steps);
      updateMessage(id, {
        reply: data.reply,
        steps: data.steps,
        thinking: false,
      });
    } catch (e) {
      updateMessage(id, { thinking: false, replyError: errorMessage(e) });
    } finally {
      onWorkspaceChange?.(openPath); // refresh the file panel and open the file
    }
  }

  async function copy(id: number, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  async function newChat() {
    await fetch(`${API}/api/reset?session_id=${SESSION_ID}`, {
      method: "POST",
    }).catch(() => {});
    setMessages([]);
    setError("");
  }

  const status = recording
    ? "Listening… click to stop"
    : loading
      ? "Converting to text…"
      : thinking
        ? "Assistant is thinking…"
        : "Click the microphone and start talking";

  return (
    <div className="flex flex-1 flex-col">
      {/* Conversation area */}
      <section className="flex-1 space-y-5 pb-6">
        {messages.length > 0 && (
          <div className="flex justify-end">
            <button
              onClick={newChat}
              className="text-xs text-slate-500 hover:text-slate-300"
            >
              New chat
            </button>
          </div>
        )}

        {messages.length === 0 && !loading && (
          <div className="mt-10 rounded-2xl border border-dashed border-slate-700 p-8 text-center text-slate-500">
            Your spoken words and the assistant's answers will appear here.
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className="space-y-3">
            {/* What you said */}
            <div className="flex justify-end">
              <div className="group max-w-[85%] rounded-2xl rounded-br-sm bg-gradient-to-br from-indigo-500 to-violet-600 px-4 py-3 shadow-lg shadow-indigo-950/40">
                <p className="text-xs font-medium uppercase tracking-wide text-indigo-200/80">
                  You said
                </p>
                <p className="mt-1 text-base leading-relaxed text-white">
                  {m.text}
                </p>
                <div className="mt-2 flex items-center justify-between gap-4 text-xs text-indigo-200/70">
                  <span>{m.time}</span>
                  <button
                    onClick={() => copy(m.id, m.text)}
                    className="rounded-md px-2 py-0.5 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100 focus:opacity-100"
                  >
                    {copiedId === m.id ? "Copied ✓" : "Copy"}
                  </button>
                </div>
              </div>
            </div>

            {/* Assistant answer */}
            {m.thinking && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm bg-slate-800 px-4 py-3 text-sm text-slate-300">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-500 border-t-violet-400" />
                  Thinking…
                </div>
              </div>
            )}

            {m.reply !== undefined && (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-slate-700 bg-slate-800/80 px-4 py-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-emerald-300/80">
                    Assistant
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-base leading-relaxed text-slate-100">
                    {m.reply || "(no answer)"}
                  </p>

                  {/* Render tool steps if they exist */}
                  {m.steps && m.steps.length > 0 && (
                    <div className="mt-3 space-y-1 border-t border-slate-700 pt-3">
                      {m.steps.map((st, i) => (
                        <details key={i} className="text-xs text-slate-400">
                          <summary className="cursor-pointer select-none">
                            🛠 {st.tool}{" "}
                            <span className="text-slate-500">
                              {stepTarget(st)}
                            </span>
                          </summary>
                          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-slate-900 p-2 text-slate-300">
                            {st.result}
                          </pre>
                        </details>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {m.replyError && (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {m.replyError}
                </div>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex justify-end">
            <div className="flex items-center gap-2 rounded-2xl rounded-br-sm bg-slate-800 px-4 py-3 text-sm text-slate-300">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-500 border-t-indigo-400" />
              Converting to text…
            </div>
          </div>
        )}
      </section>

      {/* Error banner */}
      {error && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <span>{error}</span>
          <button
            onClick={() => setError("")}
            className="text-red-300/70 hover:text-red-200"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {/* Mic control */}
      <footer className="sticky bottom-0 flex flex-col items-center gap-3 bg-gradient-to-t from-slate-950 via-slate-950 to-transparent pb-2 pt-6">
        <div className="relative">
          {recording && (
            <span className="absolute inset-0 animate-ping rounded-full bg-red-500/50" />
          )}
          <button
            onClick={recording ? stop : start}
            disabled={busy}
            aria-label={recording ? "Stop recording" : "Start recording"}
            className={`relative flex h-20 w-20 items-center justify-center rounded-full text-3xl shadow-xl transition focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-50 ${
              recording
                ? "bg-red-500 shadow-red-900/50 hover:bg-red-400 focus:ring-red-400/40"
                : "bg-indigo-500 shadow-indigo-900/50 hover:bg-indigo-400 focus:ring-indigo-400/40"
            }`}
          >
            {recording ? "⏹" : "🎤"}
          </button>
        </div>
        <p className="text-sm text-slate-400">{status}</p>
      </footer>
    </div>
  );
}
