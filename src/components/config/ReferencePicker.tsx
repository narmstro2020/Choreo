import { Divider, ListSubheader, MenuItem, TextField } from "@mui/material";
import { observer } from "mobx-react";
import { useState } from "react";
import { IConstraintStore } from "../../document/ConstraintStore";
import { doc } from "../../document/DocumentManager";
import { IExprRegion } from "../../document/ExpressionStore";
import { isNameIssueError } from "../../document/path/NameIsIdentifier";
import {
  clearReference,
  referencedVariable,
  referenceTo,
  setReference
} from "../../util/References";

// Variable names can't have spaces, so these can't be mistaken for one
const CUSTOM = "custom position";
const SAVE = "save as region";

/** Chooses a pose or region variable to set a constraint's position. */
function ReferencePicker({ constraint }: { constraint: IConstraintStore }) {
  const [newName, setNewName] = useState<string | undefined>(undefined);
  const { data } = constraint;
  const reference = referenceTo(data);
  if (reference === undefined) {
    return <></>;
  }

  const poses =
    reference.pose === undefined
      ? []
      : doc.variables.sortedPoses.map(([, { name }]) => name);
  const regions = doc.variables.sortedRegions.map(([, { name }]) => name);
  // Only rectangles have everything a region needs
  const canSave = "w" in reference.region;
  const selected = referencedVariable(data);
  const isKnown =
    selected !== undefined && [...poses, ...regions].includes(selected);

  const inOneUndo = (action: () => void) =>
    doc.history.startGroup(() => {
      try {
        action();
      } finally {
        doc.history.stopGroup();
      }
    });

  if (newName !== undefined) {
    const issue = isNameIssueError(doc.variables.validateName(newName, ""));
    const save = () => {
      if (issue !== undefined) return;
      const { x, y, w, h } = data as unknown as IExprRegion;
      inOneUndo(() => {
        doc.variables.addRegion(newName, {
          x: x.serialize,
          y: y.serialize,
          w: w.serialize,
          h: h.serialize
        });
        setReference(data, newName, "region");
      });
      setNewName(undefined);
    };
    return (
      <TextField
        autoFocus
        size="small"
        label="New region name"
        autoComplete="off"
        sx={{ marginBlock: "8px" }}
        value={newName}
        error={newName !== "" && issue !== undefined}
        helperText={
          newName !== "" && issue !== undefined
            ? issue.uiMessage
            : "Press Enter to save"
        }
        onChange={(e) => setNewName(e.target.value)}
        onBlur={() => setNewName(undefined)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") setNewName(undefined);
        }}
      ></TextField>
    );
  }

  return (
    <TextField
      select
      size="small"
      label={reference.label}
      sx={{ marginBlock: "8px" }}
      value={isKnown ? selected : CUSTOM}
      onChange={(e) => {
        const name = e.target.value;
        if (name === SAVE) {
          setNewName("");
        } else if (name === CUSTOM) {
          inOneUndo(() => clearReference(data));
        } else {
          const type = poses.includes(name) ? "pose" : "region";
          inOneUndo(() => setReference(data, name, type));
        }
      }}
    >
      <MenuItem value={CUSTOM}>Custom position</MenuItem>
      {poses.length > 0 && <ListSubheader>Poses</ListSubheader>}
      {poses.map((name) => (
        <MenuItem key={name} value={name}>
          {name}
        </MenuItem>
      ))}
      {regions.length > 0 && <ListSubheader>Regions</ListSubheader>}
      {regions.map((name) => (
        <MenuItem key={name} value={name}>
          {name}
        </MenuItem>
      ))}
      {canSave && !isKnown && <Divider />}
      {canSave && !isKnown && (
        <MenuItem value={SAVE}>Save as new region…</MenuItem>
      )}
    </TextField>
  );
}
export default observer(ReferencePicker);
