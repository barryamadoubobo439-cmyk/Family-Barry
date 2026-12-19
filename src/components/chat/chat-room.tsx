"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/avatar";
import { getBrowserClient } from "@/lib/supabase/client";
import {
  postFileMessage,
  postPhotoMessage,
  postVoiceMessage,
  removeMessage,
  sendTextMessage,
} from "@/app/(app)/messages/actions";
import { Composer, type VoiceDraft } from "./composer";
import { AlertIcon, ArrowDownIcon, CheckIcon, ClockIcon, CloseIcon, DownloadIcon, TrashIcon } from "./icons";
import { downloadUrl, fileBadge, fmtSize, rememberLocalUrl, stableUrl, type PreparedPhoto } from "./media";
import { useChatViewport } from "./use-chat-viewport";
import { VoiceMessage } from "./voice-message";

export type ChatMessage = {
  id: string;
  authorId: string | null;
  body: string | null;
  createdAt: string;
  audio: { path: string; url: string | null; durationMs: number; peaks: number[] | null } | null;
  image: { path: string; url: string | null; width: number; height: number } | null;
  file?: { path: string; url: string | null; name: string; size: number; mime: string } | null;
};

type Member = { id: string; display_name: string };

type Pending = {
  tempId: string;
  createdAt: string;
  status: "sending" | "failed";
  serverId?: string;
  body: string | null;
  voice?: VoiceDraft & { url: string };
  photo?: PreparedPhoto;
  file?: File;
  run: () => Promise<{ id?: string; error?: string }>;
};

type Item = {
  key: string;
  id: string | null;
  authorId: string | null;
  body: string | null;
  createdAt: string;
  audio: ChatMessage["audio"];
  image: ChatMessage["image"];
  file: ChatMessage["file"];
  pending?: Pending;
};

const GROUP_MS = 5 * 60 * 1000;
const EXT: Record<string, string> = { "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/webm": "webm" };

/* ------------------------------------------------------------------ dates */

