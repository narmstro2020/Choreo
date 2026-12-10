import { comparer, makeAutoObservable, reaction, runInAction } from "mobx";
import LocalStorageKeys from "../util/LocalStorageKeys";
import { angleModulus, Pose, sample } from "../util/MathUtil";
import type { IDocumentStore } from "./DocumentModel";
import type { IHolonomicPathStore } from "./path/HolonomicPathStore";
import type { DifferentialSample, SwerveSample } from "./schema/DocumentTypes";
import type { IUIStateStore } from "./UIStateStore";

// How much two paths can differ where they join before it's worth a warning
const MAX_DISTANCE = 0.05; // m
const MAX_ANGLE = (3 * Math.PI) / 180; // rad
const MAX_SPEED_CHANGE = 0.1; // m/s
const MAX_ANG_VEL_CHANGE = 0.1; // rad/s

const COLORS = [
  "#ffd166",
  "#4cc9f0",
  "#80ed99",
  "#f78cfb",
  "#ff9f5a",
  "#c3b6ff"
];

type Step = {
  id: string;
  pathUUID: string;
  /** How long to stop after the path, in seconds. */
  stop: number;
};

export type SequenceSegment = {
  id: string;
  path: IHolonomicPathStore;
  color: string;
  /** When the path starts, in seconds since the start of the sequence. */
  start: number;
  /** How long the path takes, in seconds. */
  duration: number;
  /** How long to stop after the path, in seconds. 0 for the last path. */
  stop: number;
  /** Problems with the path, or with how it joins the next one. */
  warnings: string[];
};

type SavedStep = { path: string; stop: number };

function velocity(s: SwerveSample | DifferentialSample): [number, number] {
  if ("vx" in s) {
    return [s.vx, s.vy];
  }
  const speed = (s.vl + s.vr) / 2;
  return [speed * Math.cos(s.heading), speed * Math.sin(s.heading)];
}

function joinWarnings(
  path: IHolonomicPathStore,
  next: IHolonomicPathStore,
  stop: number
): string[] {
  const warnings: string[] = [];
  const end = path.trajectory.samples.at(-1);
  const start = next.trajectory.samples.at(0);
  if (end === undefined || start === undefined) {
    return warnings;
  }

  const distance = Math.hypot(start.x - end.x, start.y - end.y);
  const angle = Math.abs(angleModulus(start.heading - end.heading));
  const jumps: string[] = [];
  if (distance > MAX_DISTANCE) {
    jumps.push(`${distance.toFixed(2)} m away`);
  }
  if (angle > MAX_ANGLE) {
    jumps.push(`turned ${((angle * 180) / Math.PI).toFixed(0)}°`);
  }
  if (jumps.length > 0) {
    warnings.push(
      `${next.name} starts ${jumps.join(" and ")} from where ${path.name} ends`
    );
  }

  const [endVx, endVy] = velocity(end);
  const [startVx, startVy] = velocity(start);
  if (stop > 0) {
    const isMoving = (vx: number, vy: number, omega: number) =>
      Math.hypot(vx, vy) > MAX_SPEED_CHANGE ||
      Math.abs(omega) > MAX_ANG_VEL_CHANGE;
    if (isMoving(endVx, endVy, end.omega)) {
      warnings.push(`${path.name} is still moving when it ends`);
    }
    if (isMoving(startVx, startVy, start.omega)) {
      warnings.push(`${next.name} is already moving when it starts`);
    }
  } else if (
    Math.hypot(startVx - endVx, startVy - endVy) > MAX_SPEED_CHANGE ||
    Math.abs(start.omega - end.omega) > MAX_ANG_VEL_CHANGE
  ) {
    warnings.push(
      `${next.name} doesn't start at the velocity ${path.name} ends at`
    );
  }
  return warnings;
}

/**
 * Previews several paths played one after another, with optional stops between
 * them.
 *
 * This only affects what's displayed. It isn't part of the project file, so
 * it's remembered in local storage instead.
 */
export class PathSequence {
  isOpen = false;
  private steps: Step[] = [];

  constructor(
    private readonly doc: IDocumentStore,
    private readonly uiState: IUIStateStore
  ) {
    makeAutoObservable<PathSequence, "doc" | "uiState">(this, {
      doc: false,
      uiState: false,
      open: false
    });

    // Go back to editing when the user selects something to edit
    reaction(
      () => [
        doc.pathlist.activePathUUID,
        doc.selectedSidebarItem,
        uiState.selectedNavbarItem
      ],
      () => this.close(),
      { equals: comparer.shallow }
    );

    // The delay skips the states in between while a project is being opened
    reaction(
      () => ({ key: this.projectKey, steps: this.serialize }),
      ({ key, steps }) => this.save(key, steps),
      { delay: 100, equals: comparer.structural }
    );
  }

