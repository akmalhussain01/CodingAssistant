import { useEffect, useState } from "react";

const API = "http://localhost:8000";

export default function Workspace({ refreshKey }: { refreshKey: number }) {
  const [files, setFiles] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState<string>("");

  // reload the file list whenever the assistant did something
  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/api/files`)
      .then((r) => r.json())
      .then((d: { files: string[] }) => {
        if (cancelled) return;
        setFiles(d.files);
        setSelected((prev) =>
          prev && d.files.includes(prev) ? prev : (d.files[0] ?? null),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  // reload the open file
  useEffect(() => {
    if (!selected) {
      setContent("");
      return;
    }
    let cancelled = false;
    fetch(`${API}/api/file?path=${encodeURIComponent(selected)}`)
      .then((r) => r.json())
      .then((d: { content?: string }) => {
        if (!cancelled) setContent(d.content ?? "");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selected, refreshKey]);

  return (
    <aside className="flex min-h-[320px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
      <div className="border-b border-slate-800 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
        Workspace files
      </div>

      {files.length === 0 ? (
        <div className="p-6 text-sm text-slate-500">
          No files yet. Say something like “create a file that prints the
          numbers 1 to 10”.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 border-b border-slate-800 p-3">
            {files.map((f) => (
              <button
                key={f}
                onClick={() => setSelected(f)}
                className={`rounded-lg px-3 py-1 text-sm transition ${
                  f === selected
                    ? "bg-indigo-500 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <pre className="flex-1 overflow-auto p-4 text-sm leading-relaxed text-emerald-200">
            <code>{content || "(empty file)"}</code>
          </pre>
        </>
      )}
    </aside>
  );
}