function dayKey(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
}
function timeOf(iso: string, tz: string) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
function dayLabel(iso: string, tz: string) {
  const key = dayKey(iso, tz);
  const now = Date.now();
  if (key === dayKey(new Date(now).toISOString(), tz)) return "Aujourd’hui";
  if (key === dayKey(new Date(now - 86400000).toISOString(), tz)) return "Hier";
  const sameYear = key.slice(0, 4) === dayKey(new Date(now).toISOString(), tz).slice(0, 4);
  const text = new Intl.DateTimeFormat("fr-FR", {
    timeZone: tz,
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(new Date(iso));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ------------------------------------------------------------------ texte */

const URL_RE = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*\s*){1,3}$/u;

function Linkified({ text, mine }: { text: string; mine: boolean }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 ${mine ? "text-white" : "text-brand-700"}`}
            onClick={(e) => e.stopPropagation()}
          >
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/* ------------------------------------------------------------------ composant */

export function ChatRoom({
  familyId,
  userId,
  tz,
  members,
  messages,
}: {
  familyId: string;
  userId: string;
  tz: string;
  members: Member[];
  messages: ChatMessage[];
}) {
  const router = useRouter();
  const { style } = useChatViewport();
  const names = useMemo(() => new Map(members.map((m) => [m.id, m.display_name])), [members]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [viewer, setViewer] = useState<Item | null>(null);
  const [typers, setTypers] = useState<Map<string, number>>(() => new Map());
  const [toast, setToast] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [atBottom, setAtBottom] = useState(true);

  const list = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  // Messages présents à l'ouverture (ou déjà affichés en attente) : pas d'animation d'arrivée.
  const [known, setKnown] = useState<Set<string>>(() => new Set(messages.map((m) => m.id)));
  const channel = useRef<ReturnType<ReturnType<typeof getBrowserClient>["channel"]> | null>(null);
  const lastTyping = useRef(0);
  const serverIdsRef = useRef<Set<string>>(new Set());

  const showError = useCallback((m: string) => setToast(m), []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(id);
  }, [toast]);

  /* ---------------------------------------------------- réception en direct */

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => router.refresh(), 120);
  }, [router]);

  useEffect(() => {
    const supabase = getBrowserClient();
    const ch = supabase.channel(`chat:${familyId}`, { config: { broadcast: { self: false } } });
    ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `family_id=eq.${familyId}` }, (change) => {
      // Son message est arrivé : « … écrit » disparaît aussitôt.
      const author = (change.new as { author_id?: string } | null)?.author_id;
      if (author === userId) return; // ses propres messages : déjà affichés par l'envoi
      if (author)
        setTypers((t) => {
          if (!t.has(author)) return t;
          const next = new Map(t);
          next.delete(author);
          return next;
        });
      refresh();
    })
      // Suppression : Supabase ne filtre pas ces évènements par famille (seul l'identifiant est transmis),
      // on recharge seulement si le message supprimé est affiché ici.
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (change) => {
        const id = (change.old as { id?: string } | null)?.id;
        if (id && serverIdsRef.current.has(id)) refresh();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `family_id=eq.${familyId}` }, () => refresh())
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const who = String((payload as { userId?: string })?.userId ?? "");
        if (!who || who === userId) return;
        setTypers((t) => new Map(t).set(who, Date.now() + 5000));
      })
      .subscribe();
    channel.current = ch;
    // Secours : rechargement régulier, et au retour sur l'application.
    const poll = setInterval(() => document.visibilityState === "visible" && router.refresh(), 30000);
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(ch);
      channel.current = null;
    };
  }, [familyId, userId, refresh, router]);

  // « … écrit » disparaît après 5 s sans frappe, ou dès que son message arrive.
  useEffect(() => {
    if (!typers.size) return;
    const id = setInterval(() => {
      setTypers((t) => {
        const now = Date.now();
        const next = new Map([...t].filter(([, until]) => until > now));
        return next.size === t.size ? t : next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [typers.size]);
  const onTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTyping.current < 2500) return;
    lastTyping.current = now;
    void channel.current?.send({ type: "broadcast", event: "typing", payload: { userId } });
  }, [userId]);

  /* ---------------------------------------------------- envoi */

  const launch = useCallback(
    (p: Pending) => {
      // (au passage, on oublie les messages en attente déjà enregistrés)
      setPending((list) => [
        ...list.filter((x) => x.tempId !== p.tempId && !(x.serverId && serverIdsRef.current.has(x.serverId))),
        { ...p, status: "sending" },
      ]);
      stick.current = true;
      void p.run().then(
        (r) => {
          if (r.id) {
            const id = r.id;
            setKnown((k) => new Set(k).add(id)); // déjà animé comme message en attente
            // La réponse de l'envoi contient déjà la conversation à jour : pas de rechargement en plus.
            setPending((list) => list.map((x) => (x.tempId === p.tempId ? { ...x, serverId: r.id } : x)));
          } else {
            setPending((list) => list.map((x) => (x.tempId === p.tempId ? { ...x, status: "failed" } : x)));
            showError(r.error ?? "Envoi impossible. Réessayez.");
          }
        },
        () => {
          setPending((list) => list.map((x) => (x.tempId === p.tempId ? { ...x, status: "failed" } : x)));
          showError("Envoi impossible. Vérifiez votre connexion.");
        },
      );
    },
    [showError],
  );

  const sendText = (text: string) =>
    launch({
      tempId: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      status: "sending",
      body: text,
      run: () => sendTextMessage(text),
    });

  const sendVoice = (voice: VoiceDraft) => {
    const url = URL.createObjectURL(voice.blob);
    let path: string | null = null;
    launch({
      tempId: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      status: "sending",
      body: null,
      voice: { ...voice, url },
      run: async () => {
        path ??= `${familyId}/${userId}/${crypto.randomUUID()}.${EXT[voice.mime] ?? "webm"}`;
        const { error } = await getBrowserClient()
          .storage.from("voice-messages")
          .upload(path, voice.blob, { contentType: voice.mime, upsert: true });
        if (error) return { error: "Envoi du message vocal impossible. Vérifiez votre connexion." };
        const r = await postVoiceMessage(path, Math.round(voice.durationMs), voice.peaks ?? undefined);
        if (r.id) rememberLocalUrl(path, url);
        else path = null;
        return r;
      },
    });
  };

  const sendPhotos = (photos: PreparedPhoto[], caption: string) => {
    // Envoyées l'une après l'autre : elles arrivent dans l'ordre choisi.
    let previous: Promise<unknown> = Promise.resolve();
    photos.forEach((photo, i) => {
      const before = previous;
      let done: () => void = () => {};
      previous = new Promise<void>((resolve) => (done = resolve));
      const text = i === 0 ? caption.trim() : "";
      let path: string | null = null;
      launch({
        tempId: crypto.randomUUID(),
        createdAt: new Date(Date.now() + i).toISOString(),
        status: "sending",
        body: text || null,
        photo,
        run: async () => {
          await before;
          try {
            return await upload();
          } finally {
            done();
          }
        },
      });
      async function upload() {
          path ??= `${familyId}/${userId}/${crypto.randomUUID()}.jpg`;
          const { error } = await getBrowserClient()
            .storage.from("message-photos")
            .upload(path, photo.blob, { contentType: "image/jpeg", upsert: true });
          if (error) return { error: "Envoi de la photo impossible. Vérifiez votre connexion." };
          const r = await postPhotoMessage(path, photo.width, photo.height, text);
          if (r.id) rememberLocalUrl(path, photo.url);
          else path = null;
          return r;
      }
    });
  };

  const sendFiles = (files: File[], caption: string) => {
    // Envoyés l'un après l'autre : ils arrivent dans l'ordre choisi.
    let previous: Promise<unknown> = Promise.resolve();
    files.forEach((file, i) => {
      const before = previous;
      let done: () => void = () => {};
      previous = new Promise<void>((resolve) => (done = resolve));
      const text = i === 0 ? caption.trim() : "";
      let path: string | null = null;
      launch({
        tempId: crypto.randomUUID(),
        createdAt: new Date(Date.now() + i).toISOString(),
        status: "sending",
        body: text || null,
        file,
        run: async () => {
          await before;
          try {
            path ??= `${familyId}/${userId}/${crypto.randomUUID()}`;
            // Toujours enregistré comme fichier brut : il sera téléchargé, jamais ouvert par le navigateur.
            const { error } = await getBrowserClient()
              .storage.from("message-files")
              .upload(path, new Blob([file], { type: "application/octet-stream" }), {
                contentType: "application/octet-stream",
                upsert: true,
              });
            if (error) return { error: "Envoi du fichier impossible. Vérifiez votre connexion." };
            const r = await postFileMessage(path, file.name, file.size, file.type, text);
            if (!r.id) path = null;
            return r;
          } finally {
            done();
          }
        },
      });
    });
  };

  const discard = (p: Pending) => {
    setPending((list) => list.filter((x) => x.tempId !== p.tempId));
    if (p.voice) URL.revokeObjectURL(p.voice.url);
    if (p.photo) URL.revokeObjectURL(p.photo.url);
  };

  const remove = async (id: string) => {
    setSelected(null);
    setConfirming(false);
    setViewer(null);
    setHidden((h) => new Set(h).add(id));
    const r = await removeMessage(id).catch(() => ({ error: "Suppression impossible. Réessayez." }));
    if (r.error) {
      setHidden((h) => {
        const next = new Set(h);
        next.delete(id);
        return next;
      });
      showError(r.error);
    }
  };

  /* ---------------------------------------------------- liste affichée */

  // Un message en attente est remplacé par sa version enregistrée dès qu'elle arrive.
  const serverIds = useMemo(() => new Set(messages.map((m) => m.id)), [messages]);
  useEffect(() => {
    serverIdsRef.current = serverIds;
  }, [serverIds]);

  const items: Item[] = useMemo(() => {
    const fromServer: Item[] = messages
      .filter((m) => !hidden.has(m.id))
      .map((m) => ({
        key: m.id,
        id: m.id,
        authorId: m.authorId,
        body: m.body,
        createdAt: m.createdAt,
        audio: m.audio && { ...m.audio, url: stableUrl(m.audio.path, m.audio.url) },
        image: m.image && { ...m.image, url: stableUrl(m.image.path, m.image.url) },
        file: m.file ?? null,
      }));
    const waiting: Item[] = pending
      .filter((p) => !p.serverId || !serverIds.has(p.serverId))
      .map((p) => ({
        key: p.tempId,
        id: null,
        authorId: userId,
        body: p.body,
        createdAt: p.createdAt,
        audio: p.voice ? { path: p.tempId, url: p.voice.url, durationMs: p.voice.durationMs, peaks: p.voice.peaks } : null,
        image: p.photo ? { path: p.tempId, url: p.photo.url, width: p.photo.width, height: p.photo.height } : null,
        file: p.file ? { path: p.tempId, url: null, name: p.file.name, size: p.file.size, mime: p.file.type } : null,
        pending: p,
      }));
    return [...fromServer, ...waiting];
  }, [messages, pending, hidden, serverIds, userId]);

  /* ---------------------------------------------------- défilement */

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = list.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setUnseen(0);
  }, []);

  useLayoutEffect(() => {
    scrollToBottom(false);
  }, [scrollToBottom]);

  // La conversation reste collée en bas (nouveau message, photo chargée, clavier ouvert).
  useEffect(() => {
    const el = list.current;
    const inner = content.current;
    if (!el || !inner) return;
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(inner);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const count = items.length;
  const prevCount = useRef(count);
  // Réagit à l'arrivée de messages (données du serveur) : défilement ou compteur « nouveaux ».
  useEffect(() => {
    if (count > prevCount.current) {
      const last = items[items.length - 1];
      if (stick.current || last?.authorId === userId) scrollToBottom(true);
      else {
        const added = count - prevCount.current;
        setUnseen((u) => u + added);
      }
    }
    prevCount.current = count;
  }, [count, items, userId, scrollToBottom]);

  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = bottom;
    setAtBottom(bottom);
    if (bottom) setUnseen(0);
  };

  /* ---------------------------------------------------- appui long */

  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const startPress = (id: string) => {
    longPressed.current = false;
    press.current = setTimeout(() => {
      longPressed.current = true;
      setSelected(id);
      setConfirming(false);
      navigator.vibrate?.(15);
    }, 450);
  };
  const endPress = () => press.current && clearTimeout(press.current);

  /* ---------------------------------------------------- rendu */

  const typingNames = [...typers.keys()].map((id) => names.get(id) ?? "Quelqu’un");

  return (
    <div
      style={style}
      className="chat-wall fixed inset-x-0 top-[57px] bottom-[calc(4rem+max(env(safe-area-inset-bottom),0.6rem))] z-[5] flex flex-col md:relative md:inset-auto md:z-auto md:h-[calc(100dvh-5rem)] md:overflow-hidden md:rounded-[2rem] md:border md:hairline md:shadow-[var(--shadow-card)]"
    >
      {/* En-tête de la conversation */}
      <div className="glass flex shrink-0 items-center gap-3 border-b hairline px-4 py-2.5">
        <div className="flex -space-x-2">
          {members.slice(0, 4).map((m) => (
            <span key={m.id} className="rounded-full ring-2 ring-white">
              <Avatar id={m.id} name={m.display_name} size="sm" />
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-base leading-tight font-bold">Messages de la famille</h1>
          <p className="truncate text-xs text-stone-500" aria-live="polite">
            {typingNames.length ? (
              <span className="font-medium text-brand-700">
                {typingNames.join(", ")} {typingNames.length > 1 ? "écrivent" : "écrit"}…
              </span>
            ) : (
              `${members.length} membre${members.length > 1 ? "s" : ""}`
            )}
          </p>
        </div>
      </div>

      {/* Conversation */}
      <div
        ref={list}
        onScroll={onScroll}
        onClick={(e) => {
          if (e.target === e.currentTarget || e.target === content.current) {
            setSelected(null);
            setConfirming(false);
          }
        }}
        className="chat-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div ref={content} className="flex min-h-full flex-col justify-end px-3 pt-3 pb-2 sm:px-5">
          {items.length === 0 && (
            <div className="animate-fade-in mx-auto my-auto flex max-w-xs flex-col items-center gap-3 py-10 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-3xl shadow-sm" aria-hidden>
                💬
              </span>
              <p className="font-semibold text-stone-700">Aucun message pour l’instant</p>
              <p className="text-sm text-stone-500">Dites bonjour à la famille :</p>
              <div className="flex flex-wrap justify-center gap-2">
                {["Bonjour 👋", "Bonsoir 🌙", "Comment allez-vous ?"].map((t) => (
                  <button key={t} type="button" onClick={() => sendText(t)} className="rounded-full border border-brand-200 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 shadow-sm transition hover:bg-brand-50 active:scale-95">
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}

          {items.map((m, i) => {
            const prev = items[i - 1];
            const next = items[i + 1];
            const day = dayKey(m.createdAt, tz);
            const newDay = !prev || dayKey(prev.createdAt, tz) !== day;
            const t = new Date(m.createdAt).getTime();
            const groupStart = newDay || prev!.authorId !== m.authorId || t - new Date(prev!.createdAt).getTime() > GROUP_MS;
            const groupEnd =
              !next ||
              next.authorId !== m.authorId ||
              new Date(next.createdAt).getTime() - t > GROUP_MS ||
              dayKey(next.createdAt, tz) !== day;
            const mine = m.authorId === userId;
            const animate = !m.id || !known.has(m.id);
            const isSelected = !!m.id && selected === m.id;
            return (
              <Fragment key={m.key}>
                {newDay && (
                  <div className="sticky top-1 z-[2] my-3 flex justify-center">
                    <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-stone-500 shadow-sm backdrop-blur">
                      {dayLabel(m.createdAt, tz)}
                    </span>
                  </div>
                )}
                <div
                  className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"} ${groupStart ? "mt-2.5" : "mt-0.5"} ${
                    animate ? (mine ? "animate-msg-in-right" : "animate-msg-in-left") : ""
                  }`}
                >
                  {!mine && (
                    <span className="w-7 shrink-0">
                      {groupEnd && <Avatar id={m.authorId ?? "x"} name={(m.authorId && names.get(m.authorId)) || "?"} size="sm" />}
                    </span>
                  )}
                  <div className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${mine ? "items-end" : "items-start"}`}>
                    <Bubble
                      item={m}
                      mine={mine}
                      tz={tz}
                      showName={!mine && groupStart}
                      name={(m.authorId && names.get(m.authorId)) || "Ancien membre"}
                      tail={groupEnd}
                      selected={isSelected}
                      onOpenImage={() => m.image?.url && setViewer(m)}
                      onPointerDown={() => mine && m.id && startPress(m.id)}
                      onPointerUp={endPress}
                      onTap={(target) => {
                        if (longPressed.current) return;
                        if (!mine || !m.id) return;
                        if (target.closest("button,a,[role=slider],img")) return;
                        setSelected(isSelected ? null : m.id);
                        setConfirming(false);
                      }}
                      onRetry={m.pending ? () => launch(m.pending!) : undefined}
                      onDiscard={m.pending ? () => discard(m.pending!) : undefined}
                    />
                    {isSelected && (
                      <div className="animate-pop-in mt-1 flex items-center gap-1.5">
                        {confirming ? (
                          <>
                            <span className="text-xs text-stone-600">Supprimer ce message ?</span>
                            <button type="button" onClick={() => setConfirming(false)} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 shadow-sm active:scale-95">
                              Non
                            </button>
                            <button type="button" onClick={() => void remove(m.id!)} className="rounded-full bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm active:scale-95">
                              Oui, supprimer
                            </button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setConfirming(true)} className="flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-red-600 shadow-sm active:scale-95">
                            <TrashIcon className="h-3.5 w-3.5" /> Supprimer
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </Fragment>
            );
          })}

          {typingNames.length > 0 && (
            <div className="animate-msg-in-left mt-2.5 flex items-end gap-2" aria-hidden>
              <span className="w-7 shrink-0" />
              <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-white px-4 py-3 shadow-sm">
                <span className="typing-dot" />
                <span className="typing-dot [animation-delay:150ms]" />
                <span className="typing-dot [animation-delay:300ms]" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Retour en bas */}
      {!atBottom && (
        <div className="pointer-events-none relative">
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            aria-label={unseen ? `${unseen} nouveau${unseen > 1 ? "x" : ""} message${unseen > 1 ? "s" : ""}` : "Aller au dernier message"}
            className="animate-pop-in pointer-events-auto absolute right-4 bottom-3 flex h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-white px-3 text-stone-700 shadow-lg ring-1 ring-stone-200 active:scale-90"
          >
            {unseen > 0 && <span className="text-xs font-bold text-brand-700">{unseen}</span>}
            <ArrowDownIcon className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Message d'erreur */}
      {toast && (
        <div className="pointer-events-none relative">
          <p role="alert" className="fb-night animate-pop-in pointer-events-auto absolute inset-x-3 bottom-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm text-white shadow-lg">
            {toast}
          </p>
        </div>
      )}

      {/* Rédaction */}
      {/* Fond opaque (sans flou) : la saisie reste fluide sur les téléphones modestes. */}
      <div className="shrink-0 border-t hairline bg-[var(--surface)] px-2 pt-2 pb-2 md:px-3 md:pb-3">
        <Composer
          draftKey={`fb-draft-${familyId}`}
          onSendText={sendText}
          onSendVoice={sendVoice}
          onSendPhotos={sendPhotos}
          onSendFiles={sendFiles}
          onTyping={onTyping}
          onError={showError}
          onFocus={() => {
            if (stick.current) setTimeout(() => scrollToBottom(false), 250);
          }}
        />
      </div>

      {viewer?.image?.url && (
        <PhotoViewer
          url={viewer.image.url}
          title={viewer.authorId === userId ? "Vous" : (viewer.authorId && names.get(viewer.authorId)) || "Ancien membre"}
          subtitle={`${dayLabel(viewer.createdAt, tz)} · ${timeOf(viewer.createdAt, tz)}`}
          caption={viewer.body}
          onClose={() => setViewer(null)}
          onDelete={viewer.authorId === userId && viewer.id ? () => void remove(viewer.id!) : undefined}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ bulle */

function Meta({ item, mine, tz, overlay }: { item: Item; mine: boolean; tz: string; overlay?: boolean }) {
  const p = item.pending;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] leading-none whitespace-nowrap tabular-nums ${
        overlay ? "rounded-full bg-black/45 px-2 py-1 text-white" : mine ? "text-white/80" : "text-stone-400"
      }`}
    >
      {timeOf(item.createdAt, tz)}
      {mine &&
        (p?.status === "failed" ? (
          <AlertIcon className="h-3.5 w-3.5 text-red-300" />
        ) : p ? (
          <ClockIcon className="h-3.5 w-3.5" aria-label="Envoi en cours" />
        ) : (
          <CheckIcon className="h-3.5 w-3.5" aria-label="Envoyé" />
        ))}
    </span>
  );
}

