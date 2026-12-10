import { observer } from "mobx-react";
import { doc } from "../../../document/DocumentManager";
import RectangleOverlay from "./constraintDisplay/RectangleOverlay";

// Browsers enforce a minimum font size, so text is drawn large and scaled down
const LABEL_SCALE = 0.017;
const COLOR = "#4cc9f0";

/** Shows the region variables, which can be dragged to edit them. */
function FieldRegions() {
  return (
    <>
      {doc.variables.sortedRegions.map(([uuid, { name, region }]) => (
        <g key={uuid}>
          <RectangleOverlay
            id={`region-${uuid}`}
            x={region.x}
            y={region.y}
            w={region.w}
            h={region.h}
            color={COLOR}
          ></RectangleOverlay>
          <text
            transform={
              `translate(${region.x.value + region.w.value / 2}, ` +
              `${region.y.value + region.h.value / 2}) ` +
              `scale(${LABEL_SCALE}, ${-LABEL_SCALE})`
            }
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={16}
            fill="white"
            style={{ pointerEvents: "none" }}
          >
            {name}
          </text>
        </g>
      ))}
    </>
  );
}
export default observer(FieldRegions);
