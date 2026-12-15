"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-5xl">😕</p>
      <h1 className="page-title">Oups, un problème est survenu</h1>
      <p className="text-stone-600">Vérifiez votre connexion internet puis réessayez.</p>
      <button onClick={reset} className="btn-primary">
        Réessayer
      </button>
    </main>
  );
}
