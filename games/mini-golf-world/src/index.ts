export {
  PLAYER_COLORS,
  mountMiniGolf,
  type GameEvent,
  type GamePhase,
  type MiniGolfError,
  type MiniGolfHandle,
  type MiniGolfResult,
  type MiniGolfState,
  type MountOptions,
  type OnlineOptions,
  type PerfSample,
  type PlayerStanding,
  type PlayerState,
} from "./game";
export { MAX_PLAYERS } from "./match";
export { COURSES, TROPICAL_ISLAND, coursePar, getCourse, type CourseDef } from "./course";
export { formatToPar, scoreLabel, totals, type HoleScore } from "./rules";
export type { OutgoingShot } from "./lockstep";
