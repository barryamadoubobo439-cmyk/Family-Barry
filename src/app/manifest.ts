import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Family Barry",
    short_name: "Family Barry",
    description: "L'espace partagé de la famille : tâches, courses, agenda et messages.",
    start_url: "/accueil",
    display: "standalone",
    background_color: "#fafaf9",
    theme_color: "#d96510",
    lang: "fr",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
