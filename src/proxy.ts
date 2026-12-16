import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/", "/connexion", "/auth/confirm", "/mot-de-passe-oublie"];

/**
 * Rafraîchit la session Supabase à chaque navigation et
 * redirige les visiteurs non connectés vers /connexion.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = SUPABASE_URL;
  const key = SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;

  // Une redirection garde les cookies de session éventuellement rafraîchis.
  const redirectTo = (path: string) => {
    const target = request.nextUrl.clone();
    target.pathname = path;
    target.search = "";
    const redirect = NextResponse.redirect(target);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  // Tâche planifiée : protégée par son propre secret (CRON_SECRET).
  if (pathname === "/api/group-calls/sweep") return response;
  // Version en ligne : consultée aussi avant connexion (détection des mises à jour).
  if (pathname === "/api/version") return response;
  // Refus depuis l'écran d'appel Android : protégé par le jeton de refus de l'appel.
  if (pathname === "/api/native/decline") return response;
  // Alertes de sécurité envoyées par la base : protégées par leur propre secret (SECURITY_ALERT_SECRET).
  if (pathname === "/api/security/alert") return response;
  if (!isLoggedIn && pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  }
  if (!isLoggedIn && !PUBLIC_PATHS.includes(pathname)) return redirectTo("/connexion");
  if (isLoggedIn && (pathname === "/" || pathname === "/connexion")) return redirectTo("/accueil");

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|sw.js|sounds/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