function Bubble({
  item,
  mine,
  tz,
  showName,
  name,
  tail,
  selected,
  onOpenImage,
  onPointerDown,
  onPointerUp,
  onTap,
  onRetry,
  onDiscard,
}: {
  item: Item;
  mine: boolean;
  tz: string;
  showName: boolean;
  name: string;
  tail: boolean;
  selected: boolean;
  onOpenImage: () => void;
  onPointerDown: () => void;
  onPointerUp: () => void;
  onTap: (target: HTMLElement) => void;
  onRetry?: () => void;
  onDiscard?: () => void;
}) {
  const failed = item.pending?.status === "failed";
  const sending = item.pending?.status === "sending";
  const emojiOnly = !item.image && !item.audio && !item.file && !!item.body && item.body.length <= 16 && EMOJI_ONLY.test(item.body.trim());
  const corner = tail ? (mine ? "rounded-br-md" : "rounded-bl-md") : "";
  const color = mine ? "bg-aurora text-white shadow-[0_6px_16px_-10px_rgba(106,62,240,0.9)]" : "bg-white text-stone-900 shadow-sm";

  let inner: ReactNode;
  if (emojiOnly) {
    inner = (
      <div className="flex flex-col items-end">
        <span className="text-5xl leading-tight">{item.body}</span>
        <Meta item={item} mine={false} tz={tz} />
      </div>
    );
  } else if (item.image) {
    // Photo en hauteur : recadrée en 3:4 dans la bulle (entière en plein écran).
    const ratio = Math.min(1.6, Math.max(0.75, item.image.width / item.image.height));
    inner = (
      <div className={`overflow-hidden rounded-2xl ${corner} ${color} p-1 shadow-sm`}>
        {showName && <p className="px-2 pt-1 pb-1 text-xs font-semibold text-brand-700">{name}</p>}
        <button
          type="button"
          onClick={onOpenImage}
          aria-label="Agrandir la photo"
          className="relative block w-[16rem] max-w-full overflow-hidden rounded-xl bg-stone-200"
          style={{ aspectRatio: String(ratio) }}
        >
          {item.image.url ? <ChatImage src={item.image.url} /> : <span className="absolute inset-0 flex items-center justify-center text-xs text-stone-500">Photo indisponible</span>}
          {sending && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
              <span className="h-9 w-9 animate-spin rounded-full border-[3px] border-white/40 border-t-white" aria-label="Envoi de la photo" />
            </span>
          )}
          {!item.body && (
            <span className="absolute right-1.5 bottom-1.5">
              <Meta item={item} mine={mine} tz={tz} overlay />
            </span>
          )}
        </button>
        {item.body && (
          <p className="px-2 pt-1.5 pb-1 flow-root text-[15px] leading-snug break-words whitespace-pre-wrap">
            <Linkified text={item.body} mine={mine} />
            <span className="float-right mt-1.5 ml-3">
              <Meta item={item} mine={mine} tz={tz} />
            </span>
          </p>
        )}
      </div>
    );
  } else if (item.file) {
    const f = item.file;
    const card = (
      <>
        <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[10px] font-bold tracking-wide ${mine ? "bg-white/20 text-white" : "bg-brand-50 text-brand-700"}`}>
          {sending ? (
            <span className={`h-6 w-6 animate-spin rounded-full border-[3px] ${mine ? "border-white/40 border-t-white" : "border-brand-200 border-t-brand-600"}`} aria-label="Envoi du fichier" />
          ) : (
            fileBadge(f.name)
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-snug font-semibold">{f.name}</span>
          <span className={`block text-xs ${mine ? "text-white/80" : "text-stone-500"}`}>
            {fmtSize(f.size)}
            {f.url ? " · Télécharger" : ""}
          </span>
        </span>
        {f.url && <DownloadIcon className={`h-5 w-5 shrink-0 ${mine ? "text-white" : "text-brand-600"}`} />}
      </>
    );
    inner = (
      <div className={`w-[16.5rem] max-w-full rounded-2xl ${corner} ${color} p-1.5 shadow-sm`}>
        {showName && <p className="px-2 pt-0.5 pb-1 text-xs font-semibold text-brand-700">{name}</p>}
        {f.url ? (
          <a
            href={downloadUrl(f.url, f.name)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Télécharger ${f.name} (${fmtSize(f.size)})`}
            className={`flex items-center gap-3 rounded-xl p-2 transition active:scale-[0.98] ${mine ? "bg-black/10 hover:bg-black/15" : "bg-stone-50 hover:bg-stone-100"}`}
          >
            {card}
          </a>
        ) : (
          <div className={`flex items-center gap-3 rounded-xl p-2 ${mine ? "bg-black/10" : "bg-stone-50"}`}>{card}</div>
        )}
        {item.body ? (
          <p className="px-2 pt-1.5 pb-1 flow-root text-[15px] leading-snug break-words whitespace-pre-wrap">
            <Linkified text={item.body} mine={mine} />
            <span className="float-right mt-1.5 ml-3">
              <Meta item={item} mine={mine} tz={tz} />
            </span>
          </p>
        ) : (
          <div className="flex justify-end px-1.5 pt-1 pb-0.5">
            <Meta item={item} mine={mine} tz={tz} />
          </div>
        )}
      </div>
    );
  } else if (item.audio) {
    inner = (
      <div className={`rounded-2xl ${corner} ${color} px-3 pt-2 pb-1.5 shadow-sm`}>
        {showName && <p className="pb-1 text-xs font-semibold text-brand-700">{name}</p>}
        <VoiceMessage
          id={item.id ?? item.key}
          src={item.audio.url}
          durationMs={item.audio.durationMs}
          peaks={item.audio.peaks}
          mine={mine}
        />
        <div className="mt-0.5 flex justify-end">
          <Meta item={item} mine={mine} tz={tz} />
        </div>
      </div>
    );
  } else {
    inner = (
      <div className={`rounded-2xl ${corner} ${color} px-3.5 py-2 shadow-sm`}>
        {showName && <p className="pb-0.5 text-xs font-semibold text-brand-700">{name}</p>}
        <p className="flow-root text-[15px] leading-snug break-words whitespace-pre-wrap">
          <Linkified text={item.body ?? ""} mine={mine} />
          <span className="float-right mt-1.5 ml-3">
            <Meta item={item} mine={mine} tz={tz} />
          </span>
        </p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <div
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => mine && item.id && e.preventDefault()}
        onClick={(e) => onTap(e.target as HTMLElement)}
        className={`transition duration-150 select-none ${sending ? "opacity-80" : ""} ${selected ? "scale-[0.98] brightness-95" : ""} ${
          item.id && mine ? "cursor-pointer" : ""
        }`}
        style={{ WebkitTouchCallout: "none" }}
      >
        {inner}
      </div>
      {failed && (
        <div className="mt-1 flex items-center gap-2 text-xs">
          <span className="font-medium text-red-600">Non envoyé</span>
          <button type="button" onClick={onRetry} className="rounded-full bg-white px-2.5 py-1 font-semibold text-brand-700 shadow-sm active:scale-95">
            Réessayer
          </button>
          <button type="button" onClick={onDiscard} className="rounded-full bg-white px-2.5 py-1 font-semibold text-stone-600 shadow-sm active:scale-95">
            Annuler
          </button>
        </div>
      )}
    </div>
  );
}

