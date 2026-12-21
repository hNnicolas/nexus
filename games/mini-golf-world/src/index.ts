export {
  mountMiniGolf,
  type GameEvent,
  type GamePhase,
  type MiniGolfError,
  type MiniGolfHandle,
  type MiniGolfResult,
  type MiniGolfState,
  type MountOptions,
  type PerfSample,
} from "./game";
export { COURSES, TROPICAL_ISLAND, coursePar, getCourse, type CourseDef } from "./course";
export { formatToPar, scoreLabel, totals, type HoleScore } from "./rules";
