import { Logo } from "@/components/logo";
import Link from "next/link";
import { InstallAppButton } from "@/components/install-app";

const FEATURES = [
  { icon: "✅", title: "Tâches", text: "Répartissez les corvées et suivez ce qui est fait." },
  { icon: "🛒", title: "Courses", text: "Une liste commune, cochée en direct au magasin." },
  { icon: "📅", title: "Agenda", text: "Anniversaires, rendez-vous et sorties au même endroit." },
  { icon: "💬", title: "Messages", text: "Le fil de discussion privé de la famille." },
];

export default function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col px-6 py-10">
      <header className="flex items-center gap-3">
        <Logo className="h-10 w-10" />
        <span className="text-lg font-bold">Family Barry</span>
      </header>

      <section className="my-auto py-16 text-center">
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
          Toute la famille,
          <br />
          <span className="text-brand-600">au même endroit.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-stone-600">
          Tâches, liste de courses, agenda et messages : un espace privé que seuls les membres de
          votre famille peuvent voir.
        </p>
        <div className="mt-8">
          <InstallAppButton variant="hero" />
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link href="/connexion?mode=inscription" className="btn-primary px-6 py-3 text-base">
            Créer un compte
          </Link>
          <Link href="/connexion" className="btn-secondary px-6 py-3 text-base">
            Se connecter
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {FEATURES.map((f) => (
          <div key={f.title} className="card flex gap-4">
            <span className="text-2xl" aria-hidden>
              {f.icon}
            </span>
            <div>
              <h2 className="font-semibold">{f.title}</h2>
              <p className="text-sm text-stone-600">{f.text}</p>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
