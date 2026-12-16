import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { MfaEnroll } from "@/components/security/mfa";
import { FounderNav } from "@/components/founder/founder-nav";
import { getFounderContext } from "@/lib/founder";
import { getSecurityStatus } from "@/lib/security";

export const metadata: Metadata = { title: { default: "Espace fondateur", template: "%s · Fondateur" } };

export default async function FounderLayout({ children }: { children: ReactNode }) {
  const { supabase, access, profile } = await getFounderContext();

  const header = (
    <header className="sticky top-0 z-10 border-b border-stone-800 bg-stone-900 text-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/fondateur" className="flex min-w-0 items-center gap-2">
          <Logo className="h-7 w-7" />
          <span className="truncate font-bold">Family Barry</span>
          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-stone-900">FONDATEUR</span>
        </Link>
        <Link href="/accueil" className="shrink-0 text-sm text-stone-300 hover:text-white">
          ← Application
        </Link>
      </div>
    </header>
  );

  // Pouvoirs du fondateur : la base exige une session vérifiée par double authentification.
  if (!access?.strong_session) {
    return (
      <div className="min-h-screen bg-stone-50">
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
    <div className="min-h-screen bg-stone-50">
      {header}
      <div className="mx-auto max-w-5xl space-y-5 px-4 pt-4 pb-16">
        <FounderNav openReports={openReports ?? 0} />
        {warnings.length > 0 && (
          <Link
            href="/fondateur/securite"
            className="block rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            ⚠️ Sécurité : {warnings.join(", ")}. <span className="font-medium underline">Vérifier</span>
          </Link>
        )}
        <main>{children}</main>
      </div>
    </div>
  );
}
