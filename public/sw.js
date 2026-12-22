// Service worker de Family Barry : notifications push (appels, messages) et mises à jour.
// Aucune page n'est mise en cache : l'application est toujours chargée depuis le serveur,
// ce qui évite de rester bloqué sur une ancienne version.
const SW_VERSION = "2026-12-22.1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data?.type === "GET_VERSION") event.ports?.[0]?.postMessage({ version: SW_VERSION });
});

const ICON = "/icons/icon-192.png";
const RING_VIBRATION = [800, 400, 800, 400, 800, 400, 800, 400, 800, 400, 800];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// iPhone / iPad (Safari) : le service worker ne doit pas rester actif longtemps après une notification.
const IS_APPLE = /iPhone|iPad|iPod|Macintosh/.test(self.navigator.userAgent) && !/Chrome|Android/.test(self.navigator.userAgent);

async function focusedClient() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return windows.find((c) => c.visibilityState === "visible" && c.focused) ?? null;
}

async function showPush(data) {
  const isCall = Boolean(data.call);
  const options = {
    body: data.body || "",
    icon: ICON,
    badge: ICON,
    tag: data.tag,
    renotify: Boolean(data.tag),
    requireInteraction: isCall,
    silent: false,
    vibrate: isCall ? RING_VIBRATION : [200],
    timestamp: Date.now(),
    data: { url: data.url || "/accueil", callId: data.callId || null, meetingId: data.meetingId || null, call: isCall },
  };
  // Invitation à une réunion familiale : bouton « Rejoindre ».
  if (data.meetingId) options.actions = [{ action: "join", title: "📞 Rejoindre" }];
  // Boutons « Décrocher » / « Refuser » (Android, ordinateur ; ignorés sur iPhone).
  if (data.callId) {
    options.actions = [
      { action: "answer", title: "📞 Décrocher" },
      { action: "decline", title: "✖ Refuser" },
    ];
  }
  await self.registration.showNotification(data.title || "Family Barry", options);

  // Réunion : à la fin de la sonnerie, l'invitation reste affichée sans sonner.
  if (data.meetingId && data.ringMs && !IS_APPLE) {
    await sleep(Math.min(Number(data.ringMs) || 45000, 45000) + 2000);
    const still = await self.registration.getNotifications({ tag: data.tag });
    if (still.some((n) => n.data?.call && n.data?.meetingId === data.meetingId)) {
      still.forEach((n) => n.close());
      await self.registration.showNotification("Réunion familiale", {
        body: (data.body || "").replace("vous invite à rejoindre", "vous a invité à") + " (touchez pour la rejoindre si elle continue)",
        icon: ICON,
        badge: ICON,
        tag: data.tag,
        silent: true,
        data: { url: data.url || "/appels", callId: null, meetingId: null, call: false },
      });
    }
    return;
  }

  // Sans nouvelle de l'appel à la fin de la sonnerie, la notification devient « Appel manqué ».
  // (Sur iPhone, c'est le serveur qui envoie « Appel manqué ».)
  if (data.callId && data.ringMs && !IS_APPLE) {
    await sleep(Math.min(Number(data.ringMs) || 40000, 45000) + 2000);
    const still = await self.registration.getNotifications({ tag: data.tag });
    if (still.some((n) => n.data?.call && n.data?.callId === data.callId)) {
      still.forEach((n) => n.close());
      await self.registration.showNotification("Appel manqué", {
        body: (data.body || "").replace("vous appelle", "a essayé de vous appeler"),
        icon: ICON,
        badge: ICON,
        tag: data.tag,
        data: { url: "/appels", callId: null, call: false },
      });
    }
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Family Barry", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    (async () => {
      // Application ouverte et au premier plan : elle sonne déjà elle-même, sauf pour les messages.
      if (data.callId && (await focusedClient())) {
        const windows = await self.clients.matchAll({ type: "window" });
        windows.forEach((c) => c.postMessage({ type: "fb-call-push", callId: data.callId }));
      }
      // Réunion : l'application ouverte au premier plan sonne déjà ; inutile de renvoyer la notification.
      if (data.meetingId && data.repeat && !IS_APPLE && (await focusedClient())) return;
      // Conversation ouverte à l'écran : le message s'y affiche déjà (sauf iPhone, qui exige une notification).
      if (data.tag === "messages" && !IS_APPLE) {
        const client = await focusedClient();
        if (client && new URL(client.url).pathname.startsWith("/messages")) return;
      }
      await showPush(data);
    })(),
  );
});

/** Envoie un message à une fenêtre et attend son accusé de réception (false si elle ne répond pas). */
function askClient(client, message, timeout = 1500) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), timeout);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(Boolean(e.data?.ok));
    };
    try {
      client.postMessage(message, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  notification.close();

  if (event.action === "decline" && data.callId) {
    event.waitUntil(
      fetch(`/api/calls/${data.callId}/decline`, { method: "POST", credentials: "same-origin" }).catch(() => {}),
    );
    return;
  }

  const answer = event.action === "answer" && data.callId;
  let url = data.url || "/accueil";
  if (answer) url += (url.includes("?") ? "&" : "?") + "repondre=1";
  // « Rejoindre » sur une invitation à une réunion : on entre directement dans la réunion.
  if (event.action === "join" && data.meetingId) url += (url.includes("?") ? "&" : "?") + "go=1";
  const target = new URL(url, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const client = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (client) {
        await client.focus().catch(() => {});
        if (data.callId && (await askClient(client, { type: "fb-call-action", callId: data.callId, answer: Boolean(answer) }))) {
          // L'application tourne déjà : elle affiche l'appel (et décroche si demandé) sans recharger.
          return;
        }
        if ("navigate" in client) {
          await client.navigate(target).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});

// Le navigateur a renouvelé l'abonnement push : on enregistre le nouveau.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const options = event.oldSubscription?.options;
      const sub =
        event.newSubscription ??
        (options ? await self.registration.pushManager.subscribe(options).catch(() => null) : null);
      if (!sub) return;
      await fetch("/api/push/subscription", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      }).catch(() => {});
    })(),
  );
});
