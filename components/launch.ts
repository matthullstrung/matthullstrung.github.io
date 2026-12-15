import { CubicBezierCurve, Group, MathUtils, Quaternion, Vector2, Vector3 } from "three";

export const cameraY = -0.6;
export const cameraDistance = 5.65;
export const starTime = 2.74;
export const boostLead = 0.90;
export const orbitTime = starTime + 2.05;

// Time the roll against engine ignition. The jets flare during the
// last quarter turn and reach full thrust as the wings settle.
function rollAngle(secondsFromBoost: number) {
  const preload = -11 * MathUtils.smootherstep(secondsFromBoost, -1.40, -0.94);
  const turn = 375 * MathUtils.smootherstep(secondsFromBoost, -1.08, 0.30);
  const settle = -4 * MathUtils.smootherstep(secondsFromBoost, 0.15, 0.55);
  return MathUtils.degToRad(preload + turn + settle);
}

export function createLaunch(craft: Group, aspect: number, time: number) {
  const half = Math.tan(43 * Math.PI / 360);
  const side = craft.position.x > 0 ? -1 : 1;
  const scale = craft.scale.x;
  const initial = craft.quaternion.clone();
  const star = new Vector2(side * 0.52, 0.60);
  const x = craft.position.x / (cameraDistance * half);
  const y = (craft.position.y - cameraY) / (cameraDistance * half);
  // Dip once and climb toward the opposite side, without looping back.
  const dip = Math.min(1, aspect);
  const sweep = new CubicBezierCurve(
    new Vector2(x, y),
    new Vector2(x * 0.72 + aspect * side * 0.12, y - dip * (0.32 + 0.38 * y)),
    new Vector2(aspect * side * 0.42, Math.min(-0.52 * dip, y)),
    new Vector2(star.x * aspect, star.y)
  );

  const screen = new Vector2();
  const tangent = new Vector2();
  const forward = new Vector3(0, 0, -1);
  const direction = new Vector3();
  const roll = new Quaternion();
  function sample(seconds: number, position: Vector3, orientation: Quaternion) {
    const t = Math.min(1, Math.max(0, seconds / starTime));
    const distance = t * (0.12 + 0.88 * t);
    sweep.getPointAt(distance, screen);
    sweep.getTangentAt(distance, tangent).multiplyScalar(sweep.getLength());

    // Unproject the path and its derivative together. The nozzles follow
    // the true 3D tangent even as the climb steepens and the ship recedes.
    const depth = cameraDistance + 6 * distance + 20 * distance ** 8;
    const slope = 6 + 160 * distance ** 7;
    position.set(screen.x * half * depth, cameraY + screen.y * half * depth, cameraDistance - depth);
    direction.set(
      half * (tangent.x * depth + screen.x * slope),
      half * (tangent.y * depth + screen.y * slope),
      -slope
    ).normalize();

    roll.setFromAxisAngle(forward, side * rollAngle(seconds - starTime + boostLead));
    orientation.setFromUnitVectors(forward, direction)
      .slerp(initial, 1 - MathUtils.smootherstep(seconds, 0, 0.64))
      .multiply(roll);
    return scale * (1 - MathUtils.smoothstep(distance, 0.74, 1));
  }

  return { time, star, sample };
}

export type Launch = ReturnType<typeof createLaunch>;