  get segments(): SequenceSegment[] {
    const steps = this.steps.flatMap((step) => {
      const path = this.doc.pathlist.paths.get(step.pathUUID);
      // Deleted paths are kept in `steps` so undoing the deletion restores them
      return path === undefined ? [] : [{ ...step, path }];
    });

    let start = 0;
    return steps.map(({ id, path, ...step }, i) => {
      const next = steps[i + 1]?.path;
      const duration = path.trajectory.getTotalTimeSeconds();
      const stop = next === undefined ? 0 : step.stop;

      const warnings: string[] = [];
      if (path.trajectory.samples.length < 2) {
        warnings.push(`${path.name} hasn't been generated`);
      } else if (!path.ui.upToDate) {
        warnings.push(`${path.name} has changed since it was generated`);
      }
      if (next !== undefined) {
        warnings.push(...joinWarnings(path, next, stop));
      }

      const segment = {
        id,
        path,
        color: COLORS[i % COLORS.length],
        start,
        duration,
        stop,
        warnings
      };
      start += duration + stop;
      return segment;
    });
  }

  get totalTime(): number {
    const last = this.segments.at(-1);
    return last === undefined ? 0 : last.start + last.duration;
  }

  get stoppedTime(): number {
    return this.segments.reduce((total, { stop }) => total + stop, 0);
  }

  /** Returns the robot's pose at a time since the start of the sequence. */
  poseAt(time: number): Pose | undefined {
    const segments = this.segments.filter(
      ({ path }) => path.trajectory.samples.length >= 2
    );
    const segment =
      segments.findLast(({ start }) => start <= time) ?? segments.at(0);
    // Times past the end of the path, like during stops, give its last pose
    return (
      segment && sample(time - segment.start, segment.path.trajectory.samples)
    );
  }

  // This isn't one action, since clearing the selection has to trigger the
  // reaction that closes the sequence before it opens
  open() {
    this.doc.setSelectedSidebarItem(undefined);
    this.uiState.setSelectedNavbarItem(-1);
    this.uiState.setPathAnimationTimestamp(0);
    runInAction(() => (this.isOpen = true));
  }

  close() {
    if (this.isOpen) {
      this.isOpen = false;
      this.uiState.setPathAnimationTimestamp(0);
    }
  }

  add(pathUUID: string) {
    this.steps.push({ id: crypto.randomUUID(), pathUUID, stop: 0 });
  }

  remove(id: string) {
    this.steps = this.steps.filter((step) => step.id !== id);
  }

  /** Swaps a path with the one displayed before (-1) or after (1) it. */
  move(id: string, direction: -1 | 1) {
    const ids = this.segments.map((segment) => segment.id);
    const otherId = ids[ids.indexOf(id) + direction];
    const a = this.steps.findIndex((step) => step.id === id);
    const b = this.steps.findIndex((step) => step.id === otherId);
    if (a !== -1 && b !== -1) {
      const step = this.steps[a];
      this.steps[a] = this.steps[b];
      this.steps[b] = step;
    }
  }

  setStop(id: string, seconds: number) {
    const step = this.steps.find((step) => step.id === id);
    if (step !== undefined && Number.isFinite(seconds) && seconds >= 0) {
      step.stop = seconds;
    }
  }

  clear() {
    this.steps = [];
    this.close();
  }

  /** Loads the sequence last used with the current project. */
  load() {
    this.clear();
    if (this.projectKey === undefined) {
      return;
    }
    const saved = this.readSaved()[this.projectKey];
    if (!Array.isArray(saved)) {
      return;
    }
    // Paths get new UUIDs every time a project is opened
    const paths = [...this.doc.pathlist.paths.values()];
    this.steps = saved.flatMap(({ path: name, stop }) => {
      const path = paths.find((path) => path.name === name);
      return path === undefined
        ? []
        : [
            {
              id: crypto.randomUUID(),
              pathUUID: path.uuid,
              stop: Number.isFinite(stop) && stop >= 0 ? stop : 0
            }
          ];
    });
  }

  private get projectKey(): string | undefined {
    const { projectDir, projectName } = this.uiState;
    return this.uiState.hasSaveLocation
      ? JSON.stringify([projectDir, projectName])
      : undefined;
  }

  private get serialize(): SavedStep[] {
    return this.steps.flatMap(({ pathUUID, stop }) => {
      const path = this.doc.pathlist.paths.get(pathUUID);
      return path === undefined ? [] : [{ path: path.name, stop }];
    });
  }

  private readSaved(): Record<string, SavedStep[]> {
    try {
      const saved = localStorage.getItem(LocalStorageKeys.PATH_SEQUENCES);
      return JSON.parse(saved ?? "{}") ?? {};
    } catch {
      return {};
    }
  }

  private save(key: string | undefined, steps: SavedStep[]) {
    if (key === undefined) {
      return;
    }
    const saved = this.readSaved();
    if (steps.length > 0) {
      saved[key] = steps;
    } else {
      delete saved[key];
    }
    localStorage.setItem(
      LocalStorageKeys.PATH_SEQUENCES,
      JSON.stringify(saved)
    );
  }
}
