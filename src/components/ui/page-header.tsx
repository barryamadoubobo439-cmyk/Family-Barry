import type { ReactNode } from "react";
import { IconBadge, type IconName, type Tone } from "@/components/icons";

/** En-tête de page 2.0 : pastille d'icône, sur-titre, titre, sous-titre et actions. */
export function PageHeader({
  title,
  subtitle,
  icon,
  tone = "violet",
  eyebrow,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: IconName;
  tone?: Tone;
  eyebrow?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="rise flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3.5">
        {icon && <IconBadge name={icon} tone={tone} className="h-12 w-12 shadow-sm" />}
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="page-title">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-stone-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
