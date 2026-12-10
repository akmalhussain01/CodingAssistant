import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/editor/editor.worker?worker";

// Use the Monaco files installed in node_modules (not a CDN), so the editor works offline.
self.MonacoEnvironment = {
  getWorker: () => new editorWorker(),
};
loader.config({ monaco });

const LANGUAGES: Record<string, string> = {
  py: "python",
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  html: "html",
  css: "css",
  md: "markdown",
  sh: "shell",
};

function languageFor(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return LANGUAGES[ext] ?? "plaintext";
}

export default function CodeEditor({
  path,
  value,
  height = "420px",
}: {
  path: string;
  value: string;
  height?: string;
}) {
  return (
    <Editor
      height={height}
      path={path}
      language={languageFor(path)}
      value={value}
      theme="vs-dark"
      loading={<div className="p-4 text-sm text-slate-500">Loading editor…</div>}
      options={{
        readOnly: true,
        minimap: { enabled: false },
        fontSize: 13,
        scrollBeyondLastLine: false,
        automaticLayout: true,
        wordWrap: "on",
      }}
    />
  );
}