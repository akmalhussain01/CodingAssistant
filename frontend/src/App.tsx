import VoiceInput from "./components/voiceInput";

export default function App() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-2xl flex-col px-4 py-10">
        <header className="mb-8 text-center">
          <h1 className="bg-gradient-to-r from-indigo-400 via-violet-400 to-fuchsia-400 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl">
            Voice Coding Assistant
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Offline · Speak your request and see it as text
          </p>
        </header>
        <VoiceInput />
      </div>
    </main>
  );
}