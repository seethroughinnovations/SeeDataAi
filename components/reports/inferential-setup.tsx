"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Send } from "lucide-react";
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
}: {
  legend: string;
  hint: string;
  fields: InferentialFieldChoice[];
  selected: string[];
  onChange: (keys: string[]) => void;
  multiple: boolean;
}) {
  return (
    <fieldset className="inferential-field-set">
      <legend>{legend}</legend>
      <p className="muted">{hint}</p>
      <div className="inferential-field-grid">
        {fields.map(field => {
          const checked = selected.includes(field.key);
          return (
            <label className={`check inferential-field-choice${checked ? " selected" : ""}`} key={field.key}>
              <input
                type={multiple ? "checkbox" : "radio"}
                name={legend}
                checked={checked}
                onChange={() => onChange(multiple ? toggle(selected, field.key) : [field.key])}
              />
              <span>{field.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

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

  return (
    <div className="panel inferential-setup" ref={panel}>
      <div className="inferential-setup-head">
        <div>
          <span className="eyebrow"><AiIcon size={12} /> Inferential setup</span>
          <h2>A few questions before the report</h2>
          <p className="muted">AI will ask for the objective, then which variables to compare. Suggestions come from this form.</p>
        </div>
        {onCancel && <Button onClick={onCancel} disabled={busy}>Cancel</Button>}
      </div>
      <div className="chat-messages inferential-setup-log" role="log">
        {messages.map((message, index) => <div key={index} className={`chat-bubble ${message.role}`}>{message.text}</div>)}
        {asking && <p className="muted" role="status">Asking the next question…</p>}
        {error && <p className="error" role="alert">{error} <button className="link" onClick={() => void ask({ collected })}>Retry</button></p>}
      </div>
      {turn && turn.step !== "ready" && <>
        {!!turn.suggestions.length && (
          <div className="suggestions inferential-suggestions">
            {turn.suggestions.map(suggestion => (
              <button type="button" key={suggestion.id} disabled={locked} onClick={() => applySuggestion(suggestion)}>
                <strong>{suggestion.label}</strong>
                {suggestion.detail && suggestion.detail !== suggestion.label ? <span>{suggestion.detail}</span> : null}
              </button>
            ))}
          </div>
        )}
        {turn.step === "comparisons" && (
          <div className="inferential-compare">
            <FieldChecks
              legend="Outcome to compare"
              hint="Choose the result you care about."
              fields={turn.fields.outcomes}
              selected={outcomeKeys}
              onChange={keys => { setOutcomeKeys(keys.slice(-1)); setCompareWithKeys(old => old.filter(key => key !== keys[keys.length - 1])); }}
              multiple={false}
            />
            <FieldChecks
              legend="Compare with one or more variables"
              hint="Select every grouping or related variable you want in the comparison."
              fields={compareChoices}
              selected={compareWithKeys}
              onChange={setCompareWithKeys}
              multiple
            />
            <Button variant="primary" disabled={locked || !outcomeKeys.length || !compareWithKeys.length} onClick={submitComparisons}>
              Use these variables
            </Button>
          </div>
        )}
        <div className="chat-compose inferential-compose">
          <div className="compose-box">
            <textarea
              rows={2}
              aria-label={turn.step === "objective" ? "Analysis objective" : "Variables to compare"}
              placeholder={turn.step === "objective" ? "Write the objective…" : "Or type the variables to compare…"}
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
