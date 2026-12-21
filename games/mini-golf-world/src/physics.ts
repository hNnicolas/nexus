import type RAPIER_NS from "@dimforge/rapier3d-deterministic-compat";
import { sinCos } from "./dmath";
import { floorBox, rampBox, toWorld, wallBox, type BoxTransform, type CourseDef, type SpinnerPiece } from "./course";
import { BALL_RADIUS } from "./rules";

type Rapier = typeof RAPIER_NS;

export const SIM_HZ = 120;
export const PHYSICS_STEP = 1 / SIM_HZ;

export interface SpinnerBody {
  body: RAPIER_NS.RigidBody;
  piece: SpinnerPiece;
}

/** Angle du moulin au tick donné : une fonction du tick, jamais d'un temps cumulé. */
export function spinnerAngle(piece: SpinnerPiece, tick: number): number {
  return (piece.speed * tick) / SIM_HZ;
}

export interface CoursePhysics {
  world: RAPIER_NS.World;
  ball: RAPIER_NS.RigidBody;
  spinners: SpinnerBody[];
  /** Avance d'un pas fixe ; `tick` est le numéro du pas atteint. */
  step(tick: number): void;
  dispose(): void;
}

let rapierPromise: Promise<Rapier> | null = null;

/**
 * Rapier est chargé à la demande : le WASM (~1,5 Mo) ne pèse que sur la page de jeu.
 * Build déterministe : client et serveur doivent obtenir exactement la même trajectoire.
 */
export function loadRapier(): Promise<Rapier> {
  rapierPromise ??= import("@dimforge/rapier3d-deterministic-compat").then(async (mod) => {
    const R = (mod as { default?: Rapier }).default ?? (mod as unknown as Rapier);
    await R.init();
    return R;
  });
  return rapierPromise;
}

function cuboid(R: Rapier, box: BoxTransform) {
  const [x, y, z] = box.center;
  const [qx, qy, qz, qw] = box.rotation;
  return R.ColliderDesc.cuboid(...box.half)
    .setTranslation(x, y, z)
    .setRotation({ x: qx, y: qy, z: qz, w: qw });
}

export function buildCoursePhysics(R: Rapier, course: CourseDef): CoursePhysics {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = PHYSICS_STEP;
  const spinners: SpinnerBody[] = [];

  for (const hole of course.holes) {
    for (const piece of hole.pieces) {
      switch (piece.kind) {
        case "floor":
          world.createCollider(cuboid(R, floorBox(hole, piece)).setFriction(0.7).setRestitution(0.05));
          break;
        case "ramp":
          world.createCollider(cuboid(R, rampBox(hole, piece)).setFriction(0.7).setRestitution(0.05));
          break;
        case "wall":
          world.createCollider(
            cuboid(R, wallBox(hole, piece))
              .setFriction(0.2)
              .setRestitution(0.72)
              .setRestitutionCombineRule(R.CoefficientCombineRule.Max),
          );
          break;
        case "post": {
          const [x, z] = toWorld(hole, piece.at);
          world.createCollider(
            R.ColliderDesc.cylinder(0.15, piece.radius)
              .setTranslation(x, piece.base + 0.15, z)
              .setRestitution(0.8)
              .setRestitutionCombineRule(R.CoefficientCombineRule.Max),
          );
          break;
        }
        case "spinner": {
          const [x, z] = toWorld(hole, piece.at);
          world.createCollider(
            R.ColliderDesc.cylinder(0.2, 0.09).setTranslation(x, piece.base + 0.2, z).setRestitution(0.6),
          );
          const body = world.createRigidBody(
            R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, piece.base + 0.11, z),
          );
          world.createCollider(
            R.ColliderDesc.cuboid(piece.length / 2, 0.06, 0.045)
              .setRestitution(0.7)
              .setRestitutionCombineRule(R.CoefficientCombineRule.Max),
            body,
          );
          spinners.push({ body, piece });
          break;
        }
      }
    }
  }

  const ball = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(0, 1, 0)
      .setCcdEnabled(true)
      .setLinearDamping(0.55)
      .setAngularDamping(1.4)
      .setCanSleep(false),
  );
  world.createCollider(
    R.ColliderDesc.ball(BALL_RADIUS).setDensity(20).setFriction(0.5).setRestitution(0.35),
    ball,
  );

  return {
    world,
    ball,
    spinners,
    step(tick) {
      for (const s of spinners) {
        const [sin, cos] = sinCos(spinnerAngle(s.piece, tick) / 2);
        s.body.setNextKinematicRotation({ x: 0, y: sin, z: 0, w: cos });
      }
      world.step();
    },
    dispose() {
      world.free();
    },
  };
}