function ChatImage({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Photo"
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => setLoaded(true)}
      ref={(el) => {
        if (el?.complete && el.naturalWidth) setLoaded(true);
      }}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
    />
  );
}

/* ------------------------------------------------------------------ visionneuse */

function PhotoViewer({
  url,
  title,
  subtitle,
  caption,
  onClose,
  onDelete,
}: {
  url: string;
  title: string;
  subtitle: string;
  caption: string | null;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const closing = useRef(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  // Le bouton « retour » du téléphone ferme la photo.
  useEffect(() => {
    history.pushState({ fbPhoto: true }, "");
    const onPop = () => {
      closing.current = true;
      close.current();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && history.back();
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      if (!closing.current && history.state?.fbPhoto) history.back();
    };
  }, []);

  return createPortal(
    <div className="fb-night animate-fade-in fixed inset-0 z-[70] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Photo">
      <div className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={() => history.back()} aria-label="Fermer la photo" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 active:scale-90">
          <CloseIcon className="h-6 w-6" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="truncate text-xs text-white/60">{subtitle}</p>
        </div>
        {/^https?:/.test(url) && (
          <a
            href={downloadUrl(url, "photo-family-barry.jpg")}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Télécharger la photo"
            className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 active:scale-90"
          >
            <DownloadIcon className="h-5 w-5" />
          </a>
        )}
        {onDelete &&
          (confirm ? (
            <button type="button" onClick={onDelete} className="rounded-full bg-red-600 px-3 py-2 text-sm font-semibold active:scale-95">
              Oui, supprimer
            </button>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} aria-label="Supprimer la photo" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 active:scale-90">
              <TrashIcon className="h-5 w-5" />
            </button>
          ))}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center" onClick={() => history.back()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={caption ?? "Photo"} className="animate-zoom-in max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
      </div>
      {caption && <p className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-sm whitespace-pre-wrap text-white/90">{caption}</p>}
    </div>,
    document.body,
  );
}
