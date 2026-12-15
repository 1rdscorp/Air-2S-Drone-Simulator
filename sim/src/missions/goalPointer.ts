/**
 * Where the next goal of a mission is in the picture, as plain numbers: on it when it is
 * in view, and at the edge with an arrow towards it when it is not.
 */
export interface GoalPointer {
  /** The spot in the picture, as shares of its width and height (0 to 1, from the top left). */
  x: number;
  y: number;
  /** Whether the goal itself is in the picture; otherwise the spot is at the edge. */
  inView: boolean;
  /** Which way the arrow points, in degrees clockwise from "to the right". */
  angleDeg: number;
}

/** How near the edge of the picture a goal still counts as in view, and where the arrow sits (1 is the edge). */
const IN_VIEW = 0.86;

/**
 * @param spot the goal as the camera sees it: `x` to the right, `y` up, `z` towards the
 *   viewer, so something ahead has a negative `z` (the camera's own space)
 * @param tanHalfFov tangent of half the camera's upright field of view
 * @param aspect the picture's width by its height
 */
export function goalPointer(
  spot: { x: number; y: number; z: number },
  tanHalfFov: number,
  aspect: number,
  out: GoalPointer,
): GoalPointer {
  const ahead = -spot.z;
  if (ahead > 1e-6) {
    const acrossShare = spot.x / (ahead * tanHalfFov * aspect);
    const upShare = spot.y / (ahead * tanHalfFov);
    if (Math.abs(acrossShare) <= IN_VIEW && Math.abs(upShare) <= IN_VIEW) {
      out.x = (acrossShare + 1) / 2;
      out.y = (1 - upShare) / 2;
      out.inView = true;
      out.angleDeg = 90;
      return out;
    }
  }
  // Out of the picture, or behind the camera: an arrow at the edge, the way to turn.
  let across = spot.x;
  let up = spot.y;
  if (Math.hypot(across, up) < 1e-6) {
    // Straight behind: turn round, either way.
    across = 1;
    up = 0;
  }
  // The edge is reached first across or first upwards, by the picture's shape.
  const reach = IN_VIEW / Math.max(Math.abs(across) / aspect, Math.abs(up));
  out.x = ((across * reach) / aspect + 1) / 2;
  out.y = (1 - up * reach) / 2;
  out.inView = false;
  out.angleDeg = (Math.atan2(-up, across) * 180) / Math.PI;
  return out;
}
