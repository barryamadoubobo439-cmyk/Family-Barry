import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";

/** État vide illustré : icône dans un halo, titre et texte d'aide. */
export function EmptyState({ icon, title, children, compact = false }: { icon: IconName; title: string; children?: ReactNode; compact?: boolean }) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? "gap-2 py-4" : "gap-3 py-8"}`}>
      <span className="relative flex items-center justify-center">
        <span aria-hidden className="bg-aurora absolute h-14 w-14 rounded-full opacity-20 blur-xl" />
        <span className="bg-aurora-soft relative flex h-12 w-12 items-center justify-center rounded-2xl border hairline text-brand-600">
          <Icon name={icon} className="h-6 w-6" />
        </span>
      </span>
      <p className="font-display font-bold text-stone-800">{title}</p>
      {children && <div className="max-w-xs text-sm text-stone-500">{children}</div>}
    </div>
  );
}
