"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { GeneralBrief, GeneralFieldChoice } from "@/lib/types";
import { AiIcon, Button } from "@/components/ui";
import { readableText } from "@/lib/reports/display-names";

const TYPE_NAMES: Record<string, string> = {
  categorical: "Categorical",
  continuous: "Continuous",
  rating: "Rating",
  multiselect: "Multi-select",
};

function FieldChecks({ legend, hint, fields, selected, onChange, multiple, disabled }: {
  legend: string;
  hint: string;
  fields: GeneralFieldChoice[];
  selected: string[];
  onChange: (keys: string[]) => void;
  multiple: boolean;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const visible = fields.filter(field => readableText(field.label).toLowerCase().includes(query.trim().toLowerCase()) || field.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <fieldset className="inferential-field-set" disabled={disabled}>
      <legend className="sr-only">{legend}</legend>
      <div className="inferential-field-head">
        <div>
          <h3>{legend}</h3>
          <p className="muted">{hint}</p>
        </div>
        <span className="inferential-count">{selected.length ? `${selected.length} selected` : multiple ? "None selected" : "Required"}</span>
      </div>
      {fields.length > 8 && (
        <label className="inferential-search">
          <Search size={14} aria-hidden />
          <input type="search" placeholder="Search variables…" value={query} onChange={event => setQuery(event.target.value)} aria-label={`Search ${legend}`} />
        </label>
      )}
      <div className="inferential-field-grid">
        {visible.map(field => {
          const checked = selected.includes(field.key);
          return (
            <label className={`inferential-field-choice${checked ? " selected" : ""}`} key={field.key}>
              <input
                type={multiple ? "checkbox" : "radio"}
                name={`general-${legend}`}
                checked={checked}
                onChange={() => onChange(multiple ? (checked ? selected.filter(key => key !== field.key) : [...selected, field.key]) : [field.key])}
              />
              <span className="inferential-mark" aria-hidden>{checked && <Check size={12} strokeWidth={3} />}</span>
              <span className="inferential-label">{readableText(field.label)}<span className="muted"> · {TYPE_NAMES[field.variableType] || field.variableType}</span></span>
            </label>
          );
        })}
        {!visible.length && <p className="muted inferential-empty">No variables match “{query}”.</p>}
      </div>
    </fieldset>
  );
}

export function GeneralSetup({ surveyId, formId, sourceId, busy, initial, onCancel, onReady }: {
  surveyId: string;
  formId: string | null;
  sourceId?: string | null;
  busy: boolean;
  initial?: GeneralBrief;
  onCancel?: () => void;
  onReady: (brief: GeneralBrief) => void;
}) {
  const [fields, setFields] = useState<GeneralFieldChoice[]>();
  const [outcomeKeys, setOutcomeKeys] = useState<string[]>(initial?.outcomeKeys || []);
  const [compareWithKeys, setCompareWithKeys] = useState<string[]>(initial?.compareWithKeys || []);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<{ fields: GeneralFieldChoice[] }>("ai/general-fields", "POST", { surveyId, formId, sourceId: sourceId || null })
      .then(result => { if (active) setFields(result.fields); })
      .catch(err => { if (active) { setError(err instanceof Error ? err.message : "Could not load the variables."); setFields([]); } });
    return () => { active = false; };
  }, [surveyId, formId, sourceId]);

  const compareChoices = useMemo(() => (fields || []).filter(field => !outcomeKeys.includes(field.key)), [fields, outcomeKeys]);
  const labelOf = (key: string) => readableText(fields?.find(field => field.key === key)?.label || key);
  const enough = (fields?.length || 0) >= 2;
  const canSubmit = !busy && fields !== undefined && (!enough || (outcomeKeys.length === 1 && compareWithKeys.length > 0));

  return (
    <div className="panel inferential-setup" aria-busy={busy || fields === undefined}>
      <div className="inferential-setup-head">
        <div>
          <span className="eyebrow"><AiIcon size={12} /> General report setup</span>
          <h2>Which variables do you want to compare?</h2>
          <p className="muted">Choose one outcome, then one or more variables to compare it with. Each comparison gets its own table, summary and graph.</p>
        </div>
        {onCancel && <Button onClick={onCancel} disabled={busy}>Cancel</Button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {fields === undefined && <p className="muted" role="status">Loading variables…</p>}
      {fields && !enough && <p className="muted">This form has fewer than two variables that can be compared. The report will describe each variable and leave out the comparison section.</p>}
      {fields && enough && (
        <div className="inferential-compare">
          <FieldChecks
            legend="Outcome"
            hint="The result you want to compare."
            fields={fields}
            selected={outcomeKeys}
            disabled={busy}
            multiple={false}
            onChange={keys => { setOutcomeKeys(keys.slice(-1)); setCompareWithKeys(old => old.filter(key => key !== keys[keys.length - 1])); }}
          />
          <FieldChecks
            legend="Compare with"
            hint="Pick one or more groupings or related variables."
            fields={compareChoices}
            selected={compareWithKeys}
            disabled={busy}
            multiple
            onChange={setCompareWithKeys}
          />
        </div>
      )}
      <div className="inferential-footer">
        <p className="inferential-summary">
          {outcomeKeys.length && compareWithKeys.length
            ? <>Compare <strong>{outcomeKeys.map(labelOf).join(", ")}</strong> with <strong>{compareWithKeys.map(labelOf).join(", ")}</strong></>
            : enough || fields === undefined
              ? <span className="muted">Select an outcome and at least one variable to continue.</span>
              : <span className="muted">The report can be generated without a comparison.</span>}
        </p>
        <Button variant="primary" disabled={!canSubmit} onClick={() => onReady({ outcomeKeys, compareWithKeys: compareWithKeys.filter(key => !outcomeKeys.includes(key)) })}>
          {busy ? "Generating…" : "Generate report"}
        </Button>
      </div>
    </div>
  );
}
