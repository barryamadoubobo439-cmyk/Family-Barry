"use client";

import { useEffect, useRef, useState } from "react";

/** Nombre qui s'anime de 0 à sa valeur (désactivé si l'utilisateur limite les animations). */
export function CountUp({ value, format = "number", duration = 900 }: { value: number; format?: "number" | "plain"; duration?: number }) {
  const [shown, setShown] = useState(value);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !value) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(value * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{format === "number" ? shown.toLocaleString("fr-FR") : shown}</>;
}
