import type { SVGProps } from "react";

/**
 * Jeu d'icônes Family Barry 2.0 : traits arrondis de 1,8 px sur une grille de 24 px,
 * dessinés pour l'application (cohérents en clair comme en sombre : couleur = currentColor).
 */
const PATHS = {
  home: "M3.5 10.6 12 3.8l8.5 6.8M5.5 9.2V19a1.5 1.5 0 0 0 1.5 1.5h3.2v-5.2a1.8 1.8 0 0 1 3.6 0v5.2H17a1.5 1.5 0 0 0 1.5-1.5V9.2",
  chat: "M20.5 11.6c0 4.2-3.8 7.6-8.5 7.6-1.2 0-2.3-.2-3.3-.6L4 20l1.3-3.6C4.2 15.1 3.5 13.4 3.5 11.6 3.5 7.4 7.3 4 12 4s8.5 3.4 8.5 7.6ZM8.5 11.6h.01M12 11.6h.01M15.5 11.6h.01",
  phone:
    "M8.6 3.8 6.4 3.6a2 2 0 0 0-2 1.5c-.9 3.8.6 7.9 3.6 10.9s7.1 4.5 10.9 3.6a2 2 0 0 0 1.5-2l-.2-2.2a1.5 1.5 0 0 0-1.1-1.3l-2.6-.7a1.5 1.5 0 0 0-1.5.4l-1.2 1.2a10.4 10.4 0 0 1-4.6-4.6L10.4 9.2a1.5 1.5 0 0 0 .4-1.5l-.7-2.6a1.5 1.5 0 0 0-1.5-1.3Z",
  wallet:
    "M4 7.5A2.5 2.5 0 0 1 6.5 5H17a1.5 1.5 0 0 1 1.5 1.5V8M4 7.5V17a2.5 2.5 0 0 0 2.5 2.5h12A1.5 1.5 0 0 0 20 18v-8.5A1.5 1.5 0 0 0 18.5 8h-12A2.5 2.5 0 0 1 4 7.5ZM16 13.8h.01",
  tasks: "M9.5 6.5h10M9.5 12h10M9.5 17.5h10M4 6.3l1.2 1.2L7.4 5.2M4 11.8 5.2 13l2.2-2.3M4 17.3l1.2 1.2 2.2-2.3",
  cart: "M3.5 4.5h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h7.6a1.5 1.5 0 0 0 1.5-1.1l1.6-6.3H6.4M9.5 20h.01M17 20h.01",
  calendar: "M4.5 7.5A2 2 0 0 1 6.5 5.5h11a2 2 0 0 1 2 2v10.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V7.5ZM4.5 10h15M8.5 3.5v3.5M15.5 3.5v3.5M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 16.8h.01M12 16.8h.01",
  users:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.8 20c.4-3.3 3-5.5 6.2-5.5s5.8 2.2 6.2 5.5M15.5 4.3a3.5 3.5 0 0 1 0 6.4M17.4 14.8c2.1.6 3.6 2.6 3.8 5.2",
  user: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.5-3.9 3.6-6.5 7.5-6.5s7 2.6 7.5 6.5",
  crown: "M4 8.5 7.8 12 12 5.5l4.2 6.5L20 8.5 18.5 17h-13L4 8.5ZM6 20h12",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.3 13.4l1.4 1.1-1.8 3.1-1.7-.6a7 7 0 0 1-1.8 1l-.3 1.8h-3.6l-.3-1.8a7 7 0 0 1-1.8-1l-1.7.6-1.8-3.1 1.4-1.1a7 7 0 0 1 0-2.8L3.9 9.5l1.8-3.1 1.7.6a7 7 0 0 1 1.8-1l.3-1.8h3.6l.3 1.8a7 7 0 0 1 1.8 1l1.7-.6 1.8 3.1-1.4 1.1a7 7 0 0 1 0 2.8Z",
  shield: "M12 3.5 5 6.3v5.3c0 4.4 3 7.8 7 8.9 4-1.1 7-4.5 7-8.9V6.3l-7-2.8ZM9 12.2l2.1 2.1L15.2 10",
  grid: "M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z",
  bell: "M6.5 16.5V11a5.5 5.5 0 1 1 11 0v5.5l1.5 1.5H5l1.5-1.5ZM10 20.5a2.2 2.2 0 0 0 4 0",
  plus: "M12 5v14M5 12h14",
  arrow: "M5 12h14M13 6l6 6-6 6",
  chevron: "M9 5l7 7-7 7",
  sparkles: "M12 3.5l1.6 4.3L18 9.5l-4.4 1.7L12 15.5l-1.6-4.3L6 9.5l4.4-1.7L12 3.5ZM18.5 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z",
  chart: "M4 20h16M7 16.5v-5M11.5 16.5v-9M16 16.5V13M20 6.5l-4 2.5-4.5-3L7 9",
  flag: "M5.5 21V4.5M5.5 4.5h11l-2 4 2 4h-11",
  journal: "M6 3.5h10.5a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6V3.5ZM9.5 8h5.5M9.5 11.5h5.5M9.5 15h3M6 3.5H5M6 20.5H5",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  video: "M4 7.5A1.5 1.5 0 0 1 5.5 6h9A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 16.5v-9ZM16 10.5l4-2.5v8l-4-2.5",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4",
  moon: "M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z",
  monitor: "M3.5 5.5A1.5 1.5 0 0 1 5 4h14a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V5.5ZM9 20h6M12 16.5V20",
  up: "M7 14l5-5 5 5",
  down: "M7 10l5 5 5-5",
  clock: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.5V12l3 2",
  pin: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11ZM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  logout: "M14.5 4.5H18A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-3.5M10 16l4-4-4-4M14 12H4.5",
  download: "M12 4v11M7 10.5l5 5 5-5M5 19.5h14",
  mic: "M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3ZM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5",
  image: "M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11ZM4.5 16l4-4 3.5 3.5 2.5-2.5 5 5M15.5 9.5h.01",
  heart: "M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z",
  trend: "M4 16.5l5-5 3.5 3.5L20 7.5M15 7.5h5v5",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  trash: "M4.5 7h15M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2M6.5 7l.8 11.6a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9L17.5 7M10 11v5.5M14 11v5.5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  lock: "M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-6.5A1.5 1.5 0 0 1 6.5 11ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2",
  key: "M14.5 13.5a5 5 0 1 0-4.6-3L3.5 16.9V20.5h3.6v-2h2v-2h2l1.5-1.5a5 5 0 0 0 1.9-1.5ZM16.5 7.5h.01",
  edit: "M4.5 19.5h4l10-10a2.1 2.1 0 0 0-4-4l-10 10v4ZM13.5 6.5l4 4",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  info: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 11v5.5M12 7.8h.01",
  alert: "M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17.3h.01",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-5 w-5", ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Pastille colorée contenant une icône (cartes de statistiques, en-têtes de section). */
export const TONES = {
  violet: "bg-brand-100 text-brand-700",
  sun: "bg-[#ffe9dc] text-[#d9481f] dark:bg-[#3a1d14] dark:text-[#ffb08a]",
  mint: "bg-emerald-100 text-emerald-700",
  sky: "bg-sky-100 text-sky-800",
  rose: "bg-rose-100 text-rose-700",
  amber: "bg-amber-100 text-amber-800",
  ink: "bg-stone-100 text-stone-700",
} as const;
export type Tone = keyof typeof TONES;

export function IconBadge({ name, tone = "violet", className = "h-10 w-10" }: { name: IconName; tone?: Tone; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-2xl ${TONES[tone]} ${className}`}>
      <Icon name={name} className="h-[55%] w-[55%]" />
    </span>
  );
}
