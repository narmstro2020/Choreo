import { Instance, getEnv, getParent, isAlive, types } from "mobx-state-tree";
import {
  ConstraintDataObjects,
  IConstraintDataStore
} from "./ConstraintDataStore";
import { ConstraintKey } from "./ConstraintDefinitions";
import { Env } from "./DocumentManager";
import { IHolonomicWaypointStore } from "./HolonomicWaypointStore";
import { findUUIDIndex, getByWaypointID } from "./path/utils";
import { angleModulus } from "../util/MathUtil";
import { Aim, aimAt } from "../util/PointAt";

// Matches HEADING_TOLERANCE in src-core/src/generation/heading.rs
const HEADING_TOLERANCE = 1e-5;

export const WaypointScope = types.union(
  types.literal("first"),
  types.literal("last"),
  types.frozen<{ uuid: string }>()
);
export type IWaypointScope = IWaypointUUIDScope | "first" | "last";
type IWaypointUUIDScope = { uuid: string };

export type IConstraintStore = Instance<typeof ConstraintStore>;

export type IConstraintStoreKeyed<K extends ConstraintKey> =
  IConstraintStore & { data: IConstraintDataStore<K> };

export const ConstraintStore = types
  .model("ConstraintStore", {
    from: WaypointScope,
    to: types.maybe(WaypointScope),
    enabled: types.boolean,
    data: types.union(...Object.values(ConstraintDataObjects)),
    uuid: types.identifier
  })
  .views((self) => ({
    getType() {
      return self.data.type;
    },
    get wptScope() {
      return self.data.def.wptScope;
    },
    get sgmtScope() {
      return self.data.def.sgmtScope;
    },
    get selected(): boolean {
      if (!isAlive(self)) {
        return false;
      }
      return self.uuid === getEnv<Env>(self).selectedSidebar();
    }
  }))
  .views((self) => ({
    getStartWaypoint(
      points: IHolonomicWaypointStore[]
    ): IHolonomicWaypointStore | undefined {
      const startScope = self.from;
      return getByWaypointID(startScope, points);
    },
    getEndWaypoint(
      points: IHolonomicWaypointStore[]
    ): IHolonomicWaypointStore | undefined {
      const scope = self.to ?? self.from;
      return getByWaypointID(scope, points);
    }
  }))
  .views((self) => ({
    getStartWaypointIndex(
      points: IHolonomicWaypointStore[]
    ): number | undefined {
      const waypoint = self.getStartWaypoint(points);
      if (waypoint === undefined) return undefined;
      return findUUIDIndex(waypoint.uuid, points);
    },
    getEndWaypointIndex(points: IHolonomicWaypointStore[]): number | undefined {
      const waypoint = self.getEndWaypoint(points);
      if (waypoint === undefined) return undefined;
      return findUUIDIndex(waypoint.uuid, points);
    },

    /**
     * Explains the conflict if this prevents the robot from rotating between
     * pose waypoints. Swerve drives allow this if the headings are the same.
     * Matches the check in src-core/src/generation/heading.rs.
     */
    headingConflict(points: IHolonomicWaypointStore[]): string | undefined {
      if (!self.enabled || self.data.type !== "MaxAngularVelocity") {
        return undefined;
      }
      const { max } = (self as IConstraintStoreKeyed<"MaxAngularVelocity">)
        .data;
      const from = this.getStartWaypointIndex(points);
      const to = this.getEndWaypointIndex(points);
      if (max.value !== 0 || from === undefined || to === undefined) {
        return undefined;
      }
      const poses = points
        .map((point, index) => ({ point, index }))
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .filter(({ point }) => point.fixHeading);
      if (getEnv<Env>(self).driveType() === "Differential") {
        if (poses.length < 2) return undefined;
        return (
          `Max Angular Velocity is 0, but waypoints ${poses[0].index + 1} and ` +
          `${poses[1].index + 1} are both Pose waypoints. Only swerve drives ` +
          `support this`
        );
      }
      const conflict = poses.find(
        ({ point }) =>
          Math.abs(
            angleModulus(point.heading.value - poses[0].point.heading.value)
          ) > HEADING_TOLERANCE
      );
      if (conflict === undefined) return undefined;
      return (
        `Max Angular Velocity is 0, but waypoints ${poses[0].index + 1} and ` +
        `${conflict.index + 1} have different headings`
      );
    },

    /**
     * Finds how each waypoint in range has to aim if this is a Point At
     * constraint that has an effect.
     */
    aims(
      points: IHolonomicWaypointStore[]
    ): { point: IHolonomicWaypointStore; index: number; aim: Aim }[] {
      if (!self.enabled || self.data.type !== "PointAt") {
        return [];
      }
      const { data } = self as IConstraintStoreKeyed<"PointAt">;
      const from = this.getStartWaypointIndex(points);
      const to = this.getEndWaypointIndex(points);
      if (
        from === undefined ||
        to === undefined ||
        (from !== to && getEnv<Env>(self).driveType() === "Differential")
      ) {
        return [];
      }
      return points
        .map((point, index) => ({ point, index, aim: aimAt(point, data) }))
        .slice(Math.min(from, to), Math.max(from, to) + 1);
    },

    /** Finds the Pose waypoints that a Point At constraint needs to turn. */
    misaimedWaypoints(points: IHolonomicWaypointStore[]) {
      return this.aims(points).filter(({ aim }) => aim.conflict === "misaimed");
    },

    /**
     * Explains which waypoints can't satisfy this if it's a Point At
     * constraint. Matches the checks in src-core/src/generation/heading.rs.
     */
    pointAtIssues(points: IHolonomicWaypointStore[]): string[] {
      if (!self.enabled || self.data.type !== "PointAt") {
        return [];
      }
      const { data } = self as IConstraintStoreKeyed<"PointAt">;
      const from = this.getStartWaypointIndex(points);
      const to = this.getEndWaypointIndex(points);
      if (from === undefined || to === undefined) {
        return [];
      }
      if (from !== to && getEnv<Env>(self).driveType() === "Differential") {
        return [
          "Differential drives ignore Point At over a range. Apply it to a single waypoint instead"
        ];
      }
      const degrees = (radians: number) =>
        `${((radians * 180) / Math.PI).toFixed(1)}°`;
      return this.aims(points).flatMap(({ index: i, aim }) => {
        const { conflict, error } = aim;
        if (conflict === "onTarget") {
          return [`Waypoint ${i + 1} is on top of the target`];
        }
        if (conflict === "misaimed") {
          return [
            `Waypoint ${i + 1} is a Pose waypoint aimed ${degrees(error)} ` +
              `away from the target, but the tolerance is ` +
              degrees(data.tolerance.value)
          ];
        }
        return [];
      });
    },

    issues(points: IHolonomicWaypointStore[]) {
      const startWaypoint = self.getStartWaypoint(points);
      const endWaypoint = self.getEndWaypoint(points);
      const issueText = [];

      if (self.to !== undefined) {
        if (startWaypoint === undefined || endWaypoint === undefined) {
          issueText.push("Constraint refers to missing waypoint(s)");
        }
      } else {
        if (startWaypoint === undefined) {
          issueText.push("Constraint refers to missing waypoint");
        }
      }
      const headingConflict = this.headingConflict(points);
      if (headingConflict !== undefined) {
        issueText.push(headingConflict);
      }
      issueText.push(...this.pointAtIssues(points));
      return issueText;
    }
  }))
  .actions((self) => ({
    afterCreate() {},
    setFrom(from: IWaypointScope) {
      self.from = from;
    },
    setTo(to?: IWaypointScope) {
      self.to = to;
    },
    setSelected(selected: boolean) {
      if (selected && !self.selected) {
        getEnv<Env>(self).select(
          getParent<IConstraintStore[]>(self)?.find(
            (point) => self.uuid == point.uuid
          )
        );
      }
    },
    setEnabled(enabled: boolean) {
      self.enabled = enabled;
    }
  }));
