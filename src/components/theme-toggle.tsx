"use client";

import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";

type Theme = "light" | "system" | "dark";
const OPTIONS: { value: Theme; label: string; icon: IconName }[] = [
  { value: "light", label: "Clair", icon: "sun" },
  { value: "system", label: "Auto", icon: "monitor" },
  { value: "dark", label: "Sombre", icon: "moon" },
];

function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.dataset.theme = theme;
}

/** Choix du thème : clair, sombre ou automatique (suit le téléphone). Mémorisé sur l'appareil. */
export function ThemeToggle({ withLabels = false, className = "" }: { withLabels?: boolean; className?: string }) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    // Lecture du choix enregistré (le script d'en-tête l'a déjà appliqué avant l'affichage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme((localStorage.getItem("fb-theme") as Theme | null) ?? "system");
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if ((localStorage.getItem("fb-theme") ?? "system") === "system") apply("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  function choose(t: Theme) {
    localStorage.setItem("fb-theme", t);
    setTheme(t);
    apply(t);
  }

  return (
    <div role="radiogroup" aria-label="Thème de l’affichage" className={`segmented grid-cols-3 ${className}`}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          aria-current={theme === o.value ? "page" : undefined}
          onClick={() => choose(o.value)}
          className="flex items-center justify-center gap-1.5 py-1.5"
          title={o.label}
        >
          <Icon name={o.icon} className="h-4 w-4" />
          <span className={withLabels ? "" : "sr-only"}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
