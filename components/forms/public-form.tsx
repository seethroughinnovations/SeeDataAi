"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Answer, Form } from "@/lib/types";
import { Button, toast } from "@/components/ui";
import { visibleFieldIds } from "@/lib/forms/conditions";
import { initialAnswers, reconcileAnswers, stepIssue, stepOf, visibleSteps } from "@/lib/forms/form-flow";
import { FieldInput } from "@/components/forms/field-input";

export function PublicForm({ surveyId, formId }: { surveyId: string; formId: string }) {
  const [form, setForm] = useState<Form>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setForm(undefined); setError("");
    api<Form>(`public/${encodeURIComponent(formId)}`).then(f => {
      if (f.surveyId !== surveyId) throw new Error("Form not found.");
      if (active) setForm(f);
    }).catch(e => active && setError(e.message));
    return () => { active = false; };
  }, [surveyId, formId]);
  return <main className="public-page"><div className="public-card">
    <div className="public-brand"><span className="brand-icon"><img src="/icon-logo.png" alt="" width={28} height={28} /></span>See Through</div>
    {form ? <Questionnaire key={form.id} form={form} live /> : error ?
      <div className="stack"><h1>Form unavailable</h1><p role="alert">{error}</p><Button onClick={() => location.reload()}>Try again</Button></div> : "Loading form…"}
  </div></main>;
}

function visitorKey() {
  try {
    const key = "formsight_visitor";
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const next = crypto.randomUUID();
    sessionStorage.setItem(key, next);
    return next;
  } catch {
    return "";
  }
}

function trackingMeta() {
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  return {
    visitorKey: visitorKey(),
    referrer: typeof document !== "undefined" ? document.referrer.slice(0, 500) : "",
    utmSource: params?.get("utm_source") || undefined,
    utmMedium: params?.get("utm_medium") || undefined,
    utmCampaign: params?.get("utm_campaign") || undefined,
  };
}

function trackEvent(formId: string, type: "view" | "start") {
  void api(`public/${encodeURIComponent(formId)}/event`, "POST", { type, ...trackingMeta() }).catch(() => undefined);
}

function onceKey(formId: string, type: "view" | "start") {
  return `formsight_${type}_${formId}`;
}

