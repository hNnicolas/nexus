/** Cœur de simulation sans rendu ni DOM : partagé par le jeu et par la validation serveur. */
export { COURSES, TROPICAL_ISLAND, getCourse, type CourseDef } from "./course";
export { loadRapier, SIM_HZ } from "./physics";
export { strokeCap } from "./rules";
export {
  SIM_VERSION,
  createSimulation,
  isValidShotSpeed,
  replayRound,
  type ReplayLimits,
  type ReplayVerdict,
  type RoundProof,
  type ShotRecord,
} from "./simulation";
