/** Liens de navigation, partagés entre la barre de navigation et la page « Plus ». */
export const MAIN_LINKS = [
  { href: "/accueil", label: "Accueil", icon: "🏠" },
  { href: "/messages", label: "Messages", icon: "💬" },
  { href: "/appels", label: "Appels", icon: "📞" },
  { href: "/finances", label: "Finances", icon: "💰" },
] as const;

export const MORE_LINKS = [
  { href: "/taches", label: "Tâches", icon: "✅" },
  { href: "/courses", label: "Courses", icon: "🛒" },
  { href: "/agenda", label: "Agenda", icon: "📅" },
  { href: "/famille", label: "Famille", icon: "👨‍👩‍👧‍👦" },
  { href: "/profil", label: "Profil et paramètres", icon: "👤" },
] as const;

/** Visible uniquement par le fondateur de la plateforme (vérifié aussi par la base). */
export const FOUNDER_LINK = { href: "/fondateur", label: "Espace fondateur", icon: "👑" } as const;

/** Visible uniquement par les administrateurs de la famille. */
export const ADMIN_LINK = { href: "/administration", label: "Administration", icon: "⚙️" } as const;
