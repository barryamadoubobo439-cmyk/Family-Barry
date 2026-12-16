import type { ReactNode } from "react";
import { Wordmark } from "@/components/logo";

/** Écran plein (erreur, page introuvable) : grand numéro en dégradé, halo, message, actions. */
export function StatusScreen({ code, title, children, actions }: { code: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center gap-5 overflow-hidden px-6 text-center">
      <div aria-hidden className="bg-aurora pointer-events-none absolute top-1/4 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full opacity-20 blur-3xl" />
      <Wordmark size="sm" className="rise" />
      <p className="rise text-gradient font-display text-8xl leading-none font-extrabold tracking-tighter" style={{ "--i": 1 } as React.CSSProperties}>
        {code}
      </p>
      <h1 className="page-title rise" style={{ "--i": 2 } as React.CSSProperties}>
        {title}
      </h1>
      {children && (
        <div className="rise max-w-sm text-stone-500" style={{ "--i": 3 } as React.CSSProperties}>
          {children}
        </div>
      )}
      {actions && (
        <div className="rise flex flex-wrap justify-center gap-3" style={{ "--i": 4 } as React.CSSProperties}>
          {actions}
        </div>
      )}
    </main>
  );
}
