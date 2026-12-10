import { lazy, Suspense, useEffect, useState } from "react";
import { createPortal } from "react-dom";

const CodeEditor = lazy(() => import("./CodeEditor"));
const API = "http://localhost:8000";

export type Refresh = { key: number; path: string | null };

export default function Workspace({ refresh }: { refresh: Refresh }) {
  const [files, setFiles] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState<string>("");
  const [expanded, setExpanded] = useState<boolean>(false);

  // Reload the file list after the assistant did something, and open the file it just wrote
  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/api/files`)
      .then((r) => r.json())
      .then((d: { files: string[] }) => {
        if (cancelled) return;
        setFiles(d.files);
        setSelected((prev) => {
          if (refresh.path && d.files.includes(refresh.path))
            return refresh.path;
          if (prev && d.files.includes(prev)) return prev;
          return d.files[0] ?? null;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  // Reload the open file's content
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
  }, [selected, refresh]);

  // Esc closes the full-screen editor
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const loadingBox = (
    <div className="p-4 text-sm text-slate-500">Loading editor…</div>
  );

  const tabs = files.map((f) => (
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
  ));

  return (
    <>
      <aside className="flex min-h-[320px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Workspace files
          </span>
          {selected && (
            <button
              onClick={() => setExpanded(true)}
              className="rounded-md px-2 py-1 text-xs text-slate-300 transition hover:bg-slate-800"
              title="Open the editor in full screen"
            >
              ⛶ Full screen
            </button>
          )}
        </div>

        {files.length === 0 || !selected ? (
          <div className="p-6 text-sm text-slate-500">
            No files yet. Say something like “create a file that prints the
            numbers 1 to 10”.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 border-b border-slate-800 p-3">
              {tabs}
            </div>
            {!expanded && (
              <Suspense fallback={loadingBox}>
                <CodeEditor path={selected} value={content} />
              </Suspense>
            )}
            {expanded && (
              <div className="p-6 text-sm text-slate-500">
                Editor is open in full screen.
              </div>
            )}
          </>
        )}
      </aside>

      {expanded &&
        selected &&
        createPortal(
          <div className="fixed inset-0 z-50 flex flex-col bg-slate-950">
            <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-4 py-3">
              <div className="flex flex-wrap gap-2">{tabs}</div>
              <button
                onClick={() => setExpanded(false)}
                className="shrink-0 rounded-lg bg-slate-800 px-3 py-1 text-sm text-slate-200 transition hover:bg-slate-700"
              >
                ✕ Close (Esc)
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <Suspense fallback={loadingBox}>
                <CodeEditor path={selected} value={content} height="100%" />
              </Suspense>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
