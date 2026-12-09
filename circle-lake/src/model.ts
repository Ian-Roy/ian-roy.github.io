export const TAU = 2 * Math.PI;
export function signedAngle(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
export function race(monsterAngle: number, destination: number, speed: number) {
  const turn = signedAngle(monsterAngle, destination);
  const monsterTime = Math.abs(turn) / speed;
  return { turn, monsterTime, boatTime: 1, escaped: Math.abs(turn) > speed };
}
export function point(angle: number, radius = 1): [number, number] {
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

export interface FreeState { x: number; y: number; monster: number; outcome: 'escaped' | 'caught' | null }
/** Advance at most dt at unit boat speed. The shore crossing is solved on the segment. */
export function stepFree(state: FreeState, direction: [number, number], speed: number, dt: number): FreeState {
  if (state.outcome || dt <= 0) return state;
  const length = Math.hypot(...direction);
  const dx = length > 1 ? direction[0] / length : direction[0];
  const dy = length > 1 ? direction[1] / length : direction[1];
  let duration = dt;
  const a = dx * dx + dy * dy;
  const b = 2 * (state.x * dx + state.y * dy);
  const c = state.x * state.x + state.y * state.y - 1;
  let reachesShore = false;
  if (a > 0 && (state.x + dx * dt) ** 2 + (state.y + dy * dt) ** 2 >= 1) {
    duration = Math.max(0, Math.min(dt, (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a)));
    reachesShore = true;
  }
  const x = state.x + dx * duration, y = state.y + dy * duration;
  const desired = Math.hypot(x, y) > 1e-10 ? Math.atan2(y, x) : state.monster;
  const turn = signedAngle(state.monster, desired);
  const monster = state.monster + Math.sign(turn) * Math.min(Math.abs(turn), speed * duration);
  // At the boundary the pursuer catches only if it has reached the same point.
  const outcome = reachesShore ? (Math.abs(signedAngle(monster, Math.atan2(y, x))) < 1e-9 ? 'caught' : 'escaped') : null;
  return { x, y, monster, outcome };
}

/** Next challenge speed approaches 1 + π without claiming to reach or prove a limit. */
export function nextChallengeSpeed(best: number | null): number {
  if (best === null || !Number.isFinite(best) || best < 4) return 4;
  const target = 1 + Math.PI;
  if (best >= target) return target;
  const next = best + (target - best) / 2;
  return next >= target ? best : next;
}
