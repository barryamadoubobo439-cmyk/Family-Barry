"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/fondateur", label: "Tableau de bord", icon: "chart" },
  { href: "/fondateur/utilisateurs", label: "Utilisateurs", icon: "users" },
  { href: "/fondateur/familles", label: "Familles", icon: "home" },
  { href: "/fondateur/signalements", label: "Signalements", icon: "flag" },
  { href: "/fondateur/journal", label: "Journal", icon: "journal" },
  { href: "/fondateur/parametres", label: "Paramètres", icon: "sliders" },
  { href: "/fondateur/securite", label: "Sécurité", icon: "shield" },
];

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
                className={active ? "chip-active" : "chip"}
              >
                <Icon name={t.icon} className="h-4 w-4" />
                {t.label}
                {t.href === "/fondateur/signalements" && openReports > 0 && (
                  <span className="badge bg-red-600 text-white">{openReports}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
