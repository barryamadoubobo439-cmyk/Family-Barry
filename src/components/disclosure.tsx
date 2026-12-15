"use client";

import { useState, type ReactNode } from "react";

/**
 * Bloc repliable dont l'état d'ouverture initial est choisi par le serveur, puis laissé à l'utilisateur :
 * il ne se referme pas tout seul quand la page se met à jour (le message « enregistré » reste visible).
 */
export function Disclosure({
  initiallyOpen,
  className,
  summary,
  children,
}: {
  initiallyOpen: boolean;
  className?: string;
  summary: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details className={className} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer list-none font-semibold">{summary}</summary>
      {children}
    </details>
  );
}
