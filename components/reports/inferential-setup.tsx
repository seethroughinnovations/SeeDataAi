"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, Send } from "lucide-react";
import { api } from "@/lib/api";
import { briefIsComplete } from "@/lib/inferential/brief";
import type { InferentialBrief, InferentialBriefTurn, InferentialFieldChoice, InferentialSuggestion } from "@/lib/types";
import { AiIcon, Button } from "@/components/ui";

function toggle(list: string[], key: string) {
  return list.includes(key) ? list.filter(item => item !== key) : [...list, key];
}

function FieldChecks({
  legend,
  hint,
  fields,
  selected,
  onChange,
  multiple,
  disabled,
}: {
  legend: string;
  hint: string;
  fields: InferentialFieldChoice[];
  selected: string[];
  onChange: (keys: string[]) => void;
  multiple: boolean;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const visible = fields.filter(field => field.label.toLowerCase().includes(query.trim().toLowerCase()));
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
          <input type="search" placeholder="Search variables…" value={query} onChange={e => setQuery(e.target.value)} aria-label={`Search ${legend}`} />
        </label>
      )}
      <div className="inferential-field-grid">
        {visible.map(field => {
          const checked = selected.includes(field.key);
          return (
            <label className={`inferential-field-choice${checked ? " selected" : ""}`} key={field.key}>
              <input
                type={multiple ? "checkbox" : "radio"}
                name={legend}
                checked={checked}
                onChange={() => onChange(multiple ? toggle(selected, field.key) : [field.key])}
              />
              <span className="inferential-mark" aria-hidden>{checked && <Check size={12} strokeWidth={3} />}</span>
              <span className="inferential-label">{field.label}</span>
            </label>
          );
        })}
        {!visible.length && <p className="muted inferential-empty">No variables match “{query}”.</p>}
      </div>
    </fieldset>
  );
}

const STEPS = ["Objective", "Variables", "Generate"];

