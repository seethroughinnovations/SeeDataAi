"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { briefComparisons } from "@/lib/reports/general-brief";
import type { GeneralBrief, GeneralComparison, GeneralDescribeChart, GeneralDescribeChoice, GeneralFieldChoice } from "@/lib/types";
import { AiIcon, Button, SelectBox } from "@/components/ui";
import { readableText } from "@/lib/reports/display-names";

const TYPE_NAMES: Record<string, string> = {
  categorical: "Categorical",
  continuous: "Continuous",
  rating: "Rating",
  multiselect: "Multi-select",
  opentext: "Open text",
};

const STEPS = ["Describe", "Compare"];
const MAX_COMPARISONS = 8;

type ComparisonDraft = { id: string; outcomeKeys: string[]; compareWithKeys: string[] };

function matchesQuery(label: string, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return readableText(label).toLowerCase().includes(needle) || label.toLowerCase().includes(needle);
}

function newComparison(outcomeKeys: string[] = [], compareWithKeys: string[] = []): ComparisonDraft {
  return { id: crypto.randomUUID(), outcomeKeys, compareWithKeys };
}

function FieldChecks({ legend, hint, fields, selected, onChange, multiple, disabled, group }: {
  legend: string;
  hint: string;
  fields: GeneralFieldChoice[];
  selected: string[];
  onChange: (keys: string[]) => void;
  multiple: boolean;
  disabled?: boolean;
  group: string;
}) {
  const [query, setQuery] = useState("");
  const visible = fields.filter(field => matchesQuery(field.label, query));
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
                name={`general-${group}`}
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

function DescribeChoices({ fields, selected, chartTypes, disabled, onToggle, onChart }: {
  fields: GeneralDescribeChoice[];
  selected: string[];
  chartTypes: Record<string, GeneralDescribeChart>;
  disabled?: boolean;
  onToggle: (key: string) => void;
  onChart: (key: string, chart: GeneralDescribeChart) => void;
}) {
  const [query, setQuery] = useState("");
  const visible = fields.filter(field => matchesQuery(field.label, query));
  return (
    <fieldset className="inferential-field-set" disabled={disabled}>
      <legend className="sr-only">Variables to describe</legend>
      <div className="inferential-field-head">
        <div>
          <h3>Variables to describe</h3>
          <p className="muted">Each selected variable gets its own table and chart. The suggested chart is already selected. Categorical variables with fewer than 5 values can use a pie chart.</p>
        </div>
        <span className="inferential-count">{selected.length ? `${selected.length} selected` : "None selected"}</span>
      </div>
      {fields.length > 8 && (
        <label className="inferential-search">
          <Search size={14} aria-hidden />
          <input type="search" placeholder="Search variables…" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search variables to describe" />
        </label>
      )}
      <div className="general-describe-list">
        {visible.map(field => {
          const checked = selected.includes(field.key);
          const chart = chartTypes[field.key] || field.suggestedChart;
          return (
            <div className={`general-describe-row${checked ? " selected" : ""}`} key={field.key}>
              <label className="general-describe-choice">
                <input type="checkbox" checked={checked} onChange={() => onToggle(field.key)} />
                <span className="inferential-mark" aria-hidden>{checked && <Check size={12} strokeWidth={3} />}</span>
                <span className="inferential-label">{readableText(field.label)}<span className="muted"> · {TYPE_NAMES[field.variableType] || field.variableType}</span></span>
              </label>
              {checked && (
                <div className="general-describe-chart">
                  <SelectBox
                    label={`Chart type for ${readableText(field.label)}`}
                    value={chart}
                    disabled={disabled}
                    onChange={value => onChart(field.key, value as GeneralDescribeChart)}
                    options={field.chartChoices.map(choice => ({
                      value: choice.value,
                      label: choice.value === field.suggestedChart ? `${choice.label} (suggested)` : choice.label,
                    }))}
                  />
                  <p className="muted">{field.suggestionReason}</p>
                </div>
              )}
            </div>
          );
        })}
        {!visible.length && <p className="muted inferential-empty">No variables match “{query}”.</p>}
      </div>
    </fieldset>
  );
}

function initialDescribe(fields: GeneralDescribeChoice[], initial?: GeneralBrief) {
  const available = new Set(fields.map(field => field.key));
  const restored = (initial?.describeKeys || []).filter(key => available.has(key));
  const describeKeys = restored.length ? restored : fields.map(field => field.key);
  const chartTypes: Record<string, GeneralDescribeChart> = {};
  for (const field of fields) {
    const saved = initial?.chartTypes?.[field.key];
    chartTypes[field.key] = field.chartChoices.some(choice => choice.value === saved) ? saved! : field.suggestedChart;
  }
  return { describeKeys, chartTypes };
}

function initialComparisons(initial?: GeneralBrief): ComparisonDraft[] {
  const restored = briefComparisons(initial);
  if (restored.length) return restored.map(item => newComparison([item.outcomeKey], item.compareWithKeys));
  return [newComparison(initial?.outcomeKeys?.slice(0, 1) || [], initial?.compareWithKeys || [])];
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
  const [describeFields, setDescribeFields] = useState<GeneralDescribeChoice[]>();
  const [describeKeys, setDescribeKeys] = useState<string[]>([]);
  const [chartTypes, setChartTypes] = useState<Record<string, GeneralDescribeChart>>({});
  const [comparisons, setComparisons] = useState<ComparisonDraft[]>(() => initialComparisons(initial));
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<{ fields: GeneralFieldChoice[]; describeFields: GeneralDescribeChoice[] }>("ai/general-fields", "POST", { surveyId, formId, sourceId: sourceId || null })
      .then(result => {
        if (!active) return;
        setFields(result.fields);
        setDescribeFields(result.describeFields || []);
        const next = initialDescribe(result.describeFields || [], initial);
        setDescribeKeys(next.describeKeys);
        setChartTypes(next.chartTypes);
      })
      .catch(err => { if (active) { setError(err instanceof Error ? err.message : "Could not load the variables."); setFields([]); setDescribeFields([]); } });
    return () => { active = false; };
  }, [surveyId, formId, sourceId]);

  const labelOf = (key: string) => readableText(fields?.find(field => field.key === key)?.label || describeFields?.find(field => field.key === key)?.label || key);
  const enough = (fields?.length || 0) >= 2;
  const loaded = fields !== undefined && describeFields !== undefined;
  const canDescribe = loaded && (!describeFields.length || describeKeys.length > 0);
  const completeComparisons = comparisons.filter(item => item.outcomeKeys.length === 1 && item.compareWithKeys.length > 0);
  const canCompare = !enough || (comparisons.length > 0 && completeComparisons.length === comparisons.length);
  const canSubmit = !busy && canDescribe && canCompare;

  function toggleDescribe(key: string) {
    setDescribeKeys(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key]);
    setChartTypes(current => {
      if (current[key]) return current;
      const field = describeFields?.find(item => item.key === key);
      return field ? { ...current, [key]: field.suggestedChart } : current;
    });
  }

  function updateComparison(id: string, patch: Partial<ComparisonDraft>) {
    setComparisons(current => current.map(item => item.id === id ? { ...item, ...patch } : item));
  }

  function submit() {
    if (!canSubmit) return;
    const chosen: Record<string, GeneralDescribeChart> = {};
    for (const key of describeKeys) {
      const field = describeFields?.find(item => item.key === key);
      chosen[key] = chartTypes[key] || field?.suggestedChart || "hbar";
    }
    const saved: GeneralComparison[] = enough
      ? completeComparisons.map(item => ({
        outcomeKey: item.outcomeKeys[0],
        compareWithKeys: item.compareWithKeys.filter(key => key !== item.outcomeKeys[0]),
      }))
      : [];
    onReady({
      outcomeKeys: [...new Set(saved.map(item => item.outcomeKey))],
      compareWithKeys: [...new Set(saved.flatMap(item => item.compareWithKeys))],
      describeKeys,
      chartTypes: chosen,
      comparisons: saved,
    });
  }

  const comparing = loaded && (step === 1 || !describeFields.length);

  return (
    <div className="panel inferential-setup" aria-busy={busy || !loaded}>
      <div className="inferential-setup-head">
        <div>
          <span className="eyebrow"><AiIcon size={12} /> General report setup</span>
          <h2>{comparing ? "Which variables do you want to compare?" : "Which variables should the report describe?"}</h2>
          <p className="muted">
            {comparing
              ? "Add one or more comparisons. Each comparison has one outcome and one or more variables to compare it with. Each comparison gets its own table, summary and graph."
              : "Choose the variables to describe with a table and chart, and keep or change the suggested chart for each one."}
          </p>
        </div>
        {onCancel && <Button onClick={onCancel} disabled={busy}>Cancel</Button>}
      </div>
      {loaded && describeFields.length > 0 && (
        <ol className="inferential-steps" aria-label="Steps">
          {STEPS.map((label, index) => (
            <li key={label} className={index < step ? "done" : index === step ? "current" : ""} aria-current={index === step ? "step" : undefined}>
              <span className="inferential-step-dot">{index < step ? <Check size={12} strokeWidth={3} /> : index + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!loaded && <p className="muted" role="status">Loading variables…</p>}
      {loaded && !comparing && (
        <DescribeChoices
          fields={describeFields}
          selected={describeKeys}
          chartTypes={chartTypes}
          disabled={busy}
          onToggle={toggleDescribe}
          onChart={(key, chart) => setChartTypes(current => ({ ...current, [key]: chart }))}
        />
      )}
      {loaded && comparing && !enough && <p className="muted">This form has fewer than two variables that can be compared. The report will describe the selected variables and leave out the comparison section.</p>}
      {loaded && comparing && enough && (
        <div className="inferential-compare">
          {comparisons.map((comparison, index) => {
            const compareChoices = (fields || []).filter(field => !comparison.outcomeKeys.includes(field.key));
            return (
              <div className="general-compare-card" key={comparison.id}>
                <div className="general-compare-card-head">
                  <h3>Comparison {index + 1}</h3>
                  {comparisons.length > 1 && <Button onClick={() => setComparisons(current => current.filter(item => item.id !== comparison.id))} disabled={busy}>Remove</Button>}
                </div>
                <FieldChecks
                  legend="Outcome"
                  hint="The result you want to compare."
                  fields={fields || []}
                  selected={comparison.outcomeKeys}
                  disabled={busy}
                  multiple={false}
                  group={`${comparison.id}-outcome`}
                  onChange={keys => updateComparison(comparison.id, { outcomeKeys: keys.slice(-1), compareWithKeys: comparison.compareWithKeys.filter(key => key !== keys[keys.length - 1]) })}
                />
                <FieldChecks
                  legend="Compare with"
                  hint="Pick one or more groupings or related variables."
                  fields={compareChoices}
                  selected={comparison.compareWithKeys}
                  disabled={busy}
                  multiple
                  group={`${comparison.id}-compare`}
                  onChange={keys => updateComparison(comparison.id, { compareWithKeys: keys })}
                />
              </div>
            );
          })}
          <Button onClick={() => setComparisons(current => current.length < MAX_COMPARISONS ? [...current, newComparison()] : current)} disabled={busy || comparisons.length >= MAX_COMPARISONS}>
            <Plus size={14} aria-hidden /> Add comparison
          </Button>
        </div>
      )}
      <div className="inferential-footer">
        <p className="inferential-summary">
          {!comparing
            ? describeKeys.length
              ? <>Describe <strong>{describeKeys.length}</strong> {describeKeys.length === 1 ? "variable" : "variables"}, each with its own chart.</>
              : <span className="muted">Select at least one variable to describe.</span>
            : completeComparisons.length === comparisons.length && completeComparisons.length
              ? completeComparisons.map((item, index) => (
                <span key={item.id}>{index ? " · " : null}Compare <strong>{item.outcomeKeys.map(labelOf).join(", ")}</strong> with <strong>{item.compareWithKeys.map(labelOf).join(", ")}</strong></span>
              ))
              : enough || !loaded
                ? <span className="muted">Complete each comparison with an outcome and at least one variable, or remove an empty comparison.</span>
                : <span className="muted">The report can be generated without a comparison.</span>}
        </p>
        <div className="general-setup-actions">
          {comparing && describeFields && describeFields.length > 0 && <Button onClick={() => setStep(0)} disabled={busy}>Back</Button>}
          {!comparing
            ? <Button variant="primary" disabled={!canDescribe || busy} onClick={() => enough ? setStep(1) : submit()}>
              {enough ? "Continue" : busy ? "Generating…" : "Generate report"}
            </Button>
            : <Button variant="primary" disabled={!canSubmit} onClick={submit}>
              {busy ? "Generating…" : "Generate report"}
            </Button>}
        </div>
      </div>
    </div>
  );
}
