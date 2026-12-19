"use client";

/* Outils de la messagerie : ondes sonores, compression des photos, liens signés. */

export const BARS = 40;

/** Ramène une liste de niveaux (0..1) à `count` barres de 0 à 100, la plus forte valant 100. */
export function toPeaks(levels: number[], count = BARS): number[] {
  if (!levels.length) return [];
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const from = Math.floor((i * levels.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / count));
    let max = 0;
    for (let j = from; j < to && j < levels.length; j++) max = Math.max(max, levels[j]!);
    out.push(max);
  }
  const top = Math.max(...out) || 1;
  return out.map((v) => Math.round(Math.min(1, v / top) * 100));
}

/** Ondes sonores réelles calculées à partir du fichier audio. */
export async function peaksFromAudio(data: ArrayBuffer, count = BARS): Promise<number[]> {
  type Ctor = typeof AudioContext;
  const C: Ctor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
  if (!C) return [];
  const ctx = new C();
  try {
    const buffer = await new Promise<AudioBuffer>((resolve, reject) => {
      const p = ctx.decodeAudioData(data, resolve, reject);
      if (p && typeof p.then === "function") p.then(resolve, reject);
    });
    const ch = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / (count * 8)));
    const levels: number[] = [];
    for (let i = 0; i < ch.length; i += step) {
      let sum = 0;
      const end = Math.min(ch.length, i + step);
      for (let j = i; j < end; j++) sum += ch[j]! * ch[j]!;
      levels.push(Math.sqrt(sum / (end - i)));
    }
    return toPeaks(levels, count);
  } finally {
    void ctx.close().catch(() => {});
  }
}

/** Barres neutres (fichier illisible pour le calcul) : la lecture et la progression restent réelles. */
export function flatPeaks(seed: string, count = BARS): number[] {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: count }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    return 30 + ((h >>> 16) % 35) + (i % 3 === 0 ? 10 : 0);
  });
}

/* ------------------------------------------------------------------ photos */

const MAX_SIDE = 1600;

export type PreparedPhoto = { blob: Blob; width: number; height: number; url: string };

export async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ("createImageBitmap" in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** Réduit la photo (1600 px max, JPEG) pour un envoi rapide, même avec une connexion lente. */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const img = await decode(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img.source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    if (!blob) throw new Error("jpeg");
    return { blob, width, height, url: URL.createObjectURL(blob) };
  } finally {
    img.close();
  }
}

/* ------------------------------------------------------------------ liens signés */

/*
 * Les liens d'accès aux fichiers changent à chaque rechargement des données. On garde le premier
 * lien reçu pendant 45 minutes : un message vocal en cours d'écoute ou une photo affichée ne se
 * rechargent pas à chaque nouveau message.
 */
const urlCache = new Map<string, { url: string; at: number }>();
const KEEP_MS = 45 * 60 * 1000;

export function stableUrl(path: string, fresh: string | null): string | null {
  const hit = urlCache.get(path);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.url;
  if (!fresh) return hit?.url ?? null;
  urlCache.set(path, { url: fresh, at: Date.now() });
  return fresh;
}

/** Le fichier local (aperçu juste envoyé) peut remplacer le lien distant. */
export function rememberLocalUrl(path: string, url: string) {
  urlCache.set(path, { url, at: Date.now() });
}

/* ------------------------------------------------------------------ fichiers */

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILES = 5;

/** Taille lisible : 850 o, 12 Ko, 3,4 Mo. */
export function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}

/** Extension affichée sur l'icône du fichier (PDF, DOCX…). */
export function fileBadge(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1) : "";
  return /^[a-z0-9]{1,5}$/i.test(ext) ? ext.toUpperCase() : "FICHIER";
}

/** Lien de téléchargement d'un fichier privé : le navigateur l'enregistre sous son vrai nom. */
export function downloadUrl(signedUrl: string, name: string): string {
  if (!/^https?:/.test(signedUrl)) return signedUrl;
  return `${signedUrl}${signedUrl.includes("?") ? "&" : "?"}download=${encodeURIComponent(name)}`;
}
