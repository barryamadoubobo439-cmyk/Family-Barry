import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { UpdateWatcher } from "@/components/app-update";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], variable: "--font-bricolage", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Family Barry", template: "%s · Family Barry" },
  description: "L'espace partagé de la famille : messages, appels, finances, tâches, courses et agenda.",
  applicationName: "Family Barry",
  // iPhone : ouverture en plein écran depuis l'écran d'accueil, avec la bonne icône et le bon nom.
  appleWebApp: { capable: true, title: "Family Barry", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b14" },
  ],
};

/** Thème choisi (clair, sombre ou automatique) appliqué avant l'affichage : aucun flash. */
const THEME_SCRIPT =
  "(function(){try{var t=localStorage.getItem('fb-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.dataset.theme=t}catch(e){}})();";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`h-full ${jakarta.variable} ${bricolage.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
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