export function InferentialSetup({
  surveyId,
  formId,
  sourceId,
  busy,
  onCancel,
  onReady,
}: {
  surveyId: string;
  formId: string | null;
  sourceId?: string | null;
  busy: boolean;
  onCancel?: () => void;
  onReady: (brief: InferentialBrief) => void;
}) {
  const [turn, setTurn] = useState<InferentialBriefTurn>();
  const [collected, setCollected] = useState<Partial<InferentialBrief>>({});
  const [messages, setMessages] = useState<{ role: "assistant" | "user"; text: string }[]>([]);
  const [answer, setAnswer] = useState("");
  const [outcomeKeys, setOutcomeKeys] = useState<string[]>([]);
  const [compareWithKeys, setCompareWithKeys] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(true);
  const started = useRef(false);
  const finished = useRef(false);
  const panel = useRef<HTMLDivElement>(null);

  const compareChoices = useMemo(
    () => (turn?.fields.compareWith || []).filter(field => !outcomeKeys.includes(field.key)),
    [turn, outcomeKeys],
  );

  async function ask(next: { collected?: Partial<InferentialBrief>; answer?: string; suggestion?: InferentialSuggestion; userText?: string }) {
    setAsking(true);
    setError("");
    try {
      const result = await api<InferentialBriefTurn>("ai/inferential-brief", "POST", {
        surveyId,
        formId,
        sourceId: sourceId || null,
        collected: next.collected ?? collected,
        answer: next.answer,
        suggestion: next.suggestion,
      });
      setTurn(result);
      if (next.userText) setMessages(old => [...old, { role: "user", text: next.userText! }, { role: "assistant", text: result.message }]);
      else setMessages(old => old.length ? [...old, { role: "assistant", text: result.message }] : [{ role: "assistant", text: result.message }]);
      const merged: Partial<InferentialBrief> = {
        ...(next.collected ?? collected),
        ...(result.brief || {}),
      };
      if (next.suggestion?.objective) merged.objective = next.suggestion.objective;
      if (next.answer && !merged.objective) merged.objective = next.answer;
      if (next.suggestion?.outcomeKeys?.length) merged.outcomeKeys = next.suggestion.outcomeKeys;
      if (next.suggestion?.compareWithKeys?.length) merged.compareWithKeys = next.suggestion.compareWithKeys;
      setCollected(merged);
      if (merged.outcomeKeys?.length) setOutcomeKeys(merged.outcomeKeys);
      if (merged.compareWithKeys?.length) setCompareWithKeys(merged.compareWithKeys);
      setAnswer("");
      if (result.ready && result.brief && !finished.current) {
        finished.current = true;
        onReady(result.brief);
      }
    } catch (e) {
      setError((e as Error).message || "Could not ask the next question.");
    } finally {
      setAsking(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    panel.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    void ask({});
    // Start the interview once when this setup opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surveyId, formId]);

  function submitAnswer() {
    const text = answer.trim();
    if (!text || asking || busy) return;
    if (turn?.step === "comparisons") {
      const brief = {
        objective: collected.objective || "",
        outcomeKeys,
        compareWithKeys: compareWithKeys.filter(key => !outcomeKeys.includes(key)),
      };
      if (briefIsComplete(brief)) {
        void ask({ collected: brief, answer: text, userText: text });
        return;
      }
    }
    void ask({ collected, answer: text, userText: text });
  }

  function applySuggestion(suggestion: InferentialSuggestion) {
    if (asking || busy) return;
    if (turn?.step === "comparisons") {
      if (suggestion.outcomeKeys?.length) setOutcomeKeys(suggestion.outcomeKeys.slice(0, 1));
      if (suggestion.compareWithKeys?.length) setCompareWithKeys(suggestion.compareWithKeys.filter(key => !(suggestion.outcomeKeys || []).includes(key)));
      setMessages(old => [...old, { role: "user", text: suggestion.label }]);
      return;
    }
    const objective = (suggestion.objective || suggestion.label).trim();
    void ask({
      collected: { ...collected, objective },
      suggestion: { ...suggestion, objective, outcomeKeys: undefined, compareWithKeys: undefined },
      userText: suggestion.label,
    });
  }

  function submitComparisons() {
    const brief = {
      objective: collected.objective || "",
      outcomeKeys,
      compareWithKeys: compareWithKeys.filter(key => !outcomeKeys.includes(key)),
    };
    if (!briefIsComplete(brief) || asking || busy) return;
    void ask({
      collected: brief,
      userText: `Compare ${outcomeKeys.map(key => turn?.fields.outcomes.find(field => field.key === key)?.label || key).join(", ")} with ${brief.compareWithKeys.map(key => turn?.fields.compareWith.find(field => field.key === key)?.label || key).join(", ")}`,
    });
  }

  const locked = asking || busy;
  const stepIndex = busy || turn?.step === "ready" ? 2 : turn?.step === "comparisons" ? 1 : 0;
  const labelOf = (key: string, list?: InferentialFieldChoice[]) => list?.find(field => field.key === key)?.label || key;
  const canSubmit = !locked && !!outcomeKeys.length && !!compareWithKeys.length;
  const lastAssistant = [...messages].reverse().find(m => m.role === "assistant");
  const history = messages.filter(m => m !== lastAssistant && m.role === "user");

  return (
    <div className="panel inferential-setup" ref={panel} aria-busy={locked}>
      <div className={`inferential-progress${locked ? " loading" : ""}`} role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={stepIndex + 1}>
        <span style={{ width: locked ? undefined : `${((stepIndex + 1) / STEPS.length) * 100}%` }} />
      </div>
      <div className="inferential-setup-head">
        <div>
          <span className="eyebrow"><AiIcon size={12} /> Inferential setup</span>
          <h2>A few questions before the report</h2>
          <p className="muted">Tell the AI what you want to learn, then pick the variables to compare.</p>
        </div>
        {onCancel && <Button onClick={onCancel} disabled={busy}>Cancel</Button>}
      </div>

      <ol className="inferential-steps" aria-label="Steps">
        {STEPS.map((label, index) => (
          <li key={label} className={index < stepIndex ? "done" : index === stepIndex ? "current" : ""} aria-current={index === stepIndex ? "step" : undefined}>
            <span className="inferential-step-dot">{index < stepIndex ? <Check size={12} strokeWidth={3} /> : index + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      {!!history.length && (
        <div className="inferential-history" aria-label="Your answers">
          {history.map((message, index) => <span key={index} className="inferential-answer"><Check size={12} /> {message.text}</span>)}
        </div>
      )}

      <div className="inferential-question" role="log" aria-live="polite">
        <span className="inferential-question-icon"><AiIcon size={14} /></span>
        <div className="inferential-question-body">
          {asking && !lastAssistant ? (
            <div className="inferential-skeleton" aria-hidden><i /><i /></div>
          ) : (
            <p>{lastAssistant?.text}</p>
          )}
          {asking && lastAssistant && <p className="muted inferential-status" role="status"><span className="inferential-spinner" /> Thinking about the next question…</p>}
          {busy && !asking && <p className="muted inferential-status" role="status"><span className="inferential-spinner" /> Generating your report…</p>}
        </div>
      </div>
      {error && <p className="error" role="alert">{error} <button className="link" onClick={() => void ask({ collected })}>Retry</button></p>}

      {asking && !turn && (
        <div className="inferential-suggestions-grid" aria-hidden>
          {[0, 1, 2].map(i => <div key={i} className="inferential-skeleton-card"><i /><i /><i /></div>)}
        </div>
      )}

      {turn && turn.step !== "ready" && <>
        {!!turn.suggestions.length && (
          <div className="inferential-suggestions-block">
            <span className="inferential-section-label">Suggested</span>
            <div className="inferential-suggestions-grid">
              {turn.suggestions.map(suggestion => (
                <button type="button" className="inferential-suggestion" key={suggestion.id} disabled={locked} onClick={() => applySuggestion(suggestion)}>
                  <strong>{suggestion.label}</strong>
                  {suggestion.detail && suggestion.detail !== suggestion.label ? <span>{suggestion.detail}</span> : null}
                </button>
              ))}
            </div>
          </div>
        )}
        {turn.step === "comparisons" && (
          <div className="inferential-compare">
            <FieldChecks
              legend="Outcome"
              hint="The result you want to explain."
              fields={turn.fields.outcomes}
              selected={outcomeKeys}
              disabled={locked}
              onChange={keys => { setOutcomeKeys(keys.slice(-1)); setCompareWithKeys(old => old.filter(key => key !== keys[keys.length - 1])); }}
              multiple={false}
            />
            <FieldChecks
              legend="Compare with"
              hint="Pick one or more groupings or related variables."
              fields={compareChoices}
              selected={compareWithKeys}
              disabled={locked}
              onChange={setCompareWithKeys}
              multiple
            />
            <div className="inferential-footer">
              <p className="inferential-summary">
                {canSubmit || (outcomeKeys.length && compareWithKeys.length) ? (
                  <>Compare <strong>{outcomeKeys.map(k => labelOf(k, turn.fields.outcomes)).join(", ")}</strong> with <strong>{compareWithKeys.map(k => labelOf(k, turn.fields.compareWith)).join(", ")}</strong></>
                ) : (
                  <span className="muted">Select an outcome and at least one variable to continue.</span>
                )}
              </p>
              <Button variant="primary" disabled={!canSubmit} onClick={submitComparisons}>
                {locked ? "Working…" : "Use these variables"}
              </Button>
            </div>
          </div>
        )}
        <div className="chat-compose inferential-compose">
          <span className="inferential-section-label">{turn.step === "objective" ? "Or describe it in your own words" : "Or type the variables"}</span>
          <div className="compose-box">
            <textarea
              rows={2}
              aria-label={turn.step === "objective" ? "Analysis objective" : "Variables to compare"}
              placeholder={turn.step === "objective" ? "e.g. Does study time affect score improvement?" : "e.g. Score_Change by Study_Hours_Day"}
              value={answer}
              disabled={locked}
              onChange={e => setAnswer(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submitAnswer(); } }}
            />
            <button aria-label="Send answer" disabled={!answer.trim() || locked} onClick={submitAnswer}><Send size={18} /></button>
          </div>
        </div>
      </>}
    </div>
  );
}
