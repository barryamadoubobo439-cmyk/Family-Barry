import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { Icon, IconBadge, type IconName, type Tone } from "@/components/icons";
import { InstallAppButton } from "@/components/install-app";
import { ThemeToggle } from "@/components/theme-toggle";

const FEATURES: { icon: IconName; tone: Tone; title: string; text: string }[] = [
  { icon: "chat", tone: "violet", title: "Messages", text: "Le fil privé de la famille : texte, photos et messages vocaux." },
  { icon: "video", tone: "mint", title: "Appels et réunions", text: "Appels audio et vidéo, réunions familiales à plusieurs." },
  { icon: "wallet", tone: "sun", title: "Finances", text: "Dépenses, revenus et cotisations suivis en francs guinéens." },
  { icon: "tasks", tone: "sky", title: "Tâches", text: "Répartissez les corvées et suivez ce qui est fait." },
  { icon: "cart", tone: "amber", title: "Courses", text: "Une liste commune, cochée en direct au magasin." },
  { icon: "calendar", tone: "rose", title: "Agenda", text: "Anniversaires, rendez-vous et sorties au même endroit." },
];

export default function LandingPage() {
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-5xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      <header className="flex items-center justify-between gap-3">
        <Wordmark size="md" />
        <div className="flex items-center gap-2">
          <ThemeToggle className="hidden sm:inline-flex" />
          <Link href="/connexion" className="btn-ghost text-sm">
            Se connecter
          </Link>
        </div>
      </header>

      <section className="my-auto grid items-center gap-10 py-12 lg:grid-cols-[1.1fr_1fr] lg:py-16">
        <div className="rise text-center lg:text-left">
          <span className="chip pointer-events-none">
            <Icon name="lock" className="h-4 w-4 text-brand-600" /> Privé, réservé à votre famille
          </span>
          <h1 className="mt-5 font-display text-[2.6rem] leading-[1.02] font-extrabold tracking-tight text-stone-900 sm:text-6xl">
            Toute la famille,
            <br />
            <span className="text-gradient">au même endroit.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-stone-600 lg:mx-0">
            Messages, appels, finances, tâches, courses et agenda : un espace que seuls les membres de votre famille
            peuvent voir.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3 lg:justify-start">
            <Link href="/connexion?mode=inscription" className="btn-primary px-6 py-3 text-base">
              Créer un compte <Icon name="arrow" className="h-4 w-4" />
            </Link>
            <Link href="/connexion" className="btn-secondary px-6 py-3 text-base">
              Se connecter
            </Link>
          </div>
          <div className="mt-5">
            <InstallAppButton variant="hero" />
          </div>
        </div>

        {/* Aperçu illustratif de l'application (décoratif). */}
        <div aria-hidden className="relative mx-auto w-full max-w-sm">
          <div className="bg-aurora absolute -inset-6 rounded-[3rem] opacity-30 blur-3xl" />
          <div className="float relative space-y-3 rounded-[2rem] border hairline surface p-4 shadow-[var(--shadow-pop)]">
            <div className="bg-aurora aurora-animated fb-night rounded-3xl p-4 text-white">
              <p className="text-xs font-semibold text-white/75">Bonjour Aïssatou</p>
              <p className="font-display text-xl font-bold">3 tâches · 1 réunion</p>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {(["chat", "phone", "tasks", "cart"] as IconName[]).map((n) => (
                  <span key={n} className="flex h-10 items-center justify-center rounded-2xl bg-white/15">
                    <Icon name={n} className="h-5 w-5" />
                  </span>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-stone-50 p-3">
                <p className="text-[11px] font-semibold text-stone-500">Solde</p>
                <p className="font-display text-lg font-bold text-stone-900">1 250 000</p>
                <p className="text-[11px] text-emerald-600">+12 % ce mois</p>
              </div>
              <div className="rounded-2xl bg-stone-50 p-3">
                <p className="text-[11px] font-semibold text-stone-500">Courses</p>
                <p className="font-display text-lg font-bold text-stone-900">7 articles</p>
                <p className="text-[11px] text-stone-500">2 dans le panier</p>
              </div>
            </div>
            <div className="space-y-2">
              <p className="w-fit max-w-[80%] rounded-2xl rounded-bl-md bg-stone-100 px-3 py-2 text-sm text-stone-800">
                On se retrouve dimanche chez grand-mère ?
              </p>
              <p className="bg-aurora ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md px-3 py-2 text-sm text-white">
                Oui ! J’apporte le dessert
              </p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="fonctions" className="pb-6">
        <h2 id="fonctions" className="sr-only">
          Fonctionnalités
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <li key={f.title} className="card card-hover rise flex gap-3.5" style={{ "--i": i } as React.CSSProperties}>
              <IconBadge name={f.icon} tone={f.tone} className="h-11 w-11" />
              <div>
                <h3 className="font-display font-bold text-stone-900">{f.title}</h3>
                <p className="text-sm text-stone-600">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
