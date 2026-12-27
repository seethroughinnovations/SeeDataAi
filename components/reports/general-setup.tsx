"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChartBar, ChartColumn, ChartPie, Check, CircleHelp, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { briefComparisons } from "@/lib/reports/general-brief";
import type { GeneralBrief, GeneralComparison, GeneralDescribeChart, GeneralDescribeChoice, GeneralFieldChoice } from "@/lib/types";
import { Button, SelectBox, Tip } from "@/components/ui";
import { GENERAL_CHART_LABELS } from "@/lib/reports/general-describe";
import { readableText } from "@/lib/reports/display-names";

const TYPE_NAMES: Record<string, string> = {
  categorical: "Categorical",
  continuous: "Continuous",
  rating: "Rating",
  multiselect: "Multi-select",
  opentext: "Open text",
};

const chartIcons: Record<GeneralDescribeChart, ReactNode> = {
  hbar: <ChartBar size={18} aria-hidden />,
  generalbar: <ChartColumn size={18} aria-hidden />,
  pie: <ChartPie size={18} aria-hidden />,
  histogram: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
    <path d="M2 20h20M4 20v-7h4V7h4V3h4v8h4v9M8 13v7m4-13v13m4-9v9" />
  </svg>,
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
      {fields.length > 6 && (
        <label className="page-search">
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
              <span className="inferential-label">{readableText(field.label)}</span><small>{TYPE_NAMES[field.variableType] || field.variableType}</small>
            </label>
          );
        })}
        {!visible.length && <p className="muted inferential-empty">No variables match “{query}”.</p>}
      </div>
    </fieldset>
  );
}

