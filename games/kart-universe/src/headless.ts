/** Cœur de simulation sans rendu ni DOM : partagé par le jeu et par la validation serveur. */
export { AI_PROFILES, aiInput, type AiProfile } from "./ai";
export { COUNTDOWN_TICKS, IDLE, SIM_HZ, SIM_VERSION, STEER_STEPS, createRace, type KartInput, type Race, type RaceEvent } from "./race";
export { createRecorder, replayTimeTrial, type InputChange, type TimeTrialLimits, type TimeTrialProof, type TimeTrialVerdict } from "./proof";
export { TRACKS, getTrack } from "./tracks";
export type { TrackDef } from "./track";
