import { useState } from "react";
import VoiceInput from "./components/voiceInput";
import Workspace, { type Refresh } from "./Workspace";

export default function App() {
  const [refresh, setRefresh] = useState<Refresh>({ key: 0, path: null });

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-10">
        <header className="mb-8 text-center">
          <h1 className="bg-gradient-to-r from-indigo-400 via-violet-400 to-fuchsia-400 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl">
            Voice Coding Assistant
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Offline · Speak to create, edit, run and delete code
          </p>
        </header>

        <div className="grid flex-1 gap-6 lg:grid-cols-[1fr_380px]">
          <VoiceInput
            onWorkspaceChange={(path) =>
              setRefresh((r) => ({ key: r.key + 1, path }))
            }
          />
          <div className="lg:sticky lg:top-6 lg:self-start">
            <Workspace refresh={refresh} />
          </div>
        </div>
      </div>
    </main>
  );
}
