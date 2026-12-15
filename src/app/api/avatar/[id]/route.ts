import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Photo de profil d'un membre de la famille.
 *
 * Les photos sont dans un espace de stockage privé. Cette adresse stable (/api/avatar/<id>?v=<version>)
 * permet au téléphone de garder la photo en cache : elle n'est retéléchargée que lorsqu'elle change.
 * Les règles d'accès Supabase limitent la lecture aux membres de la même famille.
 */
export async function GET(_: Request, ctx: RouteContext<"/api/avatar/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return new NextResponse(null, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("avatar_path")
    .eq("id", id)
    .maybeSingle<{ avatar_path: string | null }>();
  if (!profile?.avatar_path) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  const { data: file } = await supabase.storage.from("avatars").download(profile.avatar_path);
  if (!file) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  return new NextResponse(file, {
    headers: {
      "Content-Type": file.type || "image/jpeg",
      // L'adresse change avec la photo (?v=) : on peut la garder longtemps, uniquement sur l'appareil.
      "Cache-Control": "private, max-age=604800, immutable",
    },
  });
}
