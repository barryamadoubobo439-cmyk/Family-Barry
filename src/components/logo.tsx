import { useId } from "react";

/**
 * Logo Family Barry 2.0 : une famille (deux parents, un enfant) sous un toit,
 * sur un carré arrondi au dégradé « aurore » (violet → corail).
 */
export function Logo({ className = "h-8 w-8" }: { className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={`g${id}`} x1="6" y1="4" x2="60" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7d57fb" />
          <stop offset=".52" stopColor="#a24bf0" />
          <stop offset="1" stopColor="#ff7a45" />
        </linearGradient>
        <radialGradient id={`h${id}`} cx="16" cy="8" r="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity=".32" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`c${id}`}>
          <rect x="8" y="8" width="48" height="41.5" />
        </clipPath>
      </defs>
      <rect width="64" height="64" rx="19" fill={`url(#g${id})`} />
      <rect width="64" height="64" rx="19" fill={`url(#h${id})`} />
      <path d="M12.5 25 32 9.5 51.5 25" stroke="#fff" strokeOpacity=".72" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <g clipPath={`url(#c${id})`} fill="#fff">
        <circle cx="21" cy="27" r="5.6" />
        <path d="M11.5 52V43a9.5 9.5 0 0 1 19 0v9z" />
        <circle cx="43" cy="27" r="5.6" />
        <path d="M33.5 52V43a9.5 9.5 0 0 1 19 0v9z" />
        <g stroke="#a54cec" strokeWidth="2.6">
          <circle cx="32" cy="35.2" r="4.6" />
          <path d="M24.6 53v-5.4a7.4 7.4 0 0 1 14.8 0V53z" />
        </g>
      </g>
      <rect x="11" y="49.5" width="42" height="3" rx="1.5" fill="#fff" fillOpacity=".55" />
    </svg>
  );
}

/** Logo + nom « Family Barry » (Barry en dégradé). */
export function Wordmark({ className = "", size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const s = { sm: ["h-7 w-7", "text-base"], md: ["h-9 w-9", "text-lg"], lg: ["h-12 w-12", "text-2xl"] }[size];
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <Logo className={`${s[0]} shrink-0 drop-shadow-[0_6px_14px_rgba(106,62,240,0.35)]`} />
      <span className={`font-display font-bold tracking-tight ${s[1]}`}>
        Family <span className="text-gradient">Barry</span>
      </span>
    </span>
  );
}
