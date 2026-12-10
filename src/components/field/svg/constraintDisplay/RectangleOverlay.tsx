import * as d3 from "d3";
import { observer } from "mobx-react";
import React, { Component } from "react";
import { doc } from "../../../../document/DocumentManager";
import { IExpressionStore } from "../../../../document/ExpressionStore";

const STROKE = 0.1;
const DOT = 0.1;

type Props = {
  x: IExpressionStore;
  y: IExpressionStore;
  w: IExpressionStore;
  h: IExpressionStore;
  /** A unique name for the rectangle's elements. */
  id: string;
  color: string;
  /** Whether to prevent dragging, such as when variables set the position. */
  locked?: boolean;
};
/** A rectangle that can be moved and resized by dragging it. */
class RectangleOverlay extends Component<Props, object> {
  idPrefix = `dragTarget-${this.props.id}`;
  rootRef: React.RefObject<SVGGElement | null> = React.createRef<SVGGElement>();
  componentDidMount() {
    if (this.rootRef.current && !this.props.locked) {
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
    const { x, y, w, h } = this.props;
    x.set(x.value + event.dx * (xOffset ? 0.0 : 1.0));
    y.set(y.value + event.dy * (yOffset ? 0.0 : 1.0));

    w.set(w.value - event.dx * (xOffset ? -1.0 : 1.0));
    h.set(h.value - event.dy * (yOffset ? -1.0 : 1.0));
  }

  dragRegionTranslate(event: any) {
    const { x, y } = this.props;
    x.set(x.value + event.dx);
    y.set(y.value + event.dy);
  }

  fixWidthHeight() {
    const { x, y, w, h } = this.props;
    if (w.value < 0.0) {
      x.set(x.value + w.value);
      w.set(-w.value);
    }

    if (h.value < 0.0) {
      y.set(y.value + h.value);
      h.set(-h.value);
    }
  }

  render() {
    const { color, locked } = this.props;
    const x = this.props.x.value;
    const y = this.props.y.value;
    const w = this.props.w.value;
    const h = this.props.h.value;
    return (
      <g
        ref={this.rootRef}
        style={{ pointerEvents: locked ? "none" : undefined }}
      >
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
        {!locked && (
          <>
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
          </>
        )}
      </g>
    );
  }
}
export default observer(RectangleOverlay);
