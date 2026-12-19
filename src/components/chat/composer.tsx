"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BARS, MAX_FILE_BYTES, MAX_FILES, fmtSize, preparePhoto, toPeaks, type PreparedPhoto } from "./media";
import { CameraIcon, CloseIcon, FileIcon, GalleryIcon, MicIcon, PlusIcon, SendIcon, TrashIcon } from "./icons";
import { fmtDuration } from "./voice-message";

const MAX_SECONDS = 300;
const MAX_PHOTOS = 10;
// AAC/MP4 se lit partout (iPhone compris), puis Opus/WebM.
const MIME_TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  return MIME_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
}

export type VoiceDraft = { blob: Blob; mime: string; durationMs: number; peaks: number[] | null };

type Props = {
  draftKey: string;
  onSendText: (text: string) => void;
  onSendVoice: (voice: VoiceDraft) => void;
  onSendPhotos: (photos: PreparedPhoto[], caption: string) => void;
  onSendFiles: (files: File[], caption: string) => void;
  onTyping: () => void;
  onError: (message: string) => void;
  onFocus?: () => void;
};

// Les navigateurs récents ajustent eux-mêmes la hauteur du champ (aucun calcul à chaque lettre).
const AUTO_HEIGHT = typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content");

export function Composer({ draftKey, onSendText, onSendVoice, onSendPhotos, onSendFiles, onTyping, onError, onFocus }: Props) {
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const rec = useRecorder(onSendVoice, onError);

  // Brouillon conservé si l'on quitte la page.
  useEffect(() => {
    const saved = localStorage.getItem(draftKey);
    // Brouillon lu après l'affichage (il n'existe que sur le téléphone).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setText(saved);
  }, [draftKey]);
  // Enregistré une fois la frappe terminée (pas à chaque lettre).
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        if (text) localStorage.setItem(draftKey, text);
        else localStorage.removeItem(draftKey);
      } catch {}
    }, 400);
    return () => clearTimeout(id);
  }, [draftKey, text]);

  // Hauteur automatique (1 à 6 lignes) pour les navigateurs plus anciens.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el || AUTO_HEIGHT) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
  }, [text]);

  const send = () => {
    const value = text.trim();
    if (!value) return;
    onSendText(value);
    setText("");
    area.current?.focus();
  };

  const pick = async (files: FileList | null) => {
    setMenu(false);
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name));
    if (!list.length) return;
    if (list.length > MAX_PHOTOS) onError(`Au plus ${MAX_PHOTOS} photos à la fois : les ${MAX_PHOTOS} premières sont gardées.`);
    setPreparing(true);
    const ready: PreparedPhoto[] = [];
    for (const file of list.slice(0, MAX_PHOTOS)) {
      try {
        ready.push(await preparePhoto(file));
      } catch {
        onError(`« ${file.name} » ne peut pas être ouverte (format non pris en charge).`);
      }
    }
    setPreparing(false);
    if (ready.length) setPhotos((p) => [...p, ...ready].slice(0, MAX_PHOTOS));
  };

  const pickFiles = (files: FileList | null) => {
    setMenu(false);
    const all = Array.from(files ?? []);
    if (!all.length) return;
    const tooBig = all.filter((f) => f.size > MAX_FILE_BYTES);
    const empty = all.filter((f) => f.size === 0);
    if (tooBig.length) onError(`« ${tooBig[0]!.name} » est trop volumineux (${fmtSize(tooBig[0]!.size)}) : 20 Mo au plus par fichier.`);
    else if (empty.length) onError(`« ${empty[0]!.name} » est vide.`);
    let ok = all.filter((f) => f.size > 0 && f.size <= MAX_FILE_BYTES);
    if (ok.length > MAX_FILES) {
      onError(`Au plus ${MAX_FILES} fichiers à la fois : les ${MAX_FILES} premiers sont envoyés.`);
      ok = ok.slice(0, MAX_FILES);
    }
    if (ok.length) onSendFiles(ok, "");
  };

  const hasText = text.trim().length > 0;

  if (rec.state !== "idle") {
    return (
      <div className="animate-pop-in flex items-center gap-2" role="group" aria-label="Enregistrement d’un message vocal">
        <button
          type="button"
          onClick={rec.cancel}
          aria-label="Annuler l’enregistrement"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-red-50 hover:text-red-600 active:scale-90"
        >
          <TrashIcon className="h-6 w-6" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-stone-100 py-2 pr-4 pl-3">
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-600" aria-hidden />
          <span className="w-10 shrink-0 text-sm font-semibold tabular-nums text-red-600">{fmtDuration(rec.ms)}</span>
          <div className="flex h-7 min-w-0 flex-1 items-center justify-end gap-[2px] overflow-hidden" aria-hidden>
            {rec.live.map((v, i) => (
              <span key={i} className="w-[3px] shrink-0 rounded-full bg-brand-500 transition-[height] duration-100" style={{ height: `${Math.max(10, v)}%` }} />
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={rec.finish}
          disabled={rec.state !== "recording"}
          aria-label="Envoyer le message vocal"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-aurora text-white shadow-md transition hover:brightness-110 active:scale-90 disabled:opacity-60"
        >
          <SendIcon className="ml-0.5 h-5 w-5" />
        </button>
      </div>
    );
  }

  return (
    <>
      {photos.length > 0 && (
        <PhotoPreview
          photos={photos}
          onRemove={(i) =>
            setPhotos((p) => {
              URL.revokeObjectURL(p[i]!.url);
              return p.filter((_, j) => j !== i);
            })
          }
          onAddMore={() => gallery.current?.click()}
          onCancel={() => {
            photos.forEach((p) => URL.revokeObjectURL(p.url));
            setPhotos([]);
          }}
          onSend={(caption) => {
            onSendPhotos(photos, caption);
            setPhotos([]);
          }}
        />
      )}

      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files); e.target.value = ""; }} />
      <input ref={gallery} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void pick(e.target.files); e.target.value = ""; }} />
      <input ref={filePicker} type="file" multiple className="hidden" onChange={(e) => { pickFiles(e.target.files); e.target.value = ""; }} />

      <div className="relative flex items-end gap-2">
        {menu && (
          <>
            <button type="button" aria-label="Fermer le menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
            <div className="animate-pop-in absolute bottom-14 left-0 z-20 grid w-[19.5rem] max-w-[calc(100vw-1.5rem)] grid-cols-3 gap-1 rounded-3xl border border-stone-200 bg-white p-3 shadow-xl" role="menu">
              <button type="button" role="menuitem" onClick={() => camera.current?.click()} className="flex flex-col items-center gap-2 rounded-2xl p-3 text-sm font-medium text-stone-700 transition hover:bg-stone-50 active:scale-95">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-500 text-white shadow-sm">
                  <CameraIcon className="h-7 w-7" />
                </span>
                Caméra
              </button>
              <button type="button" role="menuitem" onClick={() => gallery.current?.click()} className="flex flex-col items-center gap-2 rounded-2xl p-3 text-sm font-medium text-stone-700 transition hover:bg-stone-50 active:scale-95">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-500 text-white shadow-sm">
                  <GalleryIcon className="h-7 w-7" />
                </span>
                Galerie
              </button>
              <button type="button" role="menuitem" onClick={() => filePicker.current?.click()} className="flex flex-col items-center gap-2 rounded-2xl p-3 text-sm font-medium text-stone-700 transition hover:bg-stone-50 active:scale-95">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white shadow-sm">
                  <FileIcon className="h-7 w-7" />
                </span>
                Fichier
              </button>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={() => setMenu((m) => !m)}
          aria-label="Joindre une photo ou un fichier"
          aria-expanded={menu}
          disabled={preparing}
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 active:scale-90 disabled:opacity-50 ${menu ? "bg-stone-100" : ""}`}
        >
          {preparing ? (
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-stone-300 border-t-brand-600" aria-label="Préparation des photos" />
          ) : (
            <PlusIcon className={`h-7 w-7 transition-transform duration-200 ${menu ? "rotate-45" : ""}`} />
          )}
        </button>

        <div className="flex min-h-12 min-w-0 flex-1 items-end rounded-[1.5rem] border border-stone-200 bg-[var(--surface-2)] transition-colors focus-within:border-brand-300 focus-within:bg-[var(--surface)] focus-within:ring-2 focus-within:ring-brand-100">
          <label htmlFor="chat-body" className="sr-only">
            Votre message
          </label>
          <textarea
            ref={area}
            id="chat-body"
            value={text}
            rows={1}
            maxLength={2000}
            enterKeyHint="send"
            placeholder="Message"
            onFocus={() => {
              setMenu(false);
              onFocus?.();
            }}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value) onTyping();
            }}
            onKeyDown={(e) => {
              // Ordinateur : Entrée envoie, Maj+Entrée va à la ligne. Téléphone : Entrée va à la ligne.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                e.preventDefault();
                send();
              }
            }}
            className="max-h-[148px] min-h-12 flex-1 resize-none bg-transparent py-3 pl-4 text-base leading-6 text-stone-900 caret-brand-600 outline-none [field-sizing:content] placeholder:text-stone-400 focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={() => camera.current?.click()}
            aria-label="Prendre une photo"
            className={`mr-1 mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-stone-500 transition-all duration-200 hover:bg-stone-200/60 hover:text-stone-700 active:scale-90 ${
              hasText ? "pointer-events-none w-0 scale-50 opacity-0" : ""
            }`}
            tabIndex={hasText ? -1 : 0}
          >
            <CameraIcon className="h-6 w-6" />
          </button>
        </div>

        <button
          type="button"
          // Garde le clavier ouvert après l'envoi.
          onPointerDown={(e) => hasText && e.preventDefault()}
          onClick={hasText ? send : rec.start}
          aria-label={hasText ? "Envoyer" : "Enregistrer un message vocal"}
          className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-aurora text-white shadow-md shadow-brand-900/20 transition hover:brightness-110 active:scale-90"
        >
          <span className={`absolute transition-all duration-200 ${hasText ? "scale-100 rotate-0 opacity-100" : "scale-50 -rotate-45 opacity-0"}`}>
            <SendIcon className="ml-0.5 h-5 w-5" />
          </span>
          <span className={`absolute transition-all duration-200 ${hasText ? "scale-50 opacity-0" : "scale-100 opacity-100"}`}>
            <MicIcon className="h-6 w-6" />
          </span>
        </button>
      </div>
    </>
  );
}

/* --------------------------------------------------------------- aperçu des photos */

function PhotoPreview({
  photos,
  onRemove,
  onAddMore,
  onCancel,
  onSend,
}: {
  photos: PreparedPhoto[];
  onRemove: (i: number) => void;
  onAddMore: () => void;
  onCancel: () => void;
  onSend: (caption: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [caption, setCaption] = useState("");
  const current = photos[Math.min(index, photos.length - 1)]!;
  // Affiché au-dessus de toute l'application (barre de navigation comprise).
  return createPortal(
    <div className="fb-night animate-fade-in fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white" role="dialog" aria-modal="true" aria-label="Envoyer des photos">
      <div className="flex items-center justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={onCancel} aria-label="Annuler l’envoi des photos" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 active:scale-90">
          <CloseIcon className="h-6 w-6" />
        </button>
        <span className="text-sm font-medium text-white/80">
          {photos.length} photo{photos.length > 1 ? "s" : ""}
        </span>
        <button
          type="button"
          onClick={() => onRemove(Math.min(index, photos.length - 1))}
          aria-label="Retirer cette photo"
          className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 active:scale-90"
        >
          <TrashIcon className="h-5 w-5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={current.url} src={current.url} alt="Photo à envoyer" className="animate-fade-in max-h-full max-w-full rounded-xl object-contain" />
      </div>
      <div className="flex gap-2 overflow-x-auto px-3 pb-2">
        {photos.map((p, i) => (
          <button
            key={p.url}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Photo ${i + 1}`}
            className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition ${i === index ? "border-brand-500" : "border-transparent opacity-70"}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button type="button" onClick={onAddMore} aria-label="Ajouter des photos" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-white/30 text-white/80">
            <PlusIcon className="h-6 w-6" />
          </button>
        )}
      </div>
      <form
        className="flex items-end gap-2 px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onSubmit={(e) => {
          e.preventDefault();
          onSend(caption);
        }}
      >
        <label htmlFor="photo-caption" className="sr-only">
          Légende
        </label>
        <input
          id="photo-caption"
          value={caption}
          maxLength={2000}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Ajouter une légende…"
          className="h-12 min-w-0 flex-1 rounded-full bg-white/10 px-4 text-base text-white outline-none placeholder:text-white/50 focus:bg-white/15"
        />
        <button type="submit" aria-label="Envoyer les photos" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-aurora text-white shadow-lg transition hover:brightness-110 active:scale-90">
          <SendIcon className="ml-0.5 h-5 w-5" />
        </button>
      </form>
    </div>,
    document.body,
  );
}