function DescribeChoices({ fields, selected, chartTypes, disabled, onToggle, onChart, onSelect }: {
  fields: GeneralDescribeChoice[];
  selected: string[];
  chartTypes: Record<string, GeneralDescribeChart>;
  disabled?: boolean;
  onSelect: (keys: string[]) => void;
  onToggle: (key: string) => void;
  onChart: (key: string, chart: GeneralDescribeChart) => void;
}) {
  const [query, setQuery] = useState("");
  const visible = fields.filter(field => matchesQuery(field.label, query));
  const allVisible = visible.length > 0 && visible.every(field => selected.includes(field.key));
  function toggleVisible() {
    const keys = new Set(selected);
    for (const field of visible) {
      if (allVisible) keys.delete(field.key);
      else keys.add(field.key);
    }
    onSelect(fields.filter(field => keys.has(field.key)).map(field => field.key));
  }

  return <fieldset className="chart-choices" disabled={disabled}>
    <legend className="sr-only">Variables and chart types</legend>
    <div className="chart-tools">
      <label className="page-search">
        <Search size={16} aria-hidden />
        <input type="search" placeholder="Search variables" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search variables to describe" />
      </label>
      <span aria-live="polite">{selected.length} of {fields.length} selected</span>
      <button type="button" className="link" disabled={!visible.length} onClick={toggleVisible}>
        {allVisible ? "Clear" : "Select"} {query.trim() ? "matches" : "all"}
      </button>
    </div>
    <div className="chart-list">
      <div className="chart-row chart-head" aria-hidden><span>Variable</span><span>Data type</span><span>Chart type</span></div>
      {visible.map(field => {
        const checked = selected.includes(field.key);
        const chart = chartTypes[field.key] || field.suggestedChart;
        const label = readableText(field.label);
        return <div className="chart-row" key={field.key}>
          <label className="chart-variable">
            <input type="checkbox" checked={checked} onChange={() => onToggle(field.key)} />
            {label}
          </label>
          <span className="chart-kind">{TYPE_NAMES[field.variableType] || field.variableType}</span>
          <div className="chart-select">
            <SelectBox
              label={`Chart type for ${label}`}
              value={chart}
              disabled={disabled || !checked}
              onChange={value => onChart(field.key, value as GeneralDescribeChart)}
              options={field.chartChoices.map(choice => ({
                value: choice.value,
                label: GENERAL_CHART_LABELS[choice.value],
                icon: chartIcons[choice.value],
                hint: choice.value === field.suggestedChart ? "Suggested" : undefined,
              }))}
            />
            <Tip label={field.suggestionReason}>
              <button type="button" aria-label={`Chart suggestion for ${label}`}><CircleHelp size={16} /></button>
            </Tip>
          </div>
        </div>;
      })}
      {!visible.length && <p className="muted inferential-empty">No variables match “{query}”. <button className="link" onClick={() => setQuery("")}>Clear search</button></p>}
    </div>
  </fieldset>;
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

export function GeneralSetup({ surveyId, formId, sourceId, busy, initial, sampleLabel, onCancel, onReady }: {
  surveyId: string;
  formId: string | null;
  sourceId?: string | null;
  busy: boolean;
  initial?: GeneralBrief;
  sampleLabel: string;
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
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  function changeStep(next: number) {
    setStep(next);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.closest(".content")?.scrollTo(0, 0);
    });
  }

  useEffect(() => {
    let active = true;
    api<{ fields: GeneralFieldChoice[]; describeFields: GeneralDescribeChoice[] }>("ai/general-fields", "POST", { surveyId, formId, sourceId: sourceId || null })
      .then(result => {
        if (!active) return;
        setFields(result.fields);
        const valid = new Set(result.fields.map(field => field.key));
        setComparisons(current => current.map(item => ({
          ...item,
          outcomeKeys: item.outcomeKeys.filter(key => valid.has(key)),
          compareWithKeys: item.compareWithKeys.filter(key => valid.has(key) && !item.outcomeKeys.includes(key)),
        })));
        setDescribeFields(result.describeFields || []);
        const next = initialDescribe(result.describeFields || [], initial);
        setDescribeKeys(next.describeKeys);
        setChartTypes(next.chartTypes);
      })
      .catch(err => { if (active) { setError(err instanceof Error ? err.message : "Could not load the variables.");  } });
    return () => { active = false; };
  }, [surveyId, formId, sourceId, retry, initial]);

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

  function addComparison() {
    if (comparisons.length >= MAX_COMPARISONS) return;
    const next = newComparison();
    setComparisons(current => [...current, next]);
    requestAnimationFrame(() => {
      const card = document.getElementById(next.id);
      const content = card?.closest(".content");
      if (!card || !content) return;
      // Only scroll the workspace pane. Scrolling ancestors also moves the app shell.
      const offset = card.getBoundingClientRect().top - content.getBoundingClientRect().top;
      content.scrollTop += offset - 16;
      card.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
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
    <div className="stat-setup" aria-busy={busy || (!loaded && !error)}>
      <header className="stat-header">
        <div>
          <h2>Statistical Report</h2>
          <p className="muted">{sampleLabel}</p>
        </div>
        {loaded && describeFields.length > 0 && enough && (
          <ol className="inferential-steps" aria-label="Steps">
          {STEPS.map((label, index) => (
            <li key={label} className={index < step ? "done" : index === step ? "current" : ""} aria-current={index === step ? "step" : undefined}>
              <span className="inferential-step-dot">{index < step ? <Check size={12} strokeWidth={3} /> : index + 1}</span>
              {label}
            </li>
          ))}
          </ol>
        )}
        {onCancel && <Button onClick={onCancel} disabled={busy}>Cancel</Button>}
      </header>
      {error ? <p className="error" role="alert">{error} <button className="link" onClick={() => { setError(""); setRetry(n => n + 1); }}>Try again</button></p> :
      <section className="panel stat-sheet">
      {loaded && <div className="stat-prompt">
        <h3 ref={heading} tabIndex={-1}>{comparing ? (enough ? "What would you like to compare?" : "Summarize your data") : "Which variables should the report describe?"}</h3>
        <p className="muted">{comparing ? (enough ? "Choose one outcome and one or more variables for each comparison." : "Comparisons need at least two eligible variables.") : "Each selected variable gets a table and a chart. Keep the suggested chart or choose another."}</p>
      </div>}
      {!loaded && <p className="muted" role="status">Loading variables…</p>}
      {loaded && !comparing && (
        <DescribeChoices
          fields={describeFields}
          selected={describeKeys}
          chartTypes={chartTypes}
          disabled={busy}
          onSelect={setDescribeKeys}
          onToggle={toggleDescribe}
          onChart={(key, chart) => setChartTypes(current => ({ ...current, [key]: chart }))}
        />
      )}
      {loaded && comparing && enough && (
        <div className="inferential-compare">
          {comparisons.map((comparison, index) => {
            const compareChoices = (fields || []).filter(field => !comparison.outcomeKeys.includes(field.key));
            return (
              <div className="general-compare-card" id={comparison.id} key={comparison.id}>
                <div className="general-compare-card-head">
                  <h3>Comparison {index + 1}</h3>
                  {comparisons.length > 1 && <Button onClick={() => setComparisons(current => current.filter(item => item.id !== comparison.id))} disabled={busy}>Remove</Button>}
                </div>
                <FieldChecks
                  legend="What is the outcome?"
                  hint="Choose one variable."
                  fields={fields || []}
                  selected={comparison.outcomeKeys}
                  disabled={busy}
                  multiple={false}
                  group={`${comparison.id}-outcome`}
                  onChange={keys => updateComparison(comparison.id, { outcomeKeys: keys.slice(-1), compareWithKeys: comparison.compareWithKeys.filter(key => key !== keys[keys.length - 1]) })}
                />
                <FieldChecks
                  legend="What should it be compared with?"
                  hint="Choose one or more variables."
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
        </div>
      )}
      {loaded && <div className="inferential-footer">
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
                ? <span className="muted">Choose an outcome and at least one variable for each comparison.</span>
                : <span className="muted">The report can be generated without a comparison.</span>}
        </p>
        <div className="general-setup-actions">
          {comparing && enough && <Button onClick={addComparison} disabled={busy || comparisons.length >= MAX_COMPARISONS}>
            <Plus size={14} aria-hidden /> Add comparison
          </Button>}
          {comparing && describeFields && describeFields.length > 0 && <Button onClick={() => changeStep(0)} disabled={busy}><ArrowLeft /> Back</Button>}
          {!comparing
            ? <Button variant="primary" disabled={!canDescribe || busy} onClick={() => enough ? changeStep(1) : submit()}>
              {enough ? <>Continue <ArrowRight /></> : busy ? "Generating…" : "Generate report"}
            </Button>
            : <Button variant="primary" disabled={!canSubmit} onClick={submit}>
              {busy ? "Generating…" : "Generate report"}
            </Button>}
        </div>
      </div>}
      </section>}
    </div>
  );
}
