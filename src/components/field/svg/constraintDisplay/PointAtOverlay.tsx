import * as d3 from "d3";
import { observer } from "mobx-react";
import React, { Component } from "react";
import { IConstraintDataStore } from "../../../../document/ConstraintDataStore";
import { IConstraintStoreKeyed } from "../../../../document/ConstraintStore";
import { doc } from "../../../../document/DocumentManager";
import { IHolonomicWaypointStore } from "../../../../document/HolonomicWaypointStore";
import { referencedVariable } from "../../../../util/References";
import { aimAt } from "../../../../util/PointAt";

type Props = {
  constraint: IConstraintStoreKeyed<"PointAt">;
  points: IHolonomicWaypointStore[];
  lineColor: string;
};

/** Shows how the robot has to aim at a waypoint. */
const WaypointAim = observer(
  ({
    waypoint,
    data,
    lineColor
  }: {
    waypoint: IHolonomicWaypointStore;
    data: IConstraintDataStore<"PointAt">;
    lineColor: string;
  }) => {
    const { direction, heading, conflict } = aimAt(waypoint, data);
    const x = waypoint.x.value;
    const y = waypoint.y.value;
    const distance = Math.hypot(data.x.value - x, data.y.value - y);
    const color = conflict === undefined ? lineColor : "#ff8a80";
    const tolerance = data.tolerance.value;
    // Where the edges of the tolerance end
    const edges = [-tolerance, tolerance].map(
      (offset) =>
        `${x + distance * Math.cos(direction + offset)},` +
        `${y + distance * Math.sin(direction + offset)}`
    );
    const { length, width } = doc.robotConfig.bumper;
    const arrow = 0.2 * Math.min(length, width);
    return (
      <g style={{ pointerEvents: "none" }}>
        {tolerance > 0 && tolerance < Math.PI / 2 && (
          <path
            d={`M${x},${y} L${edges[0]} A${distance} ${distance} 0 0 1 ${edges[1]} Z`}
            fill={color}
            fillOpacity={0.15}
          ></path>
        )}
        <line
          x1={x}
          y1={y}
          x2={data.x.value}
          y2={data.y.value}
          stroke={color}
          strokeWidth={0.02}
          strokeDasharray="0.1 0.05"
        ></line>
        {/* Pose waypoints already show their heading */}
        {!waypoint.fixHeading && (
          <g
            transform={`translate(${x}, ${y}) rotate(${(heading * 180) / Math.PI})`}
          >
            <path
              d={doc.robotConfig.bumperSVGElement()}
              fill="none"
              stroke={color}
              strokeWidth={0.02}
              strokeDasharray="0.1 0.05"
            ></path>
            <polygon
              transform={`translate(${length / 2}, 0)`}
              points={`0,${arrow / 2} 0,${-arrow / 2} ${arrow},0`}
              fill={color}
            ></polygon>
          </g>
        )}
      </g>
    );
  }
);

class PointAtOverlay extends Component<Props, object> {
  rootRef: React.RefObject<SVGGElement | null> = React.createRef<SVGGElement>();
  componentDidMount() {
    if (this.rootRef.current) {
      const dragHandleDrag = d3
        .drag<SVGCircleElement, undefined>()
        .on("drag", (event) => this.dragPointTranslate(event))
        .on("start", () => {
          doc.history.startGroup(() => {});
        })
        .on("end", (_event) => doc.history.stopGroup())
        .container(this.rootRef.current);
      d3.select<SVGCircleElement, undefined>(`#dragTarget-pointat`).call(
        dragHandleDrag
      );
    }
  }
  dragPointTranslate(event: any) {
    // Dragging would stop the variable from setting the position
    if (referencedVariable(this.props.constraint.data) !== undefined) return;
    this.props.constraint.data.x.set(event.x);
    this.props.constraint.data.y.set(event.y);
  }
  render() {
    const { constraint, points, lineColor } = this.props;
    const { data } = constraint;
    const x = data.x.value;
    const y = data.y.value;

    const from = constraint.getStartWaypointIndex(points) ?? 0;
    const to = constraint.getEndWaypointIndex(points) ?? -1;
    // Differential drives ignore this over a range
    const aimed =
      doc.type === "Differential" && from !== to
        ? []
        : points
            .slice(Math.min(from, to), Math.max(from, to) + 1)
            .filter((point) => point.fixTranslation);
    return (
      <g ref={this.rootRef}>
        {aimed.map((point) => (
          <WaypointAim
            key={point.uuid}
            waypoint={point}
            data={data}
            lineColor={lineColor}
          ></WaypointAim>
        ))}
        <circle
          cx={x}
          cy={y}
          r={0.1}
          stroke={lineColor}
          strokeWidth={0.02}
          fill="transparent"
        ></circle>
        <circle
          id="dragTarget-pointat"
          cx={x}
          cy={y}
          r={0.2}
          stroke={lineColor}
          strokeWidth={0.02}
          fill="transparent"
        ></circle>
      </g>
    );
  }
}
export default observer(PointAtOverlay);
