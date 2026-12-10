import { Add, ArrowDropDown, ArrowDropUp, Delete } from "@mui/icons-material";
import { Tooltip } from "@mui/material";
import { observer } from "mobx-react";
import React, { useState } from "react";
import { doc } from "../../../document/DocumentManager";
import {
  DimensionsExt,
  IExpressionStore,
  IExprPose
} from "../../../document/ExpressionStore";
import ExpressionInput from "../../input/ExpressionInput";
import VariableRenamingInput from "./VariableRenamingInput";
import {
  isNameIssueError,
  NameIssue
} from "../../../document/path/NameIsIdentifier";

/** Props for a variable with several parts, like a pose or region. */
type CompositeVariablePanelProps = {
  name: string;
  /** Shown in place of the parts while the panel is closed. */
  summary: string;
  /** The name and expression of each part. */
  parts: [string, IExpressionStore][];
  /** What to call the variable, such as "Pose". */
  typeName: string;
  setName: (name: string) => void;
  actionButton: () => React.JSX.Element;
  logo: () => React.JSX.Element;
  validateName: (name: string) => NameIssue | undefined;
};

const CompositeVariablePanel = observer(
  (
    props: CompositeVariablePanelProps & {
      open: boolean;
      setOpen: undefined | ((open: boolean) => void);
    }
  ) => {
    return (
      <>
        {props.logo()}

        <VariableRenamingInput
          width={doc.variables.maxNameLength + 1 + "ch"}
          key={props.name + ".name"}
          name={props.name}
          setName={(name) => props.setName(name)}
          validateName={(name) => props.validateName(name)}
        ></VariableRenamingInput>
        {/* The part that stays visible when closed. Clicking it opens/closes the panel if setOpen is defined*/}
        <span
          style={{
            display: "flex",
            flexDirection: "row",
            justifyContent: "space-between"
          }}
          onClick={() => {
            if (props.setOpen !== undefined) {
              props.setOpen(!props.open);
            }
          }}
        >
          <span>{props.summary}</span>
          <Tooltip
            disableInteractive
            title={!props.open ? `Edit ${props.typeName}` : "Close Panel"}
          >
            <span>
              {props.open && props.setOpen !== undefined ? (
                <ArrowDropUp></ArrowDropUp>
              ) : (
                <ArrowDropDown></ArrowDropDown>
              )}
            </span>
          </Tooltip>
        </span>
        {props.actionButton()}
        {props.open && (
          <>
            {props.parts.map(([part, expression]) => (
              <React.Fragment key={part}>
                <span></span>
                <ExpressionInput
                  enabled
                  maxWidthCharacters={6}
                  title={`.${part}`}
                  number={expression}
                  allowSaveAsVariable={false}
                ></ExpressionInput>
                <span></span>
              </React.Fragment>
            ))}
          </>
        )}
      </>
    );
  }
);
export const OpenableVariablePanel = observer(
  (props: Omit<CompositeVariablePanelProps, "logo">) => {
    const [open, setOpen] = useState(false);
    return (
      <CompositeVariablePanel
        open={open}
        setOpen={setOpen}
        {...props}
        logo={() => (
          <span>
            <Tooltip disableInteractive title={props.typeName}>
              {DimensionsExt[props.typeName as "Pose" | "Region"].icon()}
            </Tooltip>
          </span>
        )}
      ></CompositeVariablePanel>
    );
  }
);

type AddVariablePanelProps = Omit<
  CompositeVariablePanelProps,
  "actionButton" | "validateName"
> & {
  onAdd: () => void;
};
export const AddCompositeVariablePanel = observer(
  ({ onAdd, ...props }: AddVariablePanelProps) => {
    const validateName = (name: string) => doc.variables.validateName(name, "");
    return (
      <CompositeVariablePanel
        {...props}
        validateName={validateName}
        open={true}
        setOpen={undefined}
        actionButton={() => (
          <Add
            sx={{ color: "var(--accent-purple)" }}
            onClick={() => {
              if (isNameIssueError(validateName(props.name)) === undefined) {
                onAdd();
                props.setName("");
              }
            }}
          ></Add>
        )}
      ></CompositeVariablePanel>
    );
  }
);

/** The parts to show for a pose variable. */
export function poseParts(pose: IExprPose) {
  const { x, y, heading } = pose;
  return {
    typeName: "Pose",
    summary: `(${x.value.toFixed(2)} m, ${y.value.toFixed(2)} m, ${heading.value.toFixed(2)} rad)`,
    parts: Object.entries({ x, y, heading })
  };
}

const PoseVariablesConfigPanel = observer(() => {
  doc.variables.poses.keys();
  return (
    <>
      {doc.variables.sortedPoses.map(([uuid, variable]) => (
        <OpenableVariablePanel
          key={uuid}
          {...poseParts(variable.pose)}
          name={variable.name}
          setName={variable.setName}
          validateName={(name) =>
            doc.variables.validateName(name, variable.name)
          }
          actionButton={() => (
            <Delete onClick={() => doc.variables.deletePose(uuid)}></Delete>
          )}
        ></OpenableVariablePanel>
      ))}
    </>
  );
});
export default PoseVariablesConfigPanel;
