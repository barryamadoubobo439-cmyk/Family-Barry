import type { Metadata } from "next";
import Link from "next/link";
import { ADMIN_LINK, FOUNDER_LINK, MORE_LINKS } from "@/lib/nav-links";
import { getFamilyContext } from "@/lib/data";
import { InstallAppButton } from "@/components/install-app";
import { Icon, IconBadge, type Tone } from "@/components/icons";
import { PageHeader } from "@/components/ui/page-header";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = { title: "Plus" };

const TONE: Record<string, Tone> = {
  "/taches": "mint",
  "/courses": "sun",
  "/agenda": "sky",
  "/famille": "violet",
  "/profil": "ink",
  "/administration": "amber",
  "/fondateur": "amber",
};

export default async function MorePage() {
  const { profile, access } = await getFamilyContext();
  const MORE = [
    ...MORE_LINKS,
    ...(profile.role === "admin" ? [ADMIN_LINK] : []),
    ...(access?.is_founder ? [FOUNDER_LINK] : []),
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Plus" subtitle="Tous les espaces de la famille." icon="grid" />
      <InstallAppButton variant="tile" />
      <ul className="grid grid-cols-2 gap-3">
        {MORE.map((link, i) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="card card-hover rise group flex h-full flex-col gap-4 p-4"
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className="flex items-start justify-between">
                <IconBadge name={link.icon} tone={TONE[link.href] ?? "violet"} className="h-12 w-12" />
                <Icon name="arrow" className="h-4 w-4 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500" />
              </span>
              <span className="font-display font-bold">{link.short ?? link.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <section className="card rise space-y-3" style={{ "--i": MORE.length } as React.CSSProperties}>
        <div>
          <h2 className="section-title">Apparence</h2>
          <p className="text-sm text-stone-500">Automatique : suit le réglage clair/sombre de votre téléphone.</p>
        </div>
        <ThemeToggle withLabels />
      </section>
    </div>
  );
}