export function Questionnaire({ form, live = false, target }: { form: Form; live?: boolean; target?: { id: string } }) {
  const opened = useRef(new Date());
  const previous = useRef(form.fields);
  const started = useRef(false);
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => initialAnswers(form.fields, opened.current));
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const steps = visibleSteps(form.fields, answers);
  const current = steps.includes(step) ? step : steps[0];
  const index = steps.indexOf(current);
  const visible = visibleFieldIds(form.fields, answers);
  const fields = form.fields.filter(f => !f.hidden && stepOf(f) === current && visible.has(f.id));

  useEffect(() => {
    if (!live) return;
    try {
      const key = onceKey(form.id, "view");
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch { /* ignore */ }
    trackEvent(form.id, "view");
  }, [live, form.id]);

  function markStarted() {
    if (!live || started.current) return;
    try {
      if (sessionStorage.getItem(onceKey(form.id, "start"))) {
        started.current = true;
        return;
      }
      sessionStorage.setItem(onceKey(form.id, "start"), "1");
    } catch { /* ignore */ }
    started.current = true;
    trackEvent(form.id, "start");
  }

  useEffect(() => {
    const before = previous.current;
    if (before === form.fields) return;
    previous.current = form.fields;
    setDone(false); setError(""); setInvalid("");
    setAnswers(old => {
      const next = initialAnswers(form.fields, opened.current);
      for (const f of form.fields) {
        const prior = before.find(p => p.id === f.id);
        const value = old[f.id];
        if (!prior || prior.type !== f.type || prior.hidden !== f.hidden || value === undefined ||
          prior.defaultMode !== f.defaultMode || JSON.stringify(prior.defaultValue) !== JSON.stringify(f.defaultValue)) continue;
        if (f.type === "checkbox" && Array.isArray(value)) next[f.id] = value.filter(v => f.options?.includes(v));
        else if (!["select","radio"].includes(f.type) || f.options?.includes(String(value))) next[f.id] = value;
      }
      return reconcileAnswers(form.fields, next, opened.current, old);
    });
  }, [form.fields]);
  useEffect(() => {
    if (!target) return;
    const field = form.fields.find(f => f.id === target.id);
    if (!field) return;
    setDone(false); setStep(stepOf(field)); setError(""); setInvalid("");
    requestAnimationFrame(() => document.getElementById("preview-" + target.id)?.focus());
  }, [target]);
  function navigate(next: number) {
    markStarted();
    setStep(next); setError(""); setInvalid("");
    requestAnimationFrame(() => root.current?.focus());
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !current) return;
    markStarted();
    const issue = stepIssue(form.fields, answers, current);
    if (issue) {
      const {id,message}=issue;
      setInvalid(id || ""); setError(message);
      requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return;
    }
    setError("");
    if (index < steps.length - 1) return navigate(steps[index + 1]);
    setBusy(true);
    try {
      if (live) {
        await api(`public/${form.id}`, "POST", {
          answers: reconcileAnswers(form.fields, answers, opened.current),
          version: form.version,
          ...trackingMeta(),
        });
        toast("Response submitted.");
      }
      setDone(true); root.current?.focus();
    } catch (e) {
      const message = (e as Error).message;
      setError(message);
      toast(message, { type: "error" });
    }
    finally { setBusy(false); }
  }
  return <div className="questionnaire" ref={root} tabIndex={-1}>
    {done ? <div className="empty" role="status"><CheckCircle2 size={32}/><h2>{live ? "Response submitted" : "Preview complete"}</h2>
      <p>{live ? "Thank you for sharing your feedback." : "No answers were saved."}</p>
      <Button onClick={() => { opened.current = new Date(); setDone(false); setAnswers(initialAnswers(form.fields, opened.current)); navigate(1); }}>{live ? "Submit another response" : "Start again"}</Button></div>
    : <form onSubmit={submit}>
      <h1>{form.title || "Untitled form"}</h1><p className="muted">{form.description}</p>
      {steps.length > 1 && <div className="step-progress" aria-live="polite"><span>Step {index + 1} of {steps.length}</span><div><i style={{width: (index+1)/steps.length*100+"%"}} /></div></div>}
      {!live && target && !fields.some(f => f.id === target.id) && form.fields.some(f => f.id === target.id && stepOf(f) === step) && <p role="status">This question is hidden by its settings or the current answers. Review visibility in Manual.</p>}
      {!fields.length && <p>No questions are visible.</p>}
      <fieldset disabled={busy}>{fields.map(f => <div className="public-field" key={f.id} id={(live ? "live-" : "preview-")+f.id}
        tabIndex={-1} role="group" aria-label={f.label} aria-invalid={invalid === f.id} aria-describedby={invalid === f.id ? "answer-error" : undefined}>
        <div className="field-label">{f.label}{f.required && <span aria-label="required"> *</span>}</div>
        {f.helpText && <p className="muted">{f.helpText}</p>}
        <FieldInput field={f} value={answers[f.id]} onChange={v => {
          markStarted();
          setError(""); setInvalid(""); setAnswers(old => reconcileAnswers(form.fields, {...old,[f.id]:v}, opened.current, old));
        }}/>
        {invalid === f.id && <p id="answer-error" role="alert" className="error">{error}</p>}
      </div>)}</fieldset>
      {error && !invalid && <p className="error" role="alert">{error}</p>}
      <div className="actions step-actions">{index > 0 && <Button disabled={busy} onClick={() => navigate(steps[index-1])}>Back</Button>}
      <Button type="submit" variant="primary" disabled={busy || !current}>{busy ? "Submitting…" : index < steps.length-1 ? "Continue" : live ? "Submit response" : "Finish preview"}</Button></div>
    </form>}
  </div>;
}
