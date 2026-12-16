"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/avatar";
import { CameraIcon, GalleryIcon, RotateIcon, TrashIcon } from "@/components/chat/icons";
import { decode } from "@/components/chat/media";
import { getBrowserClient } from "@/lib/supabase/client";
import { removeAvatar, setAvatar } from "@/app/(app)/profil/actions";

type Source = Awaited<ReturnType<typeof decode>>;
type Crop = { zoom: number; x: number; y: number; rot: number };

const OUT = 512; // taille de la photo enregistrée (carrée)
const MAX_ZOOM = 4;

/** Dimensions de l'image une fois tournée. */
function turned(src: Source, rot: number) {
  return rot % 2 ? { w: src.height, h: src.width } : { w: src.width, h: src.height };
}

/** Échelle « couvrir » : l'image remplit tout le carré. */
function scaleFor(src: Source, rot: number, size: number, zoom: number) {
  const { w, h } = turned(src, rot);
  return (size / Math.min(w, h)) * zoom;
}

/** Empêche de laisser un bord vide dans le cercle. */
function clamp(src: Source, crop: Crop, size: number): Crop {
  const k = scaleFor(src, crop.rot, size, crop.zoom);
  const { w, h } = turned(src, crop.rot);
  const mx = Math.max(0, (w * k - size) / 2);
  const my = Math.max(0, (h * k - size) / 2);
  return { ...crop, x: Math.max(-mx, Math.min(mx, crop.x)), y: Math.max(-my, Math.min(my, crop.y)) };
}

/** Dessine le cadrage dans un carré de `out` pixels (aperçu et photo finale utilisent le même calcul). */
function draw(ctx: CanvasRenderingContext2D, src: Source, crop: Crop, view: number, out: number) {
  const f = out / view;
  const k = scaleFor(src, crop.rot, view, crop.zoom) * f;
  ctx.save();
  ctx.fillStyle = "#e7e5e4";
  ctx.fillRect(0, 0, out, out);
  ctx.translate(out / 2 + crop.x * f, out / 2 + crop.y * f);
  ctx.rotate((crop.rot * Math.PI) / 2);
  ctx.scale(k, k);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src.source, -src.width / 2, -src.height / 2);
  ctx.restore();
}

/**
 * Photo de profil : choisir dans la galerie (ou prendre un selfie), recadrer dans un cercle
 * (glisser, pincer ou curseur de zoom, rotation), puis enregistrer.
 */
export function AvatarEditor({
  userId,
  familyId,
  name,
  hasPhoto,
}: {
  userId: string;
  familyId: string;
  name: string;
  hasPhoto: boolean;
}) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState<Source | null>(null);
  const [busy, setBusy] = useState<"" | "open" | "save" | "remove">("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => () => src?.close(), [src]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      setMessage({ ok: false, text: "Choisissez une image (photo JPEG, PNG…)." });
      return;
    }
    setMessage(null);
    setBusy("open");
    try {
      setSrc(await decode(file));
    } catch {
      setMessage({ ok: false, text: "Cette photo ne peut pas être ouverte. Essayez-en une autre." });
    } finally {
      setBusy("");
    }
  }

  async function save(blob: Blob) {
    setBusy("save");
    setMessage(null);
    const path = `${familyId}/${userId}/${crypto.randomUUID()}.jpg`;
    const url = URL.createObjectURL(blob);
    try {
      const { error } = await getBrowserClient()
        .storage.from("avatars")
        .upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      const r = await setAvatar(path);
      if (r.error) {
        await getBrowserClient().storage.from("avatars").remove([path]);
        throw new Error(r.error);
      }
      setPreview(url);
      setSrc(null);
      setMessage({ ok: true, text: "Photo enregistrée. Elle apparaît maintenant pour toute la famille." });
    } catch {
      URL.revokeObjectURL(url);
      setMessage({ ok: false, text: "Envoi impossible. Vérifiez votre connexion puis réessayez." });
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!window.confirm("Retirer votre photo de profil ? Vos initiales s’afficheront à la place.")) return;
    setBusy("remove");
    const r = await removeAvatar();
    setBusy("");
    setPreview(null);
    setMessage(r.error ? { ok: false, text: r.error } : { ok: true, text: "Photo retirée." });
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={() => galleryRef.current?.click()}
        className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600"
        aria-label="Changer ma photo de profil"
      >
        <Avatar id={userId} name={name} size="xl" src={preview ?? undefined} className="ring-4 ring-white shadow-md" />
        <span className="absolute right-0 bottom-0 flex h-9 w-9 items-center justify-center rounded-full bg-aurora text-white shadow ring-4 ring-white transition group-active:scale-90">
          <CameraIcon className="h-4.5 w-4.5" />
        </span>
      </button>

      <div className="flex w-full flex-col gap-2 sm:w-auto">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-primary gap-2" onClick={() => galleryRef.current?.click()} disabled={!!busy}>
            <GalleryIcon className="h-4.5 w-4.5" />
            {busy === "open" ? "Ouverture…" : "Galerie"}
          </button>
          <button type="button" className="btn-secondary gap-2" onClick={() => cameraRef.current?.click()} disabled={!!busy}>
            <CameraIcon className="h-4.5 w-4.5" />
            Selfie
          </button>
        </div>
        {(hasPhoto || preview) && (
          <button
            type="button"
            onClick={remove}
            disabled={!!busy}
            className="inline-flex items-center justify-center gap-1.5 text-sm text-stone-500 hover:text-red-700"
          >
            <TrashIcon className="h-4 w-4" />
            {busy === "remove" ? "Retrait…" : "Retirer la photo"}
          </button>
        )}
        {message && (
          <p role="status" className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
            {message.text}
          </p>
        )}
      </div>

      <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={onFile} data-testid="avatar-gallery" />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={onFile}
        data-testid="avatar-camera"
      />

      {src && (
        <CropDialog
          src={src}
          saving={busy === "save"}
          onCancel={() => setSrc(null)}
          onSave={save}
          onError={() => setMessage({ ok: false, text: "Impossible de préparer la photo." })}
        />
      )}
    </div>
  );
}

