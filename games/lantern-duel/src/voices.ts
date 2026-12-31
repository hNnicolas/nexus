/**
 * Voix des combattants (CC0) : trois voix de femme (cicifyre : vive, médiane, posée), quatre d'homme (HaelDB) et une cinquième (qubodup).
 * Chaque combattant en prend une, à sa hauteur (`pitch`) ; `ko` peut se jouer plus lent (`koRate`).
 */
export type VoiceId = "f1" | "f2" | "f3" | "m1" | "m2" | "m3" | "m4" | "m5";

export interface VoiceSet {
  /** Coups rapides, puis coups forts et techniques. */
  attack: string[];
  strong: string[];
  hurt: string[];
  ko: string;
  koRate?: number;
  /** Élan : relevé rapide, dégagement. */
  effort: string[];
}

const fem = (type: number): VoiceSet => {
  const f = (k: string) => `duel_voice_f_type_${type}_${k}.ogg`;
  return { attack: [f("attack1"), f("attack2")], strong: [f("attack2"), f("attack3")], hurt: [f("damaged1"), f("damaged3")], ko: f("damaged2"), koRate: 0.86, effort: [f("jump1"), f("jump2"), f("jump3")] };
};
const male = (prefix: string, attack: string[], strong: string[], hurt: string[], ko: string): VoiceSet => {
  const f = (k: string) => `${prefix}${k}.ogg`;
  return { attack: attack.map(f), strong: strong.map(f), hurt: hurt.map(f), ko: f(ko), effort: attack.slice(0, 2).map(f) };
};

export const VOICES: Record<VoiceId, VoiceSet> = {
  f1: fem(1),
  f2: fem(2),
  f3: fem(3),
  m1: male("duel_voice_m_", ["1yell9", "1yell15", "1yell16"], ["1yell1", "1yell4", "1yell10"], ["1yell7", "1yell6", "1yell14"], "1yell3"),
  m2: male("duel_voice_m_", ["2yell1", "2yell10", "2yell9"], ["2yell7", "2yell8"], ["2yell2", "2yell11"], "2yell4"),
  m3: male("duel_voice_m_", ["3grunt4", "3grunt1", "3grunt5"], ["3yell3", "3yell12"], ["3grunt2", "3grunt3", "3yell4"], "3yell1"),
  m4: male("duel_voice_m_", ["yell13", "yell12", "yell7"], ["yell6", "yell4"], ["yell8", "yell3"], "yell2"),
  m5: male("duel_voice_q_slightscream-", ["11", "12", "03"], ["14", "05"], ["01", "08", "13"], "10"),
};

/** Fichiers d'une voix, pour ne charger que celles des deux combattants. */
export const voiceFiles = (v: VoiceSet) => [...new Set([...v.attack, ...v.strong, ...v.hurt, v.ko, ...v.effort])];

/** Annonceur (Kenney, CC0), en anglais comme dans les salles d'arcade. */
export const ANNOUNCER = {
  round: ["duel_announcer_round_1.ogg", "duel_announcer_round_2.ogg", "duel_announcer_round_3.ogg"],
  final: "duel_announcer_final_round.ogg",
  fight: "duel_announcer_fight.ogg",
  perfect: "duel_announcer_flawless_victory.ogg",
  time: "duel_announcer_time.ogg",
  draw: "duel_announcer_it_s_a_tie.ogg",
  win: "duel_announcer_you_win.ogg",
  lose: "duel_announcer_you_lose.ogg",
} as const;
