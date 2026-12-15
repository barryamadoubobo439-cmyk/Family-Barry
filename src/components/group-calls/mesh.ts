"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

/*
 * Moteur des réunions familiales (sans interface).
 *
 * Chaque participant est relié directement à chacun des autres (WebRTC « maillage ») :
 *  - découverte des participants : présence Supabase Realtime sur le canal privé « meet:<id> » ;
 *  - signalisation (offres, réponses, candidats ICE) : messages diffusés sur ce même canal ;
 *  - pour chaque paire, un seul côté fait l'offre (le plus petit identifiant) : aucune collision ;
 *  - micro et caméra se coupent sans renégociation (track.enabled / replaceTrack) ;
 *  - reconnexion automatique (redémarrage ICE) en cas de coupure réseau ;
 *  - débit vidéo adapté au nombre de participants (la connexion montante d'un téléphone est partagée).
 */

export type MeetingKind = "audio" | "video";
export type PeerState = "connecting" | "connected" | "reconnecting" | "failed";

export type Participant = {
  peerId: string;
  userId: string;
  self: boolean;
  mic: boolean;
  cam: boolean;
  /** Flux reçu (participants distants uniquement). */
  stream: MediaStream | null;
  state: PeerState;
  /** Niveau sonore 0..1 (prise de parole). */
  level: number;
  /** Connexion dégradée (pertes ou latence élevées). */
  weak: boolean;
};

type Presence = { peerId: string; userId: string; mic: boolean; cam: boolean; at: number };

type Remote = {
  peerId: string;
  userId: string;
  mic: boolean;
  cam: boolean;
  pc: RTCPeerConnection;
  stream: MediaStream;
  offerer: boolean;
  state: PeerState;
  level: number;
  weak: boolean;
  pending: RTCIceCandidateInit[];
  lastRemoteSdp: string | null;
  connectTimer: ReturnType<typeof setTimeout> | null;
  restarts: number;
  absentSince: number | null;
  lastLoss: { lost: number; received: number } | null;
};

type Signal = {
  from: string;
  fromUser: string;
  to: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  restart?: boolean;
};

const CONNECT_TIMEOUT_MS = 12_000;
const ABSENT_GRACE_MS = 12_000;
const MAX_RESTARTS = 6;

/** Débit vidéo envoyé à chaque participant, selon le nombre de personnes à servir. */
function videoBudget(peers: number) {
  if (peers <= 1) return { maxBitrate: 900_000, scale: 1 };
  if (peers === 2) return { maxBitrate: 600_000, scale: 1 };
  if (peers === 3) return { maxBitrate: 420_000, scale: 1.25 };
  return { maxBitrate: 300_000, scale: 1.5 };
}

export const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export function videoConstraints(facing: "user" | "environment"): MediaTrackConstraints {
  return { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } };
}

export class MeshMeeting {
  readonly callId: string;
  readonly kind: MeetingKind;
  readonly peerId: string;
  readonly userId: string;

  private supabase: SupabaseClient;
  private iceServers: RTCIceServer[];
  private channel: RealtimeChannel | null = null;
  private remotes = new Map<string, Remote>();
  private local: MediaStream;
  private mic: boolean;
  private cam: boolean;
  private closed = false;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private sweepTimer: ReturnType<typeof setInterval> | null = null;
  private localLevel = 0;
  private analyser: AnalyserNode | null = null;
  private audioCtx: AudioContext | null = null;
  private listeners = new Set<() => void>();
  private onEndedSignal: (() => void) | null = null;
  private onlineHandler = () => this.restartAll();

  constructor(options: {
    supabase: SupabaseClient;
    callId: string;
    kind: MeetingKind;
    peerId: string;
    userId: string;
    iceServers: RTCIceServer[];
    local: MediaStream;
    mic: boolean;
    cam: boolean;
    onEndedSignal?: () => void;
  }) {
    this.supabase = options.supabase;
    this.callId = options.callId;
    this.kind = options.kind;
    this.peerId = options.peerId;
    this.userId = options.userId;
    this.iceServers = options.iceServers;
    this.local = options.local;
    this.mic = options.mic;
    this.cam = options.cam;
    this.onEndedSignal = options.onEndedSignal ?? null;
    this.local.getAudioTracks().forEach((t) => (t.enabled = this.mic));
  }

  /* ------------------------------------------------------------------ état public */

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  get localStream() {
    return this.local;
  }

  get micOn() {
    return this.mic;
  }

