import { observer } from "mobx-react";
import React from "react";
import {
  ConstraintDataTypeMap,
  ConstraintKey
} from "../../../../document/ConstraintDefinitions";
import { IConstraintStoreKeyed } from "../../../../document/ConstraintStore";
import { doc } from "../../../../document/DocumentManager";
import FieldConstraintRangeLayer from "./FieldConstraintRangeLayer";
import KeepInCircleOverlay from "./KeepInCircleOverlay";
import RectangleOverlay from "./RectangleOverlay";
import PointAtOverlay from "./PointAtOverlay";
import KeepOutCircleOverlay from "./KeepOutCircleOverlay";
import { IHolonomicWaypointStore } from "../../../../document/HolonomicWaypointStore";
import KeepInLaneOverlay from "./KeepInLaneOverlay";
import { referencedVariable } from "../../../../util/References";

export type OverlayProps<K extends keyof ConstraintDataTypeMap> = {
  data: IConstraintStoreKeyed<K>;
  start: IHolonomicWaypointStore;
  end: IHolonomicWaypointStore;
  points: IHolonomicWaypointStore[];
  lineColor: string;
};
const overlays = {
  PointAt: (props: OverlayProps<"PointAt">) => (
    <PointAtOverlay
      constraint={props.data}
      points={props.points}
      lineColor={props.lineColor}
    ></PointAtOverlay>
  ),
  KeepInCircle: (props: OverlayProps<"KeepInCircle">) => (
    <KeepInCircleOverlay
      data={props.data.data}
      start={props.start}
      end={props.end}
      lineColor={props.lineColor}
    ></KeepInCircleOverlay>
  ),
  KeepInRectangle: (props: OverlayProps<"KeepInRectangle">) => {
    const { x, y, w, h } = props.data.data;
    const locked = referencedVariable(props.data.data) !== undefined;
    return (
      <RectangleOverlay
        // Dragging is set up when this mounts
        key={`KeepInRectangle${locked}`}
        id="KeepInRectangle"
        x={x}
        y={y}
        w={w}
        h={h}
        color="green"
        locked={locked}
      ></RectangleOverlay>
    );
  },
  KeepInLane: (props: OverlayProps<"KeepInLane">) => (
    <KeepInLaneOverlay
      data={props.data.data}
      start={props.start}
      end={props.end}
    ></KeepInLaneOverlay>
  ),
  KeepOutCircle: (props: OverlayProps<"KeepOutCircle">) => (
    <KeepOutCircleOverlay
      data={props.data.data}
      start={props.start}
      end={props.end}
      lineColor={props.lineColor}
    ></KeepOutCircleOverlay>
  ),
  KeepOutRectangle: (props: OverlayProps<"KeepOutRectangle">) => {
    const { x, y, w, h } = props.data.data;
    const locked = referencedVariable(props.data.data) !== undefined;
    return (
      <RectangleOverlay
        // Dragging is set up when this mounts
        key={`KeepOutRectangle${locked}`}
        id="KeepOutRectangle"
        x={x}
        y={y}
        w={w}
        h={h}
        color="red"
        locked={locked}
      ></RectangleOverlay>
    );
  },
  StopPoint: () => <></>,
  MaxAcceleration: () => <></>,
  MaxVelocity: () => <></>,
  MaxAngularVelocity: () => <></>
} satisfies {
  [K in ConstraintKey]: (props: OverlayProps<K>) => React.JSX.Element;
};
type Props = {
  constraint?: IConstraintStoreKeyed<ConstraintKey>;
  points: IHolonomicWaypointStore[];
  lineColor: string;
};
function FieldConstraintDisplayLayer(props: Props) {
  const constraint = props.constraint;
  if (constraint === undefined) {
    return <></>;
  }
  const startIndex = constraint.getStartWaypointIndex(props.points);
  const endIndex = constraint.getEndWaypointIndex(props.points);
  const overlayProps = {
    data: constraint,
    start: constraint.getStartWaypoint(props.points),
    end: constraint.getEndWaypoint(props.points),
    points: props.points,
    lineColor: props.lineColor
  };
  if (startIndex === undefined) {
    return <></>;
  }
  return (
    <g>
      <FieldConstraintRangeLayer
        points={doc.pathlist.activePath.params.waypoints}
        start={startIndex}
        end={endIndex}
        lineColor={props.lineColor}
        id="display"
      ></FieldConstraintRangeLayer>
      {overlays[constraint.data.type](
        // @ts-expect-error can't cast the constraint as the proper type.
        overlayProps
      )}
    </g>
  );
}
export default observer(FieldConstraintDisplayLayer);
