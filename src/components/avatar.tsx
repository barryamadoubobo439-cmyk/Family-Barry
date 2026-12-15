"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

const COLORS = [
  "bg-amber-200 text-amber-900",
  "bg-emerald-200 text-emerald-900",
  "bg-sky-200 text-sky-900",
  "bg-rose-200 text-rose-900",
  "bg-violet-200 text-violet-900",
  "bg-lime-200 text-lime-900",
];

/** Adresse stable de la photo d'un membre : elle change quand la photo change (?v=). */
export function avatarUrl(id: string, path: string | null | undefined): string | null {
  if (!path) return null;
  const version = path.split("/").pop()?.split(".")[0] ?? "1";
  return `/api/avatar/${id}?v=${encodeURIComponent(version)}`;
}

/** Photos des membres de la famille, partagées par toute l'application. */
const AvatarContext = createContext<Record<string, string>>({});

export function AvatarProvider({
  members,
  children,
}: {
  members: { id: string; avatar_path: string | null }[];
  children: ReactNode;
}) {
  const map: Record<string, string> = {};
  for (const m of members) {
    const url = avatarUrl(m.id, m.avatar_path);
    if (url) map[m.id] = url;
  }
  return <AvatarContext.Provider value={map}>{children}</AvatarContext.Provider>;
}

export function useAvatarUrl(id: string | null | undefined): string | null {
  const map = useContext(AvatarContext);
  return id ? (map[id] ?? null) : null;
}

const SIZES = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-7 w-7 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-16 w-16 text-xl",
  xl: "h-24 w-24 text-3xl",
  "2xl": "h-32 w-32 text-4xl",
} as const;

/**
 * Photo du membre, ou ses initiales sur une couleur qui lui est propre s'il n'a pas de photo
 * (ou si elle ne peut pas être chargée, par exemple hors connexion).
 */
export function Avatar({
  id,
  name,
  size = "md",
  src,
  className = "",
}: {
  id: string;
  name: string;
  size?: keyof typeof SIZES;
  /** Photo à afficher à la place de celle de la famille (aperçu). */
  src?: string | null;
  className?: string;
}) {
  const fromFamily = useAvatarUrl(id);
  const url = src === undefined ? fromFamily : src;
  const [failed, setFailed] = useState<string | null>(null);

  const hash = [...id].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "?";
  const dims = SIZES[size];

  if (url && failed !== url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- photo privée servie par /api/avatar, déjà réduite
      <img
        src={url}
        alt=""
        aria-hidden
        draggable={false}
        decoding="async"
        onError={() => setFailed(url)}
        className={`inline-block shrink-0 rounded-full bg-stone-200 object-cover ${dims} ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${dims} ${COLORS[hash % COLORS.length]} ${className}`}
    >
      {initials}
    </span>
  );
}