/* --------------------------------------------------------------- enregistrement vocal */

function useRecorder(onDone: (v: VoiceDraft) => void, onError: (m: string) => void) {
  const [state, setState] = useState<"idle" | "starting" | "recording">("idle");
  const [ms, setMs] = useState(0);
  const [live, setLive] = useState<number[]>(() => Array(BARS).fill(0));
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const levels = useRef<number[]>([]);
  const startedAt = useRef(0);
  const cancelled = useRef(false);
  const cleanup = useRef<() => void>(() => {});

  useEffect(
    () => () => {
      cancelled.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      cleanup.current();
    },
    [],
  );

  const start = async () => {
    const mime = pickMimeType();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) {
      onError("L’enregistrement vocal n’est pas disponible sur ce navigateur.");
      return;
    }
    cancelled.current = false;
    setState("starting");
    // Créé pendant le toucher (exigence de l'iPhone) pour dessiner les ondes en direct.
    type Ctor = typeof AudioContext;
    const C: Ctor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
    let ctx: AudioContext | null = null;
    try {
      ctx = C ? new C() : null;
    } catch {}
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      void ctx?.close();
      setState("idle");
      onError("Autorisez l’accès au micro pour enregistrer un message vocal.");
      return;
    }
    if (cancelled.current) {
      // Annulé pendant la demande d'accès au micro.
      stream.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      return;
    }
    let mr: MediaRecorder;
    try {
      mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      setState("idle");
      onError("L’enregistrement vocal n’est pas disponible sur ce navigateur.");
      return;
    }

    let timer: ReturnType<typeof setInterval> | null = null;
    let analyser: AnalyserNode | null = null;
    try {
      if (ctx) {
        void ctx.resume();
        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analyser);
      }
    } catch {
      analyser = null;
    }
    const buf = new Uint8Array(1024);
    chunks.current = [];
    levels.current = [];

    cleanup.current = () => {
      if (timer) clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
    };

    mr.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.current.push(e.data);
    };
    mr.onstop = () => {
      cleanup.current();
      setState("idle");
      setLive(Array(BARS).fill(0));
      if (cancelled.current) return;
      const durationMs = Date.now() - startedAt.current;
      if (durationMs < 700) {
        onError("Message trop court : enregistrez au moins une seconde.");
        return;
      }
      const type = (mr.mimeType || mime || "audio/webm").split(";")[0]!;
      onDone({
        blob: new Blob(chunks.current, { type }),
        mime: type,
        durationMs,
        peaks: levels.current.length > 4 ? toPeaks(levels.current) : null,
      });
    };

    recorder.current = mr;
    mr.start(1000);
    startedAt.current = Date.now();
    setMs(0);
    setState("recording");
    timer = setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      setMs(elapsed);
      if (analyser) {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(sum / buf.length);
        levels.current.push(rms);
        const level = Math.min(100, Math.round(rms * 400));
        setLive((l) => [...l.slice(1), level]);
      }
      if (elapsed >= MAX_SECONDS * 1000) mr.stop();
    }, 80);
  };

  return {
    state,
    ms,
    live,
    start: () => void start(),
    finish: () => {
      cancelled.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    cancel: () => {
      cancelled.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      else setState("idle");
    },
  };
}
