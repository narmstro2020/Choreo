import { Delete } from "@mui/icons-material";
import { observer } from "mobx-react";
import { doc } from "../../../document/DocumentManager";
import { IExprRegion } from "../../../document/ExpressionStore";
import { OpenableVariablePanel } from "./PoseVariablesConfigPanel";

/** The parts to show for a region variable. */
export function regionParts(region: IExprRegion) {
  const { x, y, w, h } = region;
  return {
    typeName: "Region",
    summary:
      `(${x.value.toFixed(2)} m, ${y.value.toFixed(2)} m), ` +
      `${w.value.toFixed(2)} × ${h.value.toFixed(2)} m`,
    parts: Object.entries({ x, y, w, h })
  };
}

const RegionVariablesConfigPanel = observer(() => (
  <>
    {doc.variables.sortedRegions.map(([uuid, variable]) => (
      <OpenableVariablePanel
        key={uuid}
        {...regionParts(variable.region)}
        name={variable.name}
        setName={variable.setName}
        validateName={(name) => doc.variables.validateName(name, variable.name)}
        actionButton={() => (
          <Delete
            aria-label={`Delete ${variable.name}`}
            onClick={() => doc.variables.deleteRegion(uuid)}
          ></Delete>
        )}
      ></OpenableVariablePanel>
    ))}
  </>
));
export default RegionVariablesConfigPanel;
