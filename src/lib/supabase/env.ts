/**
 * Lit l'adresse et la clé publique Supabase en retirant ce qu'un copier-coller
 * ajoute souvent dans Vercel (espaces, retours à la ligne, guillemets, « NOM= »).
 * Les noms restent écrits en entier pour que Next.js les intègre au navigateur.
 */
function clean(value: string | undefined, name: string): string | undefined {
  if (!value) return undefined;
  let v = value.trim();
  if (v.startsWith(`${name}=`)) v = v.slice(name.length + 1).trim();
  v = v.replace(/^["'`]+|["'`]+$/g, "").trim();
  return v || undefined;
}

export const SUPABASE_URL = clean(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  "NEXT_PUBLIC_SUPABASE_URL",
)?.replace(/\/+$/, "");

export const SUPABASE_PUBLISHABLE_KEY = clean(
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
);
