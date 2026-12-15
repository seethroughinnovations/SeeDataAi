"use client";
import { useEffect, useState } from "react";
import { BarChart3, CheckCircle2 } from "lucide-react";
import { api } from "../lib/api";
import type { Answer, Form } from "../lib/types";
import { Button } from "./ui";
import { visibleFieldIds } from "../lib/conditions";
import { initialAnswers, reconcileAnswers, stepError, stepOf, visibleSteps } from "../lib/form-flow";
import { FieldInput } from "./field-input";

export function PublicForm({ surveyId, formId }: { surveyId: string; formId: string }) {
  const [form, setForm] = useState<Form>();
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [openedAt, setOpenedAt] = useState(() => new Date());
  const [stepIndex, setStepIndex] = useState(0);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Form>(`public/${encodeURIComponent(formId)}`).then(f => {
      if (f.surveyId !== surveyId) throw new Error("Form not found.");
      const now = new Date(); setOpenedAt(now); setAnswers(initialAnswers(f.fields, now)); setStepIndex(0); setForm(f);
    }).catch(e => setError(e.message));
  }, [surveyId, formId]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const steps = visibleSteps(form.fields, answers);
    const errorMessage = stepError(form.fields, answers, steps[stepIndex] || 1);
    if (errorMessage) { setError(errorMessage); return; }
    setError("");
    if (stepIndex < steps.length - 1) { setStepIndex(stepIndex + 1); return; }
    setBusy(true);
    try { await api(`public/${form.id}`, "POST", { answers: reconcileAnswers(form.fields, answers, openedAt), version: form.version }); setDone(true); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const steps = form ? visibleSteps(form.fields, answers) : [];
  const visible = form ? visibleFieldIds(form.fields, answers) : new Set<string>();
  return <main className="public-page"><div className="public-card"><div className="public-brand"><BarChart3 size={20} /> FormSight <span>AI</span></div>
    {error && <p className="error" role="alert">{error}</p>}
    {done ? <div className="empty"><CheckCircle2 size={40} className="green" /><h2>Response submitted</h2><p>Thank you for sharing your feedback.</p><Button onClick={() => { const now = new Date(); setDone(false); setOpenedAt(now); setAnswers(initialAnswers(form!.fields, now)); setStepIndex(0); }}>Submit another response</Button></div>
      : form ? <form onSubmit={submit}><h1>{form.title}</h1><p className="muted">{form.description}</p>
        {steps.length > 1 && <div className="step-progress" aria-label={`Step ${stepIndex + 1} of ${steps.length}`}><span>Step {stepIndex + 1} of {steps.length}</span><div><i style={{ width: `${(stepIndex + 1) / steps.length * 100}%` }} /></div></div>}
        {form.fields.filter(f => !f.hidden && stepOf(f) === (steps[stepIndex] || 1) && visible.has(f.id)).map(f => <div className="public-field" key={f.id}><div className="field-label">{f.label} {f.required && <span className="red">*</span>}</div><FieldInput field={f} value={answers[f.id]} onChange={v => setAnswers(old => reconcileAnswers(form.fields, { ...old, [f.id]: v }, openedAt, old))} /></div>)}
        <div className="actions step-actions">{stepIndex > 0 && <Button onClick={() => { setError(""); setStepIndex(stepIndex - 1); }}>Back</Button>}<Button type="submit" variant="primary" disabled={busy}>{busy ? "Submitting…" : stepIndex < steps.length - 1 ? "Next" : "Submit response"}</Button></div>
      </form> : !error && <p>Loading form…</p>}</div></main>;
}
