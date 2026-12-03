import { useState, type ReactElement } from "react";
import {
  CODE_OPS,
  isReusedOnly,
  moveStep,
  newStep,
  sameSteps,
  shortId,
  stepId,
  stepOp,
  stepRefs,
  type Step,
} from "./steps";

interface Props {
  /** The steps of the panel's revision, as they ran or will run; empty before there is a screen. */
  saved: Step[];
  /** Whether the saved plan has run: a plan runs once, and a change to it runs as a new version. */
  hasRun: boolean;
  /** Whether a plan can run now: nothing else is planning or running. */
  canRun: boolean;
  /** Run the edited steps, or the saved plan as it is when null. */
  onRun: (edited: Step[] | null) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isScalarList(value: unknown): value is (string | number)[] {
  return (
    Array.isArray(value) &&
    value.every((v) => typeof v === "string" || typeof v === "number")
  );
}

/** JSON as it reads best: on one line when short, else laid out. */
function jsonText(value: unknown): string {
  const flat = JSON.stringify(value);
  return flat.length <= 36 ? flat : JSON.stringify(value, null, 2);
}

function lines(value: unknown): number {
  return jsonText(value).split("\n").length;
}

/** A JSON value typed as text: kept as typed while it does not parse, and set once it does. */
function JsonField({
  label,
  value,
  rows,
  onChange,
}: {
  label: string;
  value: unknown;
  rows: number;
  onChange: (value: unknown) => void;
}): ReactElement {
  const [typed, setTyped] = useState(() => jsonText(value));
  const [bad, setBad] = useState(false);
  return (
    <textarea
      className={`sc-input sc-ed-text sc-mono${bad ? " sc-ed-bad" : ""}`}
      aria-label={label}
      aria-invalid={bad}
      title={
        bad ? "Not valid JSON: the step keeps its last valid value." : undefined
      }
      rows={rows}
      spellCheck={false}
      value={typed}
      onChange={(event) => {
        setTyped(event.target.value);
        try {
          onChange(JSON.parse(event.target.value));
          setBad(false);
        } catch {
          setBad(true);
        }
      }}
    />
  );
}

/** One param of a step, edited as its value reads: text, a number, a yes/no, a list, or JSON. */
function ParamField({
  name,
  value,
  onChange,
}: {
  name: string;
  value: unknown;
  onChange: (value: unknown) => void;
}): ReactElement {
  let input: ReactElement;
  let wide = false;
  if (typeof value === "boolean") {
    input = (
      <input
        type="checkbox"
        aria-label={name}
        checked={value}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  } else if (typeof value === "number") {
    input = (
      <input
        className="sc-input sc-mono"
        aria-label={name}
        inputMode="decimal"
        defaultValue={String(value)}
        onChange={(event) => {
          const n = Number(event.target.value);
          if (event.target.value.trim() !== "" && Number.isFinite(n))
            onChange(n);
        }}
      />
    );
  } else if (
    typeof value === "string" &&
    (name === "sql" || value.length > 60 || value.includes("\n"))
  ) {
    wide = true;
    input = (
      <textarea
        className={`sc-input sc-ed-text${name === "sql" ? " sc-mono" : ""}`}
        aria-label={name}
        rows={name === "sql" ? 8 : 3}
        spellCheck={name !== "sql"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else if (typeof value === "string") {
    input = (
      <input
        className="sc-input"
        aria-label={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else if (isScalarList(value) && value.length > 0) {
    const numbers = value.every((v) => typeof v === "number");
    input = (
      <input
        className="sc-input"
        aria-label={name}
        defaultValue={value.join(", ")}
        onChange={(event) => {
          const items = event.target.value
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean);
          onChange(numbers ? items.map(Number).filter(Number.isFinite) : items);
        }}
      />
    );
  } else {
    wide = lines(value) > 1;
    input = (
      <JsonField
        label={name}
        value={value}
        rows={Math.min(8, lines(value))}
        onChange={onChange}
      />
    );
  }
  return (
    <label className={wide ? "sc-ed-param sc-ed-param-wide" : "sc-ed-param"}>
      <span className="sc-ed-param-name">{name}</span>
      {input}
    </label>
  );
}

function StepBlock({
  step,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  step: Step;
  index: number;
  count: number;
  onChange: (step: Step) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}): ReactElement {
  const [asJson, setAsJson] = useState(false);
  const id = stepId(step);
  const name = shortId(id);
  const op = stepOp(step);
  const refs = stepRefs(step);
  const params = isRecord(step.params) ? step.params : {};
  const agent = isRecord(step.agent) ? step.agent : {};
  const reused = isReusedOnly(step);
  const setParam = (key: string, value: unknown): void =>
    onChange({ ...step, params: { ...params, [key]: value } });
  const setAgent = (key: string, value: unknown): void => {
    const next = { ...agent };
    if (value === "" || value === undefined) delete next[key];
    else next[key] = value;
    onChange({ ...step, agent: next });
  };

  let body: ReactElement;
  if (reused) {
    body = <p className="sc-ed-note">Reused as an earlier run left it.</p>;
  } else if (asJson) {
    body = (
      <JsonField
        label={`${name} as JSON`}
        value={step}
        rows={Math.min(18, lines(step))}
        onChange={(value) => {
          if (isRecord(value)) onChange(value);
        }}
      />
    );
  } else if (op === "agent") {
    body = (
      <div className="sc-step-body">
        <ParamField
          name="instruction"
          value={typeof step.instruction === "string" ? step.instruction : ""}
          onChange={(v) => onChange({ ...step, instruction: v })}
        />
        <ParamField
          name="output_schema"
          value={step.output_schema ?? { answer: "string" }}
          onChange={(v) => onChange({ ...step, output_schema: v })}
        />
        <label className="sc-ed-param">
          <span className="sc-ed-param-name">model</span>
          <input
            className="sc-input sc-mono"
            aria-label="model"
            placeholder="default"
            value={typeof agent.model === "string" ? agent.model : ""}
            onChange={(event) => setAgent("model", event.target.value.trim())}
          />
        </label>
        <label className="sc-ed-check">
          <input
            type="checkbox"
            checked={agent.verify !== false}
            onChange={(event) => setAgent("verify", event.target.checked)}
          />
          verify each answer
        </label>
      </div>
    );
  } else {
    body = (
      <div className="sc-step-body">
        {Object.entries(params).map(([key, value]) => (
          <ParamField
            key={key}
            name={key}
            value={value}
            onChange={(v) => setParam(key, v)}
          />
        ))}
        {Object.keys(params).length === 0 && (
          <p className="sc-ed-note">No params yet: add them as JSON.</p>
        )}
      </div>
    );
  }

  return (
    <li className={`sc-step sc-step-${op === "agent" ? "agent" : "code"}`}>
      <div className="sc-step-head">
        <span className="sc-step-n">{index + 1}</span>
        <span className="sc-step-id" title={id}>
          {name}
        </span>
        <span className="sc-step-op">{reused ? "ran earlier" : op}</span>
        <span className="sc-step-tools">
          <button
            type="button"
            className="sc-icon-btn"
            aria-label={`Move ${name} up`}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="sc-icon-btn"
            aria-label={`Move ${name} down`}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            ↓
          </button>
          {!reused && (
            <button
              type="button"
              className={`sc-icon-btn${asJson ? " sc-on" : ""}`}
              aria-pressed={asJson}
              onClick={() => setAsJson(!asJson)}
            >
              JSON
            </button>
          )}
          <button
            type="button"
            className="sc-icon-btn"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
          >
            ×
          </button>
        </span>
      </div>
      {refs.length > 0 && (
        <div className="sc-step-refs">reads {refs.map(shortId).join(", ")}</div>
      )}
      {body}
    </li>
  );
}

/** The plan as Research Core runs it: each step, its op, what it reads, and its params, edited in place. */
export function PlanEditor({
  saved,
  hasRun,
  canRun,
  onRun,
}: Props): ReactElement {
  const [steps, setSteps] = useState<Step[]>(saved);
  const [undos, setUndos] = useState(0);
  const [addOp, setAddOp] = useState<string>("compute");
  const changed = !sameSteps(steps, saved);

  return (
    <aside className="sc-editor" aria-label="Plan">
      <div className="sc-ed-scroll" key={undos}>
        {steps.length === 0 ? (
          <p className="sc-ed-empty">
            Ask for a screen in the room’s chat box: its steps show here to
            edit.
          </p>
        ) : (
          <ol className="sc-steps">
            {steps.map((step, idx) => (
              <StepBlock
                key={`${idx}:${stepId(step)}`}
                step={step}
                index={idx}
                count={steps.length}
                onChange={(next) =>
                  setSteps(steps.map((s, i) => (i === idx ? next : s)))
                }
                onMove={(by) => setSteps(moveStep(steps, idx, by))}
                onRemove={() => setSteps(steps.filter((_, i) => i !== idx))}
              />
            ))}
          </ol>
        )}
        {steps.length > 0 && (
          <div className="sc-ed-add-step">
            <select
              className="sc-input sc-mono"
              aria-label="New step’s op"
              value={addOp}
              onChange={(event) => setAddOp(event.target.value)}
            >
              {[...CODE_OPS, "agent"].map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="sc-btn"
              onClick={() => setSteps([...steps, newStep(addOp, steps)])}
            >
              Add step
            </button>
          </div>
        )}
      </div>

      <div className="sc-ed-foot">
        <button
          type="button"
          className="sc-btn sc-primary"
          disabled={!canRun || steps.length === 0 || (!changed && hasRun)}
          onClick={() => onRun(changed ? steps : null)}
        >
          {changed ? "Run changes" : "Run"}
        </button>
        <button
          type="button"
          className="sc-btn"
          disabled={!changed}
          onClick={() => {
            setSteps(saved);
            setUndos((n) => n + 1);
          }}
        >
          Undo changes
        </button>
        <span className="sc-status">
          {changed ? "Changed" : hasRun ? "Ran" : ""}
        </span>
      </div>
    </aside>
  );
}