  get camOn() {
    return this.cam;
  }

  participants(): Participant[] {
    const self: Participant = {
      peerId: this.peerId,
      userId: this.userId,
      self: true,
      mic: this.mic,
      cam: this.cam && this.local.getVideoTracks().some((t) => t.readyState === "live"),
      stream: this.local,
      state: "connected",
      level: this.mic ? this.localLevel : 0,
      weak: false,
    };
    const others = [...this.remotes.values()].map<Participant>((r) => ({
      peerId: r.peerId,
      userId: r.userId,
      self: false,
      mic: r.mic,
      cam: r.cam,
      stream: r.stream,
      state: r.state,
      level: r.mic ? r.level : 0,
      weak: r.weak,
    }));
    return [self, ...others];
  }

  /* ------------------------------------------------------------------ connexion */

  async start() {
    await this.supabase.realtime.setAuth();
    const channel = this.supabase.channel(`meet:${this.callId}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: this.peerId, enabled: true } },
    });
    this.channel = channel;

    channel
      .on("presence", { event: "sync" }, () => this.onPresence())
      .on("broadcast", { event: "signal" }, ({ payload }) => void this.onSignal(payload as Signal))
      .on("broadcast", { event: "bye" }, ({ payload }) => {
        const p = payload as { peerId: string };
        this.drop(p.peerId);
      })
      .on("broadcast", { event: "state" }, ({ payload }) => {
        const p = payload as { peerId: string; mic: boolean; cam: boolean };
        const r = this.remotes.get(p.peerId);
        if (r) {
          r.mic = p.mic;
          r.cam = p.cam;
          this.emit();
        }
      })
      .on("broadcast", { event: "ended" }, () => this.onEndedSignal?.());

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Le canal de la réunion ne répond pas.")), 15_000);
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timeout);
          resolve();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          // Reconnexion automatique du client Realtime : on ne rejette qu'au premier essai.
          clearTimeout(timeout);
          reject(new Error("Accès à la réunion refusé ou réseau indisponible."));
        }
      });
    });
    await this.track();

    this.setupLocalLevel();
    this.statsTimer = setInterval(() => void this.pollStats(), 700);
    this.sweepTimer = setInterval(() => this.sweep(), 2_000);
    window.addEventListener("online", this.onlineHandler);
  }

  private presenceMeta(): Presence {
    return { peerId: this.peerId, userId: this.userId, mic: this.mic, cam: this.cam, at: Date.now() };
  }

  private async track() {
    await this.channel?.track(this.presenceMeta());
  }

  private present(): Map<string, Presence> {
    const map = new Map<string, Presence>();
    const state = this.channel?.presenceState<Presence>() ?? {};
    for (const [key, metas] of Object.entries(state)) {
      const meta = metas[metas.length - 1];
      if (meta && key !== this.peerId && meta.peerId) map.set(meta.peerId, meta);
    }
    return map;
  }

  private onPresence() {
    if (this.closed) return;
    const present = this.present();
    for (const p of present.values()) {
      // Une même personne revenue avec une nouvelle connexion (rechargement) : l'ancienne disparaît.
      for (const r of this.remotes.values()) {
        if (r.userId === p.userId && r.peerId !== p.peerId) this.drop(r.peerId);
      }
      const existing = this.remotes.get(p.peerId);
      if (existing) {
        existing.absentSince = null;
        existing.mic = p.mic;
        existing.cam = p.cam;
      } else {
        const remote = this.createRemote(p.peerId, p.userId, p.mic, p.cam);
        if (remote.offerer) void this.makeOffer(remote);
      }
    }
    for (const r of this.remotes.values()) {
      if (!present.has(r.peerId) && r.absentSince === null) r.absentSince = Date.now();
    }
    this.applyBudget();
    this.emit();
  }

  private createRemote(peerId: string, userId: string, mic: boolean, cam: boolean): Remote {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: "max-bundle" });
    const remote: Remote = {
      peerId,
      userId,
      mic,
      cam,
      pc,
      stream: new MediaStream(),
      offerer: this.peerId < peerId,
      state: "connecting",
      level: 0,
      weak: false,
      pending: [],
      lastRemoteSdp: null,
      connectTimer: null,
      restarts: 0,
      absentSince: null,
      lastLoss: null,
    };
    this.remotes.set(peerId, remote);

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send({ to: peerId, candidate: candidate.toJSON() });
    };
    pc.ontrack = ({ track }) => {
      for (const t of remote.stream.getTracks()) if (t.kind === track.kind && t.id !== track.id) remote.stream.removeTrack(t);
      if (!remote.stream.getTrackById(track.id)) remote.stream.addTrack(track);
      // Nouveau flux : React doit réattacher la vidéo.
      remote.stream = new MediaStream(remote.stream.getTracks());
      this.emit();
    };
    pc.onconnectionstatechange = () => this.onConnectionState(remote);
    pc.oniceconnectionstatechange = () => {
      // Safari met parfois à jour iceConnectionState sans connectionState.
      if (pc.iceConnectionState === "failed") this.onConnectionState(remote);
    };

    if (remote.offerer) {
      // L'offre porte les deux sens : l'autre côté y place simplement ses pistes.
      pc.addTransceiver(this.local.getAudioTracks()[0] ?? "audio", { direction: "sendrecv", streams: [this.local] });
      if (this.kind === "video") {
        pc.addTransceiver(this.cam ? (this.local.getVideoTracks()[0] ?? "video") : "video", {
          direction: "sendrecv",
          streams: [this.local],
        });
      }
    }
    this.armConnectTimer(remote);
    return remote;
  }

  private armConnectTimer(remote: Remote) {
    if (remote.connectTimer) clearTimeout(remote.connectTimer);
    remote.connectTimer = setTimeout(() => {
      if (this.closed || remote.state === "connected") return;
      this.restart(remote);
    }, CONNECT_TIMEOUT_MS);
  }

  private onConnectionState(remote: Remote) {
    const s = remote.pc.connectionState;
    if (s === "connected") {
      remote.state = "connected";
      remote.restarts = 0;
      if (remote.connectTimer) clearTimeout(remote.connectTimer);
      remote.connectTimer = null;
      this.applyBudget();
    } else if (s === "disconnected") {
      remote.state = "reconnecting";
      // Une coupure brève se rétablit souvent seule ; sinon, redémarrage ICE.
      this.armConnectTimer(remote);
    } else if (s === "failed" || remote.pc.iceConnectionState === "failed") {
      remote.state = "reconnecting";
      this.restart(remote);
    }
    this.emit();
  }

  /** Redémarrage ICE : seul celui qui fait l'offre la refait ; l'autre la lui demande. */
  private restart(remote: Remote) {
    if (this.closed || !this.remotes.has(remote.peerId)) return;
    remote.restarts += 1;
    if (remote.restarts > MAX_RESTARTS) {
      remote.state = "failed";
      this.emit();
      return;
    }
    remote.state = remote.state === "connecting" ? "connecting" : "reconnecting";
    if (remote.offerer) void this.makeOffer(remote, true);
    else this.send({ to: remote.peerId, restart: true });
    this.armConnectTimer(remote);
  }

  private restartAll() {
    for (const r of this.remotes.values()) if (r.state !== "connected" || r.pc.connectionState !== "connected") this.restart(r);
  }

  private async makeOffer(remote: Remote, iceRestart = false) {
    const { pc } = remote;
    try {
      if (pc.signalingState !== "stable") {
        // Offre précédente restée sans réponse (message perdu) : on la renvoie telle quelle.
        if (pc.signalingState === "have-local-offer" && pc.localDescription) {
          if (!iceRestart) {
            this.send({ to: remote.peerId, description: pc.localDescription.toJSON() });
            return;
          }
          await pc.setLocalDescription({ type: "rollback" });
        } else return;
      }
      const offer = await pc.createOffer({ iceRestart });
      await pc.setLocalDescription(offer);
      this.send({ to: remote.peerId, description: pc.localDescription!.toJSON() });
    } catch (e) {
      console.warn("[réunion] offre :", e);
    }
  }

  private async onSignal(signal: Signal) {
    if (this.closed || signal.to !== this.peerId || signal.from === this.peerId) return;
    let remote = this.remotes.get(signal.from);

    if (signal.restart) {
      if (remote?.offerer) void this.makeOffer(remote, true);
      return;
    }

    if (signal.description) {
      const desc = signal.description;
      if (desc.type === "offer") {
        if (!remote) {
          // Offre reçue avant la présence de son auteur : on crée la liaison tout de suite.
          remote = this.createRemote(signal.from, signal.fromUser, true, this.kind === "video");
          this.emit();
        }
        if (remote.offerer) return; // ne devrait pas arriver (un seul côté propose)
        const { pc } = remote;
        try {
          if (remote.lastRemoteSdp === desc.sdp && pc.localDescription) {
            // Offre répétée (notre réponse s'est perdue) : on renvoie la même réponse.
            this.send({ to: remote.peerId, description: pc.localDescription.toJSON() });
            return;
          }
          await pc.setRemoteDescription(desc);
          remote.lastRemoteSdp = desc.sdp ?? null;
          await this.attachLocalTracks(remote);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.send({ to: remote.peerId, description: pc.localDescription!.toJSON() });
          await this.flushCandidates(remote);
          this.applyBudget();
        } catch (e) {
          console.warn("[réunion] réponse :", e);
        }
      } else if (desc.type === "answer" && remote) {
        const { pc } = remote;
        if (pc.signalingState !== "have-local-offer") return; // réponse en double
        try {
          await pc.setRemoteDescription(desc);
          remote.lastRemoteSdp = desc.sdp ?? null;
          await this.flushCandidates(remote);
          this.applyBudget();
        } catch (e) {
          console.warn("[réunion] réponse reçue :", e);
        }
      }
      return;
    }

    if (signal.candidate && remote) {
      if (!remote.pc.remoteDescription) remote.pending.push(signal.candidate);
      else await remote.pc.addIceCandidate(signal.candidate).catch(() => {});
    }
  }

  private async flushCandidates(remote: Remote) {
    const list = remote.pending.splice(0);
    for (const c of list) await remote.pc.addIceCandidate(c).catch(() => {});
  }

  /** Côté réponse : place nos pistes dans les emplacements proposés par l'autre. */
  private async attachLocalTracks(remote: Remote) {
    for (const t of remote.pc.getTransceivers()) {
      const kind = t.receiver.track.kind;
      const track =
        kind === "audio" ? (this.local.getAudioTracks()[0] ?? null) : this.cam ? (this.local.getVideoTracks()[0] ?? null) : null;
      if (t.sender.track !== track) await t.sender.replaceTrack(track).catch(() => {});
      t.direction = "sendrecv";
      try {
        t.sender.setStreams?.(this.local);
      } catch {}
    }
  }

  private send(partial: Omit<Signal, "from" | "fromUser">) {
    if (this.closed || !this.channel) return;
    void this.channel.send({
      type: "broadcast",
      event: "signal",
      payload: { ...partial, from: this.peerId, fromUser: this.userId },
    });
  }

  /** Retire les participants partis (absents de la présence et sans connexion active). */
  private sweep() {
    const now = Date.now();
    for (const r of this.remotes.values()) {
      if (r.absentSince && now - r.absentSince > ABSENT_GRACE_MS && r.pc.connectionState !== "connected") this.drop(r.peerId);
      else if (r.absentSince && now - r.absentSince > ABSENT_GRACE_MS * 4) this.drop(r.peerId);
    }
  }

  private drop(peerId: string) {
    const r = this.remotes.get(peerId);
    if (!r) return;
    this.remotes.delete(peerId);
    if (r.connectTimer) clearTimeout(r.connectTimer);
    r.pc.onicecandidate = null;
    r.pc.ontrack = null;
    r.pc.onconnectionstatechange = null;
    r.pc.close();
    this.applyBudget();
    this.emit();
  }

  /* ------------------------------------------------------------------ qualité */

  private applyBudget() {
    if (this.kind !== "video") return;
    const n = this.remotes.size;
    const budget = videoBudget(n);
    for (const r of this.remotes.values()) {
      for (const sender of r.pc.getSenders()) {
        if (sender.track?.kind !== "video" && !(sender.track === null && this.isVideoSender(r.pc, sender))) continue;
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) continue;
        params.encodings[0].maxBitrate = budget.maxBitrate;
        params.encodings[0].maxFramerate = 24;
        params.encodings[0].scaleResolutionDownBy = budget.scale;
        sender.setParameters(params).catch(() => {});
      }
    }
  }

  private isVideoSender(pc: RTCPeerConnection, sender: RTCRtpSender) {
    return pc.getTransceivers().some((t) => t.sender === sender && t.receiver.track.kind === "video");
  }

  private async pollStats() {
    if (this.closed) return;
    // Niveau du micro local.
    if (this.analyser) {
      const data = new Uint8Array(this.analyser.fftSize);
      this.analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      this.localLevel = this.localLevel * 0.5 + peak * 0.5;
    }
    await Promise.all(
      [...this.remotes.values()].map(async (r) => {
        try {
          const stats = await r.pc.getStats();
          let level = 0;
          let lost = 0;
          let received = 0;
          let rtt = 0;
          stats.forEach((s) => {
            if (s.type === "inbound-rtp" && s.kind === "audio") {
              level = Math.max(level, Number(s.audioLevel ?? 0));
              lost += Number(s.packetsLost ?? 0);
              received += Number(s.packetsReceived ?? 0);
            } else if (s.type === "inbound-rtp" && s.kind === "video") {
              lost += Number(s.packetsLost ?? 0);
              received += Number(s.packetsReceived ?? 0);
            } else if (s.type === "candidate-pair" && s.state === "succeeded" && s.nominated) {
              rtt = Number(s.currentRoundTripTime ?? 0);
            }
          });
          r.level = r.level * 0.4 + level * 0.6;
          if (r.lastLoss) {
            const dl = lost - r.lastLoss.lost;
            const dr = received - r.lastLoss.received;
            const ratio = dl + dr > 0 ? dl / (dl + dr) : 0;
            r.weak = r.state === "connected" && (ratio > 0.08 || rtt > 0.8);
          }
          r.lastLoss = { lost, received };
        } catch {}
      }),
    );
    this.emit();
  }

  private setupLocalLevel() {
    const track = this.local.getAudioTracks()[0];
    if (!track) return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new Ctx();
      const source = this.audioCtx.createMediaStreamSource(new MediaStream([track]));
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      source.connect(this.analyser);
      void this.audioCtx.resume().catch(() => {});
    } catch {
      this.analyser = null;
    }
  }

  /** À appeler lors d'un geste de l'utilisateur (iPhone : le son ne démarre qu'après un toucher). */
  resumeAudio() {
    void this.audioCtx?.resume().catch(() => {});
  }

  /* ------------------------------------------------------------------ commandes */

  private async broadcastState() {
    void this.channel?.send({ type: "broadcast", event: "state", payload: { peerId: this.peerId, mic: this.mic, cam: this.cam } });
    await this.track().catch(() => {});
  }

  setMic(on: boolean) {
    this.mic = on;
    this.local.getAudioTracks().forEach((t) => (t.enabled = on));
    void this.broadcastState();
    this.emit();
  }

  /** Coupe ou rallume la caméra (le voyant de la caméra s'éteint vraiment). */
  async setCam(on: boolean, facing: "user" | "environment" = "user") {
    if (this.kind !== "video") return;
    if (!on) {
      this.cam = false;
      for (const t of this.local.getVideoTracks()) {
        t.stop();
        this.local.removeTrack(t);
      }
      await this.replaceVideo(null);
    } else {
      const media = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(facing) });
      const track = media.getVideoTracks()[0]!;
      for (const t of this.local.getVideoTracks()) {
        t.stop();
        this.local.removeTrack(t);
      }
      this.local.addTrack(track);
      this.cam = true;
      await this.replaceVideo(track);
    }
    this.local = new MediaStream(this.local.getTracks());
    await this.broadcastState();
    this.emit();
  }

  /** Caméra avant / arrière. */
  async switchCamera(facing: "user" | "environment") {
    if (!this.cam) return;
    await this.setCam(true, facing);
  }

  private async replaceVideo(track: MediaStreamTrack | null) {
    await Promise.all(
      [...this.remotes.values()].flatMap((r) =>
        r.pc
          .getTransceivers()
          .filter((t) => t.receiver.track.kind === "video")
          .map((t) => t.sender.replaceTrack(track).catch(() => {})),
      ),
    );
    this.applyBudget();
  }

  /** Prévient les autres que la réunion est terminée (avant sa fermeture côté serveur). */
  async announceEnd() {
    await this.channel?.send({ type: "broadcast", event: "ended", payload: {} });
  }

  async close() {
    if (this.closed) return;
    try {
      await this.channel?.send({ type: "broadcast", event: "bye", payload: { peerId: this.peerId } });
      await this.channel?.untrack();
    } catch {}
    this.closed = true;
    window.removeEventListener("online", this.onlineHandler);
    if (this.statsTimer) clearInterval(this.statsTimer);
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    for (const id of [...this.remotes.keys()]) this.drop(id);
    this.local.getTracks().forEach((t) => t.stop());
    void this.audioCtx?.close().catch(() => {});
    if (this.channel) void this.supabase.removeChannel(this.channel);
    this.channel = null;
    this.listeners.clear();
  }
}
