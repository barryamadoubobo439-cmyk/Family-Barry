import type { Metadata, Viewport } from "next";
import "./globals.css";
import { UpdateWatcher } from "@/components/app-update";

export const metadata: Metadata = {
  title: { default: "Family Barry", template: "%s · Family Barry" },
  description: "L'espace partagé de la famille : tâches, courses, agenda et messages.",
  applicationName: "Family Barry",
  // iPhone : ouverture en plein écran depuis l'écran d'accueil, avec la bonne icône et le bon nom.
  appleWebApp: { capable: true, title: "Family Barry", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#d96510",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full">
      <head>
        {/* Garde l'invitation d'installation d'Android, même si elle arrive avant le chargement de la page. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__fbInstallPrompt=e;window.dispatchEvent(new Event('fb-install-ready'))});",
          }}
        />
      </head>
      <body className="min-h-full">
        {children}
        <UpdateWatcher />
      </body>
    </html>
  );
}
