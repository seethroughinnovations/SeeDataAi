"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Monitor, Smartphone, ArrowDown, ArrowUp, Plus, Trash2, FileDown, Save, ListChecks, MessageSquare, RotateCcw, Send } from "lucide-react";
import { fieldTypes,  type Condition, type Field, type Form } from "@/lib/types";
import { conditionErrors, operatorsFor } from "@/lib/forms/conditions";
import { stepOf, stepsFor } from "@/lib/forms/form-flow";
import { Questionnaire } from "@/components/forms/public-form";
import { api } from "@/lib/api";
import { Button, Dropdown, IconBtn } from "@/components/ui";
import { FieldInput } from "@/components/forms/field-input";
import { PdfStudio } from "@/components/forms/pdf-studio";

export function newField(): Field {
  return { id: "q_" + crypto.randomUUID(), label: "New question", type: "text", required: false, options: ["Option 1", "Option 2"] };
}
const operatorLabels: Record<Condition["operator"], string> = { equals: "is equal to", not_equals: "is not equal to", contains: "contains", greater_than: "is greater than", less_than: "is less than", greater_than_or_equal: "is at least", less_than_or_equal: "is at most", is_empty: "is empty", is_answered: "is answered" };
const typeLabels: Record<string, string> = { datetime: "Date & time", date_range: "Date range", image: "Image", images: "Images", location: "Location", geolocation: "Device location", textarea: "Long text", select: "Dropdown", radio: "Multiple choice", checkbox: "Checkboxes", rating: "Rating", phone: "Phone", email: "Email", number: "Number", text: "Short text", date: "Date" };
function typeLabel(type: string) { return typeLabels[type] || type.replace(/^./, c => c.toUpperCase()); }
export function FormEditor({ initial, onSave, busy }: { initial: Form; onSave: (form: Form) => void; busy: boolean }) {
  const [form, setForm] = useState(initial);
  const [phone,setPhone] = useState(false);
  const [showPreview,setShowPreview] = useState(false);
  const [reset,setReset] = useState(0);
  const [target,setTarget] = useState<{id:string}>();
  const [undo,setUndo] = useState<{before:Form;after:Form}>();
  const [expanded,setExpanded] = useState("");
  const [failed,setFailed] = useState("");
  const feed = useRef<HTMLDivElement>(null);
  const [away,setAway] = useState(false);
  useEffect(()=>{
    const screen=matchMedia("(max-width:959px)");
    function resize(){if(!screen.matches)setShowPreview(false)}
    screen.addEventListener("change",resize);
    return ()=>screen.removeEventListener("change",resize);
  },[]);
  const [prompt, setPrompt] = useState("");
  const dirty = !initial.version || JSON.stringify(form)!==JSON.stringify(initial);
  useEffect(()=>{
    if(!dirty && !prompt) return;
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true;}
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty,prompt]);
  function apply(next:Form){
    setUndo({before:form,after:next}); setForm(next); setTarget(undefined);
  }
  function edit(id:string){
    setShowPreview(false);setMode("manual");setExpanded(id);
    requestAnimationFrame(()=>document.getElementById("edit-"+id)?.focus());
  }
  const [pdf, setPdf] = useState(false);
  const [mode, setMode] = useState<"chat" | "manual">("chat");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const errors = conditionErrors(form.fields);
  if(!form.title.trim()) errors.push("Enter a form title.");
  if(!form.fields.some(f=>!f.hidden)) errors.push("Add a visible question.");
  for(const f of form.fields) {
    if(!f.label.trim()) errors.push(f.label+": enter a question label.");
    if(f.visibility?.conditions.some(c=>form.fields.some(q=>q.id===c.fieldId && !q.hidden && stepOf(q)>stepOf(f)))) errors.push(f.label+": choose a question from this step or an earlier one.");
  }
  useEffect(()=>{
    if(!away && feed.current) feed.current.scrollTop=feed.current.scrollHeight;
  },[messages,chatBusy,away,mode]);
  const changes = undo?.after===form ? form.fields.filter(f=>JSON.stringify(f)!==JSON.stringify(undo.before.fields.find(q=>q.id===f.id))) : [];
  const allSteps = stepsFor(form.fields);
  const rules = form.fields.reduce((n, f) => n + (f.visibility?.conditions.length || 0) + (f.stepVisibility?.conditions.length || 0), 0);
  function updateField(index: number, patch: Partial<Field>) {
    setForm(old => ({ ...old, fields: old.fields.map((f, i) => i === index ? { ...f, ...patch } : f) }));
  }
  function neighbor(index:number,delta:number){
    const fields=form.fields;
    for(let j=index+delta;j>=0 && j<fields.length;j+=delta){
      if(stepOf(fields[index])===stepOf(fields[j])) return j;
    }
    return -1;
  }
  function move(index: number, delta: number) {
    const fields = [...form.fields];
    const other=neighbor(index,delta);
    if(other<0)return;
    [fields[index],fields[other]]=[fields[other],fields[index]];
    apply({...form,fields});
  }
  function updateCondition(index: number, conditionIndex: number, patch: Partial<Condition>) {
    const visibility = form.fields[index].visibility!;
    updateField(index, { visibility: { ...visibility, conditions: visibility.conditions.map((c, i) => i === conditionIndex ? { ...c, ...patch } : c) } });
  }
  function setStepRule(step: number, rule?: Field["stepVisibility"]) {
    setForm(old => {
      const owner = old.fields.find(f => stepOf(f) === step);
      return { ...old, fields: old.fields.map(f => stepOf(f) === step ? { ...f, stepVisibility: f.id === owner?.id ? rule : undefined } : f) };
    });
  }
  function changeStepOrDelete(index: number, target?: number) {
    if(target===undefined){
      const field = form.fields[index];
      const dependent = form.fields.some(q=>[q.visibility,q.stepVisibility].some(rule=>rule?.conditions.some(c=>c.fieldId===field.id)));
      if(dependent && !confirm("Other rules depend on this question. Delete it and repair those rules?")) return;
    }
    const old=form;
    {
      const field = old.fields[index];
      const from = stepOf(field);
      if (target === from) return old;
      const rule = old.fields.find(f => stepOf(f) === from && f.stepVisibility)?.stepVisibility;
      const remaining = old.fields.filter((_, i) => i !== index).map(f => stepOf(f) === from ? { ...f, stepVisibility: undefined } : f);
      const replacement = remaining.find(f => stepOf(f) === from);
      if (replacement && rule) replacement.stepVisibility = rule;
      if (target !== undefined) {
        const moved = { ...field, step: target, stepVisibility: undefined };
        remaining.splice(index, 0, moved);
      }
      apply({ ...old, fields: remaining });
    }
  }
  async function send(text = prompt) {
    if (!text.trim() || chatBusy) return;
    if(text===prompt)setPrompt(""); setFailed(""); setAway(false); setChatError(""); setChatBusy(true);
    setMessages(old => [...old, { role: "user", text }]);
    try {
      const result = await api<{ form: Partial<Form>; explanation: string }>("ai/refine", "POST", { form, prompt: text });
      const next = {...form,...result.form,id:form.id,surveyId:form.surveyId,version:form.version,createdAt:form.createdAt};
      const removed=form.fields.filter(f=>!next.fields.some(q=>q.id===f.id));
      const changed=form.fields.filter(f=>next.fields.some(q=>q.id===f.id && (q.type!==f.type || JSON.stringify(q.options)!==JSON.stringify(f.options))));
      const added=next.fields.filter(f=>!form.fields.some(q=>q.id===f.id));
      const review=[...removed.map(f=>"Remove "+f.label),...changed.map(f=>"Change type or options for "+f.label)];
      const accepted=!review.length || confirm(review.join("\n")+"\nApply these changes?");
      if(accepted) apply(next);
      setMessages(old=>[...old,{role:"assistant",text:accepted ? result.explanation+"\n"+added.length+" added · "+removed.length+" removed" : "Changes discarded."}]);
    } catch (e) { setFailed(text); setChatError((e as Error).message); }
    finally { setChatBusy(false); }
  }
  return <div className="stack form-builder" data-dirty={dirty || !!prompt || chatBusy} data-preview={showPreview}>
    <div className="builder-toolbar">
      <div className="builder-tabs">
        <button className={!showPreview && mode==="chat"?"selected":""} onClick={()=>{setMode("chat");setShowPreview(false)}}><MessageSquare size={16}/>Chat</button>
        <button className={!showPreview && mode==="manual"?"selected":""} disabled={chatBusy} onClick={()=>edit(expanded)}><ListChecks size={16}/>Manual</button>
        <button className={"preview-tab "+(showPreview?"selected":"")} onClick={()=>setShowPreview(true)}>Preview</button>
      </div>
      <span className="muted" role="status">{busy?"Saving…":dirty?"Unsaved changes":"Saved"}</span>
      {undo?.after===form && <button className="link" disabled={chatBusy || busy} onClick={()=>{setForm(undo.before);setUndo(undefined);setTarget(undefined)}}>Undo</button>}
      <div className="builder-actions"><Button className="btn-export" onClick={()=>setPdf(true)} title="Print / PDF"><FileDown size={16}/>PDF</Button>
        <Button variant="primary" disabled={busy || chatBusy || !!errors.length} title={initial.version?"Changes will appear on the live form":"Create a public link"} onClick={()=>onSave(form)}><Save size={15}/>{initial.version?"Save changes":"Publish form"}</Button>
      </div>
    </div>
    {!!errors.length && <div className="error issues" role="alert">Fix before saving{errors.map((e,i)=><button key={i} onClick={()=>edit(form.fields.find(f=>e.startsWith(f.label+":"))?.id || "steps")}>{e}</button>)}</div>}
    <div className="editor-grid builder-grid"><section className="builder-card editor-card" inert={busy}>
      {mode==="chat" ? <>
        <div className="chat-messages" role="log" ref={feed} onScroll={e=>{const el=e.currentTarget;setAway(el.scrollHeight-el.scrollTop-el.clientHeight>48)}}>
          {!messages.length && <div className="intro"><h2>What would you like to change?</h2><p>Describe an edit or open Manual to make it yourself.</p>
            {!prompt && <div className="examples">{["Shorten the question labels",form.fields.some(f=>f.type==="rating")?"Ask for details when a rating is below 4":"Add an optional comments question"].map(t=><button key={t} onClick={()=>{setPrompt(t);document.getElementById("prompt")?.focus()}}>{t}</button>)}</div>}
          </div>}
          {messages.map((m,i)=><div key={i} className={"chat-bubble "+m.role}>{m.text}</div>)}
          {changes.map(f=><button key={f.id} className="link" onClick={()=>{setTarget({id:f.id});setShowPreview(matchMedia("(max-width:959px)").matches)}}>View Q{form.fields.indexOf(f)+1} · {f.label}</button>)}
          {chatBusy && <p>Updating form…</p>}
          {chatError && <div className="stack-sm"><p role="alert">{chatError}</p><div className="actions"><Button onClick={()=>void send(failed)}>Retry</Button><Button onClick={()=>setPrompt(old=>[old,failed].filter(Boolean).join("\n"))}>Edit</Button><Button onClick={()=>edit("")}>Manual</Button></div></div>}
        </div>
        {away && <button className="link" onClick={()=>setAway(false)}>Jump to latest</button>}
        <div className="chat-compose"><div className="compose-box">
          <textarea id="prompt" rows={1} aria-label="Describe a change" placeholder="Describe a change…" value={prompt} onChange={e=>setPrompt(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&!matchMedia("(pointer: coarse)").matches){e.preventDefault();void send()}}}/>
          <button aria-label="Send message" disabled={!prompt.trim()||chatBusy} onClick={()=>void send()}><Send size={18}/></button>
        </div><small>Enter to send · Shift + Enter for a new line</small></div>
      </> : <div className="manual-content">
        <div className="manual-scroll">
        <div className="manual-basics">
          <label className="field-label">Form title<input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Untitled form" /></label>
          <label className="field-label">Description<textarea rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Optional intro for respondents" /></label>
        </div>
        <details className="manual-logic" open={expanded === "steps"}>
          <summary id="edit-steps"><ChevronRight /> Step logic{rules ? ` · ${rules}` : ""}</summary>
          <p className="muted">Control when a whole step appears, based on earlier answers.</p>
          {allSteps.map(step => {
            const rule = form.fields.find(f => stepOf(f) === step && f.stepVisibility)?.stepVisibility;
            const eligible = form.fields.filter(f => f.hidden || stepOf(f) < step);
            const updateRule = (index: number, patch: Partial<Condition>) => { if (rule) setStepRule(step, { ...rule, conditions: rule.conditions.map((c, i) => i === index ? { ...c, ...patch } : c) }); };
            return <div className="condition-editor" key={step}>
              <div className="section-head"><strong>Step {step}</strong><div className="actions">
                <button type="button" className="link" disabled={Math.max(...allSteps) >= 50} onClick={() => setForm(old => { const fields = old.fields.map(f => stepOf(f) > step ? { ...f, step: stepOf(f) + 1 } : f); const last = fields.reduce((found, f, i) => stepOf(f) === step ? i : found, -1); fields.splice(last + 1, 0, { ...newField(), step: step + 1 }); return { ...old, fields }; })}>Insert step</button>
                {rule && <button type="button" className="link" onClick={() => setStepRule(step)}>Remove rule</button>}
              </div></div>
              {rule ? <>
                <Dropdown label={`Step ${step} condition matching`} value={rule.match} onChange={value => setStepRule(step, { ...rule, match: value as "all" | "any" })} options={[{ value: "all", label: "Show when all conditions match" }, { value: "any", label: "Show when any condition matches" }]} />
                {rule.conditions.map((c, ci) => {
                  const source = form.fields.find(f => f.id === c.fieldId);
                  return <div className="condition-row" key={ci}>
                    <label className="field-label">Earlier question<Dropdown label={`Step ${step} source question`} placeholder="Select a question" value={c.fieldId} onChange={value => { const selected = form.fields.find(f => f.id === value); updateRule(ci, { fieldId: value, operator: selected ? operatorsFor(selected)[0] : "equals", value: "" }); }} options={eligible.map(f => ({ value: f.id, label: f.label }))} /></label>
                    <label className="field-label">Rule<Dropdown label={`Step ${step} condition`} value={c.operator} onChange={value => updateRule(ci, { operator: value as Condition["operator"], value: "" })} options={(source ? operatorsFor(source) : ["equals" as const]).map(op => ({ value: op, label: operatorLabels[op] }))} /></label>
                    {!["is_empty", "is_answered"].includes(c.operator) && <label className="field-label">Value{source && ["select", "radio", "checkbox"].includes(source.type) && !["greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"].includes(c.operator) ? <Dropdown label={`Step ${step} comparison value`} value={c.value || ""} onChange={value => updateRule(ci, { value })} options={(source.options || []).filter(Boolean).map(o => ({ value: o, label: o }))} /> : <input aria-label={`Step ${step} comparison value`} type={source?.type === "date" ? "date" : source?.type === "datetime" ? "datetime-local" : source?.type === "number" || source?.type === "rating" || ["greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"].includes(c.operator) ? "number" : "text"} value={c.value || ""} onChange={e => updateRule(ci, { value: e.target.value })} />}</label>}
                    <IconBtn className="red" tip="Remove step condition" onClick={() => { const conditions = rule.conditions.filter((_, i) => i !== ci); setStepRule(step, conditions.length ? { ...rule, conditions } : undefined); }}><Trash2 size={16} /></IconBtn>
                  </div>;
                })}
                <Button onClick={() => setStepRule(step, { ...rule, conditions: [...rule.conditions, { fieldId: "", operator: "equals", value: "" }] })}><Plus size={14} /> Add condition</Button>
              </> : <Button disabled={!eligible.length} onClick={() => setStepRule(step, { match: "all", conditions: [{ fieldId: "", operator: "equals", value: "" }] })}><Plus size={14} /> Add step rule</Button>}
            </div>;
          })}
        </details>
        <div className="manual-list">
          {allSteps.map(step => {
            const stepFields = form.fields.map((f, i) => ({ f, i })).filter(({ f }) => stepOf(f) === step);
            return <section className="manual-step" key={step}>
              {allSteps.length > 1 && <div className="manual-step-head"><span>Step {step}</span><span className="muted">{stepFields.length} question{stepFields.length === 1 ? "" : "s"}</span></div>}
              {stepFields.map(({ f, i }) => {
                const open = expanded === f.id;
                const logic = f.visibility ? `Show when ${f.visibility.conditions.map(c => [form.fields.find(q => q.id === c.fieldId)?.label || "…", operatorLabels[c.operator], c.value].filter(Boolean).join(" ")).join(f.visibility.match === "all" ? " and " : " or ")}` : "";
                return <div className={"manual-item" + (open ? " open" : "")} key={f.id}>
                  <button type="button" className="manual-row" id={"edit-" + f.id} aria-expanded={open} onClick={() => setExpanded(open ? "" : f.id)}>
                    <span className="manual-num">{i + 1}</span>
                    <span className="manual-copy">
                      <strong>{f.label || "Untitled question"}{f.required ? " *" : ""}</strong>
                      <small>{f.hidden ? "Hidden · " : ""}{typeLabel(f.type)}{logic ? " · Has logic" : ""}</small>
                    </span>
                    <ChevronRight className="manual-chevron" aria-hidden />
                  </button>
                  {open && <div className="manual-editor">
                    <div className="manual-tools">
                      <button type="button" className="link" onClick={() => { const copy = { ...f, id: newField().id, stepVisibility: undefined, label: f.label + " (copy)" }; const fields = [...form.fields]; fields.splice(i + 1, 0, copy); apply({ ...form, fields }); edit(copy.id); }}>Duplicate</button>
                      <IconBtn tip="Move up" disabled={neighbor(i, -1) < 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></IconBtn>
                      <IconBtn tip="Move down" disabled={neighbor(i, 1) < 0} onClick={() => move(i, 1)}><ArrowDown size={16} /></IconBtn>
                      <IconBtn className="red" tip="Remove question" onClick={() => changeStepOrDelete(i)}><Trash2 size={16} /></IconBtn>
                    </div>
                    <label className="field-label">Question<input value={f.label} onChange={e => updateField(i, { label: e.target.value })} /></label>
                    <div className="manual-essentials">
                      <label className="field-label">Type<Dropdown label="Field type" value={f.type} onChange={value => updateField(i, { type: value as Field["type"], defaultValue: undefined, defaultMode: undefined, ...(value === "geolocation" ? { hidden: false } : {}) })} options={fieldTypes.map(t => ({ value: t, label: typeLabel(t) }))} /></label>
                      <label className="field-label">Step<Dropdown label="Form step" value={String(stepOf(f))} onChange={value => changeStepOrDelete(i, Number(value))} options={Array.from({ length: Math.max(...allSteps, 1) }, (_, n) => ({ value: String(n + 1), label: `Step ${n + 1}` }))} /></label>
                      <label className="check manual-required"><input type="checkbox" checked={f.required} onChange={e => updateField(i, { required: e.target.checked })} /> Required</label>
                    </div>
                    {["select", "radio", "checkbox"].includes(f.type) && <label className="field-label">Choices <span className="muted">(one per line)</span><textarea rows={3} value={(f.options || []).join("\n")} onChange={e => updateField(i, { options: e.target.value.split("\n") })} /></label>}
                    <details className="manual-more">
                      <summary><ChevronRight className="manual-more-chevron" aria-hidden /><span>More options</span><span className="muted">Help, defaults, visibility</span></summary>
                      <div className="manual-more-body">
                        <label className="field-label">Help text<input maxLength={500} value={f.helpText || ""} onChange={e => updateField(i, { helpText: e.target.value })} placeholder="Shown under the question" /></label>
                        <label className="field-label">Placeholder<input value={f.placeholder || ""} onChange={e => updateField(i, { placeholder: e.target.value })} /></label>
                        {f.type !== "geolocation" && <label className="check"><input type="checkbox" checked={!!f.hidden} onChange={e => updateField(i, { hidden: e.target.checked, visibility: e.target.checked ? undefined : f.visibility })} /> Hide from respondents</label>}
                        {!["image", "images", "geolocation"].includes(f.type) && <div className="condition-editor">
                          <strong>Default answer</strong>
                          <Dropdown label="Default value type" value={f.defaultMode || "none"} onChange={value => updateField(i, { defaultMode: value === "none" ? undefined : value as "fixed" | "open_date", defaultValue: undefined })} options={[{ value: "none", label: "None" }, { value: "fixed", label: "Fixed value" }, ...(["date", "datetime"].includes(f.type) ? [{ value: "open_date", label: "Date when form opens" }] : [])]} />
                          {f.defaultMode === "fixed" && <FieldInput field={{ ...f, required: false }} value={f.defaultValue} onChange={value => updateField(i, { defaultValue: value })} />}
                          {f.defaultMode === "open_date" && <small className="muted">Filled when the respondent opens the form.</small>}
                        </div>}
                        {!f.hidden && <div className="condition-editor">
                          <div className="section-head"><strong>Show only when…</strong>{f.visibility && <button type="button" className="link" onClick={() => updateField(i, { visibility: undefined })}>Clear</button>}</div>
                          {f.visibility ? <>
                            <Dropdown label="Match conditions" value={f.visibility.match} onChange={value => updateField(i, { visibility: { ...f.visibility!, match: value as "all" | "any" } })} options={[{ value: "all", label: "All conditions match" }, { value: "any", label: "Any condition matches" }]} />
                            {f.visibility.conditions.map((c, ci) => {
                              const source = form.fields.find(q => q.id === c.fieldId);
                              return <div className="condition-row" key={ci}>
                                <label className="field-label">Question<Dropdown label="Condition question" placeholder="Select a question" value={c.fieldId} onChange={value => updateCondition(i, ci, { fieldId: value, operator: operatorsFor(form.fields.find(q => q.id === value) || f)[0], value: "" })} options={form.fields.filter(q => q.id !== f.id).map(q => ({ value: q.id, label: q.label }))} /></label>
                                <label className="field-label">Rule<Dropdown label="Condition operator" value={c.operator} onChange={value => updateCondition(i, ci, { operator: value as Condition["operator"], value: "" })} options={(source ? operatorsFor(source) : ["equals" as const]).map(op => ({ value: op, label: operatorLabels[op] }))} /></label>
                                {!["is_empty", "is_answered"].includes(c.operator) && <label className="field-label">Value{source && ["select", "radio", "checkbox"].includes(source.type) && !["greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"].includes(c.operator) ? <Dropdown label="Condition value" value={c.value || ""} onChange={value => updateCondition(i, ci, { value })} options={(source.options || []).filter(Boolean).map(o => ({ value: o, label: o }))} /> : <input type={source?.type === "date" ? "date" : source?.type === "datetime" ? "datetime-local" : source?.type === "number" || source?.type === "rating" || ["greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"].includes(c.operator) ? "number" : "text"} value={c.value || ""} onChange={e => updateCondition(i, ci, { value: e.target.value })} />}</label>}
                                <IconBtn className="red" tip="Remove condition" onClick={() => { const conditions = f.visibility!.conditions.filter((_, n) => n !== ci); updateField(i, { visibility: conditions.length ? { ...f.visibility!, conditions } : undefined }); }}><Trash2 size={16} /></IconBtn>
                              </div>;
                            })}
                            <Button onClick={() => updateField(i, { visibility: { ...f.visibility!, conditions: [...f.visibility!.conditions, { fieldId: "", operator: "equals", value: "" }] } })}><Plus size={14} /> Add condition</Button>
                          </> : <Button disabled={form.fields.length < 2} onClick={() => updateField(i, { visibility: { match: "all", conditions: [{ fieldId: "", operator: "equals", value: "" }] } })}><Plus size={14} /> Add rule</Button>}
                        </div>}
                      </div>
                    </details>
                  </div>}
                </div>;
              })}
            </section>;
          })}
          {!form.fields.length && <p className="muted manual-empty">No questions yet. Add one to get started.</p>}
        </div>
        </div>
        <div className="manual-footer">
          <Button variant="primary" onClick={() => { const field = { ...newField(), step: Math.max(...allSteps, 1) }; apply({ ...form, fields: [...form.fields, field] }); edit(field.id); }}><Plus size={16} /> Add question</Button>
          <Button disabled={Math.max(...allSteps) >= 50} onClick={() => { const field = { ...newField(), step: Math.max(...allSteps, 1) + 1 }; apply({ ...form, fields: [...form.fields, field] }); edit(field.id); }}><Plus size={16} /> Add step</Button>
        </div>
      </div>}
    </section>
    <section className="builder-card preview-card">
      <header className="builder-header"><div><h3>Preview</h3><p className="muted">Answers won’t be saved</p></div>
        <div className="actions"><Button aria-pressed={phone} onClick={()=>setPhone(!phone)}>{phone?<Monitor />:<Smartphone />}{phone?"Full width":"Phone"}</Button>
        <Button onClick={()=>{setReset(reset+1);setTarget(undefined)}}><RotateCcw size={15}/>Reset</Button></div>
      </header>
      <div className={"preview-body"+(phone?" phone":"")}><Questionnaire key={reset} form={form} target={target}/></div>
    </section></div>{pdf && <PdfStudio form={form} onClose={()=>setPdf(false)} />}
  </div>;
}
