import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-5xl">🧭</p>
      <h1 className="page-title">Page introuvable</h1>
      <Link href="/accueil" className="btn-primary">
        Retour à l’accueil
      </Link>
    </main>
  );
}
