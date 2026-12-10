import { IconButton, Popover, TextField, Tooltip } from "@mui/material";
import { observer } from "mobx-react";
import { useRef, useState } from "react";
import VariableIcon from "../../assets/Variable";
import { doc } from "../../document/DocumentManager";
import {
  DimensionsExt,
  IExpressionStore,
  math
} from "../../document/ExpressionStore";
import { isNameIssueError } from "../../document/path/NameIsIdentifier";
import styles from "./InputList.module.css";

type Props = {
  /** The expression to save, which then becomes a reference to the variable */
  expression: IExpressionStore;
  disabled: boolean;
};

function SaveAsVariableButton({ expression, disabled }: Props) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  const issue = isNameIssueError(doc.variables.validateName(name, ""));
  // Keep the space reserved so that fields stay aligned with each other
  const hidden = disabled || expression.isVariableReference;

  function submit() {
    if (issue !== undefined) return;
    doc.history.startGroup(() => {
      try {
        doc.variables.add(name, expression.serialize, expression.dimension);
        expression.set(math.parse(name));
      } finally {
        doc.history.stopGroup();
      }
    });
    setOpen(false);
  }

  return (
    // Events from the popover bubble through here, despite it being a portal.
    // Don't let them reach draggable or selectable parents.
    <span
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ display: "flex", visibility: hidden ? "hidden" : "visible" }}
    >
      <Tooltip disableInteractive title="Save as variable">
        <IconButton
          ref={buttonRef}
          className={styles.SaveAsVariable}
          aria-label="Save as variable"
          size="small"
          sx={{ padding: 0, margin: 0, marginInline: 0, width: 20, height: 20 }}
          onClick={() => {
            setName("");
            setOpen(true);
          }}
        >
          <VariableIcon></VariableIcon>
        </IconButton>
      </Tooltip>
      <Popover
        open={open}
        anchorEl={() => buttonRef.current}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <TextField
          autoFocus
          size="small"
          variant="standard"
          sx={{ margin: "8px", width: "24ch" }}
          label={`Save ${DimensionsExt[expression.dimension].name} as`}
          placeholder="Variable name"
          value={name}
          error={name !== "" && issue !== undefined}
          helperText={
            name !== "" && issue !== undefined
              ? issue.uiMessage
              : "Press Enter to save"
          }
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          autoComplete="off"
        ></TextField>
      </Popover>
    </span>
  );
}
export default observer(SaveAsVariableButton);
