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
      <summary className="group flex cursor-pointer list-none items-center gap-3 font-display font-bold [&::-webkit-details-marker]:hidden">
        <span className="bg-aurora flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-[0_8px_18px_-8px_rgba(106,62,240,0.8)] transition duration-300 group-open:rotate-45">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </span>
        <span className="flex-1">{summary}</span>
      </summary>
      {children}
    </details>
  );
}
