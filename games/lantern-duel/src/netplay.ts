import type { Match } from "./sim";

/** Une entrée locale s'applique quatre images plus tard (~67 ms) : le temps qu'elle parvienne à l'adversaire. */
export const INPUT_DELAY = 4;
/** Entrées envoyées par paquets de deux images. */
export const INPUT_BATCH = 2;
/** Empreinte de l'état échangée toutes les deux secondes. */
export const HASH_EVERY = 120;

/** Lien entre le combat et le réseau : entrées des deux sièges, image par image. */
export interface DuelLink {
  readonly seat: 0 | 1;
  /** Enregistre et envoie l'entrée locale de l'image `frame`. */
  send(frame: number, mask: number): void;
  /** Envoie tout de suite les entrées en attente (le combat attend l'adversaire). */
  flush(): void;
  /** Entrée connue d'un siège, undefined tant qu'elle n'est pas arrivée. */
  input(seat: 0 | 1, frame: number): number | undefined;
  /** Empreinte de l'état local après l'image `frame`. */
  hash(frame: number, value: number): void;
}

/** Empreinte FNV-1a des grandeurs qui comptent : deux clients synchronisés obtiennent la même. */
export function stateHash(m: Match): number {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    h ^= v | 0;
    h = Math.imul(h, 0x01000193);
  };
  mix(m.frame);
  mix(m.round);
  mix(m.timer);
  mix(m.projectiles.length);
  for (const f of m.f) {
    mix(Math.round(f.hp * 100));
    mix(Math.round(f.x * 1000));
    mix(Math.round(f.y * 1000));
    mix(Math.round(f.meter * 100));
    mix(f.stun);
    mix(f.rounds);
  }
  return h >>> 0;
}

/** Avance du combat en ligne : une image ne se joue qu'avec les entrées des deux joueurs. */
export class Lockstep {
  frame = 0;

  constructor(readonly link: DuelLink) {}

  /** Entrées de la prochaine image, ou null s'il faut attendre l'adversaire. `sample` lit l'entrée locale. */
  next(sample: () => number): [number, number] | null {
    const { link } = this;
    const ahead = this.frame + INPUT_DELAY;
    if (link.input(link.seat, ahead) === undefined) link.send(ahead, sample());
    const a = link.input(0, this.frame);
    const b = link.input(1, this.frame);
    if (a === undefined || b === undefined) {
      link.flush();
      return null;
    }
    this.frame++;
    return [a, b];
  }

  /** L'adversaire a pris de l'avance (onglet ralenti, reprise après reconnexion) : on peut rattraper sans attendre l'horloge. */
  behind(): boolean {
    const other = (1 - this.link.seat) as 0 | 1;
    return this.link.input(other, this.frame + INPUT_DELAY * 2) !== undefined && this.link.input(this.link.seat, this.frame + INPUT_DELAY) !== undefined;
  }
}

/** Journal des entrées des deux sièges, alimenté par le réseau et par le joueur local. */
export class NetLink implements DuelLink {
  readonly inputs: [number[], number[]] = [[], []];
  private pending: number[] = [];
  private pendingFrom: number;
  private readonly localHashes = new Map<number, number>();
  private readonly remoteHashes = new Map<number, number>();
  desynced = false;

  constructor(
    readonly seat: 0 | 1,
    private readonly out: { inputs(from: number, masks: number[]): void; hash(frame: number, value: number): void; desync(): void },
    resume?: [number[], number[]],
  ) {
    if (resume) {
      this.inputs[0].push(...resume[0]);
      this.inputs[1].push(...resume[1]);
    }
    const own = this.inputs[seat];
    this.pendingFrom = own.length;
    // Premières images : aucune entrée possible, le délai d'entrée part de zéro.
    while (own.length < INPUT_DELAY) this.send(own.length, 0);
    this.flush();
  }

  send(frame: number, mask: number): void {
    const own = this.inputs[this.seat];
    if (frame !== own.length) return;
    own.push(mask);
    this.pending.push(mask);
    if (this.pending.length >= INPUT_BATCH) this.flush();
  }

  flush(): void {
    if (!this.pending.length) return;
    this.out.inputs(this.pendingFrom, this.pending);
    this.pendingFrom += this.pending.length;
    this.pending = [];
  }

  input(seat: 0 | 1, frame: number): number | undefined {
    return this.inputs[seat][frame];
  }

  /** Après une reconnexion : renvoie les entrées locales que le serveur n'a pas reçues. */
  resend(from: number): void {
    const own = this.inputs[this.seat];
    this.pending = [];
    for (let i = from; i < own.length; i += 8) this.out.inputs(i, own.slice(i, i + 8));
    this.pendingFrom = own.length;
  }

  /** Entrées de l'adversaire reçues du serveur ; les doublons sont ignorés, un trou refusé. */
  receive(seat: 0 | 1, from: number, masks: number[]): boolean {
    const list = this.inputs[seat];
    if (seat === this.seat || from > list.length) return false;
    for (let i = list.length - from; i < masks.length; i++) list.push(masks[i]!);
    return true;
  }

  hash(frame: number, value: number): void {
    this.localHashes.set(frame, value);
    this.out.hash(frame, value);
    this.compare(frame);
  }

  receiveHash(frame: number, value: number): void {
    this.remoteHashes.set(frame, value);
    this.compare(frame);
  }

  private compare(frame: number) {
    const mine = this.localHashes.get(frame);
    const theirs = this.remoteHashes.get(frame);
    if (mine === undefined || theirs === undefined) return;
    this.localHashes.delete(frame);
    this.remoteHashes.delete(frame);
    if (mine !== theirs && !this.desynced) {
      this.desynced = true;
      this.out.desync();
    }
  }
}
