import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Family Barry", template: "%s · Family Barry" },
  description: "L'espace partagé de la famille : tâches, courses, agenda et messages.",
};

export const viewport: Viewport = {
  themeColor: "#d96510",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
