import { observer } from "mobx-react";
import { pathSequence } from "../../../document/DocumentManager";

// Browsers enforce a minimum font size, so text is drawn large and scaled down
const LABEL_SCALE = 0.017;

/** Draws the trajectories in the path sequence. */
function FieldPathSequence() {
  const segments = pathSequence.segments.filter(
    ({ path }) => path.trajectory.samples.length >= 2
  );
  return (
    <g style={{ pointerEvents: "none" }}>
      {segments.map(({ id, path, color }) => (
        <polyline
          key={id}
          points={path.trajectory.samples
            .map(({ x, y }) => `${x},${y}`)
            .join(" ")}
          stroke={color}
          strokeWidth={0.05}
          fill="none"
        ></polyline>
      ))}
      {/* Gaps the robot would have to jump across */}
      {segments.slice(1).map(({ id, path }, i) => {
        const end = segments[i].path.trajectory.samples.at(-1)!;
        const start = path.trajectory.samples[0];
        return (
          <line
            key={id}
            x1={end.x}
            y1={end.y}
            x2={start.x}
            y2={start.y}
            stroke="red"
            strokeWidth={0.05}
            strokeDasharray="0.12 0.08"
          ></line>
        );
      })}
      {/* Numbered in the middle, since ends often overlap other paths */}
      {segments.map(({ id, path, color }) => {
        const { samples } = path.trajectory;
        const { x, y } = samples[Math.floor(samples.length / 2)];
        const number = pathSequence.segments.findIndex((s) => s.id === id) + 1;
        return (
          <g
            key={id}
            transform={`translate(${x}, ${y}) scale(${LABEL_SCALE}, ${-LABEL_SCALE})`}
          >
            <circle r={10} fill={color}></circle>
            <text
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={14}
              fontWeight="bold"
              fill="black"
            >
              {number}
            </text>
          </g>
        );
      })}
    </g>
  );
}
export default observer(FieldPathSequence);
