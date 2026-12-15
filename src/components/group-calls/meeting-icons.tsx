/* Icônes de la salle de réunion (traits simples, taille via className). */

type P = { className?: string };
const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const MicOn = (p: P) => (
  <svg {...base} className={p.className}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);
export const MicOff = (p: P) => (
  <svg {...base} className={p.className}>
    <path d="M15 9.3V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.9 2.3M5 11a7 7 0 0 0 11.4 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18" />
  </svg>
);
export const CamOn = (p: P) => (
  <svg {...base} className={p.className}>
    <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
    <path d="m15.5 10.5 6-3.5v10l-6-3.5" />
  </svg>
);
export const CamOff = (p: P) => (
  <svg {...base} className={p.className}>
    <path d="M10 6h3a2.5 2.5 0 0 1 2.5 2.5v3l6-3.5v10l-3.2-1.9M15.5 15.5A2.5 2.5 0 0 1 13 18H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6M3 3l18 18" />
  </svg>
);
export const FlipCam = (p: P) => (
  <svg {...base} className={p.className}>
    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
    <path d="M9 13.5a3 3 0 0 0 5.6 1M15 12.5a3 3 0 0 0-5.6-1M14.6 16v-1.5h-1.5M9.4 10v1.5h1.5" />
  </svg>
);
export const PeopleAdd = (p: P) => (
  <svg {...base} className={p.className}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" />
  </svg>
);
export const People = (p: P) => (
  <svg {...base} className={p.className}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
  </svg>
);
export const HangUp = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={p.className}>
    <path d="M12 9c-3.2 0-6.2.9-8.8 2.6-.7.5-1 1.3-.9 2.1l.3 1.9c.1.8.9 1.4 1.7 1.3l3-.4c.8-.1 1.4-.8 1.4-1.6v-1.6c1.4-.4 3.1-.4 4.6 0v1.6c0 .8.6 1.5 1.4 1.6l3 .4c.8.1 1.6-.5 1.7-1.3l.3-1.9c.1-.8-.2-1.6-.9-2.1C18.2 9.9 15.2 9 12 9z" />
  </svg>
);
export const Speaker = (p: P) => (
  <svg {...base} className={p.className}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </svg>
);
