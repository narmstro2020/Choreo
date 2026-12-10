import {
  ArrowDownward,
  ArrowUpward,
  Close,
  Delete,
  Pause,
  WarningAmber
} from "@mui/icons-material";
import { IconButton, MenuItem, TextField, Tooltip } from "@mui/material";
import { observer } from "mobx-react";
import { useState } from "react";
import { doc, pathSequence } from "../../document/DocumentManager";
import type { SequenceSegment } from "../../document/PathSequence";
import styles from "./PathSequencePanel.module.css";

const StopInput = observer(({ segment }: { segment: SequenceSegment }) => {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft !== undefined && draft.trim() !== "") {
      pathSequence.setStop(segment.id, Number(draft));
    }
    setDraft(undefined);
  };
  return (
    <label className={styles.Stop}>
      <Pause fontSize="small" />
      Stop for
      <input
        type="text"
        inputMode="decimal"
        aria-label={`Stop after ${segment.path.name} in seconds`}
        value={draft ?? segment.stop}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setDraft(undefined);
          }
        }}
      ></input>
      s
    </label>
  );
});

const Segment = observer(
  ({
    segment,
    index,
    count
  }: {
    segment: SequenceSegment;
    index: number;
    count: number;
  }) => (
    <li>
      <div className={styles.Path}>
        <span
          className={styles.Number}
          style={{ backgroundColor: segment.color }}
        >
          {index + 1}
        </span>
        <span className={styles.Name}>{segment.path.name}</span>
        <span className={styles.Time}>{segment.duration.toFixed(2)} s</span>
        <span className={styles.Buttons}>
          <Tooltip disableInteractive title="Move Up">
            <span>
              <IconButton
                size="small"
                aria-label={`Move ${segment.path.name} up`}
                disabled={index === 0}
                onClick={() => pathSequence.move(segment.id, -1)}
              >
                <ArrowUpward fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip disableInteractive title="Move Down">
            <span>
              <IconButton
                size="small"
                aria-label={`Move ${segment.path.name} down`}
                disabled={index === count - 1}
                onClick={() => pathSequence.move(segment.id, 1)}
              >
                <ArrowDownward fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip disableInteractive title="Remove from Sequence">
            <IconButton
              size="small"
              aria-label={`Remove ${segment.path.name} from sequence`}
              onClick={() => pathSequence.remove(segment.id)}
            >
              <Delete fontSize="small" />
            </IconButton>
          </Tooltip>
        </span>
      </div>
      {index < count - 1 && <StopInput segment={segment} />}
      {segment.warnings.map((warning) => (
        <div key={warning} role="alert" className={styles.Warning}>
          <WarningAmber fontSize="small" />
          <span>{warning}</span>
        </div>
      ))}
    </li>
  )
);

/** Edits which paths are previewed together, and the stops between them. */
function PathSequencePanel() {
  const { segments, totalTime, stoppedTime } = pathSequence;
  const paths = [...doc.pathlist.paths.values()].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  return (
    <div className={styles.Panel}>
      <div className={styles.Heading}>
        PATH SEQUENCE
        <Tooltip disableInteractive title="Close">
          <IconButton
            size="small"
            aria-label="Close path sequence"
            onClick={() => pathSequence.close()}
          >
            <Close fontSize="small" />
          </IconButton>
        </Tooltip>
      </div>
      {segments.length === 0 ? (
        <div className={styles.Hint}>
          Add paths to preview them one after another. This doesn&apos;t change
          the paths.
        </div>
      ) : (
        <ol className={styles.List}>
          {segments.map((segment, i) => (
            <Segment
              key={segment.id}
              segment={segment}
              index={i}
              count={segments.length}
            />
          ))}
        </ol>
      )}
      <TextField
        select
        size="small"
        label="Add path"
        value=""
        onChange={(e) => pathSequence.add(e.target.value)}
      >
        {paths.map((path) => (
          <MenuItem key={path.uuid} value={path.uuid}>
            {path.name}
          </MenuItem>
        ))}
      </TextField>
      {segments.length > 0 && (
        <div className={styles.Total}>
          Total {totalTime.toFixed(2)} s
          {stoppedTime > 0 && ` (${stoppedTime.toFixed(2)} s stopped)`}
        </div>
      )}
    </div>
  );
}
export default observer(PathSequencePanel);
