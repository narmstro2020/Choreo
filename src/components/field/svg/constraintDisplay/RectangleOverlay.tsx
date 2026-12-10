import * as d3 from "d3";
import { observer } from "mobx-react";
import React, { Component } from "react";
import { IConstraintDataStore } from "../../../../document/ConstraintDataStore";
import { DataMap } from "../../../../document/ConstraintDefinitions";
import { doc } from "../../../../document/DocumentManager";
import { IHolonomicWaypointStore } from "../../../../document/HolonomicWaypointStore";

const STROKE = 0.1;
const DOT = 0.1;

type RectangleKey = "KeepInRectangle" | "KeepOutRectangle";

type Props = {
  data:
    | IConstraintDataStore<"KeepInRectangle">
    | IConstraintDataStore<"KeepOutRectangle">;
  start?: IHolonomicWaypointStore;
  end?: IHolonomicWaypointStore;
  lineColor: string;
  /** The color of the region. */
  color: string;
};
/** The draggable region of a keep-in or keep-out rectangle. */
class RectangleOverlay extends Component<Props, object> {
  idPrefix = `dragTarget-${this.props.data.type}`;
  rootRef: React.RefObject<SVGGElement | null> = React.createRef<SVGGElement>();
  componentDidMount() {
    if (this.rootRef.current) {
      // Theres probably a better way to do this
      const dragHandleDrag = d3
        .drag<SVGCircleElement, undefined>()
        .on("drag", (event) => this.dragPointTranslate(event, false, false))
        .on("start", () => {
          doc.history.startGroup(() => {});
        })
        .on("end", (_event) => {
          this.fixWidthHeight();
          doc.history.stopGroup();
        })
        .container(this.rootRef.current);
      d3.select<SVGCircleElement, undefined>(`#${this.idPrefix}`).call(
        dragHandleDrag
      );

      const dragHandleDragW = d3
        .drag<SVGCircleElement, undefined>()
        .on("drag", (event) => this.dragPointTranslate(event, true, false))
        .on("start", () => {
          doc.history.startGroup(() => {});
        })
        .on("end", (_event) => {
          this.fixWidthHeight();
          doc.history.stopGroup();
        })
        .container(this.rootRef.current);
      d3.select<SVGCircleElement, undefined>(`#${this.idPrefix}W`).call(
        dragHandleDragW
      );

      const dragHandleDragWH = d3
        .drag<SVGCircleElement, undefined>()
        .on("drag", (event) => this.dragPointTranslate(event, true, true))
        .on("start", () => {
          doc.history.startGroup(() => {});
        })
        .on("end", (_event) => {
          this.fixWidthHeight();
          doc.history.stopGroup();
        })
        .container(this.rootRef.current);
      d3.select<SVGCircleElement, undefined>(`#${this.idPrefix}WH`).call(
        dragHandleDragWH
      );

      const dragHandleDragH = d3
        .drag<SVGCircleElement, undefined>()
        .on("drag", (event) => this.dragPointTranslate(event, false, true))
        .on("start", () => {
          doc.history.startGroup(() => {});
        })
        .on("end", (_event) => {
          this.fixWidthHeight();
          doc.history.stopGroup();
        })
        .container(this.rootRef.current);
      d3.select<SVGCircleElement, undefined>(`#${this.idPrefix}H`).call(
        dragHandleDragH
      );

      const dragHandleRegion = d3
        .drag<SVGCircleElement, undefined>()
        .on("drag", (event) => this.dragRegionTranslate(event))
        .on("start", () => {
          doc.history.startGroup(() => {});
        })
        .on("end", (_event) => {
          this.fixWidthHeight();
          doc.history.stopGroup();
        })
        .container(this.rootRef.current);
      d3.select<SVGCircleElement, undefined>(`#${this.idPrefix}Region`).call(
        dragHandleRegion
      );
    }
  }

  dragPointTranslate(event: any, xOffset: boolean, yOffset: boolean) {
    const data = this.props.data;
    data.x.set(data.serialize.props.x.val + event.dx * (xOffset ? 0.0 : 1.0));
    data.y.set(data.serialize.props.y.val + event.dy * (yOffset ? 0.0 : 1.0));

    data.w.set(data.serialize.props.w.val - event.dx * (xOffset ? -1.0 : 1.0));
    data.h.set(data.serialize.props.h.val - event.dy * (yOffset ? -1.0 : 1.0));
  }

  dragRegionTranslate(event: any) {
    const data = this.props.data;

    data.x.set(data.serialize.props.x.val + event.dx);
    data.y.set(data.serialize.props.y.val + event.dy);
  }

  fixWidthHeight() {
    if (this.props.data.serialize.props.w.val < 0.0) {
      this.props.data.x.set(
        this.props.data.serialize.props.x.val +
          this.props.data.serialize.props.w.val
      );
      this.props.data.w.set(-this.props.data.serialize.props.w.val);
    }

    if (this.props.data.serialize.props.h.val < 0.0) {
      this.props.data.y.set(
        this.props.data.serialize.props.y.val +
          this.props.data.serialize.props.h.val
      );
      this.props.data.h.set(-this.props.data.serialize.props.h.val);
    }
  }

  render() {
    const data = this.props.data.serialize as DataMap[RectangleKey];
    const color = this.props.color;
    const x = data.props.x.val;
    const y = data.props.y.val;
    const w = data.props.w.val;
    const h = data.props.h.val;
    return (
      <g ref={this.rootRef}>
        {/* Fill Rect*/}
        <rect
          x={w >= 0 ? x : x + w}
          y={h >= 0 ? y : y + h}
          width={Math.abs(w)}
          height={Math.abs(h)}
          fill={color}
          fillOpacity={0.1}
          id={`${this.idPrefix}Region`}
        ></rect>
        {/*Border Rect*/}
        <rect
          x={w >= 0 ? x : x + w}
          y={h >= 0 ? y : y + h}
          width={Math.abs(w)}
          height={Math.abs(h)}
          fill={"transparent"}
          pointerEvents={"visibleStroke"}
          stroke={color}
          strokeWidth={STROKE}
          strokeOpacity={1.0}
          id={`${this.idPrefix}Region`}
        ></rect>
        {/* Corners */}
        <circle
          cx={x}
          cy={y}
          r={DOT}
          fill={color}
          fillOpacity={1.0}
          id={this.idPrefix}
        ></circle>
        <circle
          cx={x + w}
          cy={y}
          r={DOT}
          fill={color}
          fillOpacity={1.0}
          id={`${this.idPrefix}W`}
        ></circle>
        <circle
          cx={x + w}
          cy={y + h}
          r={DOT}
          fill={color}
          fillOpacity={1.0}
          id={`${this.idPrefix}WH`}
        ></circle>
        <circle
          cx={x}
          cy={y + h}
          r={DOT}
          fill={color}
          fillOpacity={1.0}
          id={`${this.idPrefix}H`}
        ></circle>
      </g>
    );
  }
}
export default observer(RectangleOverlay);
