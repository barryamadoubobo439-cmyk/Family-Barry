import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, IconBadge, type IconName, type Tone } from "@/components/icons";
import { CountUp } from "@/components/ui/count-up";

/** Carte statistique 2.0 : icône, valeur animée, libellé, tendance ou mini-graphique. */
export function StatCard({
  label,
  value,
  display,
  icon,
  tone = "violet",
  hint,
  href,
  alert,
  trend,
  chart,
  index = 0,
}: {
  label: string;
  /** Valeur numérique animée. */
  value?: number;
  /** Texte affiché à la place d'un nombre (montants…). */
  display?: ReactNode;
  icon: IconName;
  tone?: Tone;
  hint?: ReactNode;
  href?: string;
  alert?: boolean;
  trend?: { value: number; label?: string };
  chart?: ReactNode;
  index?: number;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <IconBadge name={icon} tone={alert ? "rose" : tone} className="h-10 w-10" />
        {trend && trend.value !== 0 && (
          <span
            className={`badge ${trend.value > 0 ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}
            title={trend.label}
          >
            <Icon name={trend.value > 0 ? "up" : "down"} className="h-3 w-3" strokeWidth={2.6} />
            {Math.abs(trend.value)}
          </span>
        )}
        {href && !trend && <Icon name="arrow" className="h-4 w-4 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500" />}
      </div>
      <p className={`mt-3 font-display text-[1.65rem] leading-none font-bold tracking-tight tabular-nums ${alert ? "text-red-600" : "text-stone-900"}`}>
        {display ?? <CountUp value={value ?? 0} />}
      </p>
      <p className="mt-1.5 text-[13px] font-semibold text-stone-600">{label}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
      {chart && <div className="mt-3">{chart}</div>}
    </>
  );
  const cls = "card group rise block p-4";
  const style = { "--i": index } as React.CSSProperties;
  return href ? (
    <Link href={href} className={`${cls} card-hover`} style={style}>
      {body}
    </Link>
  ) : (
    <div className={cls} style={style}>
      {body}
    </div>
  );
}
