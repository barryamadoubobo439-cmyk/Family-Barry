#!/usr/bin/env node
// Copie de tous les fichiers Supabase Storage de Family Barry (messages vocaux, photos, avatars).
//
// Usage (depuis la racine du dépôt, après « npm ci ») :
//   NEXT_PUBLIC_SUPABASE_URL=https://aarydttyaqyctwxrrsoj.supabase.co \
//   SUPABASE_SECRET_KEY="<clé secrète Supabase>" \
//   node scripts/sauvegarde/sauvegarde-fichiers.mjs [dossier_de_sortie]
//
// - SUPABASE_SECRET_KEY : tableau de bord Supabase > Project Settings > API Keys > Secret keys.
//   Clé très sensible (contourne RLS) : la saisir dans le terminal, ne jamais l'écrire dans un fichier du dépôt.
// - Lecture seule : aucun fichier n'est modifié ni supprimé dans Supabase.
// - Le dossier produit contient des DONNÉES PRIVÉES : le chiffrer (age, gpg ou zip chiffré) et ne jamais le
//   pousser sur GitHub.
import { createClient } from "@supabase/supabase-js";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();
if (!url || !key) {
  console.error("Définissez NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY (voir l'en-tête du script).");
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const out = process.argv[2] ?? join(homedir(), "sauvegardes-family-barry", `fichiers-${stamp}`);
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function listAll(bucket, prefix = "") {
  const files = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw new Error(`${bucket}/${prefix} : ${error.message}`);
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) files.push(...(await listAll(bucket, path))); // dossier
      else files.push(path);
    }
    if (data.length < 1000) break;
  }
  return files;
}

const { data: buckets, error } = await supabase.storage.listBuckets();
if (error) throw error;

let total = 0;
const manifest = [];
for (const bucket of buckets) {
  const paths = await listAll(bucket.id);
  for (const path of paths) {
    const { data: blob, error: e } = await supabase.storage.from(bucket.id).download(path);
    if (e) throw new Error(`${bucket.id}/${path} : ${e.message}`);
    const target = join(out, bucket.id, path);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    const bytes = Buffer.from(await blob.arrayBuffer());
    await writeFile(target, bytes, { mode: 0o600 });
    manifest.push({ bucket: bucket.id, path, size: bytes.length });
    total += bytes.length;
  }
  console.log(`${bucket.id} : ${paths.length} fichier(s)`);
}
await writeFile(join(out, "manifest.json"), JSON.stringify({ at: new Date().toISOString(), buckets, files: manifest }, null, 2), { mode: 0o600 });
console.log(`Terminé : ${manifest.length} fichier(s), ${total} octets → ${out}`);
console.log("Chiffrez ce dossier avant de le déplacer (ex. : tar czf - DOSSIER | gpg --symmetric --cipher-algo AES256 > fichiers.tar.gz.gpg).");
