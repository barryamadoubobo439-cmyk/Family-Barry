import type { IconName } from "@/components/icons";

type NavLink = { href: string; label: string; icon: IconName; short?: string };

/** Liens de navigation, partagés entre la barre de navigation et la page « Plus ». */
export const MAIN_LINKS: readonly NavLink[] = [
  { href: "/accueil", label: "Accueil", icon: "home" },
  { href: "/messages", label: "Messages", icon: "chat" },
  { href: "/appels", label: "Appels", icon: "phone" },
  { href: "/finances", label: "Finances", icon: "wallet" },
];

export const MORE_LINKS: readonly NavLink[] = [
  { href: "/taches", label: "Tâches", icon: "tasks" },
  { href: "/courses", label: "Courses", icon: "cart" },
  { href: "/agenda", label: "Agenda", icon: "calendar" },
  { href: "/famille", label: "Famille", icon: "users" },
  { href: "/profil", label: "Profil et paramètres", icon: "user", short: "Profil" },
];

/** Visible uniquement par le fondateur de la plateforme (vérifié aussi par la base). */
export const FOUNDER_LINK: NavLink = { href: "/fondateur", label: "Espace fondateur", icon: "crown" };

/** Visible uniquement par les administrateurs de la famille. */
export const ADMIN_LINK: NavLink = { href: "/administration", label: "Administration", icon: "settings" };
