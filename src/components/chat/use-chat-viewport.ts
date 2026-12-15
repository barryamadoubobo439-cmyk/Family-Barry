"use client";

import { useEffect, useState, type CSSProperties } from "react";

/*
 * Sur téléphone, la conversation occupe tout l'espace entre l'en-tête et la barre de navigation.
 * Quand le clavier s'ouvre (Android ou iPhone), la zone visible rétrécit : la conversation suit
 * cette zone, la barre de navigation est masquée et la zone de rédaction reste juste au-dessus
 * du clavier.
 */
export function useChatViewport(): { style: CSSProperties | undefined; keyboard: boolean } {
  const [state, setState] = useState<{ style: CSSProperties | undefined; keyboard: boolean }>({
    style: undefined,
    keyboard: false,
  });

  useEffect(() => {
    const vv = window.visualViewport;
    const mobile = window.matchMedia("(max-width: 767px)");
    const html = document.documentElement;
    let baseline = 0;
    let width = window.innerWidth;
    let frame = 0;

    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!mobile.matches) {
          html.removeAttribute("data-kb");
          html.classList.remove("chat-lock");
          setState({ style: undefined, keyboard: false });
          return;
        }
        html.classList.add("chat-lock");
        const height = vv?.height ?? window.innerHeight;
        const offsetTop = vv?.offsetTop ?? 0;
        if (window.innerWidth !== width) {
          width = window.innerWidth; // rotation : nouvelle référence
          baseline = 0;
        }
        baseline = Math.max(baseline, height);
        const keyboard = baseline - height > 120;
        if (keyboard) html.setAttribute("data-kb", "");
        else html.removeAttribute("data-kb");

        const header = document.querySelector<HTMLElement>("[data-app-header]");
        const nav = document.querySelector<HTMLElement>(".bottom-nav");
        const headerH = header ? header.getBoundingClientRect().height : 0;
        const navH = !keyboard && nav ? nav.getBoundingClientRect().height : 0;
        const top = Math.max(headerH, offsetTop);
        const h = Math.max(200, offsetTop + height - top - navH);
        setState({ style: { top, height: h, bottom: "auto" }, keyboard });
      });
    };

    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    mobile.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      mobile.removeEventListener("change", update);
      html.removeAttribute("data-kb");
      html.classList.remove("chat-lock");
    };
  }, []);

  return state;
}
