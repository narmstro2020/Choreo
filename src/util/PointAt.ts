import type { IConstraintDataStore } from "../document/ConstraintDataStore";
import type { IHolonomicWaypointStore } from "../document/HolonomicWaypointStore";
import { angleModulus } from "./MathUtil";

// Matches HEADING_TOLERANCE in src-core/src/generation/heading.rs
const EPSILON = 1e-5;

export type Aim = {
  /** The direction from the waypoint to the target, in radians. */
  direction: number;
  /** The robot heading that aims exactly at the target, in radians. */
  heading: number;
  /** How far the waypoint's own heading is from that, in radians. */
  error: number;
  /** Why the waypoint can't satisfy the constraint, if it can't. */
  conflict?: "onTarget" | "misaimed";
};

/** Finds how a robot at a waypoint has to aim to satisfy a Point At. */
export function aimAt(
  waypoint: IHolonomicWaypointStore,
  data: IConstraintDataStore<"PointAt">
): Aim {
  const dx = data.x.value - waypoint.x.value;
  const dy = data.y.value - waypoint.y.value;
  const direction = Math.atan2(dy, dx);
  const heading = angleModulus(direction - data.angle.value);
  const error = Math.abs(angleModulus(waypoint.heading.value - heading));

  let conflict: Aim["conflict"];
  if (waypoint.fixTranslation && Math.hypot(dx, dy) < EPSILON) {
    conflict = "onTarget";
  } else if (waypoint.fixHeading && error > data.tolerance.value + EPSILON) {
    conflict = "misaimed";
  }
  return { direction, heading, error, conflict };
}
