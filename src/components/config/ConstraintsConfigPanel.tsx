import { Button, Tooltip } from "@mui/material";
import { observer } from "mobx-react";
import { Component } from "react";
import { isExpr } from "../../document/schema/DocumentTypes";
import { IConstraintStore } from "../../document/ConstraintStore";
import { doc } from "../../document/DocumentManager";
import { IHolonomicWaypointStore } from "../../document/HolonomicWaypointStore";
import BooleanInput from "../input/BooleanInput";
import ExpressionInput from "../input/ExpressionInput";
import ExpressionInputList from "../input/ExpressionInputList";
import ReferencePicker from "./ReferencePicker";
import ScopeSlider from "./ScopeSlider";
import styles from "./WaypointConfigPanel.module.css";

type Props = {
  constraint: IConstraintStore;
  points: IHolonomicWaypointStore[];
};

type State = object;

class ConstraintsConfigPanel extends Component<Props, State> {
  state = {};

  aimWaypoints() {
    const { constraint, points } = this.props;
    doc.history.startGroup(() => {
      try {
        for (const { point, aim } of constraint.misaimedWaypoints(points)) {
          point.heading.set(aim.heading);
        }
      } finally {
        doc.history.stopGroup();
      }
    });
  }

  render() {
    const constraint = this.props.constraint;
    const definition = constraint.data.def;
    const isSegmentConstraint = definition.sgmtScope;
    const points = this.props.points;
    let startIndex =
      (this.props.constraint.getStartWaypointIndex(points) ?? 0) + 1;
    let endIndex = (this.props.constraint.getEndWaypointIndex(points) ?? 0) + 1;

    const pointcount = points.length;
    if (this.props.constraint.from === "first") {
      startIndex = 0;
    }
    if (this.props.constraint.from === "last") {
      startIndex = pointcount + 1;
    }
    if (this.props.constraint.to === "last") {
      endIndex = pointcount + 1;
    }
    if (this.props.constraint.to === "first") {
      endIndex = 0;
    }

    return (
      <div
        className={styles.WaypointPanel}
        style={{
          // Grow to fit long expressions
          minWidth: `min(80%, max(300px, calc(${pointcount} * 3ch + 8ch)))`,
          maxWidth: "80%"
        }}
      >
        <ScopeSlider
          isRange={isSegmentConstraint}
          startIndex={startIndex}
          endIndex={endIndex}
          setRange={(selection) => {
            const lastIdx = pointcount + 1;

            const scope = selection.map((idx) => {
              if (idx == 0) {
                return "first";
              } else if (idx == lastIdx) {
                return "last";
              } else {
                return { uuid: points[idx - 1]?.uuid ?? "" };
              }
            });
            this.props.constraint.setFrom(scope[0]);
            this.props.constraint.setTo(scope[1]);
          }}
          points={points}
        ></ScopeSlider>

        <ReferencePicker
          key={constraint.uuid}
          constraint={constraint}
        ></ReferencePicker>
        <ExpressionInputList>
          {Object.entries(definition.properties).map((entry) => {
            const [key, propdef] = entry;
            const setterName =
              "set" + key.charAt(0).toUpperCase() + key.slice(1);
            if (isExpr(propdef.defaultVal)) {
              return (
                <ExpressionInput
                  key={key}
                  title={propdef.name}
                  enabled={true}
                  //@ts-expect-error TS doesn't acknowledge that default value being array means this is an expr
                  number={constraint.data[key]}
                  titleTooltip={propdef.description}
                />
              );
            } else if (typeof propdef.defaultVal === "boolean") {
              return (
                <BooleanInput
                  key={key}
                  title={propdef.name}
                  enabled={true}
                  // @ts-expect-error TS doesn't acknowledge that default value being boolean means this is boolean
                  value={constraint.data[key]}
                  // @ts-expect-error TS doesn't know setterName matches the typing
                  setValue={(v) => constraint.data[setterName](v)}
                  titleTooltip={propdef.description}
                ></BooleanInput>
              );
            }
          })}
        </ExpressionInputList>
        {constraint.issues(points).map((issue) => (
          <span
            key={issue}
            role="alert"
            style={{
              color: "#ff8a80",
              fontSize: "0.8em",
              paddingTop: "4px",
              // Wrap to the width of the panel instead of widening it
              width: 0,
              minWidth: "100%"
            }}
          >
            {issue}
          </span>
        ))}
        {constraint.misaimedWaypoints(points).length > 0 && (
          <Tooltip
            disableInteractive
            title="Change the headings of the Pose waypoints outside of the tolerance to aim exactly at the target"
          >
            <Button
              size="small"
              variant="outlined"
              sx={{ marginTop: "8px" }}
              onClick={() => this.aimWaypoints()}
            >
              Aim waypoints at target
            </Button>
          </Tooltip>
        )}
      </div>
    );
  }
}
export default observer(ConstraintsConfigPanel);
