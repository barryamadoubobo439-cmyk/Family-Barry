import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { Icon } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";
import { MfaEnroll } from "@/components/security/mfa";
import { FounderNav } from "@/components/founder/founder-nav";
import { getFounderContext } from "@/lib/founder";
import { getSecurityStatus } from "@/lib/security";

export const metadata: Metadata = { title: { default: "Espace fondateur", template: "%s · Fondateur" } };

export default async function FounderLayout({ children }: { children: ReactNode }) {
  const { supabase, access, profile } = await getFounderContext();

  const header = (
    <header className="fb-night sticky top-0 z-10 overflow-hidden border-b border-white/10 bg-[#0d0b1d] text-white">
      <div aria-hidden className="bg-aurora aurora-animated pointer-events-none absolute inset-0 opacity-25" />
      <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/fondateur" className="flex min-w-0 items-center gap-2.5">
          <Wordmark size="sm" />
          <span className="rounded-full bg-gradient-to-r from-amber-300 to-amber-500 px-2.5 py-0.5 text-[10px] font-extrabold tracking-widest text-stone-950">
            FONDATEUR
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle className="hidden w-32 bg-white/10 sm:grid" />
          <Link href="/accueil" className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold text-white/90 hover:bg-white/20">
            <Icon name="home" className="h-4 w-4" /> Application
          </Link>
        </div>
      </div>
    </header>
  );

  // Pouvoirs du fondateur : la base exige une session vérifiée par double authentification.
  if (!access?.strong_session) {
    return (
      <div className="min-h-screen">
        {header}
        <main className="mx-auto max-w-md space-y-4 px-4 py-8">
          <section className="card space-y-3">
            <h1 className="text-xl font-bold">🛡️ Activez la double authentification</h1>
            <p className="text-sm text-stone-600">
              Bonjour {profile.display_name}. L’espace fondateur donne accès à toute la plateforme : il est protégé par un
              code à 6 chiffres qui change toutes les 30 secondes, en plus de votre mot de passe. Une fois activée, elle
              sera demandée à chaque nouvelle connexion de votre compte.
            </p>
            <MfaEnroll />
          </section>
        </main>
      </div>
    );
  }

  const [{ count: openReports }, security] = await Promise.all([
    supabase.from("reports").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"]),
    getSecurityStatus(supabase),
  ]);
  const warnings = [
    security?.cooldown_until && "un délai de sécurité est en cours",
    security && security.factors < 2 && "un seul appareil de double authentification est lié",
    security && security.codes_left === 0 && "aucun code de secours n’a été créé",
  ].filter(Boolean);

  return (
    <div className="min-h-screen">
      {header}
      <div className="mx-auto max-w-6xl space-y-5 px-4 pt-5 pb-16">
        <FounderNav openReports={openReports ?? 0} />
        {warnings.length > 0 && (
          <Link
            href="/fondateur/securite"
            className="rise flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
          >
            <Icon name="shield" className="h-4 w-4 shrink-0" /> Sécurité : {warnings.join(", ")}. <span className="font-medium underline">Vérifier</span>
          </Link>
        )}
        <main>{children}</main>
      </div>
    </div>
  );
}
