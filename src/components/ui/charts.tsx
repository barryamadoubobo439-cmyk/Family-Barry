/**
 * Graphiques Family Barry 2.0 en SVG pur (aucune bibliothèque) : rendus côté serveur,
 * animés en CSS (tracé progressif, barres qui montent), lisibles en clair comme en sombre.
 */

type Point = { label: string; value: number };

const fmt = (n: number) => n.toLocaleString("fr-FR");

/** Courbe lissée avec aire en dégradé. */
export function AreaChart({
  data,
  height = 140,
  id,
  color = "#7d57fb",
  ariaLabel,
  showLabels = true,
}: {
  data: Point[];
  height?: number;
  id: string;
  color?: string;
  ariaLabel: string;
  showLabels?: boolean;
}) {
  const w = 600;
  const h = height;
  const pad = 8;
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = data.length > 1 ? (w - pad * 2) / (data.length - 1) : 0;
  const pts = data.map((d, i) => [pad + i * step, h - pad - (d.value / max) * (h - pad * 2 - 14)] as const);
  // Courbe de Catmull-Rom → Bézier pour un tracé doux.
  let line = pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    line += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  const area = pts.length ? `${line} L${pts[pts.length - 1][0]},${h} L${pts[0][0]},${h} Z` : "";
  const last = pts[pts.length - 1];
  return (
    <figure className="w-full">
      <div className="relative w-full" style={{ height }}>
        <svg
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          role="img"
          aria-label={ariaLabel}
        >
          <defs>
            <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.35" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`line-${id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#7d57fb" />
              <stop offset="0.6" stopColor="#a24bf0" />
              <stop offset="1" stopColor="#ff7a45" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((k) => (
            <line key={k} x1="0" x2={w} y1={h * k} y2={h * k} stroke="currentColor" className="text-stone-200" strokeDasharray="3 6" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area} fill={`url(#area-${id})`} className="animate-fade-in" />
          <path
            d={line}
            fill="none"
            stroke={`url(#line-${id})`}
            strokeWidth="3"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className="draw"
            pathLength={1000}
          />
        </svg>
        {last && (
          <span
            aria-hidden
            className="animate-pop-in absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#ff7a45] shadow-[0_0_0_4px_rgb(255_122_69/0.25)]"
            style={{ left: `${(last[0] / w) * 100}%`, top: `${(last[1] / h) * 100}%` }}
          />
        )}
      </div>
      {showLabels && data.length > 1 && (
        <figcaption className="mt-1.5 flex justify-between text-[11px] font-medium text-stone-400">
          <span>{data[0].label}</span>
          <span>{data[Math.floor(data.length / 2)].label}</span>
          <span>{data[data.length - 1].label}</span>
        </figcaption>
      )}
    </figure>
  );
}

/** Barres verticales (une ou deux séries). */
export function BarChart({
  data,
  height = 150,
  ariaLabel,
  money,
}: {
  data: { label: string; a: number; b?: number }[];
  height?: number;
  ariaLabel: string;
  money?: (n: number) => string;
}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b ?? 0]));
  const two = data.some((d) => d.b !== undefined);
  return (
    <div role="img" aria-label={ariaLabel} className="w-full">
      <div className="flex items-end gap-2" style={{ height }}>
        {data.map((d, i) => (
          <div key={d.label} className="group relative flex h-full flex-1 items-end justify-center gap-1">
            <span
              className="grow-y w-full max-w-7 rounded-t-lg rounded-b-sm bg-gradient-to-t from-brand-600 to-brand-400"
              style={{ height: `${Math.max(3, (d.a / max) * 100)}%`, "--i": i } as React.CSSProperties}
            />
            {two && (
              <span
                className="grow-y w-full max-w-7 rounded-t-lg rounded-b-sm bg-gradient-to-t from-[#f25c3a] to-[#ffb23f]"
                style={{ height: `${Math.max(3, ((d.b ?? 0) / max) * 100)}%`, "--i": i + 0.5 } as React.CSSProperties}
              />
            )}
            <span className="pointer-events-none absolute -top-9 left-1/2 z-10 hidden -translate-x-1/2 rounded-lg bg-stone-900 px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-stone-50 shadow-lg group-hover:block">
              {money ? money(d.a) : fmt(d.a)}
              {two && ` · ${money ? money(d.b ?? 0) : fmt(d.b ?? 0)}`}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        {data.map((d) => (
          <span key={d.label} className="flex-1 truncate text-center text-[11px] font-medium text-stone-400">
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Anneau de progression (0 → 1). */
export function Ring({ value, size = 64, stroke = 8, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id={`ring-${size}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7d57fb" />
            <stop offset="1" stopColor="#ff7a45" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-stone-200" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#ring-${size})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          className="transition-[stroke-dashoffset] duration-1000"
          style={{ "--len": c } as React.CSSProperties}
        />
      </svg>
      <span className="absolute font-display text-sm font-bold tabular-nums">{label ?? `${Math.round(v * 100)} %`}</span>
    </span>
  );
}

/** Anneau à plusieurs segments (répartition). */
export function Donut({
  parts,
  size = 120,
  stroke = 16,
  center,
}: {
  parts: { label: string; value: number; color: string }[];
  size?: number;
  stroke?: number;
  center?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const segs = parts.map((p, i) => ({
    ...p,
    len: (p.value / total) * c,
    start: parts.slice(0, i).reduce((s, q) => s + (q.value / total) * c, 0),
  }));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label={parts.map((p) => `${p.label} : ${fmt(p.value)}`).join(", ")}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-stone-100" />
        {segs.map((p) => (
            <circle
              key={p.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(0, p.len - 2)} ${c}`}
              strokeDashoffset={-p.start}
              className="animate-fade-in"
            />
        ))}
      </svg>
      {center && <span className="absolute flex flex-col items-center text-center">{center}</span>}
    </span>
  );
}

/** Mini-courbe pour les cartes statistiques. */
export function Sparkline({ values, id }: { values: number[]; id: string }) {
  return <AreaChart data={values.map((v, i) => ({ label: String(i), value: v }))} height={44} id={id} ariaLabel="Tendance" showLabels={false} />;
}
