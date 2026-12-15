#!/usr/bin/env node
/**
 * Sonnerie officielle des appels entrants de Family Barry.
 *
 * Source unique : ressources/sonnerie/sonnerie-appel.wav (ou .mp3, .m4a, .ogg, .flac)
 * Produit (avec ffmpeg) :
 *   - public/sounds/sonnerie-appel.mp3                         → application web (Android et iPhone)
 *   - mobile/android/app/src/main/res/raw/fb_ringtone.ogg      → application Android native
 *   - src/lib/ringtone.ts et res/values/ringtone.xml           → numéro de version de la sonnerie
 *
 * Utilisation : npm run sonnerie
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "ressources/sonnerie");
const source = ["wav", "mp3", "m4a", "ogg", "flac"].map((ext) => join(dir, `sonnerie-appel.${ext}`)).find(existsSync);
if (!source) {
  console.error("Fichier introuvable : déposez la sonnerie dans ressources/sonnerie/sonnerie-appel.wav");
  process.exit(1);
}

// 30 s au maximum (une sonnerie longue se répète moins souvent), volume harmonisé, fondu final
// très court pour que la répétition en boucle ne « claque » pas.
const MAX_S = 30;
const duration = Math.min(
  MAX_S,
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source]).toString().trim()),
);
if (!(duration > 0.5)) {
  console.error("Sonnerie illisible ou trop courte (moins d'une demi-seconde).");
  process.exit(1);
}
const filters = `atrim=0:${duration},loudnorm=I=-14:TP=-1:LRA=11,afade=t=out:st=${Math.max(0, duration - 0.15)}:d=0.15`;
const run = (args) => execFileSync("ffmpeg", ["-v", "error", "-y", "-i", source, "-af", filters, "-ac", "1", ...args]);

const web = join(root, "public/sounds/sonnerie-appel.mp3");
const android = join(root, "mobile/android/app/src/main/res/raw/fb_ringtone.ogg");
mkdirSync(dirname(web), { recursive: true });
mkdirSync(dirname(android), { recursive: true });
run(["-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", web]);
run(["-ar", "44100", "-c:a", "libvorbis", "-q:a", "4", android]);

// Version : change avec le son. Android ne permet pas de modifier le son d'un canal de
// notification existant : l'application crée un nouveau canal à chaque nouvelle sonnerie.
const version = createHash("sha256").update(readFileSync(android)).digest("hex").slice(0, 8);
writeFileSync(
  join(root, "src/lib/ringtone.ts"),
  `// Fichier généré par « npm run sonnerie » : ne pas modifier à la main.\n` +
    `export const RINGTONE_URL = "/sounds/sonnerie-appel.mp3?v=${version}";\n` +
    `export const RINGTONE_SECONDS = ${Math.round(duration * 10) / 10};\n`,
);
writeFileSync(
  join(root, "mobile/android/app/src/main/res/values/ringtone.xml"),
  `<?xml version="1.0" encoding="utf-8"?>\n<!-- Généré par « npm run sonnerie » : ne pas modifier à la main. -->\n` +
    `<resources>\n    <string name="ringtone_version" translatable="false">${version}</string>\n</resources>\n`,
);
const kb = (f) => `${Math.round(readFileSync(f).length / 1024)} Ko`;
console.log(`Sonnerie prête (${duration.toFixed(1)} s, version ${version})`);
console.log(`  web     : public/sounds/sonnerie-appel.mp3 (${kb(web)})`);
console.log(`  Android : mobile/android/app/src/main/res/raw/fb_ringtone.ogg (${kb(android)})`);
