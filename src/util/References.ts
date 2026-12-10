import type { IConstraintStore } from "../document/ConstraintStore";
import { IExpressionStore, math } from "../document/ExpressionStore";

type Expressions = { [property: string]: IExpressionStore };

// Which part of a variable each property of a constraint uses
const POSE = { x: "x", y: "y" };
const REGION_CENTER = { x: "centerX", y: "centerY" };
const REGION = { x: "x", y: "y", w: "w", h: "h" };

type Reference = {
  /** Describes what the variable is used for. */
  label: string;
  pose?: Record<string, string>;
  region: Record<string, string>;
};

const REFERENCES: { [constraint: string]: Reference | undefined } = {
  PointAt: { label: "Target", pose: POSE, region: REGION_CENTER },
  KeepInCircle: { label: "Center", pose: POSE, region: REGION_CENTER },
  KeepOutCircle: { label: "Center", pose: POSE, region: REGION_CENTER },
  KeepInRectangle: { label: "Region", region: REGION },
  KeepOutRectangle: { label: "Region", region: REGION }
};

type Data = IConstraintStore["data"];

/** How a constraint can use pose and region variables, if it can. */
export function referenceTo(data: Data): Reference | undefined {
  return REFERENCES[data.type];
}

/** The pose or region variable that sets a constraint's position, if any. */
export function referencedVariable(data: Data): string | undefined {
  const reference = referenceTo(data);
  if (reference === undefined) {
    return undefined;
  }
  const expressions = data as unknown as Expressions;
  // The variable's name, if its parts set all of the properties
  const name = expressions.x.expr.toString().split(".")[0];
  return [reference.pose, reference.region].some(
    (parts) =>
      parts !== undefined &&
      Object.entries(parts).every(
        ([property, part]) =>
          expressions[property].expr.toString().replace(/\(\)$/, "") ===
          `${name}.${part}`
      )
  )
    ? name
    : undefined;
}

/** Makes a pose or region variable set a constraint's position. */
export function setReference(
  data: Data,
  name: string,
  type: "pose" | "region"
) {
  const expressions = data as unknown as Expressions;
  for (const [property, part] of Object.entries(
    referenceTo(data)?.[type] ?? {}
  )) {
    expressions[property].set(math.parse(`${name}.${part}`));
  }
}

/** Keeps a constraint where it is, but stops a variable from setting it. */
export function clearReference(data: Data) {
  const expressions = data as unknown as Expressions;
  for (const property of Object.keys(referenceTo(data)?.region ?? {})) {
    expressions[property].set(expressions[property].value);
  }
}
