"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/fondateur", label: "Tableau de bord", icon: "📊" },
  { href: "/fondateur/utilisateurs", label: "Utilisateurs", icon: "👥" },
  { href: "/fondateur/familles", label: "Familles", icon: "🏡" },
  { href: "/fondateur/signalements", label: "Signalements", icon: "🚩" },
  { href: "/fondateur/journal", label: "Journal", icon: "🧾" },
  { href: "/fondateur/parametres", label: "Paramètres", icon: "🎛️" },
  { href: "/fondateur/securite", label: "Sécurité", icon: "🛡️" },
] as const;

export function FounderNav({ openReports }: { openReports: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Espace fondateur" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex gap-2 pb-1">
        {TABS.map((t) => {
          const active = t.href === "/fondateur" ? pathname === t.href : pathname.startsWith(t.href);
          return (
            <li key={t.href} className="shrink-0">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition ${
                  active ? "bg-stone-900 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
                }`}
              >
                <span aria-hidden>{t.icon}</span>
                {t.label}
                {t.href === "/fondateur/signalements" && openReports > 0 && (
                  <span className="rounded-full bg-red-600 px-1.5 text-xs text-white">{openReports}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