function CropDialog({
  src,
  saving,
  onCancel,
  onSave,
  onError,
}: {
  src: Source;
  saving: boolean;
  onCancel: () => void;
  onSave: (blob: Blob) => void;
  onError: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(300);
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0, y: 0, rot: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  // Taille du cadre : s'adapte à l'écran du téléphone.
  useEffect(() => {
    const measure = () => setView(Math.round(Math.min(window.innerWidth - 48, window.innerHeight - 280, 360)));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Aperçu.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(view * dpr);
    canvas.height = Math.round(view * dpr);
    const ctx = canvas.getContext("2d");
    if (ctx) draw(ctx, src, crop, view, canvas.width);
  }, [src, crop, view]);

  // Bouton retour du téléphone / Échap : annule.
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });
  useEffect(() => {
    history.pushState({ fbCrop: true }, "");
    const onPop = () => cancelRef.current();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && history.back();
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    document.documentElement.classList.add("chat-lock");
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("chat-lock");
      if (history.state?.fbCrop) history.back();
    };
  }, []);

  const update = useCallback((next: (c: Crop) => Crop) => setCrop((c) => clamp(src, next(c), view)), [src, view]);

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: crop.zoom };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.current.dist);
      const zoom = Math.max(1, Math.min(MAX_ZOOM, pinch.current.zoom * ratio));
      update((c) => ({ ...c, zoom }));
    } else {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      update((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }
  function onWheel(e: React.WheelEvent) {
    update((c) => ({ ...c, zoom: Math.max(1, Math.min(MAX_ZOOM, c.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))) }));
  }

  async function confirm() {
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return onError();
    draw(ctx, src, crop, view, OUT);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.86));
    if (!blob) return onError();
    onSave(blob);
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recadrer la photo de profil"
      className="fb-night animate-fade-in fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex items-center justify-between px-4 py-3">
        <button type="button" onClick={() => history.back()} className="rounded-full px-3 py-2 text-sm font-medium text-white/90 hover:bg-white/10">
          Annuler
        </button>
        <p className="font-semibold">Ajuster la photo</p>
        <button
          type="button"
          onClick={() => update((c) => ({ ...c, rot: (c.rot + 1) % 4, x: 0, y: 0 }))}
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10"
          aria-label="Faire pivoter"
        >
          <RotateIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6">
        <div
          ref={boxRef}
          className="relative touch-none select-none overflow-hidden rounded-2xl"
          style={{ width: view, height: view }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          data-testid="crop-area"
        >
          <canvas ref={canvasRef} style={{ width: view, height: view }} className="block cursor-grab active:cursor-grabbing" />
          {/* Cercle : ce qui sera visible sur la photo de profil. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ boxShadow: "0 0 0 9999px rgba(12,10,9,.62)", outline: "2px solid rgba(255,255,255,.9)" }}
          />
        </div>
        <p className="text-center text-sm text-white/70">Glissez pour placer le visage, pincez ou utilisez le curseur pour zoomer.</p>
        <label className="flex w-full max-w-xs items-center gap-3 text-white/80">
          <span aria-hidden className="text-lg">−</span>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            onChange={(e) => update((c) => ({ ...c, zoom: Number(e.target.value) }))}
            className="flex-1 accent-white"
            aria-label="Zoom"
          />
          <span aria-hidden className="text-lg">＋</span>
        </label>
      </div>

      <div className="px-6 pt-2 pb-6">
        <button type="button" onClick={confirm} disabled={saving} className="btn-primary w-full py-3 text-base">
          {saving ? "Enregistrement…" : "Enregistrer la photo"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
